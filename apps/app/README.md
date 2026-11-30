# Tamiym Workshop App

Customer-facing app built with Next.js.

## Current state

This app is still early-stage. The root page is the default starter page, with a few route files added for future auth and dashboard work.

## Run locally

From the repo root:

```bash
pnpm --filter app dev
```

Default local URL:

- `http://localhost:3002`

## Photos from the file storage (TTW-281)

`next/image` shows a product photo from the file storage only when the app knows its public
address. It is the value of the API's `S3_PUBLIC_URL`. With local MinIO, add to
`apps/app/.env.local`:

```bash
NEXT_PUBLIC_S3_PUBLIC_URL="http://localhost:9000/tamiym-assets"
```

- Restart `next dev` after a change. For a production build the value is fixed at build time
  (`docker build --build-arg NEXT_PUBLIC_S3_PUBLIC_URL=...`).
- Under that variable, only its protocol, host, port and folder are allowed, without a query
  string. `www.figma.com` and `placehold.co` stay allowed as before.
- Without the variable, storage photos are refused. In development the page then fails with
  the error that the hostname is not configured.
- Next refuses to fetch from private addresses. The app lifts this only when the storage host
  is `localhost` or `127.0.0.1`, and then follows no redirect for any remote photo. A storage
  on another private address (for example `192.168.x.x`) stays refused.
