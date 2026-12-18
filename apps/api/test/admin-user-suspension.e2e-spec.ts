import { INestApplication } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import request from 'supertest';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import {
  closeE2eApp,
  createE2eApp,
  resetAuthIpRateLimits,
} from './utils/create-e2e-app';
import { PrismaService } from '../src/prisma/prisma.service';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { PayoutsService } from '../src/payouts/payouts.service';
import { PayoutRunsService } from '../src/payouts/payout-runs.service';
import { CampaignReadinessService } from '../src/fundraising/campaign-readiness.service';
import { ORGANIZER_TERMS_VERSION } from '../src/organizer/organizer.constants';
import {
  CampaignStatus,
  OrderStatus,
  PaymentStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/client';
import {
  AuthSurface,
  LedgerEntryType,
  PayoutMode,
  PayoutProfileStatus,
  PayoutRunStatus,
  PayoutStatus,
} from '../src/generated/prisma/enums';
import { MAIL_QUEUE_NAME } from '../src/constants';

const PASSWORD = 'Str0ng!Passw0rd';
const RUN = `ttw111${Date.now()}`;
const REASON = 'Repeated breach of the marketplace rules';
const DAY = 86_400_000;

/** TTW-111: suspend and reinstate accounts. Real PostgreSQL, Redis and HTTP; Paystack is stubbed. */
describe('Admin account suspension (TTW-111)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  let payouts: PayoutsService;
  let runs: PayoutRunsService;
  let transfer: jest.SpyInstance;
  let admin: { id: string; accessToken: string };
  let counter = 0;

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);
    payouts = app.get(PayoutsService);
    runs = app.get(PayoutRunsService);
    jest
      .spyOn(
        app.get<Queue>(getQueueToken(MAIL_QUEUE_NAME), { strict: false }),
        'add',
      )
      .mockResolvedValue({} as never);
    transfer = jest.spyOn(payouts, 'initiateTransfer');
    admin = await signedInAdmin([
      'users.view',
      'users.manage',
      'campaigns.review',
    ]);
  });

  beforeEach(async () => {
    await resetAuthIpRateLimits();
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
    data: { role?: UserRole; status?: UserStatus; adminRoleId?: string } = {},
  ) {
    counter += 1;
    return prisma.user.create({
      data: {
        email: `${RUN}-${label}-${counter}@example.com`,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role: data.role ?? UserRole.CUSTOMER,
        status: data.status ?? UserStatus.ACTIVE,
        firstName: 'Ada',
        lastName: label,
        phone: '+2348030000000',
        adminRoleId: data.adminRoleId,
        emailVerifiedAt: new Date(),
      },
    });
  }

  async function signedInAdmin(permissions: string[]) {
    counter += 1;
    const role = await prisma.adminRole.create({
      data: {
        name: `${RUN}-role-${counter}`,
        permissions: {
          create: permissions.map((permission) => ({ permission })),
        },
      },
    });
    const user = await makeUser('admin', {
      role: UserRole.ADMIN,
      adminRoleId: role.id,
    });
    const challenge = await authService.login(
      { email: user.email, password: PASSWORD },
      AuthSurface.ADMIN,
    );
    if (!isMfaChallengeResponse(challenge)) throw new Error('expected MFA');
    const enrollment = await authService.adminMfaEnrollStart(
      challenge.mfa_token,
    );
    const session = await authService.adminMfaEnrollConfirm(
      challenge.mfa_token,
      generateTotpCode(enrollment.secret),
    );
    return { id: user.id, accessToken: session.access_token };
  }

  /** An organiser who passes every payout eligibility gate. */
  async function makeOrganiser() {
    const user = await makeUser('organiser', { role: UserRole.ORGANIZER });
    await prisma.organizerApplication.create({
      data: {
        userId: user.id,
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
        userId: user.id,
        bankCode: '058',
        accountName: 'Ada Organiser',
        accountNumber: '0123456789',
        recipientCode: `${RUN}-rcp-${counter}`,
        status: PayoutProfileStatus.VERIFIED,
        bankResolutionStatus: 'STUB_MATCH',
        isDefault: true,
      },
    });
    return { ...user, profile };
  }

  type Organiser = Awaited<ReturnType<typeof makeOrganiser>>;

  async function makeCampaign(
    organiser: { id: string },
    status: CampaignStatus = CampaignStatus.ACTIVE,
    extra: { endDate?: Date; balance?: number } = {},
  ) {
    counter += 1;
    const campaign = await prisma.campaign.create({
      data: {
        organizerId: organiser.id,
        title: `Campaign ${counter}`,
        slug: `${RUN}-c-${counter}`,
        description: 'd',
        story: 's',
        status,
        approvedRevision: 1,
        endDate: extra.endDate ?? new Date(Date.now() + 30 * DAY),
      },
    });
    if (extra.balance) {
      await prisma.campaignBalanceLedgerEntry.create({
        data: {
          campaignId: campaign.id,
          entryType: LedgerEntryType.PAYMENT_SETTLED,
          amount: extra.balance,
          currency: 'NGN',
          availableAt: new Date(Date.now() - DAY),
        },
      });
    }
    return campaign;
  }

  async function makeRun(status: PayoutRunStatus) {
    return prisma.payoutRun.create({
      data: {
        scheduledFor: new Date(),
        cutoffAt: new Date(),
        mode: PayoutMode.MANUAL,
        status,
      },
    });
  }

  async function makePayout(
    organiser: Organiser,
    campaignId: string,
    status: PayoutStatus,
    extra: { runId?: string; manual?: boolean; amount?: number } = {},
  ) {
    return prisma.payout.create({
      data: {
        campaignId,
        recipientUserId: organiser.id,
        payoutRunId: extra.runId,
        status,
        currency: 'NGN',
        amount: extra.amount ?? 1000,
        isManualAdjustment: extra.manual ?? false,
        snapshotBankCode: '058',
        snapshotAccountName: 'Ada Organiser',
        snapshotRecipientCode: organiser.profile.recipientCode,
        snapshotProfileId: organiser.profile.id,
        snapshotDestinationVersion: 1,
      },
    });
  }

  async function makeOrder(
    buyer: { id: string },
    status: OrderStatus,
    campaignId?: string,
  ) {
    const address = await prisma.address.create({
      data: {
        userId: buyer.id,
        recipientName: 'Ada',
        phone: '+2348031111111',
        addressLine1: '1 Main Street',
        city: 'Ikeja',
        state: 'Lagos',
      },
    });
    return prisma.order.create({
      data: {
        userId: buyer.id,
        campaignId,
        shippingAddressId: address.id,
        status,
        paymentStatus:
          status === OrderStatus.PENDING_PAYMENT
            ? PaymentStatus.PENDING
            : PaymentStatus.SUCCEEDED,
        subtotalAmount: 5000,
        totalAmount: 5000,
        shipLine1: '1 Main Street',
        shipCity: 'Ikeja',
        shipState: 'Lagos',
        expiresAt: new Date(Date.now() + DAY),
      },
    });
  }

  // ---------------------------------------------------------------- calls

  const server = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  const overview = (userId: string, token = admin.accessToken) =>
    server().get(`/v1/admin/users/${userId}/suspension`).set(as(token));
  const suspend = (
    userId: string,
    body: Record<string, unknown> = {},
    token = admin.accessToken,
  ) =>
    server()
      .post(`/v1/admin/users/${userId}/suspend`)
      .set(as(token))
      .send({ reason: REASON, orderPolicy: 'FREEZE', ...body });
  const reinstate = (
    userId: string,
    body: Record<string, unknown> = {},
    token = admin.accessToken,
  ) =>
    server()
      .post(`/v1/admin/users/${userId}/reinstate`)
      .set(as(token))
      .send({ reason: REASON, ...body });
  const release = (userId: string, body: Record<string, unknown>) =>
    server()
      .post(`/v1/admin/users/${userId}/release`)
      .set(as(admin.accessToken))
      .send(body);
  const changeRole = (userId: string, body: Record<string, unknown>) =>
    server()
      .patch(`/v1/admin/users/${userId}/role`)
      .set(as(admin.accessToken))
      .send(body);

  const payoutStatus = async (id: string) =>
    (await prisma.payout.findUniqueOrThrow({ where: { id } })).status;
  const campaignStatus = async (id: string) =>
    (await prisma.campaign.findUniqueOrThrow({ where: { id } })).status;
  const ledger = (campaignId: string) =>
    prisma.campaignBalanceLedgerEntry.findMany({
      where: { campaignId },
      select: { id: true, amount: true },
      orderBy: { id: 'asc' },
    });

  // ---------------------------------------------------------------- tests

  describe('who may suspend whom', () => {
    it('needs users.manage', async () => {
      const viewer = await signedInAdmin(['users.view']);
      const user = await makeUser('target');
      await suspend(user.id, {}, viewer.accessToken).expect(403);
      await reinstate(user.id, {}, viewer.accessToken).expect(403);
      await overview(user.id, viewer.accessToken).expect(403);
    });

    it('never suspends an admin or yourself', async () => {
      const other = await signedInAdmin(['users.view']);
      await suspend(other.id).expect(404);
      await suspend(admin.id).expect(404);
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: other.id } }))
          .status,
      ).toBe(UserStatus.ACTIVE);
    });

    it('needs a reason of 10 to 500 characters and an order choice', async () => {
      const user = await makeUser('target');
      await suspend(user.id, { reason: 'too short' }).expect(400);
      await suspend(user.id, { reason: ' '.repeat(20) }).expect(400);
      await suspend(user.id, { reason: 'x'.repeat(501) }).expect(400);
      await suspend(user.id, { orderPolicy: undefined }).expect(400);
    });
  });

  describe('a suspended customer', () => {
    it('loses every session at once, cannot sign in, and is audited', async () => {
      const user = await makeUser('customer');
      const login = () =>
        authService.login(
          { email: user.email, password: PASSWORD },
          AuthSurface.CUSTOMER,
        );
      const session = (await login()) as { access_token: string };
      await server()
        .get('/v1/auth/me')
        .set(as(session.access_token))
        .expect(200);

      await suspend(user.id).expect(201);

      await server()
        .get('/v1/auth/me')
        .set(as(session.access_token))
        .expect(401);
      await expect(login()).rejects.toThrow();
      expect(
        await prisma.authSession.count({
          where: { userId: user.id, revokedAt: null },
        }),
      ).toBe(0);
      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { entityId: user.id, actorUserId: admin.id },
      });
      expect(JSON.stringify(audit)).toContain(REASON);
    });

    it('cannot be suspended twice, one call after the other or at once', async () => {
      const user = await makeUser('customer');
      await suspend(user.id).expect(201);
      await suspend(user.id).expect(409);

      const second = await makeUser('customer');
      const results = await Promise.all(
        Array.from({ length: 5 }, () => suspend(second.id)),
      );
      expect(results.map((r) => r.status).sort()).toEqual([
        201, 409, 409, 409, 409,
      ]);
      expect(
        await prisma.accountSuspension.count({
          where: { userId: second.id, liftedAt: null },
        }),
      ).toBe(1);
    });

    it('can be reinstated once', async () => {
      const user = await makeUser('customer');
      await suspend(user.id).expect(201);
      const results = await Promise.all([
        reinstate(user.id),
        reinstate(user.id),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: user.id } }))
          .status,
      ).toBe(UserStatus.ACTIVE);
    });
  });

  describe('what a suspension freezes', () => {
    it('shows the open business before confirming', async () => {
      const organiser = await makeOrganiser();
      const campaign = await makeCampaign(organiser);
      const run = await makeRun(PayoutRunStatus.DRAFT);
      const draft = await makePayout(
        organiser,
        campaign.id,
        PayoutStatus.DRAFT,
        {
          runId: run.id,
        },
      );
      const sent = await makePayout(
        organiser,
        campaign.id,
        PayoutStatus.INITIATED,
      );
      const order = await makeOrder(
        await makeUser('buyer'),
        OrderStatus.PAID,
        campaign.id,
      );

      const res = await overview(organiser.id).expect(200);

      expect(res.body.suspension).toBeNull();
      expect(res.body.campaigns).toEqual([
        expect.objectContaining({ id: campaign.id, status: 'ACTIVE' }),
      ]);
      expect(res.body.payouts).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: draft.id, state: 'NOT_SENT' }),
          expect.objectContaining({ id: sent.id, state: 'SENT' }),
        ]),
      );
      expect(res.body.orders).toEqual([
        expect.objectContaining({ id: order.id, relation: 'CAMPAIGN' }),
      ]);
    });

    it('pauses active campaigns, cancels unsent run lines, writes no ledger entry and deletes nothing', async () => {
      const organiser = await makeOrganiser();
      const other = await makeOrganiser();
      const active = await makeCampaign(organiser, CampaignStatus.ACTIVE, {
        balance: 10_000,
      });
      const draftCampaign = await makeCampaign(organiser, CampaignStatus.DRAFT);
      const otherCampaign = await makeCampaign(other, CampaignStatus.ACTIVE, {
        balance: 10_000,
      });
      const draftRun = await makeRun(PayoutRunStatus.DRAFT);
      const shared = await makeRun(PayoutRunStatus.APPROVED);
      const draft = await makePayout(organiser, active.id, PayoutStatus.DRAFT, {
        runId: draftRun.id,
      });
      const queued = await makePayout(
        organiser,
        active.id,
        PayoutStatus.QUEUED,
        {
          runId: shared.id,
        },
      );
      const otherLine = await makePayout(
        other,
        otherCampaign.id,
        PayoutStatus.QUEUED,
        { runId: shared.id },
      );
      const sent = await makePayout(
        organiser,
        active.id,
        PayoutStatus.INITIATED,
      );
      const manual = await makePayout(
        organiser,
        active.id,
        PayoutStatus.PENDING_APPROVAL,
        { manual: true },
      );
      const before = await ledger(active.id);

      await suspend(organiser.id).expect(201);

      expect(await campaignStatus(active.id)).toBe(CampaignStatus.PAUSED);
      expect(await campaignStatus(draftCampaign.id)).toBe(CampaignStatus.DRAFT);
      expect(await campaignStatus(otherCampaign.id)).toBe(
        CampaignStatus.ACTIVE,
      );
      expect(await payoutStatus(draft.id)).toBe(PayoutStatus.CANCELLED);
      expect(await payoutStatus(queued.id)).toBe(PayoutStatus.CANCELLED);
      expect(await payoutStatus(otherLine.id)).toBe(PayoutStatus.QUEUED);
      expect(await payoutStatus(sent.id)).toBe(PayoutStatus.INITIATED);
      expect(await payoutStatus(manual.id)).toBe(PayoutStatus.PENDING_APPROVAL);
      expect(await ledger(active.id)).toEqual(before);
      // A run with nothing left to send is closed; a shared one stays open.
      expect(
        (
          await prisma.payoutRun.findUniqueOrThrow({
            where: { id: draftRun.id },
          })
        ).status,
      ).toBe(PayoutRunStatus.CANCELLED);
      expect(
        (await prisma.payoutRun.findUniqueOrThrow({ where: { id: shared.id } }))
          .status,
      ).toBe(PayoutRunStatus.APPROVED);

      const res = await overview(organiser.id).expect(200);
      expect(res.body.frozen.campaigns).toEqual([
        expect.objectContaining({ id: active.id, resumable: true }),
      ]);
      expect(
        res.body.frozen.payouts.map((p: { id: string }) => p.id).sort(),
      ).toEqual([draft.id, queued.id, manual.id].sort());

      // The other organiser is still paid from the shared run.
      await runs.executePayoutRun(shared.id);
      expect(await payoutStatus(otherLine.id)).toBe(PayoutStatus.INITIATED);
      expect(await payoutStatus(queued.id)).toBe(PayoutStatus.CANCELLED);
      expect(transfer).toHaveBeenCalledTimes(1);
    });

    it('does not let one suspended recipient block the approval of a run', async () => {
      const organiser = await makeOrganiser();
      const other = await makeOrganiser();
      const campaign = await makeCampaign(organiser);
      const otherCampaign = await makeCampaign(other, CampaignStatus.ACTIVE, {
        balance: 10_000,
      });
      const run = await makeRun(PayoutRunStatus.DRAFT);
      const mine = await makePayout(
        organiser,
        campaign.id,
        PayoutStatus.DRAFT,
        {
          runId: run.id,
        },
      );
      const theirs = await makePayout(
        other,
        otherCampaign.id,
        PayoutStatus.DRAFT,
        { runId: run.id },
      );
      await suspend(organiser.id).expect(201);

      await runs.approvePayoutRun(run.id, admin.id);

      expect(await payoutStatus(mine.id)).toBe(PayoutStatus.CANCELLED);
      expect(await payoutStatus(theirs.id)).toBe(PayoutStatus.QUEUED);
    });

    it('refuses every way of sending money to a suspended organiser', async () => {
      const organiser = await makeOrganiser();
      const campaign = await makeCampaign(organiser, CampaignStatus.ACTIVE, {
        balance: 10_000,
      });
      const run = await makeRun(PayoutRunStatus.EXECUTING);
      const failed = await makePayout(
        organiser,
        campaign.id,
        PayoutStatus.FAILED,
        {
          runId: run.id,
        },
      );
      const manual = await makePayout(
        organiser,
        campaign.id,
        PayoutStatus.PENDING_APPROVAL,
        { manual: true },
      );
      await suspend(organiser.id).expect(201);
      // A line that appeared after the suspension (a run being prepared at the same moment).
      const late = await makePayout(
        organiser,
        campaign.id,
        PayoutStatus.QUEUED,
        {
          runId: run.id,
        },
      );
      const before = await ledger(campaign.id);
      const count = await prisma.payout.count({
        where: { recipientUserId: organiser.id },
      });

      await expect(runs.executeSinglePayout(late.id)).rejects.toThrow();
      await expect(runs.retryPayout(failed.id)).rejects.toThrow();
      await expect(payouts.initiatePayout(campaign.id, 500)).rejects.toThrow();
      await expect(
        payouts.approveManualAdjustment(manual.id, admin.id),
      ).rejects.toThrow();

      expect(transfer).not.toHaveBeenCalled();
      expect(await ledger(campaign.id)).toEqual(before);
      expect(await payoutStatus(failed.id)).toBe(PayoutStatus.FAILED);
      expect(await payoutStatus(manual.id)).toBe(PayoutStatus.PENDING_APPROVAL);
      expect(
        await prisma.payout.count({
          where: { recipientUserId: organiser.id },
        }),
      ).toBe(count);
    });

    it('leaves a transfer already on its way alone, and reports it as sent', async () => {
      const organiser = await makeOrganiser();
      const campaign = await makeCampaign(organiser, CampaignStatus.ACTIVE, {
        balance: 10_000,
      });
      const run = await makeRun(PayoutRunStatus.APPROVED);
      const line = await makePayout(
        organiser,
        campaign.id,
        PayoutStatus.QUEUED,
        {
          runId: run.id,
        },
      );
      let answer!: () => void;
      let reached!: () => void;
      const atPaystack = new Promise<void>((resolve) => (reached = resolve));
      transfer.mockImplementation(async () => {
        reached();
        await new Promise<void>((resolve) => (answer = resolve));
        return { reference: `${RUN}-slow-${line.id}` };
      });

      const sending = runs.executeSinglePayout(line.id);
      await atPaystack;
      const res = await suspend(organiser.id).expect(201);
      answer();
      await sending;

      expect(res.body.payouts).toEqual([
        expect.objectContaining({ id: line.id, state: 'SENT' }),
      ]);
      expect(await payoutStatus(line.id)).toBe(PayoutStatus.INITIATED);
    });

    it('either sends a payout or cancels it when both happen at once, never both', async () => {
      for (let i = 0; i < 6; i += 1) {
        const organiser = await makeOrganiser();
        const campaign = await makeCampaign(organiser, CampaignStatus.ACTIVE, {
          balance: 10_000,
        });
        const run = await makeRun(PayoutRunStatus.APPROVED);
        const line = await makePayout(
          organiser,
          campaign.id,
          PayoutStatus.QUEUED,
          { runId: run.id },
        );
        transfer.mockClear();

        const [sent, suspended] = await Promise.allSettled([
          runs.executeSinglePayout(line.id),
          suspend(organiser.id).then((r) => r.status),
        ]);

        expect(suspended).toEqual({ status: 'fulfilled', value: 201 });
        const status = await payoutStatus(line.id);
        const reserved = await prisma.campaignBalanceLedgerEntry.count({
          where: { payoutId: line.id },
        });
        if (transfer.mock.calls.length === 1) {
          expect(sent.status).toBe('fulfilled');
          expect(status).toBe(PayoutStatus.INITIATED);
          expect(reserved).toBe(1);
        } else {
          expect(sent.status).toBe('rejected');
          expect(status).toBe(PayoutStatus.CANCELLED);
          expect(reserved).toBe(0);
        }
      }
    });

    it('refuses to resume or activate a campaign of a suspended organiser', async () => {
      const organiser = await makeOrganiser();
      const campaign = await makeCampaign(organiser);
      const inReview = await makeCampaign(organiser, CampaignStatus.REVIEW);
      await suspend(organiser.id).expect(201);

      await server()
        .post(`/v1/admin/campaigns/${campaign.id}/resume`)
        .set(as(admin.accessToken))
        .expect(400);
      await server()
        .post(`/v1/admin/campaigns/${inReview.id}/activate`)
        .set(as(admin.accessToken))
        .send({})
        .expect(400);
      expect(await campaignStatus(campaign.id)).toBe(CampaignStatus.PAUSED);
      expect(await campaignStatus(inReview.id)).toBe(CampaignStatus.REVIEW);
    });
  });

  describe('paid orders', () => {
    it('are blocked from preparation and shipping when the admin freezes them', async () => {
      const organiser = await makeOrganiser();
      const campaign = await makeCampaign(organiser);
      const buyer = await makeUser('buyer');
      const paid = await makeOrder(buyer, OrderStatus.PAID, campaign.id);
      const processing = await makeOrder(
        buyer,
        OrderStatus.PROCESSING,
        campaign.id,
      );
      const unpaid = await makeOrder(
        buyer,
        OrderStatus.PENDING_PAYMENT,
        campaign.id,
      );
      const orderAdmin = await signedInAdmin(['orders.view', 'orders.manage']);
      await suspend(organiser.id, { orderPolicy: 'FREEZE' }).expect(201);
      // Paid after the suspension: frozen all the same.
      const late = await makeOrder(buyer, OrderStatus.PAID, campaign.id);

      for (const order of [paid, late]) {
        await server()
          .patch(`/v1/admin/orders/${order.id}`)
          .set(as(orderAdmin.accessToken))
          .send({ status: 'PROCESSING' })
          .expect(409);
      }
      await server()
        .post(`/v1/admin/orders/${processing.id}/shipments`)
        .set(as(orderAdmin.accessToken))
        .send({ carrierCode: 'MANUAL' })
        .expect(409);

      const session = (await authService.login(
        { email: buyer.email, password: PASSWORD },
        AuthSurface.CUSTOMER,
      )) as { access_token: string };
      const pay = await server()
        .post(`/v1/orders/${unpaid.id}/initiate-payment`)
        .set(as(session.access_token))
        .send({})
        .expect(400);
      expect(pay.body.code).toBe('ORDER_CAMPAIGN_UNAVAILABLE');

      // Still frozen after lifting, until the admin releases it.
      await reinstate(organiser.id, { orderIds: [late.id] }).expect(201);
      const advance = (id: string) =>
        server()
          .patch(`/v1/admin/orders/${id}`)
          .set(as(orderAdmin.accessToken))
          .send({ status: 'PROCESSING' });
      await advance(late.id).expect(200);
      await advance(paid.id).expect(409);
      await release(organiser.id, { orderIds: [paid.id] }).expect(201);
      await advance(paid.id).expect(200);
    });

    it('freezes the purchases of a suspended customer too', async () => {
      const buyer = await makeUser('buyer');
      const paid = await makeOrder(buyer, OrderStatus.PAID);
      const orderAdmin = await signedInAdmin(['orders.manage']);
      await suspend(buyer.id, { orderPolicy: 'FREEZE' }).expect(201);
      await server()
        .patch(`/v1/admin/orders/${paid.id}`)
        .set(as(orderAdmin.accessToken))
        .send({ status: 'PROCESSING' })
        .expect(409);
    });

    it('carry on when the admin chooses to deliver them', async () => {
      const buyer = await makeUser('buyer');
      const paid = await makeOrder(buyer, OrderStatus.PAID);
      const orderAdmin = await signedInAdmin(['orders.manage']);
      await suspend(buyer.id, { orderPolicy: 'DELIVER' }).expect(201);
      await server()
        .patch(`/v1/admin/orders/${paid.id}`)
        .set(as(orderAdmin.accessToken))
        .send({ status: 'PROCESSING' })
        .expect(200);
    });
  });

  describe('lifting a suspension', () => {
    it('restarts nothing by itself and only what the admin picks, when it still can', async () => {
      const organiser = await makeOrganiser();
      const first = await makeCampaign(organiser);
      const expired = await makeCampaign(organiser);
      await suspend(organiser.id).expect(201);
      await prisma.campaign.update({
        where: { id: expired.id },
        data: { endDate: new Date(Date.now() - DAY) },
      });

      const res = await reinstate(organiser.id, {
        campaignIds: [expired.id],
      }).expect(201);

      expect(res.body.resumed).toEqual([]);
      expect(res.body.failed).toEqual([
        expect.objectContaining({ id: expired.id }),
      ]);
      expect(await campaignStatus(first.id)).toBe(CampaignStatus.PAUSED);
      expect(await campaignStatus(expired.id)).toBe(CampaignStatus.PAUSED);
      const list = res.body.overview.frozen.campaigns;
      expect(list).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ id: first.id, resumable: true }),
          expect.objectContaining({ id: expired.id, resumable: false }),
        ]),
      );
    });

    it('needs campaigns.review to restart a campaign, and changes nothing without it', async () => {
      const manager = await signedInAdmin(['users.view', 'users.manage']);
      const organiser = await makeOrganiser();
      const campaign = await makeCampaign(organiser);
      await suspend(organiser.id).expect(201);

      await reinstate(
        organiser.id,
        { campaignIds: [campaign.id] },
        manager.accessToken,
      ).expect(403);

      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: organiser.id } }))
          .status,
      ).toBe(UserStatus.SUSPENDED);
    });
  });

  describe('restarting and remaining paths', () => {
    it('restarts a picked campaign that is still allowed to run, then drops it from the list', async () => {
      const organiser = await makeOrganiser();
      const campaign = await makeCampaign(organiser);
      await suspend(organiser.id).expect(201);
      await reinstate(organiser.id).expect(201);
      expect(await campaignStatus(campaign.id)).toBe(CampaignStatus.PAUSED);
      // Readiness itself (offers, designs, prices) is covered by the campaign suites.
      const ready = jest
        .spyOn(app.get(CampaignReadinessService), 'evaluate')
        .mockResolvedValue({ ready: true, blockers: [] } as never);

      const res = await release(organiser.id, {
        campaignIds: [campaign.id],
      }).expect(201);
      ready.mockRestore();

      expect(res.body.resumed).toEqual([campaign.id]);
      expect(res.body.overview.frozen.campaigns).toEqual([]);
      expect(await campaignStatus(campaign.id)).toBe(CampaignStatus.ACTIVE);
      // Restarting it again is refused: it is no longer frozen.
      const again = await release(organiser.id, {
        campaignIds: [campaign.id],
      }).expect(201);
      expect(again.body.failed).toEqual([
        expect.objectContaining({ id: campaign.id }),
      ]);
    });

    it('does not dispatch a parcel that has not left when orders are frozen', async () => {
      const buyer = await makeUser('buyer');
      const order = await makeOrder(buyer, OrderStatus.PROCESSING);
      const orderAdmin = await signedInAdmin(['orders.manage']);
      const shipment = await server()
        .post(`/v1/admin/orders/${order.id}/shipments`)
        .set(as(orderAdmin.accessToken))
        .send({ carrierCode: 'MANUAL' })
        .expect(201);
      await suspend(buyer.id).expect(201);

      await server()
        .patch(`/v1/admin/shipments/${(shipment.body as { id: string }).id}`)
        .set(as(orderAdmin.accessToken))
        .send({
          status: 'DISPATCHED',
          trackingNumber: `${RUN}-track`,
          idempotencyKey: `${RUN}-dispatch`,
        })
        .expect(409);
    });

    it('sends a manual adjustment once when two admins approve it at once', async () => {
      const organiser = await makeOrganiser();
      const campaign = await makeCampaign(organiser, CampaignStatus.ACTIVE, {
        balance: 10_000,
      });
      const manual = await makePayout(
        organiser,
        campaign.id,
        PayoutStatus.PENDING_APPROVAL,
        { manual: true },
      );

      const results = await Promise.allSettled([
        payouts.approveManualAdjustment(manual.id, admin.id),
        payouts.approveManualAdjustment(manual.id, admin.id),
      ]);

      expect(results.map((r) => r.status).sort()).toEqual([
        'fulfilled',
        'rejected',
      ]);
      expect(transfer).toHaveBeenCalledTimes(1);
      expect(await payoutStatus(manual.id)).toBe(PayoutStatus.INITIATED);
    });

    it('puts a manual adjustment back to awaiting approval when Paystack refuses it', async () => {
      const organiser = await makeOrganiser();
      const campaign = await makeCampaign(organiser);
      const manual = await makePayout(
        organiser,
        campaign.id,
        PayoutStatus.PENDING_APPROVAL,
        { manual: true },
      );
      transfer.mockRejectedValue(new Error('refused'));

      await expect(
        payouts.approveManualAdjustment(manual.id, admin.id),
      ).rejects.toThrow('refused');

      expect(await payoutStatus(manual.id)).toBe(PayoutStatus.PENDING_APPROVAL);
      expect(await ledger(campaign.id)).toEqual([]);
    });

    it('never leaves a campaign live when activation and suspension happen at once', async () => {
      const ready = jest
        .spyOn(app.get(CampaignReadinessService), 'evaluate')
        .mockResolvedValue({ ready: true, blockers: [] } as never);
      for (let i = 0; i < 6; i += 1) {
        const organiser = await makeOrganiser();
        const campaign = await makeCampaign(organiser, CampaignStatus.PAUSED);
        await Promise.allSettled([
          server()
            .post(`/v1/admin/campaigns/${campaign.id}/resume`)
            .set(as(admin.accessToken))
            .then((r) => r.status),
          suspend(organiser.id).then((r) => r.status),
        ]);
        expect(await campaignStatus(campaign.id)).toBe(CampaignStatus.PAUSED);
      }
      ready.mockRestore();
    });
  });

  describe('review findings', () => {
    it('lets the next run pay a payout the suspension cancelled, on an ended or paused campaign', async () => {
      const organiser = await makeOrganiser();
      const ended = await makeCampaign(organiser, CampaignStatus.ENDED, {
        balance: 10_000,
      });
      const paused = await makeCampaign(organiser, CampaignStatus.ACTIVE, {
        balance: 10_000,
      });
      // Ended with money, but nothing was cancelled on it: runs leave it as before.
      const untouched = await makeCampaign(organiser, CampaignStatus.ENDED, {
        balance: 10_000,
      });
      const run = await makeRun(PayoutRunStatus.DRAFT);
      for (const campaign of [ended, paused]) {
        await makePayout(organiser, campaign.id, PayoutStatus.DRAFT, {
          runId: run.id,
          amount: 10_000,
        });
      }
      const listed = async () =>
        (await runs.previewPayoutRun()).items
          .map((item) => item.campaignId)
          .filter((id) => [ended.id, paused.id, untouched.id].includes(id))
          .sort();

      await suspend(organiser.id).expect(201);
      expect(await listed()).toEqual([]);

      await reinstate(organiser.id).expect(201);

      expect(await listed()).toEqual([ended.id, paused.id].sort());
    });

    it('stops the exception once the cancelled money has been paid again', async () => {
      const organiser = await makeOrganiser();
      const campaign = await makeCampaign(organiser, CampaignStatus.ACTIVE, {
        balance: 10_000,
      });
      const run = await makeRun(PayoutRunStatus.DRAFT);
      await makePayout(organiser, campaign.id, PayoutStatus.DRAFT, {
        runId: run.id,
        amount: 10_000,
      });
      const listed = async () =>
        (await runs.previewPayoutRun()).items.some(
          (item) => item.campaignId === campaign.id,
        );
      await suspend(organiser.id).expect(201);
      await reinstate(organiser.id).expect(201);
      expect(await listed()).toBe(true);

      // A later run paid it; the campaign stays paused, say after a complaint.
      await makePayout(organiser, campaign.id, PayoutStatus.SUCCEEDED, {
        amount: 10_000,
      });

      expect(await listed()).toBe(false);
    });

    it('frees an order for good once both accounts are back and one releases it', async () => {
      const organiser = await makeOrganiser();
      const campaign = await makeCampaign(organiser);
      const buyer = await makeUser('buyer');
      const order = await makeOrder(buyer, OrderStatus.PAID, campaign.id);
      await suspend(organiser.id).expect(201);
      await suspend(buyer.id).expect(201);
      await reinstate(organiser.id).expect(201);
      await reinstate(buyer.id).expect(201);

      const res = await release(buyer.id, { orderIds: [order.id] }).expect(201);

      expect(res.body.failed).toEqual([]);
      expect(
        await prisma.accountSuspensionItem.count({
          where: { targetId: order.id, releasedAt: null },
        }),
      ).toBe(0);
    });

    it('journals a campaign restarted from the account', async () => {
      const organiser = await makeOrganiser();
      const campaign = await makeCampaign(organiser);
      await suspend(organiser.id).expect(201);
      const ready = jest
        .spyOn(app.get(CampaignReadinessService), 'evaluate')
        .mockResolvedValue({ ready: true, blockers: [] } as never);
      await reinstate(organiser.id, { campaignIds: [campaign.id] }).expect(201);
      ready.mockRestore();

      expect(
        await prisma.auditLog.count({
          where: {
            eventName: 'admin.user.suspension_released',
            entityId: organiser.id,
          },
        }),
      ).toBe(1);
    });

    it('keeps an order listed while the other account on it is still suspended', async () => {
      const organiser = await makeOrganiser();
      const campaign = await makeCampaign(organiser);
      const buyer = await makeUser('buyer');
      const order = await makeOrder(buyer, OrderStatus.PAID, campaign.id);
      await suspend(organiser.id).expect(201);
      await suspend(buyer.id).expect(201);

      const res = await reinstate(buyer.id, { orderIds: [order.id] }).expect(
        201,
      );

      expect(res.body.failed).toEqual([
        expect.objectContaining({ id: order.id }),
      ]);
      expect(res.body.overview.frozen.orders).toEqual([
        expect.objectContaining({ id: order.id }),
      ]);
    });

    it('does not revive a session that slipped in during the suspension', async () => {
      const user = await makeUser('customer');
      await suspend(user.id).expect(201);
      // What a sign-in racing the suspension would leave behind.
      await prisma.authSession.create({
        data: {
          userId: user.id,
          authSurface: AuthSurface.CUSTOMER,
          refreshTokenHash: `${RUN}-late-${user.id}`,
          expiresAt: new Date(Date.now() + DAY),
        },
      });

      await reinstate(user.id).expect(201);

      expect(
        await prisma.authSession.count({
          where: { userId: user.id, revokedAt: null },
        }),
      ).toBe(0);
    });

    it('forgets the suspension of a campaign resumed from the campaigns page', async () => {
      const organiser = await makeOrganiser();
      const campaign = await makeCampaign(organiser);
      await suspend(organiser.id).expect(201);
      await reinstate(organiser.id).expect(201);
      const ready = jest
        .spyOn(app.get(CampaignReadinessService), 'evaluate')
        .mockResolvedValue({ ready: true, blockers: [] } as never);
      await server()
        .post(`/v1/admin/campaigns/${campaign.id}/resume`)
        .set(as(admin.accessToken))
        .expect(200);
      ready.mockRestore();
      // Paused again later, for another reason.
      await prisma.campaign.update({
        where: { id: campaign.id },
        data: { status: CampaignStatus.PAUSED },
      });

      const res = await overview(organiser.id).expect(200);

      expect(res.body.frozen.campaigns).toEqual([]);
    });
  });

  describe('turning an organiser back into a customer', () => {
    const toCustomer = { role: 'CUSTOMER', reason: REASON };

    it('needs a reason', async () => {
      const organiser = await makeOrganiser();
      await changeRole(organiser.id, { role: 'CUSTOMER' }).expect(400);
    });

    it.each([
      ['an active campaign', CampaignStatus.ACTIVE, {}],
      ['a paused campaign', CampaignStatus.PAUSED, {}],
      ['a campaign in review', CampaignStatus.REVIEW, {}],
      ['campaign money still owed', CampaignStatus.ENDED, { balance: 500 }],
    ])('is refused with %s', async (_label, status, extra) => {
      const organiser = await makeOrganiser();
      await makeCampaign(organiser, status, extra);
      await changeRole(organiser.id, toCustomer).expect(409);
      expect(
        (await prisma.user.findUniqueOrThrow({ where: { id: organiser.id } }))
          .role,
      ).toBe(UserRole.ORGANIZER);
    });

    it('is refused with an unfinished payout', async () => {
      const organiser = await makeOrganiser();
      const campaign = await makeCampaign(organiser, CampaignStatus.ENDED);
      await makePayout(organiser, campaign.id, PayoutStatus.INITIATED);
      await changeRole(organiser.id, toCustomer).expect(409);
    });

    it('withdraws the approved application, so the person has to apply again', async () => {
      const organiser = await makeOrganiser();
      await makeCampaign(organiser, CampaignStatus.ENDED);
      await changeRole(organiser.id, toCustomer).expect(200);
      expect(
        await prisma.organizerApplication.count({
          where: { userId: organiser.id, status: 'APPROVED' },
        }),
      ).toBe(0);
      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { entityId: organiser.id, actorUserId: admin.id },
      });
      expect(JSON.stringify(audit)).toContain(REASON);
    });
  });
});
