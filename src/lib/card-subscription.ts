import { isCardOrderId } from './card-order-record';
import { isDeveloperInternalRecord } from './developer-company';
import type { CardOrder } from './card-orders.server';

export function membershipRecord(id: string, data: Record<string, unknown>, developer = false) {
  return !isCardOrderId(id) && !isDeveloperInternalRecord(id) && String(data['tier'] ?? data['plan_id'] ?? '').startsWith('api_') === developer;
}

export function confirmedCardSubscription(order: CardOrder, now: number) {
  const days = Number(order['duration_days']);
  if (!Number.isFinite(days) || days <= 0) throw new Error('Invalid membership duration.');
  const developer = String(order['tier']).startsWith('api_');
  return {
    id: `card-subscription:${String(order['id'])}`, user_id: order['user_id'], transaction_id: order['id'],
    plan_id: developer ? order['tier'] : order['plan_id'], plan_name: order['plan_name'], tier: order['tier'],
    device_limit: order['device_limit'], amount: order['amount'], currency: order['currency'], status: 'active',
    starts_at: new Date(now).toISOString(), started_at: new Date(now).toISOString(),
    expires_at: new Date(now + days * 86400000).toISOString(), source: 'whop', created_at: new Date(now).toISOString(),
    ...(developer ? { billing: days >= 365 ? 'yearly' : 'monthly' } : {}),
  };
}