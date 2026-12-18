# Tamiym Workshop Web

Public marketing-site app built with Next.js.

## Current state

This app is still mostly scaffold-level. The root page is the default starter page and should not be treated as production-ready marketing content.

## Run locally

From the repo root:

```bash
pnpm --filter web dev
```

Default local URL:

- `http://localhost:3000`

## Pictures

`next/image` accepts the files of this app and, as the only remote source, the pictures under
the public storage address (TTW-282). Set it in `apps/web/.env.local` to the API's
`S3_PUBLIC_URL`:

```bash
NEXT_PUBLIC_S3_PUBLIC_URL=http://localhost:9000/tamiym-assets
```

- The value is read when the app starts in development and when it is built for production:
  restart or rebuild after changing it.
- A requested picture must have that protocol, host, port and folder. Without the variable,
  every remote picture is refused.
- Redirects are not followed, because Next would not check their target against this rule. A
  storage that answers with a redirect shows no picture.
- For a storage on `localhost` or `127.0.0.1`, Next is allowed to fetch a local address.
