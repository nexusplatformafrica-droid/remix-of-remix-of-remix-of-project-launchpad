import { DEVELOPER_PROCESSING_FEE_USD, developerRecordIds, type DeveloperCompany } from "./developer-company";
import { activeDevPlan, devPlan, type DevSubscription } from "./developer-plans";
import { developerUser, listDeveloperRows, listUserDeveloperSubscriptions, readDeveloperRow, requireDeveloperAdmin, writeDeveloperRow } from "./developer-store.server";

export type CompanyInput = Pick<DeveloperCompany, "company_name" | "representative" | "country" | "contact" | "about">;

export async function registerDeveloperCompany(idToken: string, input: CompanyInput) {
  const who = await developerUser(idToken);
  const now = new Date().toISOString();
  const existing = await readDeveloperRow<DeveloperCompany>(developerRecordIds.company(who.uid), who.uid);
  const company: DeveloperCompany = {
    ...input,
    user_id: who.uid,
    status: existing?.status ?? "pending_payment",
    processing_fee_usd: DEVELOPER_PROCESSING_FEE_USD,
    created_at: existing?.created_at ?? now,
    updated_at: now,
    ...(existing?.fee_paid_at ? { fee_paid_at: existing.fee_paid_at } : {}),
  };
  await writeDeveloperRow(developerRecordIds.company(who.uid), who.uid, company);
  return company;
}

export async function getDeveloperCompany(idToken: string) {
  const who = await developerUser(idToken);
  return readDeveloperRow<DeveloperCompany>(developerRecordIds.company(who.uid), who.uid);
}

export async function listAdminDevelopers(idToken: string) {
  await requireDeveloperAdmin(idToken);
  const companies = await listDeveloperRows("developer-company:");
  const result = await Promise.all(companies.map(async (row) => {
    const company = row.data as unknown as DeveloperCompany;
    const subscriptions = (await listUserDeveloperSubscriptions(row.user_id)).map((r) => r.data as unknown as DevSubscription);
    const active = activeDevPlan(subscriptions);
    const keys = (await listDeveloperRows("developer-key:", row.user_id)).filter((key) => key.data["revoked"] !== true).length;
    return {
      ...company,
      id: row.user_id,
      plan_id: active?.plan.id ?? null,
      plan_name: active?.plan.name ?? null,
      expires_at: active?.expiresAt ?? null,
      keys,
      requests_unlimited: active?.plan.monthlyRequests == null && !!active,
    };
  }));
  return result.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function manageDeveloperCompany(idToken: string, input: { userId: string; action: "activate" | "deactivate"; planId?: string; days?: number }) {
  const admin = await requireDeveloperAdmin(idToken);
  const company = await readDeveloperRow<DeveloperCompany>(developerRecordIds.company(input.userId), input.userId);
  if (!company) throw new Error("Developer company not found.");
  const now = new Date().toISOString();
  if (input.action === "deactivate") {
    await writeDeveloperRow(developerRecordIds.company(input.userId), input.userId, { ...company, status: "suspended", updated_at: now, deactivated_by: admin.uid });
    const subscriptions = await listUserDeveloperSubscriptions(input.userId);
    for (const row of subscriptions) {
      if (String(row.data["plan_id"] ?? "").startsWith("api_")) await writeDeveloperRow(row.id, input.userId, { ...row.data, status: "inactive", deactivated_at: now });
    }
    const keys = await listDeveloperRows("developer-key:", input.userId);
    const { forgetDeveloperCaches } = await import("./developer-api");
    for (const key of keys) {
      await writeDeveloperRow(key.id, input.userId, { ...key.data, revoked: true, revoked_at: now });
      forgetDeveloperCaches(input.userId, key.id.replace("developer-key:", ""));
    }
    forgetDeveloperCaches(input.userId);
    return { ok: true as const };
  }
  const plan = devPlan(input.planId);
  if (!plan) throw new Error("Choose a valid developer plan.");
  const days = input.days ?? (plan.id === "api_trial" ? 7 : 30);
  if (![7, 30, 365].includes(days)) throw new Error("Choose a 7-day, 30-day or 365-day activation.");
  const subscriptions = await listUserDeveloperSubscriptions(input.userId);
  const base = subscriptions.reduce((latest, row) => {
    const data = row.data;
    if (data["plan_id"] !== plan.id || data["status"] !== "active") return latest;
    const expiry = Date.parse(String(data["expires_at"] ?? ""));
    return Number.isFinite(expiry) ? Math.max(latest, expiry) : latest;
  }, Date.now());
  const id = `developer-subscription:admin:${crypto.randomUUID()}`;
  await writeDeveloperRow(id, input.userId, {
    id, user_id: input.userId, plan_id: plan.id, plan_name: plan.name, tier: plan.id,
    billing: days === 365 ? "yearly" : plan.id === "api_trial" ? "trial" : "monthly",
    status: "active", starts_at: now, expires_at: new Date(base + days * 86_400_000).toISOString(),
    source: "admin", granted_by: admin.uid, created_at: now,
  });
  await writeDeveloperRow(developerRecordIds.company(input.userId), input.userId, { ...company, status: "active", updated_at: now });
  const { forgetDeveloperCaches } = await import("./developer-api");
  forgetDeveloperCaches(input.userId);
  return { ok: true as const };
}
