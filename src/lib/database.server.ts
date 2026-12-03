import { createClient } from "@supabase/supabase-js";
import { DATABASE_DEFAULTS, MOVIE_DATABASE_TABLES, type MovieCollection } from "./database-config";
import { canCutOver, recordRow, type StoredRecord } from "./database-rules";

import { paymentKey } from "./payment-keys.server";

/** Server-only database key: env var first, then the key kept in server code. */
const serviceKey = () => paymentKey("DATABASE_SERVICE_KEY") || process.env["SUPABASE_SERVICE_ROLE_KEY"];

/** Called only inside server handlers. No Supabase Auth session is created. */
export function databaseClient(privileged = false) {
  const url = process.env["SUPABASE_URL"] || process.env["NEXT_PUBLIC_SUPABASE_URL"] || DATABASE_DEFAULTS.url;
  const key = privileged
    ? serviceKey()
    : process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"] || DATABASE_DEFAULTS.publishableKey;
  if (!key) throw new Error("Database server access is not configured.");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) headers.delete("Authorization");
      headers.set("apikey", key);
      return fetch(input, { ...init, headers, signal: init?.signal ?? AbortSignal.timeout(12000) });
    } },
  });
}

let stateCache: { at: number; states: { collection: string; completed: boolean }[] } | null = null;
export async function databaseReady(collection: string) {
  // Deployments without server database access keep using Firebase instead of failing uploads.
  if (!serviceKey()) return false;
  if (!stateCache || Date.now() - stateCache.at > 10000) {
    try {
      const { data, error } = await databaseClient(true).from("database_migrations").select("collection,completed").limit(10);
      if (error) return false;
      stateCache = { at: Date.now(), states: data ?? [] };
    } catch { return false; }
  }
  return canCutOver(stateCache.states, collection);
}

export async function movieRows(collection: MovieCollection, privileged = false) {
  const rows: Record<string, unknown>[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await databaseClient(privileged).from(MOVIE_DATABASE_TABLES[collection])
      .select("id,data").eq("deleted", false).order("id").range(offset, offset + 499);
    if (error) throw new Error("Could not read uploaded movies.");
    rows.push(...(data as StoredRecord[]).map(recordRow));
    if (data.length < 500) return rows;
  }
}

/** Authorization uses assigned roles; signing in never creates an elevated role. */
export async function verifyDatabaseStaff(request: Request) {
  const { verifyUploader } = await import("./r2-upload.server");
  const who = await verifyUploader(request);
  if (!who) throw new Error("Please sign in again.");
  let assignedRole = "";
  if (await databaseReady("user_roles")) {
    const { data, error } = await databaseClient(true).from("firebase_user_roles").select("data").eq("user_id", who.uid).limit(50);
    if (error) throw new Error("Could not verify assigned access.");
    const roles = (data ?? []).map((row) => String(row.data?.role ?? "").trim().toLowerCase());
    assignedRole = ["admin", "staff", "editor"].find((role) => roles.includes(role)) ?? "";
    if (!assignedRole) throw new Error("Only assigned staff can edit movies.");
  } else {
    const token = request.headers.get("authorization");
    const res = await fetch("https://firestore.googleapis.com/v1/projects/luo-film-2026/databases/(default)/documents:runQuery?key=AIzaSyBTSFk7GSITIHQ9WxSdi1BoVvcr4FXuZe0", {
      method: "POST", headers: { authorization: token ?? "", "content-type": "application/json" }, signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ structuredQuery: { from: [{ collectionId: "user_roles" }], where: { fieldFilter: { field: { fieldPath: "user_id" }, op: "EQUAL", value: { stringValue: who.uid } } }, limit: 50 } }),
    });
    if (!res.ok) throw new Error("Assigned access is temporarily unavailable.");
    const rows = await res.json() as { document?: { fields?: { role?: { stringValue?: string } } } }[];
    if (!Array.isArray(rows)) throw new Error("Could not verify assigned access.");
    const roles = rows.map((row) => (row.document?.fields?.role?.stringValue ?? "").trim().toLowerCase());
    assignedRole = ["admin", "staff", "editor"].find((role) => roles.includes(role)) ?? "";
    if (!assignedRole) throw new Error("Only assigned staff can edit movies.");
  }
  return { ...who, assignedRole };
}
/** Subscriptions live in Supabase whenever the site server has database access. */
export const subscriptionsEnabled = () => Boolean(serviceKey());

/** Signed-in users reach only their own subscriptions; the main admin or an assigned admin reaches all. */
export async function subscriptionCaller(token: string) {
  const { verifyUploader } = await import("./r2-upload.server");
  const { isAdminEmail } = await import("./admin-identity");
  const who = await verifyUploader(new Request("https://local/", { headers: { authorization: `Bearer ${token}` } }));
  if (!who) throw new Error("Please sign in again.");
  let admin = isAdminEmail(who.email);
  if (!admin) {
    const { data } = await databaseClient(true).from("firebase_user_roles").select("data").eq("user_id", who.uid).limit(50);
    admin = (data ?? []).some((row) => String((row.data as Record<string, unknown> | null)?.["role"] ?? "").toLowerCase() === "admin");
  }
  return { uid: who.uid, email: who.email, admin };
}
