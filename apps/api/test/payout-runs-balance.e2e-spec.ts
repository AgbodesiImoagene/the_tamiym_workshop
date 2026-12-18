import { INestApplication } from '@nestjs/common';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';
import { PrismaService } from '../src/prisma/prisma.service';
import { PayoutsService } from '../src/payouts/payouts.service';
import { PayoutRunsService } from '../src/payouts/payout-runs.service';
import { ORGANIZER_TERMS_VERSION } from '../src/organizer/organizer.constants';
import {
  CampaignStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/client';
import {
  LedgerEntryType,
  PayoutMode,
  PayoutProfileStatus,
  PayoutRunStatus,
  PayoutStatus,
} from '../src/generated/prisma/enums';

const RUN = `ttw344${Date.now()}`;
const DAY = 86_400_000;
const BALANCE = 100_000;

/**
 * TTW-344: two payout runs must not each spend the whole balance of one campaign.
 * Real PostgreSQL; Paystack is stubbed.
 */
describe('Payout runs and the campaign balance (TTW-344)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let payouts: PayoutsService;
  let runs: PayoutRunsService;
  let transfer: jest.SpyInstance;
  let counter = 0;
  let approver: { id: string };

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    payouts = app.get(PayoutsService);
    runs = app.get(PayoutRunsService);
    transfer = jest.spyOn(payouts, 'initiateTransfer');
    approver = await makeUser('approver', { role: UserRole.ADMIN });
  });

  beforeEach(async () => {
    // Throwaway database: only the campaign of the test at hand takes part in a run.
    // Other suites leave campaigns that a suspension cancelled a payout for: runs would pick them up.
    await prisma.accountSuspensionItem.deleteMany({
      where: { kind: 'PAYOUT' },
    });
    await prisma.campaign.updateMany({
      where: { status: { in: ['ACTIVE', 'PAUSED'] } },
      data: { status: CampaignStatus.ENDED },
    });
    transfer.mockReset();
    transfer.mockImplementation(() => {
      counter += 1;
      return Promise.resolve({ reference: `${RUN}-trf-${counter}` });
    });
  });

  afterAll(async () => {
    await closeE2eApp(app);
  });

  // ---------------------------------------------------------------- fixtures

  async function makeUser(
    label: string,
    data: { role?: UserRole; status?: UserStatus } = {},
  ) {
    counter += 1;
    return prisma.user.create({
      data: {
        email: `${RUN}-${label}-${counter}@example.com`,
        passwordHash: await bcrypt.hash('Str0ng!Passw0rd', 4),
        role: data.role ?? UserRole.CUSTOMER,
        status: data.status ?? UserStatus.ACTIVE,
        firstName: 'Ada',
        lastName: label,
        phone: '+2348030000000',
        emailVerifiedAt: new Date(),
      },
    });
  }

  /** An organiser who passes every payout eligibility gate, with one ACTIVE campaign holding BALANCE. */
  async function makeFundedCampaign(
    status: CampaignStatus = CampaignStatus.ACTIVE,
    balance = BALANCE,
  ) {
    const organiser = await makeUser('organiser', {
      role: UserRole.ORGANIZER,
    });
    await prisma.organizerApplication.create({
      data: {
        userId: organiser.id,
        organisationName: 'Club',
        intendedUse: 'Club fundraising',
        termsVersion: ORGANIZER_TERMS_VERSION,
        termsAcceptedAt: new Date(),
        policyVersion: 'v1',
        status: 'APPROVED',
        reviewedAt: new Date(),
      },
    });
    counter += 1;
    const profile = await prisma.userPayoutProfile.create({
      data: {
        userId: organiser.id,
        bankCode: '058',
        accountName: 'Ada Organiser',
        accountNumber: '0123456789',
        recipientCode: `${RUN}-rcp-${counter}`,
        status: PayoutProfileStatus.VERIFIED,
        bankResolutionStatus: 'STUB_MATCH',
        isDefault: true,
      },
    });
    const campaign = await prisma.campaign.create({
      data: {
        organizerId: organiser.id,
        title: `Campaign ${counter}`,
        slug: `${RUN}-c-${counter}`,
        description: 'd',
        story: 's',
        status,
        approvedRevision: 1,
        endDate: new Date(Date.now() + 30 * DAY),
      },
    });
    await prisma.campaignBalanceLedgerEntry.create({
      data: {
        campaignId: campaign.id,
        entryType: LedgerEntryType.PAYMENT_SETTLED,
        amount: balance,
        currency: 'NGN',
        availableAt: new Date(Date.now() - DAY),
      },
    });
    return { organiser, profile, campaign };
  }

  type Funded = Awaited<ReturnType<typeof makeFundedCampaign>>;

  /** A prepared line written straight to the database, to test the guard on its own. */
  async function makeLine(
    funded: Funded,
    status: PayoutStatus,
    amount: number,
    runStatus: PayoutRunStatus = PayoutRunStatus.APPROVED,
  ) {
    const run = await prisma.payoutRun.create({
      data: {
        scheduledFor: new Date(),
        cutoffAt: new Date(),
        mode: PayoutMode.MANUAL,
        status: runStatus,
      },
    });
    return prisma.payout.create({
      data: {
        campaignId: funded.campaign.id,
        recipientUserId: funded.organiser.id,
        payoutRunId: run.id,
        status,
        currency: 'NGN',
        amount,
        snapshotBankCode: '058',
        snapshotAccountName: 'Ada Organiser',
        snapshotRecipientCode: funded.profile.recipientCode,
        snapshotProfileId: funded.profile.id,
        snapshotDestinationVersion: 1,
      },
    });
  }

  async function ledgerSum(campaignId: string) {
    const result = await prisma.campaignBalanceLedgerEntry.aggregate({
      where: { campaignId },
      _sum: { amount: true },
    });
    return Number(result._sum.amount ?? 0);
  }

  async function lineOf(runId: string) {
    return prisma.payout.findFirstOrThrow({ where: { payoutRunId: runId } });
  }

  async function previewAmount(campaignId: string, cutoff?: Date) {
    const preview = await runs.previewPayoutRun(cutoff);
    return preview.items.find((i) => i.campaignId === campaignId)
      ?.eligibleBalance;
  }

  async function prepare() {
    return runs.createPayoutRun(
      new Date(),
      new Date(),
      PayoutMode.MANUAL,
      null,
    );
  }

  // ------------------------------------------------------------------ tests

  it('single run with enough balance behaves as before', async () => {
    const funded = await makeFundedCampaign();
    const run = await prepare();
    await runs.approvePayoutRun(run.id, approver.id);
    const executed = await runs.executePayoutRun(run.id);

    // INITIATED is not final: the run completes when the webhook confirms the transfer.
    expect(executed.status).toBe(PayoutRunStatus.EXECUTING);
    const line = await lineOf(run.id);
    expect(line.status).toBe(PayoutStatus.INITIATED);
    expect(Number(line.amount)).toBe(BALANCE);
    expect(transfer).toHaveBeenCalledTimes(1);
    expect(await ledgerSum(funded.campaign.id)).toBe(0);
  });

  it('a draft run holds nothing: the preview still offers the whole balance', async () => {
    const funded = await makeFundedCampaign();
    await prepare();
    expect(await previewAmount(funded.campaign.id)).toBe(BALANCE);
  });

  it('an approved run holds its money: the preview and a new run no longer offer it', async () => {
    const funded = await makeFundedCampaign();
    const a = await prepare();
    await runs.approvePayoutRun(a.id, approver.id);

    expect(await previewAmount(funded.campaign.id)).toBeUndefined();
    await expect(prepare()).rejects.toThrow(/No campaigns/);
  });

  it('two runs prepared before either is executed: the second cannot be approved, the organiser is paid once', async () => {
    const funded = await makeFundedCampaign();
    const a = await prepare();
    const b = await prepare();

    await runs.approvePayoutRun(a.id, approver.id);
    await expect(
      runs.approvePayoutRun(b.id, approver.id),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'PAYOUT_BALANCE_HELD' }),
    });
    expect(
      (await prisma.payoutRun.findUniqueOrThrow({ where: { id: b.id } }))
        .status,
    ).toBe(PayoutRunStatus.DRAFT);

    await runs.executePayoutRun(a.id);
    expect(transfer).toHaveBeenCalledTimes(1);
    expect(await ledgerSum(funded.campaign.id)).toBe(0);
    expect(
      await prisma.payout.count({
        where: {
          campaignId: funded.campaign.id,
          status: PayoutStatus.INITIATED,
        },
      }),
    ).toBe(1);
  });

  it('two lines for the same money executed at the same time: one is sent, the other fails with no transfer and no ledger entry', async () => {
    const funded = await makeFundedCampaign();
    const first = await makeLine(funded, PayoutStatus.QUEUED, BALANCE);
    const second = await makeLine(funded, PayoutStatus.QUEUED, BALANCE);

    const results = await Promise.allSettled([
      runs.executeSinglePayout(first.id),
      runs.executeSinglePayout(second.id),
    ]);

    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const refused = results.find((r) => r.status === 'rejected');
    expect(refused).toMatchObject({
      reason: {
        response: expect.objectContaining({
          code: 'PAYOUT_INSUFFICIENT_BALANCE',
        }),
      },
    });
    expect(transfer).toHaveBeenCalledTimes(1);
    expect(await ledgerSum(funded.campaign.id)).toBe(0);

    const lines = await prisma.payout.findMany({
      where: { id: { in: [first.id, second.id] } },
    });
    expect(lines.map((l) => l.status).sort()).toEqual(
      [PayoutStatus.FAILED, PayoutStatus.INITIATED].sort(),
    );
    const failed = lines.find((l) => l.status === PayoutStatus.FAILED)!;
    expect(
      await prisma.campaignBalanceLedgerEntry.count({
        where: { payoutId: failed.id },
      }),
    ).toBe(0);
  });

  it('a whole run executed twice at once sends each line once', async () => {
    const funded = await makeFundedCampaign();
    const a = await prepare();
    await runs.approvePayoutRun(a.id, approver.id);

    await Promise.allSettled([
      runs.executePayoutRun(a.id),
      runs.executePayoutRun(a.id),
    ]);
    expect(transfer).toHaveBeenCalledTimes(1);
    expect(await ledgerSum(funded.campaign.id)).toBe(0);
  });

  it('a failed line is retried after the money went elsewhere: the retry is refused and nothing is sent', async () => {
    const funded = await makeFundedCampaign();
    const a = await prepare();
    await runs.approvePayoutRun(a.id, approver.id);
    transfer.mockRejectedValueOnce(new Error('Paystack down'));
    await runs.executePayoutRun(a.id);
    const failed = await lineOf(a.id);
    expect(failed.status).toBe(PayoutStatus.FAILED);
    expect(await ledgerSum(funded.campaign.id)).toBe(BALANCE);

    // The released money is offered again and an admin sends it directly.
    await payouts.initiatePayout(funded.campaign.id, BALANCE, 'direct');
    expect(await ledgerSum(funded.campaign.id)).toBe(0);
    transfer.mockClear();

    await expect(runs.retryPayout(failed.id)).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'PAYOUT_INSUFFICIENT_BALANCE',
      }),
    });
    expect(transfer).not.toHaveBeenCalled();
    expect(await ledgerSum(funded.campaign.id)).toBe(0);
    const retried = await prisma.payout.findFirstOrThrow({
      where: {
        payoutRunId: a.id,
        status: { notIn: [PayoutStatus.CANCELLED] },
      },
    });
    // The refused retry holds nothing: it is FAILED, not left QUEUED.
    expect(retried.status).toBe(PayoutStatus.FAILED);
  });

  it('a failed line is retried while the money is still there: it is sent', async () => {
    const funded = await makeFundedCampaign();
    const a = await prepare();
    await runs.approvePayoutRun(a.id, approver.id);
    transfer.mockRejectedValueOnce(new Error('Paystack down'));
    await runs.executePayoutRun(a.id);
    const failed = await lineOf(a.id);

    const retried = await runs.retryPayout(failed.id);
    expect(retried.status).toBe(PayoutStatus.INITIATED);
    expect(await ledgerSum(funded.campaign.id)).toBe(0);
  });

  it('a failed transfer releases the reservation and the money is offered again', async () => {
    const funded = await makeFundedCampaign();
    const a = await prepare();
    await runs.approvePayoutRun(a.id, approver.id);
    transfer.mockRejectedValueOnce(new Error('Paystack down'));
    await runs.executePayoutRun(a.id);

    expect(await previewAmount(funded.campaign.id)).toBe(BALANCE);
  });

  it('a direct payout above the available balance is refused before anything is written', async () => {
    const funded = await makeFundedCampaign();
    await expect(
      payouts.initiatePayout(funded.campaign.id, BALANCE + 1, 'too much'),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'PAYOUT_INSUFFICIENT_BALANCE',
      }),
    });
    expect(transfer).not.toHaveBeenCalled();
    expect(
      await prisma.payout.count({ where: { campaignId: funded.campaign.id } }),
    ).toBe(0);
    expect(await ledgerSum(funded.campaign.id)).toBe(BALANCE);
  });

  it('a direct payout cannot take money held by an approved run line', async () => {
    const funded = await makeFundedCampaign();
    const a = await prepare();
    await runs.approvePayoutRun(a.id, approver.id);

    await expect(
      payouts.initiatePayout(funded.campaign.id, 1_000, 'held'),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'PAYOUT_INSUFFICIENT_BALANCE',
      }),
    });
    expect(transfer).not.toHaveBeenCalled();
  });

  it('two direct payouts at once for the whole balance: one is sent', async () => {
    const funded = await makeFundedCampaign();
    const results = await Promise.allSettled([
      payouts.initiatePayout(funded.campaign.id, BALANCE, 'one'),
      payouts.initiatePayout(funded.campaign.id, BALANCE, 'two'),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(transfer).toHaveBeenCalledTimes(1);
    expect(await ledgerSum(funded.campaign.id)).toBe(0);
  });

  it('a preview with a cutoff in the past does not offer money already reserved after it', async () => {
    const funded = await makeFundedCampaign();
    const a = await prepare();
    await runs.approvePayoutRun(a.id, approver.id);
    await runs.executePayoutRun(a.id);

    expect(
      await previewAmount(funded.campaign.id, new Date(Date.now() - 3_600_000)),
    ).toBeUndefined();
  });

  it('a paused campaign whose payout a suspension cancelled is offered once, not again once a run holds it', async () => {
    const funded = await makeFundedCampaign(CampaignStatus.PAUSED);
    const cancelled = await makeLine(
      funded,
      PayoutStatus.CANCELLED,
      BALANCE,
      PayoutRunStatus.CANCELLED,
    );
    const suspension = await prisma.accountSuspension.create({
      data: {
        userId: funded.organiser.id,
        reason: 'Repeated breach of the marketplace rules',
        orderPolicy: 'DELIVER',
        suspendedByUserId: approver.id,
        liftedAt: new Date(),
      },
    });
    await prisma.accountSuspensionItem.create({
      data: {
        suspensionId: suspension.id,
        kind: 'PAYOUT',
        targetId: cancelled.id,
        previousStatus: PayoutStatus.QUEUED,
      },
    });
    expect(await previewAmount(funded.campaign.id)).toBe(BALANCE);

    const a = await prepare();
    await runs.approvePayoutRun(a.id, approver.id);
    expect(await previewAmount(funded.campaign.id)).toBeUndefined();
    await expect(prepare()).rejects.toThrow(/No campaigns/);
  });

  it('a line already sent is not counted twice: its reservation alone reduces the balance', async () => {
    const funded = await makeFundedCampaign(CampaignStatus.ACTIVE, 150_000);
    const sent = await makeLine(funded, PayoutStatus.INITIATED, 100_000);
    await prisma.campaignBalanceLedgerEntry.create({
      data: {
        campaignId: funded.campaign.id,
        payoutId: sent.id,
        entryType: LedgerEntryType.PAYOUT_RESERVED,
        amount: -100_000,
        currency: 'NGN',
        availableAt: new Date(),
      },
    });
    expect(await previewAmount(funded.campaign.id)).toBe(50_000);
  });

  it('a retry cannot take money that another approved run holds', async () => {
    const funded = await makeFundedCampaign();
    const a = await prepare();
    await runs.approvePayoutRun(a.id, approver.id);
    transfer.mockRejectedValueOnce(new Error('Paystack down'));
    await runs.executePayoutRun(a.id);
    const failed = await lineOf(a.id);
    expect(failed.status).toBe(PayoutStatus.FAILED);

    // The money is back; another run is approved and holds it.
    const b = await prepare();
    await runs.approvePayoutRun(b.id, approver.id);
    transfer.mockClear();

    await expect(runs.retryPayout(failed.id)).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'PAYOUT_INSUFFICIENT_BALANCE',
      }),
    });
    expect(transfer).not.toHaveBeenCalled();
    // Run B still holds its money and can be sent.
    expect((await lineOf(b.id)).status).toBe(PayoutStatus.QUEUED);
    await runs.executePayoutRun(b.id);
    expect(transfer).toHaveBeenCalledTimes(1);
    expect(await ledgerSum(funded.campaign.id)).toBe(0);
  });

  it('decides in kobo: 300.30 available with 100.10 held covers a line of 200.20', async () => {
    const funded = await makeFundedCampaign(CampaignStatus.ACTIVE, 300.3);
    await makeLine(funded, PayoutStatus.QUEUED, 100.1);
    const run = await prisma.payoutRun.create({
      data: {
        scheduledFor: new Date(),
        cutoffAt: new Date(),
        mode: PayoutMode.MANUAL,
        status: PayoutRunStatus.DRAFT,
      },
    });
    await prisma.payout.create({
      data: {
        campaignId: funded.campaign.id,
        recipientUserId: funded.organiser.id,
        payoutRunId: run.id,
        status: PayoutStatus.DRAFT,
        currency: 'NGN',
        amount: 200.2,
        snapshotBankCode: '058',
        snapshotAccountName: 'Ada Organiser',
        snapshotRecipientCode: funded.profile.recipientCode,
        snapshotProfileId: funded.profile.id,
        snapshotDestinationVersion: 1,
      },
    });

    await expect(
      runs.approvePayoutRun(run.id, approver.id),
    ).resolves.toMatchObject({ status: PayoutRunStatus.APPROVED });
    expect(await previewAmount(funded.campaign.id)).toBeUndefined();
  });
});
