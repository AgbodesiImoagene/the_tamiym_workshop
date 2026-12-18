import { BadRequestException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';

type Tx = Prisma.TransactionClient;

/**
 * TTW-096: count one use of each discount an order applied, inside the order's
 * transaction. The limit is enforced by the database in one conditional update,
 * never by reading the count first: two orders racing for the last use cannot
 * both win. No row updated means the limit was reached, and the order is refused
 * (the transaction rolls back).
 */
export async function consumeDiscountRedemptions(
  tx: Tx,
  discountIds: string[],
): Promise<void> {
  // Id order: orders locking the same discounts never wait on each other in a cycle.
  for (const discountId of [...new Set(discountIds)].sort()) {
    const updated = await tx.$executeRaw`
      UPDATE "discounts"
      SET "redeemedCount" = "redeemedCount" + 1
      WHERE "id" = ${discountId}
        AND ("maxRedemptions" IS NULL OR "redeemedCount" < "maxRedemptions")`;
    if (updated !== 1) {
      throw new BadRequestException({
        code: 'DISCOUNT_EXHAUSTED',
        message: 'This discount has been used the maximum number of times',
        discountId,
      });
    }
  }
}

/**
 * TTW-096: give the uses back when an unpaid order is cancelled or expires.
 * Each OrderDiscount is claimed once through `releasedAt`, so a repeated or
 * concurrent release gives back once. Call it next to the inventory release.
 */
export async function releaseDiscountRedemptions(
  tx: Tx,
  orderId: string,
): Promise<void> {
  const rows = await tx.orderDiscount.findMany({
    where: { orderId, releasedAt: null },
    select: { id: true, discountId: true },
    orderBy: { discountId: 'asc' },
  });
  for (const row of rows) {
    const claimed = await tx.orderDiscount.updateMany({
      where: { id: row.id, releasedAt: null },
      data: { releasedAt: new Date() },
    });
    if (claimed.count !== 1) continue;
    await tx.discount.updateMany({
      where: { id: row.discountId, redeemedCount: { gt: 0 } },
      data: { redeemedCount: { decrement: 1 } },
    });
  }
}
