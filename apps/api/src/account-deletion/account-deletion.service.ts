import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import {
  AuditAction,
  AuditSource,
  PrivacyRequestStatus,
  PrivacyRequestType,
  UserRole,
  UserStatus,
} from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { countOpenObligations } from '../privacy/open-obligations';
import { tombstoneEmailFor } from '../privacy/user-tombstone';
import {
  campaignMoneyOwed,
  countHeldOrders,
  countUnpaidCampaignOrders,
} from '../suspensions/open-business';
import { ACCOUNT_RESTORE_DAYS } from './account-deletion.constants';

type Tx = Prisma.TransactionClient;

interface Actor {
  id: string;
  role: UserRole;
}

interface LockedAccount {
  id: string;
  email: string;
  role: UserRole;
  status: UserStatus;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * TTW-342: an admin deletes a customer or organiser account. Nothing is erased here: the
 * account is closed and can be restored until `purgeAfter`.
 */
@Injectable()
export class AccountDeletionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async remove(actor: Actor, userId: string, reason: string) {
    if (userId === actor.id) {
      throw new BadRequestException('You cannot delete your own account');
    }
    return this.prisma.$transaction(async (tx) => {
      const account = await this.lockForUpdate(tx, userId);
      if (!account || account.role === UserRole.ADMIN) {
        throw new NotFoundException('User not found');
      }
      if (account.status === UserStatus.DELETED) {
        const open = await tx.accountDeletion.findUnique({
          where: { openUserId: userId },
          select: { id: true },
        });
        if (!open) throw new NotFoundException('User not found');
        throw new ConflictException({
          message: 'This account is already deleted',
          code: 'ACCOUNT_ALREADY_DELETED',
        });
      }
      await this.assertNothingOpen(tx, userId);

      const now = new Date();
      const purgeAfter = new Date(
        now.getTime() + ACCOUNT_RESTORE_DAYS * DAY_MS,
      );
      await tx.accountDeletion.create({
        data: {
          userId,
          openUserId: userId,
          reason,
          previousStatus: account.status,
          deletedByUserId: actor.id,
          deletedAt: now,
          purgeAfter,
        },
      });
      await tx.user.update({
        where: { id: userId },
        data: { status: UserStatus.DELETED },
      });
      await this.revokeAccess(tx, userId);
      await this.audit.logStrict(
        {
          eventName: 'admin.user.deleted',
          action: AuditAction.DELETE,
          entityType: 'User',
          entityId: userId,
          actorUserId: actor.id,
          actorRole: actor.role,
          targetType: 'User',
          targetId: userId,
          before: { status: account.status },
          after: { status: UserStatus.DELETED },
          // Ids only: never the name or the e-mail address.
          metadata: { reason, purgeAfter: purgeAfter.toISOString() },
          note: 'Account deleted, restorable until the purge date',
          source: AuditSource.ADMIN_API,
        },
        tx,
      );
      return { deleted: true as const, purgeAfter };
    });
  }

  async restore(actor: Actor, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const account = await this.lockForUpdate(tx, userId);
      const deletion = await tx.accountDeletion.findUnique({
        where: { openUserId: userId },
      });
      if (!account || !deletion) {
        throw new NotFoundException('No deleted account to restore');
      }
      if (deletion.erasedAt || account.email === tombstoneEmailFor(userId)) {
        throw new ConflictException({
          message: 'This account has been erased and cannot be restored',
          code: 'ACCOUNT_ERASED',
        });
      }
      if (deletion.purgeAfter.getTime() <= Date.now()) {
        throw new ConflictException({
          message: `The ${ACCOUNT_RESTORE_DAYS} days to restore this account are over`,
          code: 'ACCOUNT_DELETION_EXPIRED',
        });
      }
      await tx.user.update({
        where: { id: userId },
        data: { status: deletion.previousStatus },
      });
      // A sign-in that raced the deletion must not come back to life.
      await this.revokeAccess(tx, userId);
      await tx.accountDeletion.update({
        where: { id: deletion.id },
        data: {
          openUserId: null,
          restoredByUserId: actor.id,
          restoredAt: new Date(),
          lastErrorCode: null,
        },
      });
      await this.audit.logStrict(
        {
          eventName: 'admin.user.deletion_cancelled',
          action: AuditAction.ENABLE,
          entityType: 'User',
          entityId: userId,
          actorUserId: actor.id,
          actorRole: actor.role,
          targetType: 'User',
          targetId: userId,
          before: { status: UserStatus.DELETED },
          after: { status: deletion.previousStatus },
          note: 'Deleted account restored',
          source: AuditSource.ADMIN_API,
        },
        tx,
      );
      return { restored: true as const, status: deletion.previousStatus };
    });
  }

  /** Accounts an admin deleted that are not erased yet, the closest to erasure first. */
  async listDeleted(query: { q?: string; page?: number; limit?: number }) {
    const limit = query.limit ?? 10;
    const page = query.page ?? 1;
    const q = query.q?.trim();
    const where: Prisma.AccountDeletionWhereInput = {
      openUserId: { not: null },
      erasedAt: null,
      ...(q
        ? {
            user: {
              OR: [
                { email: { contains: q, mode: 'insensitive' } },
                { firstName: { contains: q, mode: 'insensitive' } },
                { lastName: { contains: q, mode: 'insensitive' } },
              ],
            },
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.accountDeletion.findMany({
        where,
        select: {
          previousStatus: true,
          deletedAt: true,
          purgeAfter: true,
          lastErrorCode: true,
          user: {
            select: {
              id: true,
              email: true,
              firstName: true,
              lastName: true,
              role: true,
            },
          },
        },
        orderBy: [{ purgeAfter: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.accountDeletion.count({ where }),
    ]);
    const now = Date.now();
    return {
      items: rows.map(({ user, lastErrorCode, ...row }) => ({
        ...user,
        ...row,
        restorable: row.purgeAfter.getTime() > now,
        blockedReason: lastErrorCode,
      })),
      total,
      page,
      limit,
      totalPages: Math.max(Math.ceil(total / limit), 1),
    };
  }

  private async assertNothingOpen(tx: Tx, userId: string) {
    const erasure = await tx.privacyRequest.findFirst({
      where: {
        userId,
        type: PrivacyRequestType.ERASURE,
        status: {
          in: [
            PrivacyRequestStatus.PENDING,
            PrivacyRequestStatus.IN_PROGRESS,
            PrivacyRequestStatus.HELD,
          ],
        },
      },
      select: { id: true },
    });
    if (erasure) {
      throw new ConflictException({
        message: 'This account already has an erasure request in progress',
        code: 'ACCOUNT_ERASURE_PENDING',
      });
    }
    const [{ openOrders, openCampaigns, openPayouts }, owed, unpaid, held] =
      await Promise.all([
        countOpenObligations(tx, userId),
        campaignMoneyOwed(tx, userId),
        countUnpaidCampaignOrders(tx, userId),
        countHeldOrders(tx, userId),
      ]);
    const blockers: string[] = [];
    if (openOrders > 0) blockers.push(`Open orders: ${openOrders}`);
    if (openCampaigns > 0) blockers.push(`Open campaigns: ${openCampaigns}`);
    if (openPayouts > 0) blockers.push(`Unfinished payouts: ${openPayouts}`);
    if (unpaid > 0) {
      blockers.push(`Unpaid orders on their campaigns: ${unpaid}`);
    }
    if (held > 0) {
      blockers.push(`Orders held by a suspension, to release first: ${held}`);
    }
    if (owed.gt(0)) {
      blockers.push(`Campaign money still owed: NGN ${owed.toFixed(2)}`);
    }
    if (blockers.length > 0) {
      throw new ConflictException({
        message: `This account still has open business. ${blockers.join('. ')}.`,
        code: 'ACCOUNT_HAS_OPEN_BUSINESS',
        blockers,
      });
    }
  }

  private async lockForUpdate(
    tx: Tx,
    userId: string,
  ): Promise<LockedAccount | null> {
    const rows = await tx.$queryRaw<LockedAccount[]>`
      SELECT "id", "email", "role", "status" FROM "users" WHERE "id" = ${userId} FOR UPDATE
    `;
    return rows[0] ?? null;
  }

  /** Every session and pending one-time link. Password and linked accounts stay. */
  private async revokeAccess(tx: Tx, userId: string): Promise<void> {
    await tx.authToken.deleteMany({ where: { userId } });
    await tx.authSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
