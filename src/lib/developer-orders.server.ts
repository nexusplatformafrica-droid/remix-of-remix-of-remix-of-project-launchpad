import { DEVELOPER_PROCESSING_FEE_USD, DEVELOPER_TRIAL_DAYS, DEVELOPER_TRIAL_PLAN_ID, confirmedTrialSubscription, developerRecordIds, type DeveloperCompany, type DeveloperOrder } from "./developer-company";
import { convertPrice, resolveCountry } from "./countries";
import { developerUser, readDeveloperRow, writeDeveloperRow } from "./developer-store.server";

const orderMethods = new Set(["mobile_money", "link", "card", "google_pay", "apple_pay", "paypal"]);

export async function saveDeveloperOrder(idToken: string, input: DeveloperOrder) {
  const who = await developerUser(idToken);
  const txId = String(input.id);
  const existing = await readDeveloperRow<DeveloperOrder>(developerRecordIds.order(txId), who.uid);
  if (existing) return { ...existing, database_developer_order: true };
  const company = await readDeveloperRow<DeveloperCompany>(developerRecordIds.company(who.uid), who.uid);
  if (!company) throw new Error("Complete the company registration first.");
  if (company.status === "suspended") throw new Error("This developer account is deactivated. Contact the site admin.");
  if (input.tier !== DEVELOPER_TRIAL_PLAN_ID || !orderMethods.has(input.method)) throw new Error("Choose a valid registration payment.");
  const { usdRates } = await import("./geo.server");
  const rates = await usdRates();
  const currency = String(input["currency"] ?? "USD").toUpperCase();
  if (currency !== "UGX" && !rates[currency]) throw new Error("Unsupported payment currency.");
  const country = resolveCountry(company.country, { currency }, rates);
  const base = Math.round(DEVELOPER_PROCESSING_FEE_USD * (rates["UGX"] ?? 3700));
  const order: DeveloperOrder = {
    ...input,
    id: txId,
    user_id: who.uid,
    plan_id: DEVELOPER_TRIAL_PLAN_ID,
    plan_name: "Developer registration · 7-day unlimited trial",
    tier: DEVELOPER_TRIAL_PLAN_ID,
    duration_days: DEVELOPER_TRIAL_DAYS,
    device_limit: 1,
    base_amount: base,
    amount: convertPrice(base, { ...country, currency }),
    currency,
    status: input.method === "link" ? "awaiting_scan" : "pending",
    reference: `DEV-${Date.now()}-${txId.slice(0, 8)}`,
    created_at: new Date().toISOString(),
  };
  await writeDeveloperRow(developerRecordIds.order(txId), who.uid, order, true);
  const saved = await readDeveloperRow<DeveloperOrder>(developerRecordIds.order(txId), who.uid);
  if (!saved) throw new Error("The registration payment could not be saved.");
  return { ...saved, database_developer_order: true };
}

export async function readDeveloperOrder(idToken: string, txId: string): Promise<(DeveloperOrder & { database_developer_order: true }) | null> {
  const who = await developerUser(idToken);
  const row = await readDeveloperRow<DeveloperOrder>(developerRecordIds.order(txId), who.uid);
  return row ? { ...row, database_developer_order: true } : null;
}

export async function attachDeveloperOrder(idToken: string, txId: string, patch: { internalReference?: string; method: string; msisdn?: string; provider?: string }) {
  const order = await readDeveloperOrder(idToken, txId);
  if (!order) throw new Error("Registration payment not found.");
  if (order.status === "completed") return order;
  if (!orderMethods.has(patch.method) || patch.method === "link") throw new Error("Invalid payment method.");
  const next = {
    ...order,
    method: patch.method,
    internal_reference: patch.internalReference ?? order["internal_reference"] ?? null,
    ...(patch.msisdn ? { msisdn: patch.msisdn } : {}),
    ...(patch.provider ? { provider: patch.provider } : {}),
    status: "pending",
    used_at: new Date().toISOString(),
  };
  await writeDeveloperRow(developerRecordIds.order(txId), order.user_id, next);
  return { ...next, database_developer_order: true };
}

function referenceMatches(payload: unknown, reference: string) {
  if (!payload || typeof payload !== "object") return true;
  const p = payload as Record<string, unknown>;
  const data = (p["data"] && typeof p["data"] === "object" ? p["data"] : {}) as Record<string, unknown>;
  const actual = p["customer_reference"] ?? p["clientReferenceId"] ?? data["customer_reference"] ?? data["clientReferenceId"];
  return actual == null || String(actual) === reference;
}

async function developerPaymentState(order: DeveloperOrder, idToken: string) {
  const method = String(order.method);
  const internal = String(order["internal_reference"] ?? "");
  if (!internal && method !== "card") return { status: "pending" as const, message: "Waiting for payment to start" };
  if (["card", "google_pay", "apple_pay"].includes(method)) {
    const { whopPaymentState } = await import("./whop.server");
    const state = await whopPaymentState(order.id, internal || undefined);
    return { status: state.state === "paid" ? "success" as const : state.state === "failed" ? "failed" as const : "pending" as const, message: state.message, payload: state };
  }
  if (method === "paypal") {
    const { payPalOrderState } = await import("./paypal.server");
    const state = await payPalOrderState(internal, order.id);
    return { status: state.state === "paid" ? "success" as const : state.state === "failed" ? "failed" as const : "pending" as const, message: state.message, payload: state };
  }
  if (method === "mobile_money") {
    if (/^[0-9a-f-]{36}$/i.test(internal)) {
      const { depositStatus } = await import("./pawapay.server");
      const state = await depositStatus(internal);
      return { ...state, payload: state };
    }
    const { DEFAULT_PAYMENT_BACKEND } = await import("./relworx");
    const { fsGet } = await import("./developer-api");
    const setting = await fsGet("app_settings/payment").catch(() => null);
    const value = setting?.["value"] as { backend_url?: string } | undefined;
    const backend = (value?.backend_url || DEFAULT_PAYMENT_BACKEND).replace(/\/+$/, "");
    const res = await fetch(`${backend}/api/request-status?internal_reference=${encodeURIComponent(internal)}`, {
      headers: { authorization: `Bearer ${idToken}`, accept: "application/json" }, signal: AbortSignal.timeout(20_000),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) return { status: "pending" as const, message: "Waiting for confirmation", payload };
    const { readStatus } = await import("./relworx");
    return { ...readStatus(payload), payload };
  }
  return { status: "pending" as const, message: "Waiting for payment" };
}

export async function syncDeveloperOrder(idToken: string, txId: string): Promise<{ status: "pending" | "completed" | "failed" | "expired"; message: string }> {
  const order = await readDeveloperOrder(idToken, txId);
  if (!order) return { status: "failed", message: "Payment not found" };
  if (order.status === "completed") return { status: "completed", message: "Payment confirmed — your seven-day trial is active." };
  if (order.status === "failed") return { status: "failed", message: String(order["note"] ?? "Payment failed") };
  if (order.status === "expired") return { status: "expired", message: "This payment expired" };
  const state = await developerPaymentState(order, idToken).catch(() => ({ status: "pending" as const, message: "Waiting for confirmation", payload: null }));
  if (state.status === "pending") return { status: "pending", message: state.message };
  if (state.status === "failed") {
    await writeDeveloperRow(developerRecordIds.order(txId), order.user_id, { ...order, status: "failed", note: state.message });
    return { status: "failed", message: state.message };
  }
  if (!referenceMatches(state.payload, String(order["reference"]))) {
    return { status: "pending", message: "Payment reference is still being verified" };
  }
  const now = Date.now();
  const subscription = confirmedTrialSubscription(order, now);
  await writeDeveloperRow(developerRecordIds.trial(txId), order.user_id, subscription, true);
  const saved = await readDeveloperRow(developerRecordIds.trial(txId), order.user_id);
  if (!saved) throw new Error("Payment was confirmed but trial activation is still completing.");
  const company = await readDeveloperRow<DeveloperCompany>(developerRecordIds.company(order.user_id), order.user_id);
  if (!company) throw new Error("Company registration not found.");
  await writeDeveloperRow(developerRecordIds.company(order.user_id), order.user_id, { ...company, status: "active", fee_paid_at: new Date(now).toISOString(), updated_at: new Date(now).toISOString() });
  await writeDeveloperRow(developerRecordIds.order(txId), order.user_id, { ...order, status: "completed", completed_at: new Date(now).toISOString(), note: state.message });
  const { forgetDeveloperCaches } = await import("./developer-api");
  forgetDeveloperCaches(order.user_id);
  return { status: "completed", message: "Payment confirmed — your seven-day unlimited trial is active." };
}
