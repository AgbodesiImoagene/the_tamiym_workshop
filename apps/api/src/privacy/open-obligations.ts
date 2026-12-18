import { Prisma } from '../generated/prisma/client';
import {
  CampaignStatus,
  OrderStatus,
  PayoutStatus,
} from '../generated/prisma/enums';

/** Orders still requiring customer/fulfilment activity before closure. */
export const OPEN_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.DRAFT,
  OrderStatus.PENDING_PAYMENT,
  OrderStatus.PAID,
  OrderStatus.PROCESSING,
];

/**
 * TTW-343: a partially refunded order can still go back to PROCESSING and be shipped (an admin
 * moves it), so it is open until a parcel has left. After that nothing is left to address.
 */
const OPEN_UNLESS_DISPATCHED_ORDER_STATUSES: OrderStatus[] = [
  OrderStatus.PARTIALLY_REFUNDED,
];

export const ERASURE_BLOCKING_CAMPAIGN_STATUSES: CampaignStatus[] = [
  CampaignStatus.DRAFT,
  CampaignStatus.REVIEW,
  CampaignStatus.ACTIVE,
  CampaignStatus.PAUSED,
];

export const OPEN_PAYOUT_STATUSES: PayoutStatus[] = [
  PayoutStatus.DRAFT,
  PayoutStatus.PENDING_APPROVAL,
  PayoutStatus.APPROVED,
  PayoutStatus.QUEUED,
  PayoutStatus.PROCESSING,
  PayoutStatus.INITIATED,
];

/** What keeps an account from being erased, by its owner or (TTW-342) by an admin. */
export async function countOpenObligations(
  db: Prisma.TransactionClient,
  userId: string,
) {
  const [openOrders, openCampaigns, openPayouts] = await Promise.all([
    db.order.count({
      where: {
        userId,
        OR: [
          { status: { in: OPEN_ORDER_STATUSES } },
          {
            status: { in: OPEN_UNLESS_DISPATCHED_ORDER_STATUSES },
            shipments: { none: { dispatchedAt: { not: null } } },
          },
        ],
      },
    }),
    db.campaign.count({
      where: {
        organizerId: userId,
        status: { in: ERASURE_BLOCKING_CAMPAIGN_STATUSES },
      },
    }),
    db.payout.count({
      where: {
        recipientUserId: userId,
        status: { in: OPEN_PAYOUT_STATUSES },
      },
    }),
  ]);
  return { openOrders, openCampaigns, openPayouts };
}
