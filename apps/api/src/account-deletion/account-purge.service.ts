import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma } from '../generated/prisma/client';
import { PrivacyRequestType, UserStatus } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { PrivacyService, ErasureHook } from '../privacy/privacy.service';
import { countOpenObligations } from '../privacy/open-obligations';
import { tombstoneEmailFor } from '../privacy/user-tombstone';
import { campaignMoneyOwed } from '../suspensions/open-business';
import { runWithRequestContext } from '../request-context/request-context.store';
import {
  ACCOUNT_PURGE_BATCH_SIZE,
  PURGE_BLOCKED,
} from './account-deletion.constants';
import { AccountFilesService } from './account-files.service';

export interface PurgeRunSummary {
  erased: number;
  blocked: number;
  filesPurged: number;
  failed: number;
}

/** The deletion was restored or handled by another run while this one waited for the lock. */
class NoLongerDue extends Error {}

/**
 * TTW-342: the end of the 90 days. First anonymises the account with the privacy erasure,
 * then removes the files; each half records its own completion, so a failure is retried.
 */
@Injectable()
export class AccountPurgeService {
  private readonly logger = new Logger(AccountPurgeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly privacy: PrivacyService,
    private readonly files: AccountFilesService,
  ) {}

  /** Daily, Africa/Lagos 03:30. Cron jobs only run on the scheduler role. */
  @Cron('30 3 * * *', { timeZone: 'Africa/Lagos' })
  async runDaily(): Promise<void> {
    const now = new Date();
    await runWithRequestContext(
      { requestId: `cron:account-purge:${now.toISOString()}`, source: 'CRON' },
      async () => {
        try {
          await this.runOnce(now);
        } catch {
          this.logger.error('Account purge run failed');
        }
      },
    );
  }

  /** One bounded pass. The oldest attempt goes first, so failures never starve the others. */
  async runOnce(
    now: Date = new Date(),
    options?: { batchSize?: number },
  ): Promise<PurgeRunSummary> {
    const take = options?.batchSize ?? ACCOUNT_PURGE_BATCH_SIZE;
    const orderBy: Prisma.AccountDeletionOrderByWithRelationInput[] = [
      { lastAttemptAt: { sort: 'asc', nulls: 'first' } },
      { purgeAfter: 'asc' },
    ];
    const summary = { erased: 0, blocked: 0, filesPurged: 0, failed: 0 };

    const due = await this.prisma.accountDeletion.findMany({
      where: {
        openUserId: { not: null },
        erasedAt: null,
        purgeAfter: { lte: now },
      },
      select: { id: true, userId: true },
      orderBy,
      take,
    });
    for (const deletion of due) {
      summary[await this.erase(deletion, now)] += 1;
    }

    const toClean = await this.prisma.accountDeletion.findMany({
      where: { erasedAt: { not: null }, filesPurgedAt: null },
      select: { id: true, userId: true, pendingAvatarKey: true },
      orderBy,
      take,
    });
    for (const deletion of toClean) {
      const failed = await this.files
        .purge(deletion.userId, deletion.pendingAvatarKey)
        .catch(() => 1);
      await this.prisma.accountDeletion.update({
        where: { id: deletion.id },
        data:
          failed === 0
            ? {
                filesPurgedAt: new Date(),
                pendingAvatarKey: null,
                lastAttemptAt: new Date(),
                lastErrorCode: null,
              }
            : {
                lastAttemptAt: new Date(),
                lastErrorCode: PURGE_BLOCKED.FILE_DELETE_FAILED,
              },
      });
      summary[failed === 0 ? 'filesPurged' : 'failed'] += 1;
    }

    if (due.length + toClean.length > 0) {
      this.logger.log(
        `Account purge: erased=${summary.erased} blocked=${summary.blocked} filesPurged=${summary.filesPurged} failed=${summary.failed}`,
      );
    }
    return summary;
  }

  private async erase(
    deletion: { id: string; userId: string },
    now: Date,
  ): Promise<'erased' | 'blocked' | 'failed'> {
    const { userId } = deletion;
    try {
      const account = await this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { email: true },
      });
      // Already anonymised (an erasure the owner had started): only the files remain.
      if (account.email === tombstoneEmailFor(userId)) {
        await this.prisma.accountDeletion.updateMany({
          where: { id: deletion.id, erasedAt: null },
          data: { erasedAt: new Date() },
        });
        return 'erased';
      }
      const blocked = await this.blockedBy(userId, now);
      if (blocked) {
        await this.record(deletion.id, blocked);
        return 'blocked';
      }
      await this.privacy.eraseDeletedAccount(
        userId,
        this.hook(deletion.id, userId, now),
      );
      return 'erased';
    } catch (error) {
      if (error instanceof NoLongerDue) return 'blocked';
      this.logger.error(`Erasure of deleted account ${userId} failed`);
      await this.record(deletion.id, PURGE_BLOCKED.ERASURE_FAILED);
      return 'failed';
    }
  }

  private hook(deletionId: string, userId: string, now: Date): ErasureHook {
    return {
      before: async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "users" WHERE "id" = ${userId} FOR UPDATE`;
        const still = await tx.accountDeletion.findFirst({
          where: {
            id: deletionId,
            openUserId: userId,
            erasedAt: null,
            purgeAfter: { lte: now },
            user: { status: UserStatus.DELETED },
          },
          select: { id: true },
        });
        if (!still) throw new NoLongerDue();
        if ((await campaignMoneyOwed(tx, userId)).gt(0)) {
          throw new Error('Campaign money is owed');
        }
      },
      after: async (tx, avatarKey) => {
        const deletion = await tx.accountDeletion.update({
          where: { id: deletionId },
          data: {
            erasedAt: new Date(),
            pendingAvatarKey: avatarKey,
            lastAttemptAt: new Date(),
            lastErrorCode: null,
          },
          select: { deletedByUserId: true },
        });
        await tx.accountSuspension.updateMany({
          where: { openUserId: userId },
          data: {
            openUserId: null,
            liftedAt: new Date(),
            liftedByUserId: deletion.deletedByUserId,
            liftReason: 'Account erased',
          },
        });
      },
    };
  }

  private async blockedBy(userId: string, now: Date): Promise<string | null> {
    const hold = await this.prisma.privacyRequest.findFirst({
      where: {
        userId,
        type: PrivacyRequestType.ERASURE,
        legalHoldUntil: { gt: now },
      },
      select: { id: true },
    });
    if (hold) return PURGE_BLOCKED.LEGAL_HOLD;
    const [open, owed] = await Promise.all([
      countOpenObligations(this.prisma, userId),
      campaignMoneyOwed(this.prisma, userId),
    ]);
    return open.openOrders + open.openCampaigns + open.openPayouts > 0 ||
      owed.gt(0)
      ? PURGE_BLOCKED.OPEN_BUSINESS
      : null;
  }

  private record(id: string, code: string) {
    return this.prisma.accountDeletion.updateMany({
      where: { id, erasedAt: null },
      data: { lastAttemptAt: new Date(), lastErrorCode: code },
    });
  }
}
