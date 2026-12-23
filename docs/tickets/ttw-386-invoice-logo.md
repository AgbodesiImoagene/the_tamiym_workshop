# TTW-386 — Show the Tamiym logo on the invoice / receipt PDF

**Epic:** Orders and invoicing
**Status:** In progress
**Risk:** Standard
**Blocked by:** None
**Blocks:** None

## Background

The PDF a customer downloads from "Download receipt" / "Download invoice" (TTW-108, `apps/api/src/invoices/invoice-pdf.ts`) carries text only: no logo. Reported by the product owner while testing TTW-385.

## Proposal

Draw the existing brand lockup (same artwork as `apps/web/public/assets/marketing/header-logo.png`, resized to 900 px wide) at the top right of page 1. The file lives in `apps/api/src/invoices/assets/` and is copied to `dist` by a new `assets` rule in `apps/api/nest-cli.json`, as is already done for the mail logo. Rejected: reusing the 21357 px mail logo (1.4 MB, would bloat every PDF).

## Invariants

- Same invoice, same bytes (the render stays deterministic).
- Amounts, VAT, numbering and refusal rules are untouched; layout of the seller, buyer and lines blocks does not move.

## Design review

Self-review (standard, display-only change): blast radius is one render function; no data, contract, migration or endpoint change; the only new risk is the asset missing from `dist`, covered by the nest-cli rule and checked with a build.

## Acceptance criteria

- [ ] The PDF contains the logo image on page 1.
- [ ] Rendering is still deterministic and one page for a short invoice.
- [ ] `pnpm --filter api build` copies the asset to `dist`.
- [ ] Required gates pass, evidence below.

## Verification evidence

- Test written after the change was drafted, then proven: with `invoice-pdf.ts` reverted, `pnpm --filter api test -- src/invoices/invoice-pdf.spec.ts` → `✕ draws the Tamiym logo on the invoice (TTW-386)`; with the change, `src/invoices` → 4 suites, 54 tests passed.
- `pnpm --filter api typecheck` clean; `eslint src/invoices` no output; `prettier --check` clean; `pnpm --filter api build` OK and `dist/invoices/assets/logo.png` present.
- Visual check: a sample PDF rendered from the built code shows the logo top right, level with the title, no overlap with the seller/buyer blocks.
- Not verified: download through the running dev API (it runs from another checkout; needs a restart to copy the asset).
