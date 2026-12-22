import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { paginate } from '../common/pagination';
import { RefundStatus } from '../generated/prisma/enums';
import type { Prisma } from '../generated/prisma/client';

/** Refund statuses still in flight (counted by the in-flight cap, TTW-013). */
export const OPEN_REFUND_STATUSES: RefundStatus[] = [
  RefundStatus.INITIATED,
  RefundStatus.PROCESSING,
  RefundStatus.NEEDS_ATTENTION,
];

/**
 * TTW-367: read-only list of the refunds of every order, for the admin "Refunds" page.
 * Kept apart from `RefundsService` (initiation and settlement): nothing here writes.
 */
@Injectable()
export class AdminRefundsListService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: {
    page?: number;
    limit?: number;
    status?: string;
    q?: string;
  }) {
    const text = query.q?.trim();
    const where: Prisma.RefundWhereInput = {
      ...(query.status === 'open'
        ? { status: { in: OPEN_REFUND_STATUSES } }
        : query.status
          ? { status: query.status as RefundStatus }
          : {}),
      ...(text
        ? {
            OR: [
              { orderId: { contains: text, mode: 'insensitive' } },
              { providerRef: { contains: text, mode: 'insensitive' } },
              {
                order: {
                  user: {
                    OR: [
                      { email: { contains: text, mode: 'insensitive' } },
                      { firstName: { contains: text, mode: 'insensitive' } },
                      { lastName: { contains: text, mode: 'insensitive' } },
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
          providerRef: r.providerRef,
          createdAt: r.createdAt.toISOString(),
          updatedAt: r.updatedAt.toISOString(),
          settledAt: r.settlementClaim?.createdAt.toISOString() ?? null,
          customer: r.order.user,
        }));
      },
    });
  }
}
