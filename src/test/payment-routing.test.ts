import { afterEach, describe, expect, it, vi } from 'vitest';
import { mobileMoneyProvider, validateUgandaAmount } from '@/lib/payment-routing';
vi.mock('@/lib/firebase', () => ({ getFbAuth: () => ({ currentUser: null }) }));
vi.mock('@/lib/payment-keys.server', () => ({ paymentKey: () => 'test-token' }));
import { startDeposit } from '@/lib/pawapay.server';
afterEach(() => vi.unstubAllGlobals());
describe('country payment routing', () => {
  it('uses pawaPay for Uganda mobile money', () => expect(mobileMoneyProvider('+256701345672', 'UGX')).toBe('pawapay'));
  it.each([['+254701345672','KES'],['+250781345672','RWF'],['+243991345672','CDF'],['+260971345672','ZMW']])('keeps %s on pawaPay', (phone,currency) => expect(mobileMoneyProvider(phone,currency)).toBe('pawapay'));
  it.each([['+256701345672', 'AIRTEL_UGA'], ['+256771345672', 'MTN_MOMO_UGA']])('starts %s through pawaPay v2', async (phone, provider) => {
    const fetchMock = vi.fn(async (url: string) => new Response(JSON.stringify(
      url.includes('active-conf') ? { countries: [{ providers: [
        { provider: 'AIRTEL_UGA', displayName: 'Airtel Money' },
        { provider: 'MTN_MOMO_UGA', displayName: 'MTN MoMo' },
      ] }] } : { status: 'ACCEPTED' },
    ), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await startDeposit({ phone, currency:'UGX', amount:500, reference:'test-reference' });
    expect(result).toMatchObject({ status: 'pending', provider, internal_reference: expect.any(String) });
    expect(fetchMock).toHaveBeenCalledWith('https://api.pawapay.io/v2/deposits', expect.objectContaining({
      method: 'POST', body: expect.any(String),
    }));
    const call = fetchMock.mock.calls.find(([url]) => url.endsWith('/v2/deposits'));
    expect(call).toBeDefined();
    const init = (call as unknown as [string, RequestInit] | undefined)?.[1];
    expect(JSON.parse(String(init?.body))).toMatchObject({
      currency: 'UGX', amount: '500', payer: { accountDetails: { phoneNumber: phone.replace(/\D/g, ''), provider } },
    });
  });
  it('rejects phone/currency country mismatches', () => expect(() => mobileMoneyProvider('+254701345672','UGX')).toThrow());
  it('enforces Uganda UGX 500–5,000,000 limits', () => {
    expect(() => validateUgandaAmount(500)).not.toThrow(); expect(() => validateUgandaAmount(5000000)).not.toThrow();
    expect(() => validateUgandaAmount(499)).toThrow(); expect(() => validateUgandaAmount(5000001)).toThrow();
  });
});
