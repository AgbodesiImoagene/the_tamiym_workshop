/** Charge channels Paystack accepts on initialize. */
export const PAYSTACK_CHANNELS = [
  'card',
  'bank',
  'apple_pay',
  'ussd',
  'qr',
  'mobile_money',
  'bank_transfer',
  'eft',
  'payattitude',
];

/** TTW-259: the client's choice for launch. Other channels can settle after the order expires. */
const DEFAULT_CHANNELS = ['card'];

function entries(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

export function unknownPaystackChannels(value: string | undefined): string[] {
  return entries(value).filter((entry) => !PAYSTACK_CHANNELS.includes(entry));
}

/** Channels to offer for `PAYSTACK_CHANNELS`; card when nothing usable is set. */
export function paystackChannels(value: string | undefined): string[] {
  const known = entries(value).filter((entry) =>
    PAYSTACK_CHANNELS.includes(entry),
  );
  return known.length > 0 ? known : DEFAULT_CHANNELS;
}
