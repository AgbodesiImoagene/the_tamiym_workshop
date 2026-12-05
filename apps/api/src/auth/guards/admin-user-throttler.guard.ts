import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * Nest Throttler keyed by the signed-in admin instead of the client IP (TTW-315).
 *
 * The stock guard counts per IP, so every admin behind one office address would share one budget,
 * and one admin could get a fresh budget by changing network. This guard runs after
 * `JwtAuthGuard`, so `req.user` is set; the IP is only the fallback.
 */
@Injectable()
export class AdminUserThrottlerGuard extends ThrottlerGuard {
  protected getTracker(req: Record<string, any>): Promise<string> {
    const id = (req.user as { id?: unknown } | undefined)?.id;
    return Promise.resolve(
      typeof id === 'string' && id.length > 0
        ? `admin:${id}`
        : String(req.ip ?? 'unknown'),
    );
  }
}
