import { cachedSetting } from "./app-settings";
import { getFbAuth } from "./firebase";
import { mobileMoneyProvider, validateUgandaAmount } from "./payment-routing";
import { pawaPayDeposit, pawaPayDepositStatus, pawaPayPayoutStatus } from "./pawapay.functions";
import { adminProviderPayout } from "./admin-money.functions";
import {
  COUNTRIES,
  DEFAULT_COUNTRY,
  countryByCurrency,
  countryFromPhone,
  formatAmount,
  isValidFor,
  normalizeFor,
} from "./countries";

export type PaymentSettings = { backend_url?: string };

export const DEFAULT_PAYMENT_BACKEND = "https://function-bun-production-3a2e5d3d.up.railway.app";

/** How often the payments backend is pinged so it never falls asleep. */
export const PAYMENT_KEEPALIVE_MS = 3000;

/** Older deployments that must never be used again. */
const RETIRED_BACKENDS = [
  "payment.bonto.run",
  "payment.nexusplatformafrica.workers.dev",
  "function-bun-production-e268",
  "function-bun-production-038e6",
  "function-bun-production-8264",
  "function-bun-production-9a7c",
  "function-bun-production-ab6c",
  "relworx-payments.totalum-project.com",
];

export function paymentBackend() {
  const saved = cachedSetting<PaymentSettings>("payment", {});
  const url = (saved.backend_url || "").trim().replace(/\/+$/, "");
  if (!url || RETIRED_BACKENDS.some((r) => url.includes(r))) return DEFAULT_PAYMENT_BACKEND;
  return url;
}

export const CURRENCY_CODE = "UGX";
export const CURRENCY_LABEL = "UG SHS";
export const formatMoney = (n: number, currency = CURRENCY_CODE) =>
  currency === "UGX"
    ? `${CURRENCY_LABEL} ${Number(n || 0).toLocaleString("en-UG", { maximumFractionDigits: 0 })}`
    : formatAmount(Number(n || 0), currency);

/** Normalises a number, auto-detecting the country when possible. */
export function normalizeMsisdn(input: string) {
  const digits = (input ?? "").replace(/[^0-9]/g, "");
  const detected = countryFromPhone(digits);
  return normalizeFor(input, detected ?? DEFAULT_COUNTRY);
}

export const isValidMsisdn = (v: string) => {
  const detected = countryFromPhone((v ?? "").replace(/[^0-9]/g, ""));
  if (detected) return isValidFor(v, detected);
  return isValidFor(v, DEFAULT_COUNTRY);
};


export type DepositInput = {
  msisdn: string;
  amount: number;
  currency?: string;
  reference: string;
  description?: string;
  /** Mobile network the customer confirmed. */
  provider?: string | undefined;
};

/* eslint-disable @typescript-eslint/no-explicit-any */
async function railway(method: "GET" | "POST", path: string, body?: unknown): Promise<any> {
  const user = getFbAuth().currentUser;
  if (!user) throw new Error("Please sign in before making a payment.");
  const token = await user.getIdToken();
  const res = await fetch(`${paymentBackend()}${path}`, {
    signal: AbortSignal.timeout(35_000),
    method,
    headers: { "content-type": "application/json", accept: "application/json", authorization: `Bearer ${token}` },
    body: body === undefined ? null : JSON.stringify(body),
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok || json?.success === false)
    throw new Error(String(json?.error ?? json?.message ?? `Payment server error ${res.status}`));
  return json;
}

/** Customer deposits use pawaPay; legacy payments and admin Relworx services remain supported. */
export const relworx = {
  api: railway,
  validate: (msisdn: string) => railway("POST", "/api/validate", { msisdn: normalizeMsisdn(msisdn) }),
  /** All customer mobile money, including Uganda, uses pawaPay. */
  deposit: async (input: DepositInput): Promise<any> => {
    const phone = normalizeMsisdn(input.msisdn);
    const currency = input.currency ?? CURRENCY_CODE;
    mobileMoneyProvider(phone, currency);
    if (currency.toUpperCase() === "UGX") validateUgandaAmount(input.amount);
    return pawaPayDeposit({
      data: {
        phone,
        amount: input.amount,
        currency,
        reference: input.reference,
        description: input.description ?? "MOVIEMAX subscription",
        ...(input.provider ? { provider: input.provider } : {}),
      },
    });
  },
  withdraw: async (input: DepositInput): Promise<any> => {
    const msisdn = normalizeMsisdn(input.msisdn);
    const currency = input.currency ?? CURRENCY_CODE;
    mobileMoneyProvider(msisdn, currency);
    if (countryFromPhone(msisdn)?.code === "UG") {
      validateUgandaAmount(input.amount);
      return railway("POST", "/api/withdraw", { ...input, msisdn, currency });
    }
    const user = getFbAuth().currentUser;
    if (!user) throw new Error("Please sign in again.");
    const result = await adminProviderPayout({ data: { provider: "pawapay", idToken: await user.getIdToken(), phone: msisdn, amount: input.amount, currency, ...(input.description ? { note: input.description } : {}) } });
    if (!result.ok) throw new Error(result.message);
    return { ...result, internal_reference: result.reference };
  },
  requestStatus: async (id: string, _kind: "deposits" | "payouts" = "deposits"): Promise<any> => {
    if (/^[0-9a-f-]{36}$/i.test(id)) {
      if (_kind === "payouts") {
        const user = getFbAuth().currentUser;
        if (!user) throw new Error("Please sign in again.");
        return pawaPayPayoutStatus({ data: { id, idToken: await user.getIdToken() } });
      }
      return pawaPayDepositStatus({ data: { id } });
    }
    return railway("GET", `/api/request-status?internal_reference=${encodeURIComponent(id)}`);
  },
};

const SUCCESS = /^(success|successful|completed|complete|paid)$/i;
const FAILED = /^(failed|failure|cancelled|canceled|declined|error|rejected|expired)$/i;

export function readStatus(payload: any): {
  status: "pending" | "success" | "failed";
  message: string;
} {
  const raw =
    payload?.status ??
    payload?.data?.status ??
    payload?.request?.status ??
    payload?.transaction?.status ??
    payload?.request_status;
  const message = String(
    payload?.message ?? payload?.data?.message ?? payload?.request?.message ?? "",
  );
  if (typeof raw === "string") {
    if (SUCCESS.test(raw)) return { status: "success", message: message || "Payment received" };
    if (FAILED.test(raw)) return { status: "failed", message: message || "Payment failed" };
  }
  if (raw == null && payload?.success === false)
    return { status: "failed", message: message || "Payment failed" };
  return { status: "pending", message: message || "Waiting for confirmation" };
}

export type RelworxTx = {
  id: string;
  reference: string;
  internal_reference: string | null;
  msisdn: string | null;
  amount: number;
  currency: string;
  status: string;
  kind: string;
  created_at: string;
};

const pickArray = (payload: any): any[] => {
  for (const v of [
    payload?.transactions,
    payload?.data?.transactions,
    payload?.data,
    payload?.results,
    payload,
  ])
    if (Array.isArray(v)) return v;
  return [];
};

/** Actual provider history, not the site's local ledger. */
export async function listRelworxTransactions(): Promise<RelworxTx[]> {
  const payload = await railway("GET", "/api/transactions");
  return pickArray(payload).map((r, i) => ({
    id: String(r.internal_reference ?? r.customer_reference ?? `relworx-${i}`),
    reference: String(r.customer_reference ?? "—"),
    internal_reference: r.internal_reference ? String(r.internal_reference) : null,
    msisdn: r.msisdn ? String(r.msisdn) : null,
    amount: Number(r.amount ?? 0), currency: String(r.currency ?? "UGX"),
    status: readStatus(r).status, kind: String(r.transaction_type ?? "collection"),
    created_at: String(r.created_at ?? ""),
  })).filter((r) => r.currency === "UGX");
}

export type WithdrawResult = {
  reference: string;
  internal_reference: string | null;
  status: "pending" | "success" | "failed";
  message: string;
  currency: string;
  msisdn: string;
};

/**
 * Sends money out of the Relworx wallet to a mobile money number and waits a
 * short while for the provider to confirm it, so the admin sees a real result
 * instead of a "request created" placeholder.
 */
export async function sendWithdrawal(input: {
  phone: string;
  amount: number;
  currency?: string;
  description?: string;
}): Promise<WithdrawResult> {
  const target =
    countryFromPhone(input.phone) ??
    (input.currency ? countryByCurrency(input.currency) : DEFAULT_COUNTRY);
  const msisdn = normalizeFor(input.phone, target);
  if (!isValidFor(msisdn, target))
    throw new Error(`Enter a valid ${target.name} mobile money number`);
  const amount = Math.round(Number(input.amount));
  if (!amount || amount <= 0) throw new Error("Enter a valid amount");
  if (amount < target.min)
    throw new Error(`${target.currency} minimum payout is ${target.min.toLocaleString()}`);
  if (amount > target.max)
    throw new Error(`${target.currency} maximum payout is ${target.max.toLocaleString()}`);

  const reference = `LUO-WD-${Date.now()}`;
  const res = await relworx.withdraw({
    msisdn,
    amount,
    currency: target.currency,
    reference,
    description: input.description || "MOVIE MAX payout",
  });

  const internal = res?.internal_reference ?? res?.data?.internal_reference ?? null;
  if (!internal) {
    const first = readStatus(res);
    if (first.status === "failed") throw new Error(first.message || "The payout was rejected");
    return {
      reference,
      internal_reference: null,
      status: first.status,
      message: first.message,
      currency: target.currency,
      msisdn,
    };
  }

  // Poll for up to ~30s; anything still pending stays pending in the ledger.
  let last = readStatus(res);
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 3000));
    try {
      last = readStatus(await relworx.requestStatus(String(internal), "payouts"));
    } catch {
      continue;
    }
    if (last.status !== "pending") break;
  }
  return {
    reference,
    internal_reference: String(internal),
    status: last.status,
    message:
      last.message ||
      (last.status === "success" ? "Payout sent" : "Payout is still being processed"),
    currency: target.currency,
    msisdn,
  };
}

export type CurrencyBalance = { currency: string; country: string; flag: string; balance: number | null };

/** Live Relworx wallet balance for a currency; null when unreachable. */
export async function walletBalance(currency = CURRENCY_CODE): Promise<number | null> {
  try {
    const r = await railway("GET", `/api/wallet/balance?currency=${encodeURIComponent(currency)}`);
    const n = Number(r?.balance ?? r?.data?.balance);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

/** Live balance for every supported country wallet. */
export async function allWalletBalances(): Promise<CurrencyBalance[]> {
  return Promise.all(
    COUNTRIES.filter((c) => c.code === "UG").map(async (c) => ({ currency: c.currency, country: c.name, flag: c.flag, balance: await walletBalance(c.currency) })),
  );
}
