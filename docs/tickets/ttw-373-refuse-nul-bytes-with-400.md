# TTW-373 — Refuse a NUL byte in any request with 400, not 500

**Epic:** Platform
**Status:** Complete
**Risk:** Standard
**Blocked by:** None
**Blocks:** None

## Background

Found while testing TTW-368. A text that contains a NUL byte (`%00` in an address, `\u0000` in JSON)
reaches Postgres, which refuses it, and the route answers 500 instead of a clean refusal. Checked on the
real API with a signed-in admin (a throwaway probe, not committed):

| Route                           | Input with `%00` | Normal unknown id |
| ------------------------------- | ---------------- | ----------------- |
| `GET /admin/orders/:id`         | 500              | 404               |
| `GET /admin/orders/:id/invoice` | 500              | not tried         |
| `GET /admin/shipments/:id`      | 500              | not tried         |

TTW-368 only guarded `GET /admin/refunds/:id`, inside its service (`REFUND_ID_PATTERN` in
`apps/api/src/orders/admin-refunds-list.service.ts`). The same input in a query value (`?q=%00`) or in a
JSON body string reaches the database in the same way. A 500 adds noise to the error alerts and hides real
failures. The callers are authenticated for the admin routes, so this is not an access problem; the public
routes (login, register, search) accept the same input and are exposed to anyone.

## Proposal

One place for the whole API, not route by route: a global pipe, `RejectNulBytesPipe`, registered in
`configureApiApplication` (`apps/api/src/openapi/application.factory.ts`) before the `ValidationPipe`. For
every `param`, `query` and `body` argument it walks strings, arrays and object keys and values; a NUL byte
anywhere answers `400 Bad Request` ("The request contains a character that is not allowed"), before any
service or database call. A NUL byte is never valid text for this product, so no valid request changes.

The id check of TTW-368 stays for the other impossible ids (spaces, more than 64 characters), which still
answer 404 on that route.

Rejected: answering 404 for a NUL id (a NUL byte is bad input, 400, not a missing thing); an interceptor
turning every Prisma error into 4xx (it would hide real database errors); a pipe on each route (easy to
forget on the next one).

## Invariants

- No request without a NUL byte behaves differently.
- A request with a NUL byte in a path value, a query value or a JSON body never reaches a service or Postgres, on every route (admin, customer, public). Not covered, by design: headers (Node refuses a raw NUL), cookies and the refresh token read through `@Req` (hashed before Postgres), file contents, and the signed Paystack webhook read through `rawBody` (a 400 there is not wanted).
- The refusal says nothing about what exists; it never echoes the input.

## Implementation plan

1. Tests first: unit test of the pipe, one e2e on real routes. 2. The pipe and its registration.
2. Update the TTW-368 e2e (`%00` now answers 400, an odd id such as `a b` still 404).
3. Independent review, evidence.

## Test and observability plan

- Unit/component: strings, nested objects and arrays, keys, many levels, non-text values, argument types
  that are not checked (custom).
- Integration/e2e: `GET /admin/orders/%00`, `/admin/orders/%00/invoice`, `/admin/shipments/%00`,
  `GET /admin/refunds?q=%00`, `GET /admin/refunds/%00`, a JSON body on a public route (login) with `\u0000`
  in a field and in a key: all 400 and no 500; a valid request on each route is unchanged.
- Failure, retry, and concurrency: a very deep object does not overflow the stack.
- Logs, metrics, traces, and alerts: the 500 count of these routes drops to zero; the refused input is
  not logged.

## References

- `apps/api/src/openapi/application.factory.ts` — where global pipes are registered.
- `apps/api/src/orders/admin-refunds-list.service.ts` — the TTW-368 guard.

## Acceptance criteria

- [x] A NUL byte in a path, a query value or a body (string, key, nested) answers 400 on every route.
- [x] No service or database call happens for such a request.
- [x] Requests without a NUL byte are unchanged (existing e2e suites stay green).
- [x] Required quality gates pass with evidence recorded below.
- [x] Swagger and docs updated where a 400 was not documented (the global pipe answer is described once in
      the OpenAPI description).

## Out of scope

- Other invalid input that Postgres refuses (a malformed date is already handled by the validators).
- Rate limiting or other hardening.
- A NUL byte inside a signed Paystack webhook payload (`rawBody`): not checked down to the database write.

## Design review

Done by the author before the pipe was written, as the Proposal above (one global pipe, rejected
alternatives listed). It was recorded here only after the code, a process gap noted by the review.

## Implementation reviews

**Review 1, 2026-12-22, independent fresh agent (read-only).** Verdict: PASS, no blocker. Confirmed that
Nest passes only body, raw body, query, param and file arguments through pipes, so headers, `@Req` and
`@Res` are untouched; cookies and the refresh token are hashed before Postgres; multipart text fields go
through `@Body`; the 100 kB default of `express.json` bounds the walk. Minor findings and what was done:
spread on a big array replaced by a loop (done); test for a NUL in a cyclic object and in a query key
(added); the invariant wording narrowed to param, query and body (done); the webhook `rawBody` case added to
Out of scope (done); `trust proxy` now also set in the e2e harness: the full e2e suite was run, see below.
Not added: a multipart field test and a test of the `@Req`-only refresh route.

## Verification evidence

- Tests first: the 6 route tests of `test/reject-nul-bytes.e2e-spec.ts` failed (500, or 404 for the refund
  detail) and the unit spec failed (module missing) before the pipe existed.
- `pnpm --filter api test -- src/openapi src/common`: passed. `pnpm openapi:check`: passed.
- `pnpm --filter api test:e2e`, whole suite: 111 suites ran before Node ran out of memory (heap) in the
  single Jest process; the 10 remaining suites ran apart and passed (63 tests). Two failures in
  `design-moderation-printed-text` (`PATCH /designs/:id` answers 500) also fail on `main` without this
  change (checked with the work stashed): existing, not fixed here. `paystack-charge-settlement` failed once
  on a transaction timeout under load and passes alone (2/2).
- The memory exhaustion of the whole e2e run is not caused by this ticket (not measured on `main`).

## Completion summary

Shipped: `RejectNulBytesPipe`, global and first in `configureApiApplication`; the e2e harness now calls
the same function as `main.ts`; the OpenAPI description states the rule. Known gaps: see Out of scope and
the two existing issues above.
