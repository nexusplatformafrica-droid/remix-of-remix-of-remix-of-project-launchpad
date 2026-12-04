import { countryFromPhone } from './countries';

export function mobileMoneyProvider(phone: string, currency: string): 'pawapay' {
  const country = countryFromPhone(phone);
  const ugandaPhone = country?.code === 'UG';
  const ugandaCurrency = currency.toUpperCase() === 'UGX';
  if (ugandaPhone !== ugandaCurrency) throw new Error('The phone country must match the payment currency.');
  return 'pawapay';
}
export function validateUgandaAmount(amount: number) {
  if (!Number.isFinite(amount) || amount < 500 || amount > 5_000_000)
    throw new Error('Uganda mobile money amount must be UGX 500–5,000,000.');
}
