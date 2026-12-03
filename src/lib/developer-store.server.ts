import { databaseClient, subscriptionCaller } from "./database.server";
import type { JsonValue } from "./database-rules";

export type DeveloperRow = { id: string; user_id: string; data: Record<string, JsonValue> };

export async function developerUser(idToken: string) {
  const who = await subscriptionCaller(idToken);
  return { uid: who.uid, email: who.email, admin: who.admin };
}

export async function requireDeveloperAdmin(idToken: string) {
  const who = await developerUser(idToken);
  if (!who.admin) throw new Error("Only the site admin can manage developers.");
  return who;
}

export async function readDeveloperRow<T extends Record<string, unknown>>(id: string, userId?: string) {
  let query = databaseClient(true).from("firebase_subscriptions").select("id,user_id,data").eq("id", id);
  if (userId) query = query.eq("user_id", userId);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error("Developer data is temporarily unavailable.");
  if (!data) return null;
  return { ...(data.data as T), id: data.id.replace(/^developer-(company|order|key|usage):/, ""), user_id: data.user_id } as T & { id: string; user_id: string };
}

export async function writeDeveloperRow(id: string, userId: string, data: Record<string, unknown>, insertOnly = false) {
  const { error } = await databaseClient(true).from("firebase_subscriptions").upsert(
    { id, user_id: userId, data: data as Record<string, JsonValue> },
    { onConflict: "id", ignoreDuplicates: insertOnly },
  );
  if (error) throw new Error("Could not save developer data. Please try again.");
}

export async function listDeveloperRows(prefix?: string, userId?: string): Promise<DeveloperRow[]> {
  const rows: DeveloperRow[] = [];
  for (let offset = 0; ; offset += 500) {
    let query = databaseClient(true).from("firebase_subscriptions").select("id,user_id,data").order("id").range(offset, offset + 499);
    if (prefix) query = query.like("id", `${prefix}*`);
    if (userId) query = query.eq("user_id", userId);
    const { data, error } = await query;
    if (error) throw new Error("Could not read developer records.");
    rows.push(...((data ?? []) as DeveloperRow[]));
    if ((data ?? []).length < 500) return rows;
  }
}

export async function listUserDeveloperSubscriptions(userId: string) {
  const rows = await listDeveloperRows(undefined, userId);
  return rows.filter((row) => !/^(developer-company|developer-order|developer-key|developer-usage|developer-member|developer-invite|card-order):/.test(row.id));
}
