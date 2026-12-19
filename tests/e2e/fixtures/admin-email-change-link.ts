import { createRequire } from 'node:module';
import path from 'node:path';

/**
 * TTW-351: the confirmation link of an admin email change reaches its recipient only by email, and
 * e2e cannot read an inbox. Like `latestAdminInvitationLink`, this reads the queued mail job from
 * the same Redis the API uses. It works because Playwright starts the API with `NODE_ENV=test`, so
 * the mail worker does not run and the job keeps its data.
 *
 * The link's token is in the URL fragment (`#token=...`). Never log it.
 */
const apiRequire = createRequire(path.join(process.cwd(), 'apps/api/package.json'));

interface RedisLike {
  scan(cursor: string, ...args: Array<string | number>): Promise<[string, string[]]>;
  type(key: string): Promise<string>;
  hget(key: string, field: string): Promise<string | null>;
  disconnect(): void;
}

/**
 * The newest confirmation link queued for `email` (the NEW address). Throws when none arrives in
 * `timeoutMs`; pass a short timeout to assert that no link was sent.
 */
export async function latestEmailChangeLink(email: string, timeoutMs = 15_000): Promise<string> {
  const Redis = apiRequire('ioredis') as new (options: object) => RedisLike;
  const redis = new Redis({
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: Number(process.env.REDIS_PORT || 6379),
    password: process.env.REDIS_PASSWORD || undefined,
    db: Number(process.env.REDIS_DB || 0),
    maxRetriesPerRequest: 1,
  });
  try {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      let cursor = '0';
      let found: { url: string; at: number } | null = null;
      do {
        const [next, keys] = await redis.scan(cursor, 'MATCH', 'bull:mail:*', 'COUNT', 200);
        cursor = next;
        for (const key of keys) {
          if ((await redis.type(key)) !== 'hash') continue;
          const raw = await redis.hget(key, 'data');
          if (!raw) continue;
          try {
            const data = JSON.parse(raw) as {
              to?: string;
              confirmUrl?: string;
              expiresAt?: string;
            };
            if (data.to === email && data.confirmUrl) {
              const at = Date.parse(data.expiresAt ?? '') || 0;
              if (!found || at > found.at) found = { url: data.confirmUrl, at };
            }
          } catch {
            // Not a JSON job payload.
          }
        }
      } while (cursor !== '0');
      if (found) return found.url;
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error(`no email-change link queued for ${email}`);
  } finally {
    redis.disconnect();
  }
}
