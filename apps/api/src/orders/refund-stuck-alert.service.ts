import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { ObservabilityService } from '../observability/observability.service';
import { runWithRequestContext } from '../request-context/request-context.store';
import { AdminNotifyService } from '../admin-notifications/admin-notify.service';
import { ADMIN_NOTIF_REFUND_STUCK } from '../admin-notifications/admin-notification-events';
import {
  refundStuckAfterMs,
  refundStuckAlertEmails,
  stuckRefundWhere,
} from './refund-stuck';

/** At most this many refunds are alerted per run; the next hourly run takes the rest. */
const ALERTS_PER_RUN = 100;
const HOUR_MS = 60 * 60 * 1000;

function isDuplicateRow(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

/**
 * TTW-370: tells the admins, once per refund, that a refund is stuck.
 *
 * Read-only on refunds: it selects them and inserts into `refund_stuck_alerts`, whose primary key decides
 * who alerts. The row is written first and the alert is sent only by the run whose insert succeeded, so two
 * runs or two scheduler processes alert once. If the alert cannot be sent the row is given back, so the
 * next run tries again. The text carries ids, status and age only. A refund that settles between the
 * selection and the insert is still alerted once (a window of milliseconds).
 */
@Injectable()
export class RefundStuckAlertService {
  private readonly logger = new Logger(RefundStuckAlertService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly adminNotify: AdminNotifyService,
    private readonly observability: ObservabilityService,
    private readonly config: ConfigService,
  ) {}

  /** Every hour. `SchedulerRoleBootstrap` removes cron jobs on api and worker processes. */
  @Cron('17 * * * *')
  async runHourly() {
    const now = new Date();
    return runWithRequestContext(
      {
        requestId: `cron:refund-stuck-alert:${now.toISOString()}`,
        source: 'CRON',
      },
      () =>
        this.observability.startSpan('cron.refunds.alert_stuck', {}, () =>
          this.alertStuckRefunds(now),
        ),
    );
  }

  async alertStuckRefunds(
    now = new Date(),
  ): Promise<{ alerted: number; skipped: number; failed: number }> {
    const afterMs = refundStuckAfterMs(
      this.config.get('REFUND_STUCK_AFTER_HOURS'),
    );
    // `emit` sends nothing, and says nothing, when no route listens to the event and no address is set.
    // Marking refunds as alerted then would lose them for good: wait until someone can be told.
    const emails = refundStuckAlertEmails(
      this.config.get('REFUND_STUCK_ALERT_EMAILS'),
    );
    const listening = await this.prisma.adminNotificationRoute.count({
      where: { eventKey: ADMIN_NOTIF_REFUND_STUCK, enabled: true },
    });
    if (listening === 0 && emails.length === 0) {
      this.logger.warn(
        'No enabled admin notification route and no REFUND_STUCK_ALERT_EMAILS for stuck refunds: nothing was alerted',
      );
      return { alerted: 0, skipped: 0, failed: 0 };
    }

    const stuck = await this.prisma.refund.findMany({
      where: {
        AND: [stuckRefundWhere(now, afterMs), { stuckAlert: { is: null } }],
      },
      select: { id: true, orderId: true, status: true, createdAt: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      take: ALERTS_PER_RUN,
    });

    const result = { alerted: 0, skipped: 0, failed: 0 };
    for (const refund of stuck) {
      try {
        await this.prisma.refundStuckAlert.create({
          data: { refundId: refund.id },
        });
      } catch (error) {
        if (isDuplicateRow(error)) {
          result.skipped += 1; // another run or process has it
        } else {
          result.failed += 1;
          this.logger.error(
            `Stuck refund ${refund.id}: could not record the alert (${errorName(error)})`,
          );
        }
        continue;
      }

      try {
        const context = {
          orderId: refund.orderId,
          refundId: refund.id,
          status: refund.status,
          hoursOpen: Math.floor(
            (now.getTime() - refund.createdAt.getTime()) / HOUR_MS,
          ),
        };
        await this.adminNotify.emit(ADMIN_NOTIF_REFUND_STUCK, context);
        await this.adminNotify.emitToEmails(
          ADMIN_NOTIF_REFUND_STUCK,
          context,
          emails,
        );
        result.alerted += 1;
        this.observability.recordRefundSettlement('stuck_alerted');
      } catch (error) {
        result.failed += 1;
        this.logger.error(
          `Stuck refund ${refund.id}: alert not sent (${errorName(error)}), will retry`,
        );
        // Give the row back so the next run alerts again.
        await this.prisma.refundStuckAlert
          .delete({ where: { refundId: refund.id } })
          .catch(() =>
            this.logger.error(
              `Stuck refund ${refund.id}: could not give back the alert row, it will not be retried`,
            ),
          );
      }
    }
    if (result.alerted + result.skipped + result.failed > 0) {
      this.logger.log(
        `Stuck refund alerts: ${result.alerted} sent, ${result.skipped} already taken, ${result.failed} failed`,
      );
    }
    return result;
  }
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'error';
}
