import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { LedgerEntryType, PayoutStatus } from '../generated/prisma/enums';
import { Prisma } from '../generated/prisma/client';

export const PAYOUT_INSUFFICIENT_BALANCE = 'PAYOUT_INSUFFICIENT_BALANCE';

/** TTW-344: the campaign balance does not cover this payout. Nothing is written or sent. */
export function insufficientBalance(): BadRequestException {
  return new BadRequestException({
    message: 'The campaign balance does not cover this payout',
    code: PAYOUT_INSUFFICIENT_BALANCE,
  });
}

/** Money compared in kobo, so a sum such as 300.3 - 100.1 never decides a refusal by a float error. */
export function toKobo(amount: number): number {
  return Math.round(amount * 100);
}

/** `available - held`, in naira, exact to the kobo. */
export function subtractMoney(available: number, held: number): number {
  return (toKobo(available) - toKobo(held)) / 100;
}

export function isInsufficientBalance(error: unknown): boolean {
  if (!(error instanceof BadRequestException)) return false;
  const body = error.getResponse();
  return (
    typeof body === 'object' &&
    body !== null &&
    (body as { code?: string }).code === PAYOUT_INSUFFICIENT_BALANCE
  );
}

/**
 * Campaign balance ledger: immutable entries for settlement (payments, refunds, payouts).
 * Eligible balance = sum(amount) where availableAt <= now.
 */
@Injectable()
export class CampaignLedgerService {
  constructor(private prisma: PrismaService) {}

  /**
   * Get settlement hold days from site settings (default 7).
   */
  async getSettlementHoldDays(): Promise<number> {
    const settings = await this.prisma.siteSettings.findUnique({
      where: { id: 'default' },
    });
    return settings?.payoutSettlementHoldDays ?? 7;
  }

  /**
   * Create PAYMENT_SETTLED ledger entry when a campaign order is paid.
   * availableAt = settledAt + settlementHoldDays, or use options.availableAt when inside a transaction.
   * Pass tx to run inside an existing transaction.
   */
  async createPaymentSettled(
    campaignId: string,
    orderId: string,
    amount: number,
    currency: string,
    settledAt: Date,
    options?: {
      metadata?: Record<string, unknown>;
      availableAt?: Date;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx ?? this.prisma;
    let availableAt: Date;
    if (options?.availableAt) {
      availableAt = options.availableAt;
    } else {
      const holdDays = await this.getSettlementHoldDays();
      availableAt = new Date(settledAt);
      availableAt.setDate(availableAt.getDate() + holdDays);
    }

    await client.campaignBalanceLedgerEntry.create({
      data: {
        campaignId,
        orderId,
        entryType: LedgerEntryType.PAYMENT_SETTLED,
        amount,
        currency: currency as 'NGN',
        availableAt,
        metadata: (options?.metadata ?? undefined) as
          | Prisma.InputJsonValue
          | undefined,
      },
    });
  }

  /**
   * Create REFUND_APPLIED ledger entry (negative amount) when an order is refunded.
   * availableAt = now so it reduces eligible balance immediately.
   * Pass tx to run inside an existing transaction.
   */
  async createRefundApplied(
    campaignId: string,
    orderId: string,
    refundId: string,
    amount: number,
    currency: string,
    metadata?: Record<string, unknown>,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx ?? this.prisma;
    await client.campaignBalanceLedgerEntry.create({
      data: {
        campaignId,
        orderId,
        refundId,
        entryType: LedgerEntryType.REFUND_APPLIED,
        amount: -amount,
        currency: currency as 'NGN',
        availableAt: new Date(),
        metadata: (metadata ?? undefined) as object | undefined,
      },
    });
  }

  /**
   * Create PAYOUT_RESERVED (negative) when a payout is queued; reduces eligible balance.
   * At most one reserve per payoutId (DB unique index, TTW-011).
   */
  async createPayoutReserved(
    campaignId: string,
    payoutId: string,
    amount: number,
    currency: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx ?? this.prisma;
    await client.campaignBalanceLedgerEntry.create({
      data: {
        campaignId,
        payoutId,
        entryType: LedgerEntryType.PAYOUT_RESERVED,
        amount: -amount,
        currency: currency as 'NGN',
        availableAt: new Date(),
      },
    });
  }

  /**
   * Create PAYOUT_SUCCEEDED (0 amount, audit only) when transfer succeeds.
   * Balance was already reduced by PAYOUT_RESERVED. At most one per payoutId (TTW-011).
   */
  async createPayoutSucceeded(
    campaignId: string,
    payoutId: string,
    amount: number,
    currency: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx ?? this.prisma;
    await client.campaignBalanceLedgerEntry.create({
      data: {
        campaignId,
        payoutId,
        entryType: LedgerEntryType.PAYOUT_SUCCEEDED,
        amount: 0,
        currency: currency as 'NGN',
        availableAt: new Date(),
        metadata: { confirmedAmount: amount },
      },
    });
  }

  /**
   * Create MANUAL_ADJUSTMENT (negative amount) for off-ledger manual payouts. Reduces eligible balance.
   */
  async createManualAdjustment(
    campaignId: string,
    payoutId: string,
    amount: number,
    currency: string,
    metadata?: Record<string, unknown>,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx ?? this.prisma;
    await client.campaignBalanceLedgerEntry.create({
      data: {
        campaignId,
        payoutId,
        entryType: LedgerEntryType.MANUAL_ADJUSTMENT,
        amount: -amount,
        currency: currency as 'NGN',
        availableAt: new Date(),
        metadata: (metadata ?? undefined) as Prisma.InputJsonValue | undefined,
      },
    });
  }

  /**
   * Create PAYOUT_FAILED (positive amount) to release the reserved balance when transfer fails/reverses.
   * At most one release per payoutId (TTW-011).
   */
  async createPayoutFailed(
    campaignId: string,
    payoutId: string,
    amount: number,
    currency: string,
    metadata?: Record<string, unknown>,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client = tx ?? this.prisma;
    await client.campaignBalanceLedgerEntry.create({
      data: {
        campaignId,
        payoutId,
        entryType: LedgerEntryType.PAYOUT_FAILED,
        amount,
        currency: currency as 'NGN',
        availableAt: new Date(),
        metadata: (metadata ?? undefined) as object | undefined,
      },
    });
  }

  /**
   * Compute eligible payout balance for a campaign: sum(amount) where availableAt <= asOf.
   */
  async getEligibleBalance(
    campaignId: string,
    asOf: Date = new Date(),
  ): Promise<number> {
    const result = await this.prisma.campaignBalanceLedgerEntry.aggregate({
      where: {
        campaignId,
        availableAt: { lte: asOf },
      },
      _sum: { amount: true },
    });
    const sum = result._sum?.amount;
    return sum != null ? Number(sum) : 0;
  }

  /**
   * TTW-344: lock the campaign rows, in id order, until the transaction ends. Everything that
   * reserves or commits a campaign's money takes this lock after the account lock (TTW-111), so
   * two of them cannot both read the same balance. Suspension takes the account first and then
   * touches campaigns, so the order is the same and cannot deadlock.
   */
  async lockCampaigns(
    tx: Prisma.TransactionClient,
    campaignIds: string[],
  ): Promise<void> {
    const ids = [...new Set(campaignIds)].sort();
    if (ids.length === 0) return;
    await tx.$queryRaw`
      SELECT "id" FROM "campaigns"
      WHERE "id" IN (${Prisma.join(ids)})
      ORDER BY "id"
      FOR UPDATE
    `;
  }

  /**
   * TTW-344: money promised to approved run lines that have no ledger entry yet (QUEUED, not a
   * manual adjustment). A line holds nothing before approval, and nothing once claimed: from
   * then its PAYOUT_RESERVED entry already lowers the balance, so counting it would subtract twice.
   */
  async getHeldByQueuedLines(
    campaignIds: string[],
    options: { excludeRunId?: string; tx?: Prisma.TransactionClient } = {},
  ): Promise<Map<string, number>> {
    const client = options.tx ?? this.prisma;
    const held = new Map<string, number>();
    if (campaignIds.length === 0) return held;
    const groups = await client.payout.groupBy({
      by: ['campaignId'],
      where: {
        campaignId: { in: campaignIds },
        status: PayoutStatus.QUEUED,
        isManualAdjustment: false,
        payoutRunId: { not: null },
        ...(options.excludeRunId
          ? { NOT: { payoutRunId: options.excludeRunId } }
          : {}),
      },
      _sum: { amount: true },
    });
    for (const group of groups) {
      held.set(group.campaignId, Number(group._sum.amount ?? 0));
    }
    return held;
  }

  /** Balance available now, inside a transaction (reservations included). */
  async getBalanceNow(
    campaignId: string,
    tx: Prisma.TransactionClient,
  ): Promise<number> {
    const result = await tx.campaignBalanceLedgerEntry.aggregate({
      where: { campaignId, availableAt: { lte: new Date() } },
      _sum: { amount: true },
    });
    return result._sum?.amount != null ? Number(result._sum.amount) : 0;
  }

  /**
   * Get eligible balances for multiple campaigns (parallel queries).
   */
  async getEligibleBalancesByCampaign(
    campaignIds: string[],
    asOf: Date = new Date(),
  ): Promise<Map<string, number>> {
    const entries = await Promise.all(
      campaignIds.map(
        async (id) => [id, await this.getEligibleBalance(id, asOf)] as const,
      ),
    );
    return new Map(entries);
  }

  /**
   * Return the net ledger amount attributed to a specific payout (sum of all
   * entries for that payoutId regardless of availableAt).
   *
   * A negative result means there is an unreconciled PAYOUT_RESERVED entry —
   * i.e. the process crashed before PAYOUT_FAILED was written.
   * Used by retryPayout to detect and repair stale reservations.
   */
  async getNetLedgerAmountForPayout(
    payoutId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<number> {
    const client = tx ?? this.prisma;
    const result = await client.campaignBalanceLedgerEntry.aggregate({
      where: { payoutId },
      _sum: { amount: true },
    });
    return result._sum?.amount != null ? Number(result._sum.amount) : 0;
  }
}
