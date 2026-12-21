import { isIPv6 } from 'node:net';
import { unknownPaystackChannels } from '../orders/paystack-channels';

/**
 * `ConfigModule.forRoot({ validate })` implementation for the API.
 *
 * Extracted from `app.module.ts` (TTW-020 review follow-up) so the
 * production Origin-allowlist validation can be unit-tested directly
 * instead of only indirectly through full Nest module bootstrap.
 */

export const requiredEnvVars = [
  'DATABASE_URL',
  'JWT_ACCESS_SECRET',
  'JWT_REFRESH_SECRET',
  'MFA_TOTP_ENCRYPTION_KEY',
] as const;

/**
 * Mail transport settings required in production (TTW-085). Without them
 * `buildMailTransportConfig` falls back to `localhost:1025` and a hard-coded
 * sender, so the API would boot while every email silently failed.
 */
export const requiredProductionMailEnvVars = [
  'MAIL_HOST',
  'MAIL_USER',
  'MAIL_PASSWORD',
  'MAIL_FROM',
] as const;

/** Required in production only — surface Origin allowlists (TTW-020). */
export const requiredProductionEnvVars = [
  'AUTH_ADMIN_ORIGINS',
  'AUTH_CUSTOMER_ORIGINS',
  'CLAMAV_HOST',
  'DESIGN_SHARE_PUBLIC_ORIGIN',
  // Public base URL of this API: the only origin a saved design may load images from (TTW-100).
  'API_PUBLIC_URL',
  'NOTIFICATION_UNSUBSCRIBE_SECRET',
  // Signs and authenticates every Paystack call and webhook; without it no order can be paid (TTW-248).
  'PAYSTACK_SECRET_KEY',
  // Keys the HMAC of the sign-up email codes (TTW-254). Outside production it falls back to a key
  // derived from the JWT secret.
  'SIGNUP_CODE_HMAC_KEY',
  ...requiredProductionMailEnvVars,
] as const;

/** API address the customer app uses by default, so local development needs no setup. */
export const LOCAL_API_PUBLIC_URL = 'http://localhost:3001/v1';

/**
 * True for a developer machine or a test run (`NODE_ENV` unset, `development` or `test`).
 * Any other value (production, staging, preview...) is a deployment and gets no local
 * fallback for `API_PUBLIC_URL`.
 */
export function isLocalEnvironment(): boolean {
  const env = process.env.NODE_ENV;
  return (
    env === undefined || env === '' || env === 'development' || env === 'test'
  );
}

/** Prefix used by `infra/runtime/secrets/.env.example` for unset secrets. */
const SECRETS_TEMPLATE_PLACEHOLDER_PREFIX = 'placeholder';

function assertHttpUrl(key: string, value: string): void {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('unsupported protocol');
    }
  } catch {
    throw new Error(
      `Environment variable ${key} must be a valid http(s) absolute URL`,
    );
  }
}

function envString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * True when `host` names the local machine: `localhost` or `*.localhost`,
 * the IPv4 loopback range `127.0.0.0/8`, the unspecified address `0.0.0.0`,
 * or IPv6 `::1` / `::` (including IPv4-mapped loopback). The host is first
 * canonicalised with the WHATWG URL parser, so spellings such as `127.1`,
 * `0`, `localhost.`, `[::1]` and `0:0:0:0:0:0:0:1` are caught too.
 */
export function isLocalMailHost(host: string): boolean {
  const trimmed = host.trim().replace(/\.$/, '');
  const unbracketed = trimmed.replace(/^\[(.*)\]$/, '$1');
  const literal = isIPv6(unbracketed) ? `[${unbracketed}]` : trimmed;
  let canonical: string;
  try {
    canonical = new URL(`http://${literal}`).hostname;
  } catch {
    canonical = trimmed.toLowerCase();
  }
  return (
    canonical === 'localhost' ||
    canonical.endsWith('.localhost') ||
    canonical.startsWith('127.') ||
    canonical === '0.0.0.0' ||
    canonical === '[::1]' ||
    canonical === '[::]' ||
    canonical.startsWith('[::ffff:7f') ||
    canonical === '[::ffff:0:0]'
  );
}

/** Template value shipped in `apps/api/.env.example` for `PAYSTACK_SECRET_KEY`. */
const PAYSTACK_EXAMPLE_PLACEHOLDER = 'your-paystack-secret-key';

export const forbiddenPlaceholders = new Set([
  'secret',
  'your-access-secret-key-change-in-production',
  'your-refresh-secret-key-change-in-production',
]);

/**
 * The MFA key committed in `.env.test.example`, CI workflows and specs
 * (TTW-180). Compared on decoded bytes so whitespace or padding variants of
 * the same key are caught too.
 */
const COMMITTED_TEST_MFA_KEY = Buffer.from(
  'zghUm6jv4icb3WT8MzKea1lMrsgir7rONaShtv10zdQ=',
  'base64',
);

/** True for the committed test key or any key made of one repeated byte. */
function isPublicMfaKey(decoded: Buffer): boolean {
  return (
    decoded.equals(COMMITTED_TEST_MFA_KEY) ||
    decoded.every((byte) => byte === decoded[0])
  );
}

/**
 * Parse a comma-separated list of Origin URLs into their normalized
 * `origin` form (scheme + host + port), dropping blank and unparsable
 * entries.
 */
export function parseOriginEntries(raw: string): string[] {
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      try {
        return new URL(entry).origin;
      } catch {
        return null;
      }
    })
    .filter((entry): entry is string => Boolean(entry));
}

/**
 * `ConfigModule.forRoot({ validate })` callback.
 *
 * Skipped entirely under `NODE_ENV=test` (unit/e2e suites supply their own
 * env). Under `NODE_ENV=production`, additionally requires
 * `AUTH_ADMIN_ORIGINS` / `AUTH_CUSTOMER_ORIGINS` to each contain at least one
 * valid origin URL, since a missing or unparsable allowlist would otherwise
 * silently fall back to the localhost defaults in `auth-surface.ts`.
 * Production also requires usable mail settings (TTW-085): `MAIL_HOST`,
 * `MAIL_USER`, `MAIL_PASSWORD` and `MAIL_FROM` set, none left as a secrets
 * template `PLACEHOLDER_*` value, and `MAIL_HOST` not the local machine.
 * Production also requires a real `PAYSTACK_SECRET_KEY` (TTW-248): set, and not
 * a `PLACEHOLDER_*` value, the `.env.example` value or another known placeholder.
 */
export function validateEnv(
  config: Record<string, unknown>,
): Record<string, unknown> {
  if (process.env.NODE_ENV === 'test') {
    return config;
  }
  for (const key of requiredEnvVars) {
    const value = config[key];
    if (
      value === undefined ||
      value === null ||
      (typeof value !== 'string' &&
        typeof value !== 'number' &&
        typeof value !== 'boolean') ||
      String(value).trim() === ''
    ) {
      throw new Error(`Missing required environment variable: ${key}`);
    }
    const normalized = `${value}`.trim().toLowerCase();
    if (forbiddenPlaceholders.has(normalized)) {
      throw new Error(
        `Environment variable ${key} must be set to a secure value, not a placeholder`,
      );
    }
  }

  const mfaKeyRaw = config.MFA_TOTP_ENCRYPTION_KEY;
  if (typeof mfaKeyRaw === 'string' && mfaKeyRaw.trim() !== '') {
    let decoded: Buffer;
    try {
      decoded = Buffer.from(mfaKeyRaw.trim(), 'base64');
    } catch {
      throw new Error(
        'Environment variable MFA_TOTP_ENCRYPTION_KEY must be valid base64',
      );
    }
    if (decoded.length !== 32) {
      throw new Error(
        'Environment variable MFA_TOTP_ENCRYPTION_KEY must decode to exactly 32 bytes',
      );
    }
    if (process.env.NODE_ENV === 'production' && isPublicMfaKey(decoded)) {
      // Never print the value: it is either a committed key or a filler.
      throw new Error(
        'Environment variable MFA_TOTP_ENCRYPTION_KEY is a publicly known or filler key and is refused in production; generate a fresh one with `openssl rand -base64 32`',
      );
    }
  }

  // TTW-259: a typo must not silently change which payment methods are offered.
  const unknownChannels = unknownPaystackChannels(
    envString(config.PAYSTACK_CHANNELS),
  );
  if (unknownChannels.length > 0) {
    throw new Error(
      `Environment variable PAYSTACK_CHANNELS has unknown channels: ${unknownChannels.join(', ')}`,
    );
  }

  // TTW-315: base URL of the admin console, used to build the invitation link. Optional: the
  // first AUTH_ADMIN_ORIGINS entry is the fallback. A value that is set must be usable.
  const adminAppUrl = envString(config.ADMIN_APP_URL);
  if (adminAppUrl !== '') {
    assertHttpUrl('ADMIN_APP_URL', adminAppUrl);
  }

  if (process.env.NODE_ENV !== 'production' && !isLocalEnvironment()) {
    // A named environment such as staging: no local fallback, so name the address (TTW-100).
    const apiPublicUrl = config.API_PUBLIC_URL;
    if (typeof apiPublicUrl !== 'string' || apiPublicUrl.trim() === '') {
      throw new Error('Missing required environment variable: API_PUBLIC_URL');
    }
    assertHttpUrl('API_PUBLIC_URL', apiPublicUrl);
  }

  if (process.env.NODE_ENV === 'production') {
    for (const key of requiredProductionEnvVars) {
      const value = config[key];
      if (typeof value !== 'string' || value.trim() === '') {
        throw new Error(
          `Missing required production environment variable: ${key}`,
        );
      }
      if (key === 'AUTH_ADMIN_ORIGINS' || key === 'AUTH_CUSTOMER_ORIGINS') {
        if (parseOriginEntries(value).length === 0) {
          throw new Error(
            `Environment variable ${key} must contain at least one valid origin URL`,
          );
        }
      }
      if (key === 'DESIGN_SHARE_PUBLIC_ORIGIN' || key === 'API_PUBLIC_URL') {
        assertHttpUrl(key, value);
      }
    }

    // Presence is checked by the loop above; never echo the value (TTW-248).
    const paystackKey = String(config.PAYSTACK_SECRET_KEY).trim().toLowerCase();
    if (
      paystackKey.startsWith(SECRETS_TEMPLATE_PLACEHOLDER_PREFIX) ||
      paystackKey === PAYSTACK_EXAMPLE_PLACEHOLDER ||
      forbiddenPlaceholders.has(paystackKey)
    ) {
      throw new Error(
        'Environment variable PAYSTACK_SECRET_KEY must be set to a real value, not a placeholder',
      );
    }

    // Never echo the value (TTW-248, TTW-254).
    if (String(config.SIGNUP_CODE_HMAC_KEY).trim().length < 32) {
      throw new Error(
        'Environment variable SIGNUP_CODE_HMAC_KEY must be at least 32 characters',
      );
    }

    for (const key of requiredProductionMailEnvVars) {
      // Presence is checked by the loop above; never echo the value, since
      // MAIL_PASSWORD must not reach a log.
      const value = String(config[key]).trim();
      if (value.toLowerCase().startsWith(SECRETS_TEMPLATE_PLACEHOLDER_PREFIX)) {
        throw new Error(
          `Environment variable ${key} must be set to a real value, not a placeholder`,
        );
      }
    }
    // Object storage (TTW-099): customer uploads need their own private bucket. Without it
    // every upload would fail at runtime, so refuse to start instead.
    const publicBucket = envString(config.S3_BUCKET);
    const privateBucket = envString(config.S3_PRIVATE_BUCKET);
    if (publicBucket || privateBucket) {
      if (!privateBucket) {
        throw new Error(
          'Missing required production environment variable: S3_PRIVATE_BUCKET',
        );
      }
      if (
        privateBucket
          .toLowerCase()
          .startsWith(SECRETS_TEMPLATE_PLACEHOLDER_PREFIX)
      ) {
        throw new Error(
          'Environment variable S3_PRIVATE_BUCKET must be set to a real value, not a placeholder',
        );
      }
      if (privateBucket === publicBucket) {
        throw new Error(
          'Environment variable S3_PRIVATE_BUCKET must be a different bucket from S3_BUCKET',
        );
      }
    }
    if (isLocalMailHost(String(config.MAIL_HOST))) {
      throw new Error(
        'Environment variable MAIL_HOST must name a real mail server in production, not the local machine',
      );
    }

    const virusScanner = String(
      typeof config.VIRUS_SCANNER === 'string' ? config.VIRUS_SCANNER : '',
    )
      .trim()
      .toLowerCase();
    if (virusScanner === 'deterministic' || virusScanner === 'unavailable') {
      throw new Error(
        `VIRUS_SCANNER=${virusScanner} is forbidden in production; use clamav`,
      );
    }

    const bankResolution = String(
      typeof config.PAYOUT_BANK_RESOLUTION_MODE === 'string'
        ? config.PAYOUT_BANK_RESOLUTION_MODE
        : '',
    )
      .trim()
      .toLowerCase();
    if (bankResolution && bankResolution !== 'live') {
      throw new Error(
        'PAYOUT_BANK_RESOLUTION_MODE must be live (or unset) in production; stub and other values are forbidden',
      );
    }
  }
  return config;
}
