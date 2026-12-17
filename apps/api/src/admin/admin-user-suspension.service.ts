import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AdminPermissionsService } from '../auth/admin-permissions.service';
import { CampaignsService } from '../fundraising/campaigns.service';
import { Prisma } from '../generated/prisma/client';
import {
  AuditAction,
  AuditSource,
  CampaignStatus,
  PayoutRunStatus,
  PayoutStatus,
  SuspensionItemKind,
  SuspensionOrderPolicy,
  TokenType,
  UserRole,
  UserStatus,
} from '../generated/prisma/enums';
import {
  OPEN_CAMPAIGN_STATUSES,
  UNFINISHED_PAYOUT_STATUSES,
  UNSENT_PAYOUT_STATUSES,
  countUnpaidOrders,
  findPaidUnshippedOrders,
  organiserDemotionBlockers,
} from '../suspensions/open-business';
import type {
  ReinstateUserDto,
  ReleaseFrozenDto,
  ReleaseResultDto,
  SuspendUserDto,
  SuspensionOrderDto,
  SuspensionOverviewDto,
  SuspensionPayoutDto,
} from './dto/admin-user-suspension.dto';

type Tx = Prisma.TransactionClient;
type Actor = { id: string; role: UserRole };
type Account = { id: string; role: UserRole; status: UserStatus };

const FINISHED_PAYOUT_STATUSES: PayoutStatus[] = [
  PayoutStatus.SUCCEEDED,
  PayoutStatus.FAILED,
  PayoutStatus.REVERSED,
  PayoutStatus.CANCELLED,
];

const PAYOUT_SELECT = {
  id: true,
  amount: true,
  status: true,
  campaign: { select: { title: true } },
} as const;

function toPayout(row: {
  id: string;
  amount: Prisma.Decimal;
  status: PayoutStatus;
  campaign: { title: string };
}): SuspensionPayoutDto {
  const state =
    row.status === PayoutStatus.PENDING_APPROVAL
      ? 'AWAITING_APPROVAL'
      : UNSENT_PAYOUT_STATUSES.includes(row.status) ||
          row.status === PayoutStatus.CANCELLED
        ? 'NOT_SENT'
        : 'SENT';
  return {
    id: row.id,
    campaignTitle: row.campaign.title,
    amount: row.amount.toFixed(2),
    status: row.status,
    state,
  };
}

function toOrder(
  userId: string,
  row: {
    id: string;
    userId: string;
    status: SuspensionOrderDto['status'];
    totalAmount: Prisma.Decimal;
  },
): SuspensionOrderDto {
  return {
    id: row.id,
    relation: row.userId === userId ? 'PURCHASE' : 'CAMPAIGN',
    status: row.status,
    totalAmount: row.totalAmount.toFixed(2),
  };
}

/**
 * TTW-111: suspend and reinstate customer and organiser accounts. Suspension stops what has not
 * left yet and records it; nothing is deleted, no ledger entry is written, and lifting restarts
 * nothing that the admin does not pick.
 */
@Injectable()
export class AdminUserSuspensionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly permissions: AdminPermissionsService,
    private readonly campaigns: CampaignsService,
  ) {}

  async overview(userId: string): Promise<SuspensionOverviewDto> {
    const db = this.prisma;
    const account = await db.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, status: true },
    });
    this.assertManageable(account);

    const [
      suspension,
      latest,
      campaigns,
      payouts,
      paidOrders,
      unpaidOrderCount,
      items,
      demotionBlockers,
    ] = await Promise.all([
      db.accountSuspension.findUnique({
        where: { openUserId: userId },
        select: {
          id: true,
          reason: true,
          orderPolicy: true,
          suspendedAt: true,
        },
      }),
      db.accountSuspension.findFirst({
        where: { userId },
        orderBy: [{ suspendedAt: 'desc' }, { id: 'desc' }],
        select: { id: true },
      }),
      db.campaign.findMany({
        where: { organizerId: userId, status: { in: OPEN_CAMPAIGN_STATUSES } },
        select: { id: true, title: true, status: true, endDate: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
      db.payout.findMany({
        where: {
          recipientUserId: userId,
          status: { in: UNFINISHED_PAYOUT_STATUSES },
        },
        select: PAYOUT_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
      findPaidUnshippedOrders(db, userId),
      countUnpaidOrders(db, userId),
      db.accountSuspensionItem.findMany({
        where: { suspension: { userId }, releasedAt: null },
        select: { kind: true, targetId: true, suspensionId: true },
      }),
      account.role === UserRole.ORGANIZER
        ? organiserDemotionBlockers(db, userId)
        : Promise.resolve([]),
    ]);

    const ids = (kind: SuspensionItemKind, suspensionId?: string) =>
      items
        .filter(
          (item) =>
            item.kind === kind &&
            (!suspensionId || item.suspensionId === suspensionId),
        )
        .map((item) => item.targetId);

    const frozenOrderIds = new Set(ids(SuspensionItemKind.ORDER));
    const now = Date.now();
    const [frozenCampaigns, frozenPayouts] = await Promise.all([
      db.campaign.findMany({
        where: {
          id: { in: ids(SuspensionItemKind.CAMPAIGN) },
          status: CampaignStatus.PAUSED,
        },
        select: { id: true, title: true, status: true, endDate: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
      db.payout.findMany({
        where: {
          id: {
            in: latest ? ids(SuspensionItemKind.PAYOUT, latest.id) : [],
          },
        },
        select: PAYOUT_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      }),
    ]);

    return {
      suspension,
      campaigns,
      payouts: payouts.map(toPayout),
      orders: paidOrders.map((row) => toOrder(userId, row)),
      unpaidOrderCount,
      frozen: {
        campaigns: frozenCampaigns.map((campaign) => ({
          ...campaign,
          resumable: !!campaign.endDate && campaign.endDate.getTime() > now,
        })),
        payouts: frozenPayouts.map(toPayout),
        orders: paidOrders
          .filter(
            (row) =>
              frozenOrderIds.has(row.id) ||
              suspension?.orderPolicy === SuspensionOrderPolicy.FREEZE,
          )
          .map((row) => toOrder(userId, row)),
      },
      demotionBlockers,
    };
  }

  async suspend(
    actor: Actor,
    userId: string,
    dto: SuspendUserDto,
  ): Promise<SuspensionOverviewDto> {
    await this.prisma.$transaction(async (tx) => {
      const account = await this.lockForUpdate(tx, userId);
      this.assertManageable(account);
      if (account.id === actor.id) {
        throw new BadRequestException('You cannot suspend your own account');
      }
      if (account.status !== UserStatus.ACTIVE) {
        throw new ConflictException('This account is already suspended');
      }

      await tx.user.update({
        where: { id: userId },
        data: { status: UserStatus.SUSPENDED },
      });
      const suspension = await tx.accountSuspension.create({
        data: {
          userId,
          openUserId: userId,
          reason: dto.reason,
          orderPolicy: dto.orderPolicy,
          suspendedByUserId: actor.id,
        },
        select: { id: true },
      });
      await this.revokeSessions(tx, userId);

      const paused = await tx.campaign.updateManyAndReturn({
        where: { organizerId: userId, status: CampaignStatus.ACTIVE },
        data: { status: CampaignStatus.PAUSED },
        select: { id: true },
      });
      const payouts = await this.stopUnsentPayouts(tx, userId);
      const orders =
        dto.orderPolicy === SuspensionOrderPolicy.FREEZE
          ? await findPaidUnshippedOrders(tx, userId)
          : [];

      await tx.accountSuspensionItem.createMany({
        data: [
          ...paused.map((campaign) => ({
            suspensionId: suspension.id,
            kind: SuspensionItemKind.CAMPAIGN,
            targetId: campaign.id,
            previousStatus: CampaignStatus.ACTIVE as string,
          })),
          ...payouts.map((payout) => ({
            suspensionId: suspension.id,
            kind: SuspensionItemKind.PAYOUT,
            targetId: payout.id,
            previousStatus: payout.status as string,
          })),
          ...orders.map((order) => ({
            suspensionId: suspension.id,
            kind: SuspensionItemKind.ORDER,
            targetId: order.id,
            previousStatus: order.status as string,
          })),
        ],
      });

      await this.audit.logStrict(
        {
          eventName: 'admin.user.suspended',
          action: AuditAction.DISABLE,
          entityType: 'User',
          entityId: userId,
          actorUserId: actor.id,
          actorRole: actor.role,
          targetType: 'User',
          targetId: userId,
          before: { status: UserStatus.ACTIVE },
          after: { status: UserStatus.SUSPENDED },
          metadata: {
            reason: dto.reason,
            orderPolicy: dto.orderPolicy,
            pausedCampaigns: paused.length,
            stoppedPayouts: payouts.length,
            frozenOrders: orders.length,
          },
          note: 'Account suspended',
          source: AuditSource.ADMIN_API,
        },
        tx,
      );
    });
    return this.overview(userId);
  }

  async reinstate(
    actor: Actor,
    userId: string,
    dto: ReinstateUserDto,
  ): Promise<ReleaseResultDto> {
    await this.assertMayRestartCampaigns(actor, dto.campaignIds);
    await this.prisma.$transaction(async (tx) => {
      const account = await this.lockForUpdate(tx, userId);
      this.assertManageable(account);
      if (account.status !== UserStatus.SUSPENDED) {
        throw new ConflictException('This account is not suspended');
      }
      const open = await tx.accountSuspension.findUnique({
        where: { openUserId: userId },
        select: { id: true, orderPolicy: true },
      });
      if (open) {
        // Orders paid during the suspension were frozen too: record them so that lifting does
        // not restart them by itself.
        if (open.orderPolicy === SuspensionOrderPolicy.FREEZE) {
          const orders = await findPaidUnshippedOrders(tx, userId);
          await tx.accountSuspensionItem.createMany({
            data: orders.map((order) => ({
              suspensionId: open.id,
              kind: SuspensionItemKind.ORDER,
              targetId: order.id,
              previousStatus: order.status as string,
            })),
            skipDuplicates: true,
          });
        }
        await tx.accountSuspension.update({
          where: { id: open.id },
          data: {
            openUserId: null,
            liftedAt: new Date(),
            liftedByUserId: actor.id,
            liftReason: dto.reason,
          },
        });
      }
      await tx.user.update({
        where: { id: userId },
        data: { status: UserStatus.ACTIVE },
      });
      // A sign-in racing the suspension may have left a session behind: never revive it.
      await this.revokeSessions(tx, userId);
      await this.audit.logStrict(
        {
          eventName: 'admin.user.reinstated',
          action: AuditAction.ENABLE,
          entityType: 'User',
          entityId: userId,
          actorUserId: actor.id,
          actorRole: actor.role,
          targetType: 'User',
          targetId: userId,
          before: { status: UserStatus.SUSPENDED },
          after: { status: UserStatus.ACTIVE },
          metadata: { reason: dto.reason },
          note: 'Account reinstated',
          source: AuditSource.ADMIN_API,
        },
        tx,
      );
    });
    return this.restart(actor, userId, dto);
  }

  /** Restart, later, what was left frozen when the suspension was lifted. */
  async release(
    actor: Actor,
    userId: string,
    dto: ReleaseFrozenDto,
  ): Promise<ReleaseResultDto> {
    await this.assertMayRestartCampaigns(actor, dto.campaignIds);
    const account = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, status: true },
    });
    this.assertManageable(account);
    if (account.status !== UserStatus.ACTIVE) {
      throw new ConflictException('Lift the suspension first');
    }
    return this.restart(actor, userId, dto);
  }

  private async restart(
    actor: Actor,
    userId: string,
    dto: ReleaseFrozenDto,
  ): Promise<ReleaseResultDto> {
    const resumed: string[] = [];
    const failed: ReleaseResultDto['failed'] = [];
    const orderIds = [...new Set(dto.orderIds ?? [])];
    const campaignIds = [...new Set(dto.campaignIds ?? [])];

    const frozen = await this.prisma.accountSuspensionItem.findMany({
      where: {
        suspension: { userId },
        releasedAt: null,
        targetId: { in: [...orderIds, ...campaignIds] },
      },
      select: { kind: true, targetId: true },
    });
    const isFrozen = (kind: SuspensionItemKind, id: string) =>
      frozen.some((item) => item.kind === kind && item.targetId === id);
    const notListed = 'Not frozen by a suspension of this account';

    const releasable: string[] = [];
    for (const id of orderIds) {
      if (!isFrozen(SuspensionItemKind.ORDER, id)) {
        failed.push({ id, message: notListed });
      } else if (await this.isFrozenByAnOpenSuspension(id)) {
        // Releasing it here would not free it: keep it listed.
        failed.push({
          id,
          message: 'Another account on this order is still suspended',
        });
      } else {
        releasable.push(id);
      }
    }
    if (releasable.length > 0) {
      await this.markReleased(
        actor,
        userId,
        SuspensionItemKind.ORDER,
        releasable,
      );
    }

    // One at a time: each restart runs the usual readiness checks and can be refused.
    for (const id of campaignIds) {
      if (!isFrozen(SuspensionItemKind.CAMPAIGN, id)) {
        failed.push({ id, message: notListed });
        continue;
      }
      try {
        await this.campaigns.resumeForAdmin(id, actor.id, actor.role);
      } catch (error) {
        if (!(error instanceof HttpException)) throw error;
        failed.push({ id, message: error.message });
        continue;
      }
      await this.markReleased(actor, userId, SuspensionItemKind.CAMPAIGN, [id]);
      resumed.push(id);
    }

    return { overview: await this.overview(userId), resumed, failed };
  }

  private async isFrozenByAnOpenSuspension(orderId: string): Promise<boolean> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { userId: true, campaign: { select: { organizerId: true } } },
    });
    if (!order) return false;
    const ids = [order.userId, order.campaign?.organizerId].filter(
      (id): id is string => Boolean(id),
    );
    const open = await this.prisma.accountSuspension.findFirst({
      where: { openUserId: { in: ids }, orderPolicy: 'FREEZE' },
      select: { id: true },
    });
    return open !== null;
  }

  private async markReleased(
    actor: Actor,
    userId: string,
    kind: SuspensionItemKind,
    targetIds: string[],
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const released = await tx.accountSuspensionItem.updateMany({
        where: {
          // An order is freed for good: the other account's record would hold it too.
          ...(kind === SuspensionItemKind.ORDER
            ? {}
            : { suspension: { userId } }),
          kind,
          targetId: { in: targetIds },
          releasedAt: null,
        },
        data: { releasedAt: new Date(), releasedByUserId: actor.id },
      });
      // A resumed campaign has already cleared its record, but the release is still journalled.
      if (released.count === 0 && kind === SuspensionItemKind.ORDER) return;
      await this.audit.logStrict(
        {
          eventName: 'admin.user.suspension_released',
          action: AuditAction.ENABLE,
          entityType: 'User',
          entityId: userId,
          actorUserId: actor.id,
          actorRole: actor.role,
          targetType: 'User',
          targetId: userId,
          metadata: { kind, targetIds },
          note: 'Frozen records released',
          source: AuditSource.ADMIN_API,
        },
        tx,
      );
    });
  }

  private async assertMayRestartCampaigns(
    actor: Actor,
    campaignIds?: string[],
  ): Promise<void> {
    if (!campaignIds?.length) return;
    const held = await this.permissions.forUser(actor.id);
    if (!held.has('campaigns.review')) {
      throw new ForbiddenException(
        'Restarting a campaign needs the campaigns.review permission',
      );
    }
  }

  private async revokeSessions(tx: Tx, userId: string): Promise<void> {
    await tx.authToken.deleteMany({
      where: { userId, tokenType: TokenType.REFRESH },
    });
    await tx.authSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  /** Customers and organisers only: an admin or deleted account does not exist here. */
  private assertManageable(
    account: Account | null,
  ): asserts account is Account {
    if (
      !account ||
      account.role === UserRole.ADMIN ||
      account.status === UserStatus.DELETED
    ) {
      throw new NotFoundException('User not found');
    }
  }

  private async lockForUpdate(tx: Tx, userId: string): Promise<Account | null> {
    const rows = await tx.$queryRaw<Account[]>`
      SELECT "id", "role", "status" FROM "users" WHERE "id" = ${userId} FOR UPDATE
    `;
    return rows[0] ?? null;
  }

  /**
   * Cancels run lines that never left (the money stays in the campaign balance for a later run)
   * and returns them with the manual adjustments that can no longer be approved.
   */
  private async stopUnsentPayouts(tx: Tx, userId: string) {
    const payouts = await tx.payout.findMany({
      where: {
        recipientUserId: userId,
        status: {
          in: [...UNSENT_PAYOUT_STATUSES, PayoutStatus.PENDING_APPROVAL],
        },
      },
      select: {
        id: true,
        status: true,
        isManualAdjustment: true,
        payoutRunId: true,
      },
    });
    const cancelled = payouts.filter((payout) => !payout.isManualAdjustment);
    if (cancelled.length > 0) {
      await tx.payout.updateMany({
        where: { id: { in: cancelled.map((payout) => payout.id) } },
        data: {
          status: PayoutStatus.CANCELLED,
          failureReason: 'Cancelled: the recipient account was suspended',
        },
      });
    }
    const runIds = [
      ...new Set(
        cancelled
          .map((payout) => payout.payoutRunId)
          .filter((id): id is string => Boolean(id)),
      ),
    ].sort();
    for (const runId of runIds) {
      await this.closeRunWithNothingLeft(tx, runId);
    }
    return payouts;
  }

  private async closeRunWithNothingLeft(tx: Tx, runId: string): Promise<void> {
    await tx.$queryRaw`
      SELECT "id" FROM "payout_runs" WHERE "id" = ${runId} FOR UPDATE
    `;
    const [run, open] = await Promise.all([
      tx.payoutRun.findUnique({
        where: { id: runId },
        select: { status: true },
      }),
      tx.payout.count({
        where: {
          payoutRunId: runId,
          status: { notIn: FINISHED_PAYOUT_STATUSES },
        },
      }),
    ]);
    if (!run || open > 0) return;
    if (
      run.status === PayoutRunStatus.COMPLETED ||
      run.status === PayoutRunStatus.CANCELLED
    ) {
      return;
    }
    await tx.payoutRun.update({
      where: { id: runId },
      data: {
        status:
          run.status === PayoutRunStatus.EXECUTING
            ? PayoutRunStatus.COMPLETED
            : PayoutRunStatus.CANCELLED,
      },
    });
  }
}
