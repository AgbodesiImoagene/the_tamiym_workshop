import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AnalyticsQueryError,
  lagosDayStartUtc,
} from '../analytics/analytics-contract';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import {
  isRefundStuck,
  refundStuckAfterMs,
  stuckRefundWhere,
} from './refund-stuck';
import { refundReasonParts } from './refund-reason-text';
import {
  IN_FLIGHT_PROVIDER_REF_PREFIX,
  publicProviderRef,
} from './refund-provider-ref';
import { paginate } from '../common/pagination';
import { RefundReasonCode, RefundStatus } from '../generated/prisma/enums';
import type { Prisma } from '../generated/prisma/client';

/** Refund statuses still in flight (counted by the in-flight cap, TTW-013). */
export const OPEN_REFUND_STATUSES: RefundStatus[] = [
  RefundStatus.INITIATED,
  RefundStatus.PROCESSING,
  RefundStatus.NEEDS_ATTENTION,
];

/** Siblings shown on the detail: the newest ones are enough to follow an order's refunds. */
const OTHER_REFUNDS_LIMIT = 20;

/** Ids are cuids; anything else (a NUL byte, a very long text) cannot exist and must not reach Postgres. */
const REFUND_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const DAY_MS = 24 * 60 * 60 * 1000;
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

/**
 * TTW-371: Lagos calendar days (UTC+1, no DST) to a `createdAt` range: `from` is 00:00 of that day,
 * `to` is included, so the range stops before 00:00 of the next day. A bad range is a 400.
 */
function lagosDayRange(
  from?: string,
  to?: string,
): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  if (from && to && from > to) {
    throw new BadRequestException('"from" must be on or before "to"');
  }
  for (const day of [from, to]) {
    // Far years are never a real search, and a date near year 10000 cannot be sent to Postgres.
    if (
      day &&
      (Number(day.slice(0, 4)) < MIN_YEAR || Number(day.slice(0, 4)) > MAX_YEAR)
    ) {
      throw new BadRequestException(
        `from and to must be in the years between ${MIN_YEAR} and ${MAX_YEAR}`,
      );
    }
  }
  try {
    return {
      ...(from ? { gte: lagosDayStartUtc(from) } : {}),
      ...(to ? { lt: new Date(lagosDayStartUtc(to).getTime() + DAY_MS) } : {}),
    };
  } catch (error) {
    if (error instanceof AnalyticsQueryError) {
      throw new BadRequestException(
        'from and to must be real days written YYYY-MM-DD',
      );
    }
    throw error;
  }
}

/**
 * TTW-367: read-only list of the refunds of every order, for the admin "Refunds" page.
 * Kept apart from `RefundsService` (initiation and settlement): nothing here writes.
 */
/**
 * TTW-372: "Ada Obi" finds the customer whose first name contains "Ada" and last name contains "Obi",
 * or the other way round ("Obi Ada"). Each field is still searched alone, so nothing found before is lost.
 * The first word is one name, everything after it is the other.
 */
function fullNameConditions(text: string): Prisma.UserWhereInput[] {
  const [first, ...rest] = text.split(/\s+/).filter(Boolean);
  if (!first || rest.length === 0) return [];
  const other = rest.join(' ');
  const like = (value: string) => ({
    contains: value,
    mode: 'insensitive' as const,
  });
  return [
    { AND: [{ firstName: like(first) }, { lastName: like(other) }] },
    { AND: [{ lastName: like(first) }, { firstName: like(other) }] },
  ];
}

@Injectable()
export class AdminRefundsListService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /** TTW-370: the delay after which a refund in flight is stuck (setting, 24 hours by default). */
  private stuckAfterMs(): number {
    return refundStuckAfterMs(this.config.get('REFUND_STUCK_AFTER_HOURS'));
  }

  async list(query: {
    page?: number;
    limit?: number;
    status?: string;
    q?: string;
    from?: string;
    to?: string;
    reasonCode?: RefundReasonCode;
  }) {
    const now = new Date();
    const afterMs = this.stuckAfterMs();
    const text = query.q?.trim();
    const createdAt = lagosDayRange(query.from, query.to);
    const where: Prisma.RefundWhereInput = {
      ...(createdAt ? { createdAt } : {}),
      ...(query.reasonCode ? { reasonCode: query.reasonCode } : {}),
      ...(query.status === 'open'
        ? { status: { in: OPEN_REFUND_STATUSES } }
        : query.status === 'stuck'
          ? // TTW-370: the same rule as the "stuck" flag, kept apart from the search's own OR.
            { AND: [stuckRefundWhere(now, afterMs)] }
          : query.status
            ? { status: query.status as RefundStatus }
            : {}),
      ...(text
        ? {
            OR: [
              { orderId: { contains: text, mode: 'insensitive' } },
              {
                // The in-flight placeholder is never shown, so it is never searched either.
                AND: [
                  { providerRef: { contains: text, mode: 'insensitive' } },
                  {
                    NOT: {
                      providerRef: {
                        startsWith: IN_FLIGHT_PROVIDER_REF_PREFIX,
                      },
                    },
                  },
                ],
              },
              {
                order: {
                  user: {
                    OR: [
                      { email: { contains: text, mode: 'insensitive' } },
                      { firstName: { contains: text, mode: 'insensitive' } },
                      { lastName: { contains: text, mode: 'insensitive' } },
                      ...fullNameConditions(text),
                    ],
                  },
                },
              },
            ],
          }
        : {}),
    };
    return paginate(query, {
      count: () => this.prisma.refund.count({ where }),
      findMany: async ({ skip, take }) => {
        const rows = await this.prisma.refund.findMany({
          where,
          // `id` last: rows sharing one createdAt never repeat or skip between pages.
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
          skip,
          take,
          select: {
            id: true,
            orderId: true,
            status: true,
            amount: true,
            currency: true,
            reason: true,
            reasonCode: true,
            providerRef: true,
            createdAt: true,
            updatedAt: true,
            settlementClaim: { select: { createdAt: true } },
            order: {
              select: {
                user: {
                  select: {
                    id: true,
                    email: true,
                    firstName: true,
                    lastName: true,
                  },
                },
              },
            },
          },
        });
        return rows.map((r) => ({
          id: r.id,
          orderId: r.orderId,
          status: r.status,
          amount: r.amount.toString(),
          currency: r.currency,
          reason: r.reason,
          ...refundReasonParts(r),
          providerRef: publicProviderRef(r.providerRef),
          stuck: isRefundStuck(r, now, afterMs),
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
          settledAt: r.settlementClaim?.createdAt.toISOString() ?? null,
          customer: r.order.user,
        }));
      },
    });
  }

  /** TTW-368: one refund with its order, the payment it targets and the order's other refunds. */
  async findOne(id: string) {
    if (!REFUND_ID_PATTERN.test(id)) {
      throw new NotFoundException('Refund not found');
    }
    const r = await this.prisma.refund.findUnique({
      where: { id },
      select: {
        id: true,
        orderId: true,
        status: true,
        amount: true,
        currency: true,
        reason: true,
        reasonCode: true,
        providerRef: true,
        createdAt: true,
        updatedAt: true,
        settlementClaim: { select: { createdAt: true } },
        payment: {
          select: {
            id: true,
            providerRef: true,
            status: true,
            amount: true,
            currency: true,
            createdAt: true,
          },
        },
        order: {
          select: {
            id: true,
            status: true,
            paymentStatus: true,
            totalAmount: true,
            currency: true,
            createdAt: true,
            user: {
              select: {
                id: true,
                email: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        },
      },
    });
    if (!r) throw new NotFoundException('Refund not found');

    const others = await this.prisma.refund.findMany({
      where: { orderId: r.orderId, id: { not: r.id } },
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: OTHER_REFUNDS_LIMIT,
      select: {
        id: true,
        status: true,
        amount: true,
        currency: true,
        createdAt: true,
      },
    });

    const providerRef = publicProviderRef(r.providerRef);
    return {
      id: r.id,
      orderId: r.orderId,
      status: r.status,
      amount: r.amount.toString(),
      currency: r.currency,
      reason: r.reason,
      ...refundReasonParts(r),
      providerRef,
      sentToProvider: providerRef !== null,
      stuck: isRefundStuck(r, new Date(), this.stuckAfterMs()),
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
      settledAt: r.settlementClaim?.createdAt.toISOString() ?? null,
      customer: r.order.user,
      order: {
        id: r.order.id,
        status: r.order.status,
        paymentStatus: r.order.paymentStatus,
        totalAmount: r.order.totalAmount.toString(),
        currency: r.order.currency,
        createdAt: r.order.createdAt.toISOString(),
      },
      payment: r.payment
        ? {
            id: r.payment.id,
            providerRef: r.payment.providerRef,
            status: r.payment.status,
            amount: r.payment.amount.toString(),
            currency: r.payment.currency,
            createdAt: r.payment.createdAt.toISOString(),
          }
        : null,
      otherRefunds: others.map((o) => ({
        id: o.id,
        status: o.status,
        amount: o.amount.toString(),
        currency: o.currency,
        createdAt: o.createdAt.toISOString(),
      })),
    };
  }
}
