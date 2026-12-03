import type { DevSubscription } from "./developer-plans";
import type { JsonValue } from "./database-rules";

/** Company onboarding rules. The processing fee buys one seven-day trial only. */
export const DEVELOPER_PROCESSING_FEE_USD = 2.34;
export const DEVELOPER_TRIAL_DAYS = 7;
export const DEVELOPER_TRIAL_PLAN_ID = "api_trial" as const;

export type DeveloperCompany = {
  user_id: string;
  company_name: string;
  representative: string;
  country: string;
  contact: string;
  about: string;
  status: "pending_payment" | "active" | "suspended";
  processing_fee_usd: number;
  created_at: string;
  updated_at?: string;
  fee_paid_at?: string;
};

export type DeveloperOrder = Record<string, JsonValue> & {
  id: string;
  user_id: string;
  status: string;
  method: string;
  tier: typeof DEVELOPER_TRIAL_PLAN_ID;
  duration_days: number;
};

export const developerRecordIds = {
  company: (uid: string) => `developer-company:${uid}`,
  order: (txId: string) => `developer-order:${txId}`,
  key: (hash: string) => `developer-key:${hash}`,
  trial: (txId: string) => `developer-subscription:${txId}`,
  usage: (hash: string, month: string) => `developer-usage:${hash}:${month}`,
};

/** Storage rows that must never appear as a movie membership or paid API plan. */
export function isDeveloperInternalRecord(id: string) {
  return /^(developer-company|developer-order|developer-key|developer-usage|developer-member|developer-invite):/.test(id);
}

export function confirmedTrialSubscription(order: DeveloperOrder, now: number): DevSubscription & Record<string, unknown> {
  return {
    id: developerRecordIds.trial(order.id),
    user_id: order.user_id,
    transaction_id: order.id,
    plan_id: DEVELOPER_TRIAL_PLAN_ID,
    plan_name: "Developer trial",
    tier: DEVELOPER_TRIAL_PLAN_ID,
    billing: "trial",
    amount: order["amount"],
    currency: order["currency"],
    status: "active",
    starts_at: new Date(now).toISOString(),
    expires_at: new Date(now + DEVELOPER_TRIAL_DAYS * 86_400_000).toISOString(),
    source: String(order["method"]),
    created_at: new Date(now).toISOString(),
  };
}

export function expiredDeveloperMessage(origin: string) {
  return `Developer trial or plan expired. Please subscribe at ${origin}/developer`;
}
