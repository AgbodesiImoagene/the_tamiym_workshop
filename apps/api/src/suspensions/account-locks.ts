import { BadRequestException, ConflictException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { UserStatus } from '../generated/prisma/enums';

/**
 * TTW-111: the user row is the lock every path that moves money, goods or a campaign shares with
 * account suspension. Suspension takes it FOR UPDATE; the others take it FOR SHARE, so they
 * either commit before the suspension or see the account already SUSPENDED. Take it first in the
 * transaction, before any other row lock.
 */
export async function lockAccounts(
  tx: Prisma.TransactionClient,
  userIds: string[],
): Promise<Map<string, UserStatus>> {
  const ids = [...new Set(userIds)].sort();
  if (ids.length === 0) return new Map();
  const rows = await tx.$queryRaw<{ id: string; status: UserStatus }[]>`
    SELECT "id", "status" FROM "users"
    WHERE "id" IN (${Prisma.join(ids)})
    ORDER BY "id"
    FOR SHARE
  `;
  return new Map(rows.map((row) => [row.id, row.status]));
}

/** Refuses when the account that would receive money or go live is not ACTIVE. */
export async function assertAccountActive(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<void> {
  const status = (await lockAccounts(tx, [userId])).get(userId);
  if (status !== UserStatus.ACTIVE) {
    throw new BadRequestException({
      message: 'This organiser account is not active',
      code: 'PAYOUT_ORGANISER_NOT_ACTIVE',
    });
  }
}

/**
 * TTW-111: a paid order is frozen while the buyer or the campaign organiser is suspended with
 * "freeze", and after the suspension is lifted until an admin releases it.
 *
 * @throws ConflictException (409, ORDER_FROZEN)
 */
export async function assertOrderNotFrozen(
  tx: Prisma.TransactionClient,
  orderId: string,
): Promise<void> {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    select: { userId: true, campaign: { select: { organizerId: true } } },
  });
  if (!order) return;
  const ids = [order.userId, order.campaign?.organizerId].filter(
    (id): id is string => Boolean(id),
  );
  await lockAccounts(tx, ids);
  const [item, open] = await Promise.all([
    tx.accountSuspensionItem.findFirst({
      where: { kind: 'ORDER', targetId: orderId, releasedAt: null },
      select: { id: true },
    }),
    tx.accountSuspension.findFirst({
      where: { openUserId: { in: ids }, orderPolicy: 'FREEZE' },
      select: { id: true },
    }),
  ]);
  if (item || open) {
    throw new ConflictException({
      message: 'This order is frozen because an account is suspended',
      code: 'ORDER_FROZEN',
    });
  }
}
