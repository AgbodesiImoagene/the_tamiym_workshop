# Runtime secrets — host file pattern (TTW-065)

Production runtime secrets are **not** stored in OpenTofu state, outputs,
plans, git, or container images. They are injected from a root-owned host file
into Compose services that declare only the variables they need.

## Canonical path

| Item           | Value                                               |
| -------------- | --------------------------------------------------- |
| Host file      | `/etc/tamiym/secrets.env`                           |
| Ownership      | `root:root`                                         |
| Mode           | `0600` (owner read/write only)                      |
| Directory      | `/etc/tamiym` → `root:root` `0750`                  |
| OpenTofu       | **Never** read, template, or output this file       |
| Example (repo) | `infra/runtime/secrets/.env.example` (PLACEHOLDERs) |

## Ceremony (owner)

1. Generate or retrieve values from the owner vault (offline / password manager).
2. On the Droplet as root:

   ```bash
   install -d -m 0750 -o root -g root /etc/tamiym
   install -m 0600 -o root -g root /dev/null /etc/tamiym/secrets.env
   # Edit with a trusted editor; paste PLACEHOLDER-replaced values only on the host.
   # cp from a root-only staging path is fine; never scp via shared user home leftovers.
   ```

3. Point Compose `env_file:` (or a root-readable drop-in) at
   `/etc/tamiym/secrets.env` for each service, **or** use a filtered file per
   role (`secrets.api.env`, …) derived from the master file without world-readable
   copies.
4. Confirm containers start and health checks pass; confirm CI logs / `tofu
output` do not contain secret values.
5. Record **key names** and **rotation timestamp** in the owner inventory (not
   values).

## Non-negotiables

- Do not put secret values in `*.tf`, `*.tfvars`, `outputs.tf`, plans, or state.
- Do not bake secrets into Docker images or gitignored-then-committed env files.
- Do not echo `secrets.env` into tickets, chat, or CI artefacts.
- Application containers must not receive DigitalOcean API tokens or state-backend
  Spaces admin keys — only app data-plane credentials listed in `.env.example`.
- Distinct Spaces keys for OpenTofu state vs application `S3_*` credentials.
- Buckets (TTW-099): `S3_BUCKET` is the public `<prefix>-derived` bucket (catalogue images).
  `S3_PRIVATE_BUCKET` is the private `<prefix>-originals` bucket (customer uploads, ACL
  private, created by `infra/modules/spaces*`). The API refuses to start in production
  when `S3_BUCKET` is set without a distinct `S3_PRIVATE_BUCKET`.
- Customer app image (TTW-281): build it with
  `--build-arg NEXT_PUBLIC_S3_PUBLIC_URL=<the value of S3_PUBLIC_URL>`. The allowed photo
  host is fixed at build time: `secrets.env` at runtime cannot add it, and without the
  argument the app refuses storage photos.
- Campaigns and fundraiser on hold (TTW-360): set `FUNDRAISING_ENABLED=false` in `secrets.env`
  for the API, worker and scheduler, **and** build the web, app and admin images with
  `--build-arg NEXT_PUBLIC_FUNDRAISING_ENABLED=false` (CI takes it from the repository variable
  `FUNDRAISING_ENABLED`). The front value is fixed at build time. Set both or neither: unset means
  the section is on.
- `PAYSTACK_SECRET_KEY` (TTW-248): the API, worker and scheduler refuse to start in
  production while it is missing or still a `PLACEHOLDER_*` value. Set the real key in
  `secrets.env` before deploying.
- `API_PUBLIC_URL` (TTW-100): the public base URL of the API including `/v1`, for example
  `https://api.example.com/v1`. A saved design may only load images from
  `<API_PUBLIC_URL>/design-assets/<id>/file`. Keep it equal to the `NEXT_PUBLIC_API_URL` the
  customer app is built with, or every design with an image is refused. The API refuses to
  start in production, or in any named environment such as staging, when it is missing or
  not an http(s) URL.

## Local / CI

Developers use `apps/api/.env.example` and local Compose. CI validate jobs use
**no** production secrets. Speculative `infra-plan` may hold a provider token in
a protected GitHub Environment; that token never lands on the Droplet app file.

## Related

- [Identity & secrets doc](../../../docs/infrastructure/ttw-065-identity-secrets.md)
- [Cloud-init sketch](../cloud-init/droplet.yaml)
- [Valkey Compose snippet](../valkey/compose.snippet.yml)
