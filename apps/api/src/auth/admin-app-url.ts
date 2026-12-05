import type { ConfigService } from '@nestjs/config';

const LOCAL_ADMIN_APP_URL = 'http://localhost:3003';

function originOf(value: string | undefined): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * TTW-315: origin of the admin console, used to build the invitation link.
 *
 * Read from configuration only, never from the request's Host or Origin, so a forged header
 * cannot point the emailed link at another site. `ADMIN_APP_URL` wins; otherwise the first
 * `AUTH_ADMIN_ORIGINS` entry (required in production); otherwise the local admin app.
 */
export function resolveAdminAppUrl(config: ConfigService): string {
  const explicit = originOf(config.get<string>('ADMIN_APP_URL'));
  if (explicit) return explicit;
  const first = (config.get<string>('AUTH_ADMIN_ORIGINS') ?? '')
    .split(',')
    .map((entry) => originOf(entry))
    .find((entry): entry is string => entry !== null);
  return first ?? LOCAL_ADMIN_APP_URL;
}
