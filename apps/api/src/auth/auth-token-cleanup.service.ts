import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { ObservabilityService } from '../observability/observability.service';
import { runWithRequestContext } from '../request-context/request-context.store';

/**
 * Scheduled task: delete expired rows from auth_tokens and stale auth_sessions
 * to curtail DB growth. Runs daily at 2:00 AM.
 * See https://docs.nestjs.com/techniques/task-scheduling
 */
@Injectable()
export class AuthTokenCleanupService {
  private readonly logger = new Logger(AuthTokenCleanupService.name);

  constructor(
    private prisma: PrismaService,
    private readonly observability: ObservabilityService,
  ) {}

  @Cron('0 2 * * *')
  async handleExpiredTokensCleanup() {
    const now = new Date();
    const revokedRetentionCutoff = new Date(
      now.getTime() - 7 * 24 * 60 * 60 * 1000,
    );
    return runWithRequestContext(
      {
        requestId: `cron:auth-token-cleanup:${now.toISOString()}`,
        source: 'CRON',
      },
      () =>
        this.observability.startSpan(
          'cron.auth.cleanup_tokens',
          {},
          async () => {
            const result = await this.prisma.authToken.deleteMany({
              where: { expiresAt: { lt: now } },
            });
            if (result.count > 0) {
              this.logger.log(`Deleted ${result.count} expired auth token(s)`);
            }

            // TTW-351: a pending sign-in email change past its expiry is dead.
            const emailChanges =
              await this.prisma.emailChangeRequest.deleteMany({
                where: { expiresAt: { lt: now } },
              });
            if (emailChanges.count > 0) {
              this.logger.log(
                `Deleted ${emailChanges.count} expired email change request(s)`,
              );
            }

            // TTW-254: a pending sign-up goes only once its code has expired and its hourly
            // send window has ended, so deleting it can never reset the send cap.
            const pending = await this.prisma.pendingSignup.deleteMany({
              where: {
                expiresAt: { lt: now },
                windowStartedAt: {
                  lt: new Date(now.getTime() - 60 * 60 * 1000),
                },
              },
            });
            if (pending.count > 0) {
              this.logger.log(
                `Deleted ${pending.count} expired pending sign-up(s)`,
              );
            }

            // TTW-315: an invitation past its expiry is dead (accept and list already ignore it).
            const invitations = await this.prisma.adminInvitation.deleteMany({
              where: { expiresAt: { lt: now } },
            });
            if (invitations.count > 0) {
              this.logger.log(
                `Deleted ${invitations.count} expired admin invitation(s)`,
              );
            }

            const sessions = await this.prisma.authSession.deleteMany({
              where: {
                OR: [
                  { expiresAt: { lt: now } },
                  {
                    AND: [
                      { revokedAt: { not: null } },
                      { revokedAt: { lt: revokedRetentionCutoff } },
                    ],
                  },
                ],
              },
            });
            if (sessions.count > 0) {
              this.logger.log(
                `Deleted ${sessions.count} expired/revoked auth session(s)`,
              );
            }
          },
        ),
    );
  }
}
