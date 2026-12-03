import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

/** Company developer dashboard. Firebase proves identity; the original database owns access. */
const auth = z.object({ idToken: z.string().min(20).max(12000) });

export type DevKeyRow = { hash: string; name: string; last4: string; created_at: string; used: number; storage: "database" | "legacy" };

export const getDeveloperOverview = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => auth.parse(d))
  .handler(async ({ data }) => {
    const { resolveDeveloperActor } = await import("./developer-team.server");
    const actor = await resolveDeveloperActor(data.idToken);
    const api = await import("./developer-api");
    const { activeDevPlan } = await import("./developer-plans");
    const { listDeveloperRows } = await import("./developer-store.server");
    const subs = (await api.userSubscriptions(actor.ownerUid, true)) ?? [];
    const active = activeDevPlan(subs);
    const now = Date.now();
    const expired = !active && subs.some((s) => String(s.plan_id).startsWith("api_") && String(s.status) === "active" && !!s.expires_at && Date.parse(s.expires_at) <= now);
    let keys: DevKeyRow[] = [];
    let error: string | null = null;
    try {
      const rows = await listDeveloperRows("developer-key:", actor.ownerUid);
      keys = await Promise.all(rows.filter((r) => r.data["revoked"] !== true).map(async (r) => ({
        hash: r.id.replace("developer-key:", ""),
        name: String(r.data["name"] ?? "API key"),
        last4: String(r.data["last4"] ?? ""),
        created_at: String(r.data["created_at"] ?? ""),
        used: await api.usageCount(r.id.replace("developer-key:", "")),
        storage: "database" as const,
      })));
    } catch {
      error = "Your keys could not be loaded right now. Please try again shortly.";
    }
    // Keys created before company workspaces remain visible and revocable.
    try {
      const legacy = (await api.fsWhere("api_keys", "user_id", actor.ownerUid)).filter((r) => r["revoked"] !== true);
      const old = await Promise.all(legacy.map(async (r) => ({
        hash: String(r["id"]), name: String(r["name"] ?? "API key"), last4: String(r["last4"] ?? ""),
        created_at: String(r["created_at"] ?? ""), used: await api.usageCount(String(r["id"]), false), storage: "legacy" as const,
      })));
      keys.push(...old);
    } catch {
      if (!keys.length && error) error = "Your keys could not be loaded right now. Please try again shortly.";
    }
    keys.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return {
      plan: active ? { id: active.plan.id, name: active.plan.name, expiresAt: active.expiresAt } : null,
      accessStatus: actor.company?.status === "suspended" ? "suspended" as const : active ? "active" as const : expired ? "expired" as const : "none" as const,
      company: actor.company,
      role: actor.role,
      keys,
      used: keys.reduce((n, k) => n + k.used, 0),
      error,
    };
  });

export const createDeveloperKey = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => auth.extend({ name: z.string().trim().min(1).max(60) }).parse(d))
  .handler(async ({ data }) => {
    const { resolveDeveloperActor } = await import("./developer-team.server");
    const actor = await resolveDeveloperActor(data.idToken);
    if (!["owner", "developer"].includes(actor.role)) return { ok: false as const, error: "Your company role does not allow API key creation." };
    if (actor.company?.status === "suspended") return { ok: false as const, error: "This company is deactivated. Contact the site admin." };
    const api = await import("./developer-api");
    const { activeDevPlan } = await import("./developer-plans");
    const { listDeveloperRows, writeDeveloperRow } = await import("./developer-store.server");
    const { developerRecordIds } = await import("./developer-company");
    const subs = await api.userSubscriptions(actor.ownerUid, true);
    if (subs === undefined) return { ok: false as const, error: "Your plan cannot be checked right now. Please try again shortly." };
    const active = activeDevPlan(subs);
    if (!active) return { ok: false as const, error: "Your trial or plan is not active. Please subscribe to create a key." };
    const modern = (await listDeveloperRows("developer-key:", actor.ownerUid)).filter((r) => r.data["revoked"] !== true);
    const legacy = await api.fsWhere("api_keys", "user_id", actor.ownerUid).catch(() => [] as Record<string, unknown>[]);
    const existingCount = modern.length + legacy.filter((r) => r["revoked"] !== true).length;
    const max = active.plan.keys;
    if (max != null && existingCount >= max) {
      return { ok: false as const, error: `Your ${active.plan.name} plan allows ${max} active API key${max === 1 ? "" : "s"}. Replace the existing key or upgrade.` };
    }
    const { signApiKey } = await import("./api-signing.server");
    const expires = active.expiresAt ? new Date(active.expiresAt).getTime() : null;
    const token = await signApiKey({ t: "dev", u: actor.ownerUid, p: active.plan.id, e: expires, i: Date.now() });
    const hash = await api.sha256Hex(token);
    await writeDeveloperRow(developerRecordIds.key(hash), actor.ownerUid, {
      name: data.name,
      last4: token.slice(-4),
      revoked: false,
      created_at: new Date().toISOString(),
      created_by: actor.uid,
    });
    api.forgetDeveloperCaches(actor.ownerUid, hash);
    return { ok: true as const, token };
  });

export const revokeDeveloperKey = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => auth.extend({ hash: z.string().regex(/^[0-9a-f]{64}$/) }).parse(d))
  .handler(async ({ data }) => {
    const { resolveDeveloperActor } = await import("./developer-team.server");
    const actor = await resolveDeveloperActor(data.idToken);
    if (!["owner", "developer"].includes(actor.role)) return { ok: false as const, error: "Your company role does not allow key changes." };
    const { developerRecordIds } = await import("./developer-company");
    const { readDeveloperRow, writeDeveloperRow } = await import("./developer-store.server");
    const saved = await readDeveloperRow<Record<string, unknown>>(developerRecordIds.key(data.hash), actor.ownerUid);
    const api = await import("./developer-api");
    if (saved) {
      await writeDeveloperRow(developerRecordIds.key(data.hash), actor.ownerUid, { ...saved, revoked: true, revoked_at: new Date().toISOString(), revoked_by: actor.uid });
    } else {
      const doc = await api.fsGet(`api_keys/${data.hash}`);
      if (!doc || doc["user_id"] !== actor.ownerUid) return { ok: false as const, error: "Key not found" };
      await api.fsSet(`api_keys/${data.hash}`, { revoked: true, revoked_at: new Date().toISOString() });
    }
    api.forgetDeveloperCaches(actor.ownerUid, data.hash);
    return { ok: true as const };
  });

/** Drops the cached plan right after a payment so new keys work at once. */
export const refreshDeveloperPlan = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => auth.parse(d))
  .handler(async ({ data }) => {
    const { resolveDeveloperActor } = await import("./developer-team.server");
    const actor = await resolveDeveloperActor(data.idToken);
    const api = await import("./developer-api");
    api.forgetDeveloperCaches(actor.ownerUid);
    return { ok: true };
  });
