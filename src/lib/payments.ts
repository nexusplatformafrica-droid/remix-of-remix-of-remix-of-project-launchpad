import { startWhopCheckout, checkWhopPayment } from "./whop.functions";
import { startPayPalCheckout, checkPayPalPayment } from "./paypal.functions";
import { fdb, nowIso, uuid, type Row } from "./fdb";
import { countryByCurrency, countryFromPhone, isValidFor, normalizeFor } from "./countries";
import { CURRENCY_CODE, readStatus, relworx } from "./relworx";
import { mobileMoneyProvider } from "./payment-routing";
import { saveCardOrder, readCardOrder, completeCardOrder } from './card-orders.functions';
import { saveRegistrationOrder, readRegistrationOrder, attachRegistrationOrder, syncRegistrationOrder } from './developer-companies.functions';

async function cardBuyerToken() {
  const { getFbAuth } = await import('./firebase');
  const user = getFbAuth().currentUser;
  if (!user) throw new Error('Please sign in to pay for this plan.');
  return user.getIdToken();
}


export type PayPlan = {
  id: string;
  name: string;
  price: number;
  days: number;
  tier?: string;
  /** How many devices this plan allows to be signed in at once. */
  devices?: number;
};
export type PayMethod = "mobile_money" | "link" | "card" | "google_pay" | "apple_pay" | "paypal";

const LAST_TX = "last_payment_tx";

export function rememberTx(id: string) {
  try {
    localStorage.setItem(LAST_TX, id);
  } catch {
    /* ignore */
  }
}
const PENDING_CARD = "mmx_pending_card_tx";
const PENDING_CARD_MS = 6 * 60 * 60 * 1000;

/**
 * Card / Google Pay / Apple Pay transactions waiting for Whop's confirmation.
 * Kept in the browser so the site keeps checking after the payment window is
 * closed or the buyer was sent to Google/Apple and came back.
 */
export function pendingCardTxs(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(PENDING_CARD) ?? "[]") as { id: string; at: number }[];
    return list.filter((x) => Date.now() - x.at < PENDING_CARD_MS).map((x) => x.id);
  } catch {
    return [];
  }
}
export function rememberCardTx(id: string) {
  try {
    const list = (JSON.parse(localStorage.getItem(PENDING_CARD) ?? "[]") as { id: string; at: number }[])
      .filter((x) => x.id !== id && Date.now() - x.at < PENDING_CARD_MS);
    list.push({ id, at: Date.now() });
    localStorage.setItem(PENDING_CARD, JSON.stringify(list.slice(-5)));
  } catch {
    /* ignore */
  }
}
export function forgetCardTx(id: string) {
  try {
    const list = JSON.parse(localStorage.getItem(PENDING_CARD) ?? "[]") as { id: string; at: number }[];
    localStorage.setItem(PENDING_CARD, JSON.stringify(list.filter((x) => x.id !== id)));
  } catch {
    /* ignore */
  }
}

export function forgetTx() {
  try {
    localStorage.removeItem(LAST_TX);
  } catch {
    /* ignore */
  }
}
export function rememberedTx() {
  try {
    return localStorage.getItem(LAST_TX);
  } catch {
    return null;
  }
}

export async function getTx(id: string) {
  const { getFbAuth } = await import('./firebase');
  if (getFbAuth().currentUser) {
    const idToken = await cardBuyerToken();
    const registration = await readRegistrationOrder({ data: { txId: id, idToken } });
    if (registration) return registration;
    const order = await readCardOrder({ data: { txId: id, idToken } });
    if (order) return order;
  }
  const { data } = await fdb.from("luo_transactions").select("*").eq("id", id).maybeSingle();
  return data;
}

export async function createPaymentIntent(input: {
  userId: string;
  plan: PayPlan;
  method: PayMethod;
  /** Currency the buyer pays in (defaults to UGX). */
  currency?: string;
  /** Already-converted amount in that currency (defaults to the UGX price). */
  amount?: number;
}) {
  const id = uuid();
  const currency = (input.currency ?? CURRENCY_CODE).toUpperCase();
  const row: Row = {
    id,
    user_id: input.userId,
    plan_id: input.plan.id,
    plan_name: input.plan.name,
    tier: input.plan.tier ?? "vip",
    duration_days: input.plan.days,
    device_limit: Number(input.plan.devices ?? 1) || 1,
    amount: Number(input.amount ?? input.plan.price),
    base_amount: input.plan.price,
    currency,
    country: countryByCurrency(currency).code,
    kind: "payment",
    status: input.method === "link" ? "awaiting_scan" : "pending",
    method: input.method,
    reference: `LUO-${Date.now()}-${id.slice(0, 8)}`,
    internal_reference: null,
    msisdn: null,
    note: `Subscription — ${input.plan.name}`,
    link_expires_at: input.method === "link" ? new Date(Date.now() + 30 * 60 * 1000).toISOString() : null,
    used_at: null,
    completed_at: null,
    created_at: nowIso(),
  };
  if (input.plan.tier === 'api_trial') {
    const saved = await saveRegistrationOrder({ data: { idToken: await cardBuyerToken(), order: {
      id, user_id: input.userId, method: input.method, status: String(row.status), amount: Number(row.amount),
      base_amount: input.plan.price, currency, plan_id: input.plan.id, plan_name: input.plan.name,
      tier: 'api_trial', duration_days: 7, device_limit: 1, reference: String(row.reference), created_at: String(row.created_at),
    } } });
    rememberTx(id);
    return saved;
  }
  if (input.method === 'card') {
    const saved = await saveCardOrder({ data: { idToken: await cardBuyerToken(), order: {
      id, user_id: input.userId, method: 'card', status: 'pending', amount: Number(row.amount),
      base_amount: input.plan.price, currency, plan_id: input.plan.id, plan_name: input.plan.name,
      tier: input.plan.tier ?? 'vip', duration_days: input.plan.days,
      device_limit: Number(input.plan.devices ?? 1) || 1, reference: String(row.reference), created_at: String(row.created_at),
    } } });
    rememberTx(id);
    return saved;
  }
  const { error } = await fdb.from("luo_transactions").insert(row);
  if (error) throw error;
  rememberTx(id);
  return row;
}

export async function startMobileMoney(tx: Row, phone: string, provider?: string | null) {
  // The phone number decides the country when it carries a country code,
  // otherwise the currency chosen at checkout does.
  const country = countryFromPhone(phone) ?? countryByCurrency(String(tx.currency ?? CURRENCY_CODE));
  const msisdn = normalizeFor(phone, country);
  if (!isValidFor(msisdn, country))
    throw new Error(`Enter a valid ${country.name} mobile money number`);

  const res = await relworx.deposit({
    msisdn,
    amount: Number(tx.amount),
    currency: country.currency,
    reference: String(tx.reference),
    description: String(tx.note ?? "Subscription"),
    provider: provider ?? undefined,
  });
  const internal = res?.internal_reference ?? res?.data?.internal_reference;
  if (!internal) throw new Error(res?.message ?? "The payment service did not start the request.");
  const selectedProvider = mobileMoneyProvider(msisdn, country.currency);
  if (tx.database_developer_order) {
    return attachRegistrationOrder({ data: { idToken: await cardBuyerToken(), txId: String(tx.id), method: 'mobile_money', internalReference: String(internal), msisdn, provider: selectedProvider } });
  }
  await fdb
    .from("luo_transactions")
    .update({
      msisdn,
      phone: msisdn,
      currency: country.currency,
      country: country.code,
      provider: selectedProvider,
      internal_reference: internal,
      status: "pending",
      method: "mobile_money",
      used_at: nowIso(),
    })
    .eq("id", String(tx.id));
  return { ...tx, msisdn, provider: selectedProvider, internal_reference: internal, status: "pending" };
}


/** Developer API plans (tier `api_*`) live in their own collection so they never unlock VIP viewing. */
async function activateDeveloperPlan(tx: Row, source: string) {
  const { data: existing } = await fdb
    .from("api_subscriptions")
    .select("*")
    .eq("transaction_id", String(tx.id))
    .maybeSingle();
  if (existing) return;
  const { data: latest } = await fdb
    .from("api_subscriptions")
    .select("*")
    .eq("user_id", tx.user_id)
    .eq("plan_id", tx.tier)
    .order("created_at", { ascending: false })
    .maybeSingle();
  const live = latest && String(latest.status) === "active" && latest.expires_at && new Date(latest.expires_at).getTime() > Date.now();
  const base = live && latest ? new Date(latest.expires_at).getTime() : Date.now();
  const days = Number(tx.duration_days ?? 30);
  await fdb.from("api_subscriptions").insert({
    id: uuid(),
    user_id: tx.user_id,
    transaction_id: String(tx.id),
    plan_id: tx.tier,
    plan_name: tx.plan_name,
    billing: days >= 365 ? "yearly" : "monthly",
    amount: tx.amount,
    currency: tx.currency ?? CURRENCY_CODE,
    status: "active",
    starts_at: nowIso(),
    expires_at: new Date(base + days * 86_400_000).toISOString(),
    source,
    created_at: nowIso(),
  });
  await fdb.from("luo_activities").insert({
    id: uuid(),
    user_id: tx.user_id,
    action: "developer_plan_activated",
    detail: `${tx.plan_name} · ${days} days`,
    target: String(tx.plan_name ?? ""),
    created_at: nowIso(),
  });
}

async function activateSubscription(tx: Row, source = "pawapay") {
  if (String(tx.tier ?? "").startsWith("api_")) return activateDeveloperPlan(tx, source);
  // One transaction may only ever grant one subscription, no matter how many
  // pollers (this tab, the provider hook, the /pay page) confirm it at once.
  const { data: existing } = await fdb
    .from("luo_subscriptions")
    .select("*")
    .eq("transaction_id", String(tx.id))
    .maybeSingle();
  if (existing) return;

  const { data: latest } = await fdb
    .from("luo_subscriptions")
    .select("*")
    .eq("user_id", tx.user_id)
    .order("created_at", { ascending: false })
    .maybeSingle();

  const live =
    latest &&
    String(latest.status).toLowerCase() === "active" &&
    (!latest.expires_at || new Date(latest.expires_at).getTime() > Date.now());
  const base = live && latest ? new Date(latest.expires_at ?? Date.now()).getTime() : Date.now();
  const days = Number(tx.duration_days ?? 30);
  const expires = new Date(base + days * 24 * 60 * 60 * 1000).toISOString();

  await fdb.from("luo_subscriptions").insert({
    id: uuid(),
    user_id: tx.user_id,
    transaction_id: String(tx.id),
    plan_id: tx.plan_id,
    plan_name: tx.plan_name,
    tier: tx.tier ?? "vip",
    device_limit: Number(tx.device_limit ?? 1) || 1,
    amount: tx.amount,
    currency: tx.currency ?? CURRENCY_CODE,
    status: "active",
    starts_at: nowIso(),
    started_at: nowIso(),
    expires_at: expires,
    source,
    created_at: nowIso(),
  });

  await fdb.from("luo_activities").insert({
    id: uuid(),
    user_id: tx.user_id,
    action: "subscription_activated",
    detail: `${tx.plan_name} · ${days < 1 ? `${Math.round(days * 24)} hours` : `${days} days`}`,
    target: String(tx.plan_name ?? ""),
    created_at: nowIso(),
  });
}


export type SyncResult = { status: "pending" | "completed" | "failed" | "expired"; message: string };

/** In-flight syncs per transaction, so overlapping pollers share one result. */
const inFlight = new Map<string, Promise<SyncResult>>();

/** The heart of the flow: reads the live status and activates on success. */
export function syncTransaction(txId: string): Promise<SyncResult> {
  const running = inFlight.get(txId);
  if (running) return running;
  const job = runSync(txId).finally(() => inFlight.delete(txId));
  inFlight.set(txId, job);
  return job;
}

async function runSync(txId: string): Promise<SyncResult> {
  const tx = await getTx(txId);
  if (!tx) return { status: "failed", message: "Payment not found" };
  if (tx.database_developer_order) return syncRegistrationOrder({ data: { idToken: await cardBuyerToken(), txId } });

  const status = String(tx.status ?? "").toLowerCase();
  if (status === "completed") return { status: "completed", message: "Payment confirmed" };
  if (status === "failed") return { status: "failed", message: String(tx.note ?? "Payment failed") };
  if (status === "expired") return { status: "expired", message: "This payment link expired" };

  if (status === "awaiting_scan" && tx.link_expires_at && new Date(tx.link_expires_at).getTime() < Date.now()) {
    await fdb.from("luo_transactions").update({ status: "expired" }).eq("id", txId);
    return { status: "expired", message: "This payment link expired" };
  }

  if (!tx.internal_reference) return { status: "pending", message: "Waiting for payment to start" };

  try {
    const result = readStatus(await relworx.requestStatus(String(tx.internal_reference)));
    if (result.status === "success") {
      // Claim the transaction first, then re-read it: if another tab already
      // completed it, we skip activation instead of granting a second plan.
      await fdb
        .from("luo_transactions")
        .update({ status: "completed", completed_at: nowIso() })
        .eq("id", txId);
      await activateSubscription(tx, String(tx.provider ?? (/^[0-9a-f-]{36}$/i.test(String(tx.internal_reference)) ? "pawapay" : "relworx")));
      forgetTx();
      return { status: "completed", message: "Payment confirmed" };
    }
    if (result.status === "failed") {
      await fdb.from("luo_transactions").update({ status: "failed", note: result.message }).eq("id", txId);
      forgetTx();
      return { status: "failed", message: result.message };
    }
    return { status: "pending", message: result.message };
  } catch {
    return { status: "pending", message: "Waiting for confirmation" };
  }
}


/** Marks any past-due active subscription as expired. Returns how many changed. */
export async function expireStaleSubscriptions(userId: string) {
  const { data } = await fdb.from("luo_subscriptions").select("*").eq("user_id", userId);
  let changed = 0;
  for (const s of data) {
    if (
      String(s.status).toLowerCase() === "active" &&
      s.expires_at &&
      new Date(s.expires_at).getTime() < Date.now()
    ) {
      await fdb.from("luo_subscriptions").update({ status: "expired" }).eq("id", String(s.id));
      changed += 1;
    }
  }
  return changed;
}

export async function findUnfinishedTx(userId: string) {
  const { data } = await fdb
    .from("luo_transactions")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  const sixHours = Date.now() - 6 * 60 * 60 * 1000;
  return (
    data.find(
      (t) =>
        t.kind === "payment" &&
        ["pending", "awaiting_scan"].includes(String(t.status).toLowerCase()) &&
        new Date(t.created_at ?? 0).getTime() > sixHours,
    ) ?? null
  );
}

export async function expireTx(txId: string) {
  const tx = await getTx(txId);
  if (tx?.database_developer_order) { forgetTx(); return; }
  if (tx?.database_card_order) { forgetCardTx(txId); return; }
  await fdb.from("luo_transactions").update({ status: "expired" }).eq("id", txId);
}


/** Card / Apple Pay / Google Pay: creates a Whop one-click checkout link for this transaction. */
export async function startCardCheckout(tx: Row) {
  return (await startCardSession(tx)).url;
}

/** Same as startCardCheckout, but also returns the Whop session id for the embedded form. */
export async function startCardSession(tx: Row, email?: string) {
  const res = await startWhopCheckout({
    data: {
      txId: String(tx.id),
      reference: String(tx.reference ?? tx.id),
      planName: String(tx.plan_name ?? "Membership"),
      amount: Number(tx.amount),
      currency: String(tx.currency ?? CURRENCY_CODE).toUpperCase(),
      ...(email ? { email } : {}),
      origin: window.location.origin,
    },
  });
  if (!res || !res.ok) throw new Error(res?.message || "Card payment could not start.");
  rememberCardTx(String(tx.id));
  if (tx.database_developer_order) {
    await attachRegistrationOrder({ data: { idToken: await cardBuyerToken(), txId: String(tx.id), method: tx.method === 'google_pay' || tx.method === 'apple_pay' ? tx.method : 'card', internalReference: res.sessionId } });
  } else {
    await fdb
      .from("luo_transactions")
      .update({ internal_reference: res.sessionId, used_at: nowIso() })
      .eq("id", String(tx.id));
  }
  return { sessionId: res.sessionId, url: res.purchaseUrl ?? `https://whop.com/checkout/${res.sessionId}` };
}

/** Polled while the card form is open; activates membership once Whop confirms. */
export async function syncCardPayment(txId: string): Promise<SyncResult> {
  const tx = await getTx(txId);
  if (!tx) return { status: "pending", message: "Waiting for confirmation" };
  if (tx.database_developer_order) return syncRegistrationOrder({ data: { idToken: await cardBuyerToken(), txId } });
  const status = String(tx.status ?? "").toLowerCase();
  if (status === "completed") {
    forgetCardTx(txId);
    return { status: "completed", message: "Payment confirmed" };
  }
  const sessionId = tx.internal_reference ? String(tx.internal_reference) : undefined;
  const res = await checkWhopPayment({ data: { txId, ...(sessionId ? { sessionId } : {}) } }).catch(() => null);
  if (status === "failed" && !res?.paid) {
    forgetCardTx(txId);
    return { status: "failed", message: String(tx.note ?? "Payment failed") };
  }
  if (res?.failed && !res.paid) {
    if (!tx.database_card_order) await fdb.from("luo_transactions").update({ status: "failed", note: res.message }).eq("id", txId);
    forgetCardTx(txId);
    return { status: "failed", message: res.message };
  }
  if (!res || res.paid !== true || !res.paymentId) return { status: "pending", message: "Complete the payment in the Whop tab" };
  if (tx.database_card_order) {
    await completeCardOrder({ data: { txId, idToken: await cardBuyerToken() } });
    forgetTx();
    forgetCardTx(txId);
    return { status: 'completed', message: 'Payment confirmed' };
  }
  await fdb
    .from("luo_transactions")
    .update({ status: "completed", completed_at: nowIso(), note: `Card payment ${res.paymentId}` })
    .eq("id", txId);
  await activateSubscription(tx, "whop");
  forgetTx();
  forgetCardTx(txId);
  return { status: "completed", message: "Payment confirmed" };
}

/** PayPal: creates a live PayPal order for this transaction and returns its payment page. */
export async function startPayPal(tx: Row) {
  const res = await startPayPalCheckout({
    data: {
      txId: String(tx.id),
      reference: String(tx.reference ?? tx.id),
      planName: String(tx.plan_name ?? "Membership"),
      amount: Number(tx.amount),
      currency: String(tx.currency ?? CURRENCY_CODE).toUpperCase(),
      origin: window.location.origin,
    },
  });
  if (!res || !res.ok) throw new Error(res?.message || "PayPal could not start.");
  if (tx.database_developer_order) {
    await attachRegistrationOrder({ data: { idToken: await cardBuyerToken(), txId: String(tx.id), method: 'paypal', internalReference: res.orderId } });
  } else {
    await fdb
      .from("luo_transactions")
      .update({ internal_reference: res.orderId, method: "paypal", used_at: nowIso() })
      .eq("id", String(tx.id));
  }
  return { url: res.url, orderId: res.orderId, currency: res.currency };
}

/** Polled while PayPal is open; captures and activates once PayPal confirms. */
export async function syncPayPalPayment(txId: string): Promise<SyncResult> {
  const tx = await getTx(txId);
  if (!tx) return { status: "pending", message: "Waiting for confirmation" };
  if (tx.database_developer_order) return syncRegistrationOrder({ data: { idToken: await cardBuyerToken(), txId } });
  const status = String(tx.status ?? "").toLowerCase();
  if (status === "completed") return { status: "completed", message: "Payment confirmed" };
  if (status === "failed") return { status: "failed", message: String(tx.note ?? "Payment failed") };
  if (!tx.internal_reference) return { status: "pending", message: "Waiting for PayPal" };
  const res = await checkPayPalPayment({ data: { txId, orderId: String(tx.internal_reference) } }).catch(() => null);
  if (res?.failed) {
    await fdb.from("luo_transactions").update({ status: "failed", note: res.message }).eq("id", txId);
    return { status: "failed", message: res.message };
  }
  if (!res || res.paid !== true || !res.captureId) return { status: "pending", message: res?.message ?? "Complete the payment in the PayPal window" };
  await fdb
    .from("luo_transactions")
    .update({ status: "completed", completed_at: nowIso(), note: `PayPal payment ${res.captureId}` })
    .eq("id", txId);
  await activateSubscription(tx, "paypal");
  forgetTx();
  return { status: "completed", message: "Payment confirmed" };
}

/** Select custom card checkout without creating a hosted Whop session. */
export async function startCustomCard(tx: Row) {
  const { getFbAuth } = await import("./firebase");
  const user = getFbAuth().currentUser;
  if (!user || user.uid !== tx.user_id) throw new Error("Please sign in to the account that owns this payment.");
  if (tx.database_developer_order) {
    await attachRegistrationOrder({ data: { idToken: await cardBuyerToken(), txId: String(tx.id), method: 'card' } });
    rememberCardTx(String(tx.id));
    return String(tx.id);
  }
  if (tx.database_card_order) { rememberCardTx(String(tx.id)); return String(tx.id); }
  const { error } = await fdb.from("luo_transactions").update({ method: "card", used_at: nowIso() }).eq("id", String(tx.id));
  if (error) throw error;
  rememberCardTx(String(tx.id));
  return String(tx.id);
}
