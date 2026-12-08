/**
 * TTW-329: preloaded into the API started by Playwright (see playwright.config.ts). It answers
 * the one Paystack call a browser journey makes, POST https://api.paystack.co/refund, as an
 * accepted, still pending refund. Every other request goes through unchanged.
 */
/* global Response */
const realFetch = globalThis.fetch;
let sequence = 0;

globalThis.fetch = async (input, init) => {
  const url = String(input?.url ?? input);
  if (url !== 'https://api.paystack.co/refund') return realFetch(input, init);
  const body = JSON.parse(init.body);
  sequence += 1;
  return new Response(
    JSON.stringify({
      status: true,
      data: {
        id: Date.now() * 100 + sequence,
        status: 'pending',
        amount: body.amount,
        currency: 'NGN',
        transaction: { reference: body.transaction },
      },
    }),
    { status: 200, headers: { 'content-type': 'application/json' } }
  );
};
