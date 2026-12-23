# TTW-385 — Explain the order status and offer a payment receipt on the order confirmation page

**Epic:** Customer app — orders
**Status:** In progress
**Risk:** Low
**Blocked by:** None
**Blocks:** None

## Background

On `/orders/[id]/confirm` (`apps/app/app/orders/[id]/confirm/page.tsx`) the "Order status" tile shows only the raw code (for example `PAID`). The customer gets no plain-language explanation there, and cannot download a proof of payment from this page. The VAT invoice PDF already exists (TTW-108: `GET /orders/:id/invoice`, `downloadOrderInvoice()` in `apps/app/lib/checkout.ts`) but is only offered on `/dashboard/orders/[id]`.

## Proposal

- Add a pure helper `getOrderStatusExplanation(orderStatus)` in `apps/app/lib/order-status.ts` and show its sentence under the "Order status" tile.
- Add a "Download receipt" button on the confirmation page, shown only for a paid order, that downloads the existing invoice PDF. No new API document: the invoice is the payment proof.
- Share the download code and the invoiceable-status rule between the order detail page and the confirmation page (`apps/app/lib/invoice-download.ts`).

Rejected: a separate "receipt" document in the API (larger ticket, new contract) — can be a follow-up if the client wants a different document.

## Invariants

- The button never shows unless `paymentStatus === SUCCEEDED` and the order status is one the API will invoice (mirrors `INVOICEABLE_STATUSES`).
- The order detail page keeps its behaviour and labels ("Download invoice").
- UI copy is English.

## Implementation plan

1. Tests first: explanation helper, confirm page receipt button (hidden / shown / error).
2. Helper + shared download module.
3. Confirm page UI; detail page switched to the shared module.
4. Gates, browser run, ticket evidence.

## Test and observability plan

- Unit/component: `apps/app/__tests__/lib/order-status.test.ts`, `apps/app/__tests__/checkout/order-confirm-page.test.tsx`, existing `apps/app/__tests__/orders/order-invoice.test.tsx` must keep passing.
- Integration/e2e: none (no API change).

## Acceptance criteria

- [ ] The "Order status" tile shows a plain-language sentence for the customer.
- [ ] A paid order shows "Download receipt" which downloads the PDF; an unpaid order does not.
- [ ] A refused download shows the reason.
- [ ] Required quality gates pass with evidence recorded below.

## Out of scope

- A distinct receipt document in the API.

## Verification evidence

- Tests written first and seen failing (14 failed), then passing: `pnpm --filter app test -- order-confirm-page order-status-explanation order-invoice` → 3 suites, 27 tests passed (includes the unchanged TTW-108 `order-invoice` suite and the order-detail suite).
- `pnpm --filter app typecheck` → clean. `pnpm --filter app lint` → 0 errors (1 existing warning in `dashboard/fundraiser/page.tsx`, untouched).
- Follow-up in the same ticket: the receipt button is hidden (with the sentence "A receipt is not available for refunded orders.") when the order has a refund that did not fail, mirroring the API rule `assertOrderInvoiceable`; also applied to the order detail page. Tests: 3 failing then passing; `order-confirm-page order-invoice order-detail-page order-status-explanation` → 4 suites, 39 tests passed; typecheck clean; lint 0 errors.
- Not verified: the browser journey. The dev servers run from the main checkout (another branch), so this change is not visible there until it is merged.

## Completion summary

Done: explanation sentence under "Order status", "Download receipt" button reusing the TTW-108 invoice PDF, shared `apps/app/lib/invoice-download.ts` used by the detail and confirmation pages. Deviation: the receipt is the existing invoice PDF, no new API document. Remaining: browser run after local merge, commit when asked.
