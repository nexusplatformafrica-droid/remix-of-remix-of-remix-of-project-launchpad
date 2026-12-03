import { cardMinorAmount, requireCardOrder } from './whop-card.rules';
import { paymentKey } from './payment-keys.server';
import { whopCall, whopTitle } from './whop.server';

export async function loadCardOrder(idToken: string, txId: string) {
  const { verifyUploader } = await import('./r2-upload.server');
  const who = await verifyUploader(new Request('https://local/', { headers: { authorization: `Bearer ${idToken}` } }));
  if (!who) throw new Error('Please sign in again.');
  const { readStoredCardOrder } = await import('./card-orders.server');
  const saved = await readStoredCardOrder(who.uid, txId);
  const { readDeveloperOrder } = await import('./developer-orders.server');
  const registration = saved ? null : await readDeveloperOrder(idToken, txId).catch(() => null);
  const { fsGet } = await import('./developer-api');
  const order = requireCardOrder(saved ?? registration ?? await fsGet(`luo_transactions/${txId}`), who.uid);
  const accountId = paymentKey('WHOP_COMPANY_ID');
  if (!accountId) throw new Error('Whop business account is not configured.');
  return { order, accountId };
}
export async function prepareCard(idToken: string, txId: string) {
  const { order, accountId } = await loadCardOrder(idToken, txId);
  const currency = String(order['currency']).toLowerCase();
  return { accountId, currency, amount: Number(order['amount']), minorAmount: cardMinorAmount(Number(order['amount']), currency), planName: String(order['plan_name'] ?? 'Membership') };
}
export async function confirmCard(input: { idToken: string; txId: string; confirmationToken: string; origin: string }) {
  const { order, accountId } = await loadCardOrder(input.idToken, input.txId);
  const currency = String(order['currency']).toLowerCase();
  const payment = await whopCall<{ id: string; status: string; client_secret?: string | null }>('/payments', {
    method: 'POST',
    headers: { 'Idempotency-Key': `mmx-custom-card-${input.txId}`, 'Api-Version-Date': '2026-12-01' },
    body: JSON.stringify({
      account_id: accountId, confirmation_token: input.confirmationToken,
      variant: { currency, initial_price: Number(order['amount']), billing_type: 'one_time', title: whopTitle(String(order['plan_name'] ?? 'Membership')) },
      return_url: `${new URL(input.origin).origin}/pay/${input.txId}?whop=return`,
      metadata: { tx_id: input.txId, reference: String(order['reference'] ?? input.txId) },
    }),
  });
  if (!payment.id) throw new Error('Whop did not create the payment. Check payment status before retrying.');
  return { id: payment.id, status: payment.status, clientSecret: payment.client_secret ?? null };
}
