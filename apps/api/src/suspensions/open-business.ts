import { Prisma } from '../generated/prisma/client';
import {
  CampaignStatus,
  OrderStatus,
  PayoutStatus,
} from '../generated/prisma/enums';

type Db = Prisma.TransactionClient;

export const OPEN_CAMPAIGN_STATUSES: CampaignStatus[] = [
  CampaignStatus.REVIEW,
  CampaignStatus.ACTIVE,
  CampaignStatus.PAUSED,
];

/** Lines a suspension cancels: created by a run or a direct request, never sent. */
export const UNSENT_PAYOUT_STATUSES: PayoutStatus[] = [
  PayoutStatus.DRAFT,
  PayoutStatus.APPROVED,
  PayoutStatus.QUEUED,
];

export const UNFINISHED_PAYOUT_STATUSES: PayoutStatus[] = [
  ...UNSENT_PAYOUT_STATUSES,
  PayoutStatus.PENDING_APPROVAL,
  PayoutStatus.PROCESSING,
  PayoutStatus.INITIATED,
];

const PAID_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.PAID,
  OrderStatus.PROCESSING,
  OrderStatus.FULFILLED,
  OrderStatus.PARTIALLY_REFUNDED,
];

/** The account's own purchases and the orders on its campaigns. */
const ordersOf = (userId: string): Prisma.OrderWhereInput => ({
  OR: [{ userId }, { campaign: { organizerId: userId } }],
});

/** Paid orders with no parcel on its way yet: the ones an admin can still hold back. */
export function findPaidUnshippedOrders(db: Db, userId: string) {
  return db.order.findMany({
    where: {
      ...ordersOf(userId),
      status: { in: PAID_ORDER_STATUSES },
      shipments: { none: { dispatchedAt: { not: null } } },
    },
    select: { id: true, userId: true, status: true, totalAmount: true },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
  });
}

export function countUnpaidOrders(db: Db, userId: string, now = new Date()) {
  return db.order.count({
    where: {
      ...ordersOf(userId),
      status: OrderStatus.PENDING_PAYMENT,
      expiresAt: { gt: now },
    },
  });
}

/** Campaign money still owed to the organiser, over every campaign whatever its status. */
export async function campaignMoneyOwed(db: Db, userId: string) {
  const balances = await db.campaignBalanceLedgerEntry.groupBy({
    by: ['campaignId'],
    where: { campaign: { organizerId: userId } },
    _sum: { amount: true },
  });
  return balances.reduce((total, row) => {
    const amount = row._sum.amount;
    return amount && amount.gt(0) ? total.add(amount) : total;
  }, new Prisma.Decimal(0));
}

/** Buyers who can still pay an order on one of the organiser's campaigns. */
export function countUnpaidCampaignOrders(
  db: Db,
  userId: string,
  now = new Date(),
) {
  return db.order.count({
    where: {
      campaign: { organizerId: userId },
      status: OrderStatus.PENDING_PAYMENT,
      expiresAt: { gt: now },
    },
  });
}

/** Orders a suspension still holds: only an account that is not deleted can release them. */
export async function countHeldOrders(db: Db, userId: string) {
  const held = await db.accountSuspensionItem.findMany({
    where: { kind: 'ORDER', releasedAt: null, suspension: { userId } },
    select: { targetId: true },
  });
  if (held.length === 0) return 0;
  return db.order.count({
    where: {
      id: { in: held.map((item) => item.targetId) },
      status: { in: PAID_ORDER_STATUSES },
      shipments: { none: { dispatchedAt: { not: null } } },
    },
  });
}

/** Why an organiser cannot go back to being a customer yet. Empty when nothing is open. */
export async function organiserDemotionBlockers(
  db: Db,
  userId: string,
): Promise<string[]> {
  const [campaigns, payouts, owed] = await Promise.all([
    db.campaign.count({
      where: { organizerId: userId, status: { in: OPEN_CAMPAIGN_STATUSES } },
    }),
    db.payout.count({
      where: {
        recipientUserId: userId,
        status: { in: UNFINISHED_PAYOUT_STATUSES },
      },
    }),
    campaignMoneyOwed(db, userId),
  ]);

  const blockers: string[] = [];
  if (campaigns > 0) {
    blockers.push(`Campaigns in review, active or paused: ${campaigns}`);
  }
  if (payouts > 0) blockers.push(`Unfinished payouts: ${payouts}`);
  if (owed.gt(0)) {
    blockers.push(`Campaign money still owed: NGN ${owed.toFixed(2)}`);
  }
  return blockers;
}
