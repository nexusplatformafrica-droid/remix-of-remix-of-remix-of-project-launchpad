import { createServerFn, createIsomorphicFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import type { JsonValue } from "./database-rules";

const movieCollection = z.enum(["media", "episodes"]);

/** Direct helper for server routes, not a nested RPC call. */
export const migratedMovieRows = createIsomorphicFn().server(async (collection: "media" | "episodes") => {
  const { databaseReady, movieRows } = await import("./database.server");
  if (!await databaseReady(collection)) return null;
  return movieRows(collection);
}).client(async (collection: "media" | "episodes") => {
  const result = await readMovieDatabase({ data: { collection } });
  return result.enabled ? result.rows : null;
});

export const readMovieDatabase = createServerFn({ method: "POST" })
  .inputValidator(z.object({ collection: movieCollection, token: z.string().max(12000).optional() }))
  .handler(async ({ data }) => {
    const { databaseReady, movieRows, verifyDatabaseStaff } = await import("./database.server");
    if (!await databaseReady(data.collection)) return { enabled: false, rows: [] as Record<string, JsonValue>[] };
    let privileged = false;
    if (data.token) {
      const request = new Request(getRequest().url, { headers: { authorization: `Bearer ${data.token}` } });
      try { await verifyDatabaseStaff(request); privileged = true; } catch { /* regular visitors see published rows only */ }
    }
    return { enabled: true, rows: await movieRows(data.collection, privileged) as Record<string, JsonValue>[] };
  });

export const writeMovieDatabase = createServerFn({ method: "POST" })
  .inputValidator(z.object({ collection: movieCollection, token: z.string().min(1).max(12000), operation: z.enum(["save", "delete"]), rows: z.array(z.record(z.string(), z.unknown())).max(400) }))
  .handler(async ({ data }) => {
    const { databaseReady, databaseClient, verifyDatabaseStaff } = await import("./database.server");
    const { MOVIE_DATABASE_TABLES } = await import("./database-config");
    if (!await databaseReady(data.collection)) return { enabled: false };
    await verifyDatabaseStaff(new Request(getRequest().url, { headers: { authorization: `Bearer ${data.token}` } }));
    const rows = data.rows.map((row) => {
      const id = z.string().min(1).max(200).parse(row["id"]);
      return { id, data: data.operation === "delete" ? {} : row, deleted: data.operation === "delete" };
    });
    const { error } = await databaseClient(true).from(MOVIE_DATABASE_TABLES[data.collection]).upsert(rows);
    if (error) throw new Error("Could not save uploaded movies.");
    return { enabled: true };
  });

export const copyFirebaseDatabasePage = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token: z.string().min(1).max(12000), collection: z.enum(["media", "episodes", "luo_subscriptions", "user_roles"]), cursor: z.string().max(4000).default("") }))
  .handler(async ({ data }) => {
    const { verifyDatabaseStaff } = await import("./database.server");
    const who = await verifyDatabaseStaff(new Request(getRequest().url, { headers: { authorization: `Bearer ${data.token}` } }));
    if (who.assignedRole !== "admin") throw new Error("Only an assigned administrator can copy the database.");
    const { copyDatabasePage } = await import("./database-migration.server");
    return copyDatabasePage(data.collection, data.cursor, data.token);
  });
export const readSubscriptionDatabase = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token: z.string().max(12000).optional(), userId: z.string().max(200).optional(), developer: z.boolean().default(false) }))
  .handler(async ({ data }) => {
    const { subscriptionsEnabled, subscriptionCaller, databaseClient } = await import("./database.server");
    if (!subscriptionsEnabled()) return { enabled: false, rows: [] as Record<string, JsonValue>[] };
    if (!data.token) return { enabled: true, rows: [] as Record<string, JsonValue>[] };
    const who = await subscriptionCaller(data.token);
    const { membershipRecord } = await import('./card-subscription');
    const userId = who.admin ? data.userId : who.uid;
    const rows: Record<string, JsonValue>[] = [];
    for (let offset = 0; ; offset += 500) {
      let q = databaseClient(true).from("firebase_subscriptions").select("id,data").order("id").range(offset, offset + 499);
      if (userId) q = q.eq("user_id", userId);
      const { data: page, error } = await q;
      if (error) throw new Error("Could not read subscriptions.");
      rows.push(...page.filter(r => membershipRecord(r.id, r.data as Record<string, unknown>, data.developer)).map((r) => ({ ...(r.data as Record<string, JsonValue>), id: r.id })));
      if (page.length < 500) return { enabled: true, rows };
    }
  });

export const writeSubscriptionDatabase = createServerFn({ method: "POST" })
  .inputValidator(z.object({ token: z.string().min(1).max(12000), operation: z.enum(["save", "delete"]), rows: z.array(z.record(z.string(), z.unknown())).max(400) }))
  .handler(async ({ data }) => {
    const { subscriptionsEnabled, subscriptionCaller, databaseClient } = await import("./database.server");
    if (!subscriptionsEnabled()) return { enabled: false };
    const who = await subscriptionCaller(data.token);
    const rows = data.rows.map((row) => {
      const id = z.string().min(1).max(200).parse(row["id"]);
      if (id.startsWith('card-order:') || id.startsWith('card-subscription:') || id.startsWith('developer-')) throw new Error('Payment and developer records can only be changed by their secure server flow.');
      const userId = z.string().min(1).max(200).parse(row["user_id"]);
      if (!who.admin && userId !== who.uid) throw new Error("You can only change your own subscription.");
      return { id, user_id: userId, data: row as Record<string, JsonValue> };
    });
    const db = databaseClient(true).from("firebase_subscriptions");
    if (data.operation === "delete") {
      for (const row of rows) {
        let q = db.delete().eq("id", row.id);
        if (!who.admin) q = q.eq("user_id", who.uid);
        const { error } = await q;
        if (error) throw new Error("Could not delete subscription.");
      }
      return { enabled: true };
    }
    if (!who.admin && rows.length) {
      const { data: owned } = await databaseClient(true).from("firebase_subscriptions").select("id,user_id").in("id", rows.map((r) => r.id));
      if ((owned ?? []).some((r) => r.user_id !== who.uid)) throw new Error("You can only change your own subscription.");
    }
    const { error } = await db.upsert(rows);
    if (error) throw new Error("Could not save subscription.");
    return { enabled: true };
  });
