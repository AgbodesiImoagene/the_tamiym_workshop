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
import { S3Service } from '../src/storage/s3.service';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { AccountPurgeService } from '../src/account-deletion/account-purge.service';
import {
  hashDesignShareToken,
  mintDesignShareToken,
} from '../src/designs/design-share.crypto';
import { designThumbnailKey } from '../src/designs/design-thumbnail';
import {
  AuthSurface,
  CampaignStatus,
  LedgerEntryType,
  MediaAssetStatus,
  MediaDerivativeType,
  MediaSourceType,
  MediaVisibility,
  ModerationStatus,
  OrderItemSnapshotSource,
  OrderStatus,
  PaymentStatus,
  PayoutStatus,
  PrivacyRequestStatus,
  PrivacyRequestType,
  SuspensionOrderPolicy,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';
import { MAIL_QUEUE_NAME } from '../src/constants';

const PASSWORD = 'Str0ng!Passw0rd';
const RUN = `ttw342${Date.now()}`;
const REASON = 'Fraudulent activity confirmed by support';
const DAY = 86_400_000;

class InMemoryS3 {
  objects = new Set<string>();
  failing = false;

  deletePrivateObject(key: string): Promise<void> {
    if (this.failing) return Promise.reject(new Error('storage down'));
    this.objects.delete(key);
    return Promise.resolve();
  }

  deleteObject(key: string): Promise<void> {
    return this.deletePrivateObject(key);
  }
}

/** TTW-342: an admin deletes and restores accounts. Real PostgreSQL, Redis and HTTP. */
describe('Admin account deletion (TTW-342)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  let purge: AccountPurgeService;
  const s3 = new InMemoryS3();
  let admin: { id: string; accessToken: string };
  let counter = 0;
  let catalogue: { productId: string; variantId: string };

  beforeAll(async () => {
    app = await createE2eApp({
      configure: (b) => b.overrideProvider(S3Service).useValue(s3),
    });
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);
    purge = app.get(AccountPurgeService);
    jest
      .spyOn(
        app.get<Queue>(getQueueToken(MAIL_QUEUE_NAME), { strict: false }),
        'add',
      )
      .mockResolvedValue({} as never);
    admin = await signedInAdmin(['users.view', 'users.delete']);

    const category = await prisma.category.create({
      data: { name: `${RUN}-cat`, slug: `${RUN}-cat` },
    });
    const product = await prisma.product.create({
      data: { categoryId: category.id, name: 'Tee', slug: `${RUN}-tee` },
    });
    const variant = await prisma.productVariant.create({
      data: { productId: product.id, name: 'M', sku: `${RUN}-sku` },
    });
    catalogue = { productId: product.id, variantId: variant.id };
  });

  beforeEach(async () => {
    await resetAuthIpRateLimits();
    s3.failing = false;
  });

  afterAll(async () => {
    await closeE2eApp(app);
  });

  // ---------------------------------------------------------------- fixtures

  async function makeUser(
    label: string,
    data: {
      role?: UserRole;
      status?: UserStatus;
      adminRoleId?: string;
      avatarKey?: string;
    } = {},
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
        avatarKey: data.avatarKey,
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

  async function makeCampaign(
    organiserId: string,
    status: CampaignStatus,
    balance?: number,
  ) {
    counter += 1;
    const campaign = await prisma.campaign.create({
      data: {
        organizerId: organiserId,
        title: `Campaign ${counter}`,
        slug: `${RUN}-c-${counter}`,
        status,
      },
    });
    if (balance) await addBalance(campaign.id, balance);
    return campaign;
  }

  function addBalance(campaignId: string, amount: number) {
    return prisma.campaignBalanceLedgerEntry.create({
      data: {
        campaignId,
        entryType: LedgerEntryType.PAYMENT_SETTLED,
        amount,
        currency: 'NGN',
        availableAt: new Date(Date.now() - DAY),
      },
    });
  }

  async function makeOrder(
    buyerId: string,
    status: OrderStatus,
    opts: {
      campaignId?: string;
      designId?: string;
      designSnapshot?: object;
    } = {},
  ) {
    const address = await prisma.address.create({
      data: {
        userId: buyerId,
        recipientName: 'Ada',
        phone: '+2348031111111',
        addressLine1: '1 Main Street',
        city: 'Ikeja',
        state: 'Lagos',
      },
    });
    return prisma.order.create({
      data: {
        userId: buyerId,
        campaignId: opts.campaignId,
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
        items: {
          create: {
            productId: catalogue.productId,
            variantId: catalogue.variantId,
            designId: opts.designId,
            campaignId: opts.campaignId,
            designSnapshot: opts.designSnapshot,
            quantity: 1,
            unitBasePrice: 5000,
            unitFinalPrice: 5000,
            productNameSnapshot: 'Tee',
            variantDisplaySnapshot: 'M',
            snapshotSource: OrderItemSnapshotSource.PURCHASE,
          },
        },
      },
    });
  }

  /** A parcel that has left for the order. */
  function dispatchShipment(orderId: string) {
    return prisma.shipment.create({
      data: {
        orderId,
        status: 'DISPATCHED',
        dispatchedAt: new Date(),
        policyVersion: 'test',
      },
    });
  }

  /** An upload of the account, with its two stored objects. */
  async function makeUpload(ownerUserId: string) {
    counter += 1;
    const asset = await prisma.mediaAsset.create({
      data: {
        sourceType: MediaSourceType.UPLOAD,
        visibility: MediaVisibility.PRIVATE,
        status: MediaAssetStatus.READY,
      },
    });
    const original = `media/${asset.id}/original.png`;
    const display = `media/${asset.id}/display.webp`;
    await prisma.mediaAsset.update({
      where: { id: asset.id },
      data: { originalKey: original },
    });
    await prisma.mediaDerivative.create({
      data: {
        assetId: asset.id,
        type: MediaDerivativeType.DISPLAY,
        key: display,
        mimeType: 'image/webp',
        sizeBytes: 10,
      },
    });
    s3.objects.add(original);
    s3.objects.add(display);
    const designAsset = await prisma.designAsset.create({
      data: { ownerUserId, mediaAssetId: asset.id },
    });
    return {
      id: designAsset.id,
      mediaAssetId: asset.id,
      keys: [original, display],
    };
  }

  const layers = (...assetIds: string[]) => ({
    views: assetIds.map((designAssetId) => ({
      layers: [{ type: 'image', data: { designAssetId } }],
    })),
  });

  async function makeDesign(
    userId: string,
    opts: { assetIds?: string[]; campaignId?: string } = {},
  ) {
    const design = await prisma.design.create({
      data: {
        userId,
        productId: catalogue.productId,
        campaignId: opts.campaignId,
        name: 'Art',
        designData: layers(...(opts.assetIds ?? [])),
      },
    });
    s3.objects.add(designThumbnailKey(design.id));
    return design;
  }

  // ---------------------------------------------------------------- calls

  const server = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const remove = (
    userId: string,
    body: Record<string, unknown> = {},
    token = admin.accessToken,
  ) =>
    server()
      .post(`/v1/admin/users/${userId}/delete`)
      .set(as(token))
      .send({ reason: REASON, ...body });
  const restore = (userId: string, token = admin.accessToken) =>
    server().post(`/v1/admin/users/${userId}/restore`).set(as(token));
  const listDeleted = (query = '', token = admin.accessToken) =>
    server().get(`/v1/admin/users/deleted?limit=50${query}`).set(as(token));

  const userRow = (id: string) =>
    prisma.user.findUniqueOrThrow({ where: { id } });
  const deletions = (userId: string) =>
    prisma.accountDeletion.findMany({ where: { userId } });
  const ORIGIN = 'http://localhost:3002';
  const login = (email: string) =>
    server()
      .post('/v1/auth/login')
      .set('Origin', ORIGIN)
      .send({ email, password: PASSWORD });
  /** The customer app reads its session from cookies. */
  const profile = (session: request.Response) =>
    server()
      .get('/v1/users/profile')
      .set('Origin', ORIGIN)
      .set('Cookie', session.headers['set-cookie']);
  /** A moment past the 90 days of an account deleted now. */
  const later = () => new Date(Date.now() + 91 * DAY);

  // ---------------------------------------------------------------- tests

  describe('who may delete', () => {
    it('needs users.delete for the three routes', async () => {
      const manager = await signedInAdmin(['users.view', 'users.manage']);
      const user = await makeUser('target');
      await remove(user.id, {}, manager.accessToken).expect(403);
      await restore(user.id, manager.accessToken).expect(403);
      await listDeleted('', manager.accessToken).expect(403);
      await server().post(`/v1/admin/users/${user.id}/delete`).expect(401);
      expect((await userRow(user.id)).status).toBe(UserStatus.ACTIVE);
    });

    it('is held by the Super admin only among the built-in roles', async () => {
      const holders = await prisma.adminRolePermission.findMany({
        where: {
          permission: 'users.delete',
          role: { isSystem: true },
        },
        select: { roleId: true },
      });
      expect(holders).toEqual([{ roleId: 'admin_role_super_admin' }]);
    });

    it('never deletes an admin, yourself or an unknown account', async () => {
      const other = await signedInAdmin(['users.view']);
      await remove(other.id).expect(404);
      await remove(admin.id).expect(400);
      await remove('nobody').expect(404);
      expect((await userRow(other.id)).status).toBe(UserStatus.ACTIVE);
    });

    it('requires a reason of 10 to 500 characters', async () => {
      const user = await makeUser('target');
      await remove(user.id, { reason: '   short   ' }).expect(400);
      await remove(user.id, { reason: 'x'.repeat(501) }).expect(400);
      await remove(user.id, { reason: undefined }).expect(400);
      expect((await userRow(user.id)).status).toBe(UserStatus.ACTIVE);
    });
  });

  describe('delete', () => {
    it('cuts access at once and leaves the data intact', async () => {
      const user = await makeUser('customer');
      const session = await login(user.email).expect(200);
      await profile(session).expect(200);

      const before = Date.now();
      const response = await remove(user.id).expect(200);

      await profile(session).expect(401);
      await login(user.email).expect(401);
      const row = await userRow(user.id);
      expect(row.status).toBe(UserStatus.DELETED);
      expect(row.email).toBe(user.email);
      expect(row.firstName).toBe('Ada');
      expect(row.passwordHash).not.toBeNull();
      expect(
        await prisma.authSession.count({
          where: { userId: user.id, revokedAt: null },
        }),
      ).toBe(0);

      const [record] = await deletions(user.id);
      const days = (record.purgeAfter.getTime() - before) / DAY;
      expect(days).toBeGreaterThan(89.9);
      expect(days).toBeLessThan(90.1);
      expect(response.body).toEqual({
        deleted: true,
        purgeAfter: record.purgeAfter.toISOString(),
      });

      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { entityId: user.id, eventName: 'admin.user.deleted' },
      });
      expect(audit.actorUserId).toBe(admin.id);
      expect(JSON.stringify(audit)).not.toContain(user.email);
    });

    it('moves the account from the list to the deleted list', async () => {
      const user = await makeUser('listed');
      await remove(user.id).expect(200);

      const active = await server()
        .get(`/v1/admin/users/page?q=${user.email}`)
        .set(as(admin.accessToken))
        .expect(200);
      expect((active.body as { total: number }).total).toBe(0);

      const deleted = await listDeleted(`&q=${user.email}`).expect(200);
      const [record] = await deletions(user.id);
      expect(deleted.body).toMatchObject({
        total: 1,
        page: 1,
        items: [
          {
            id: user.id,
            email: user.email,
            role: UserRole.CUSTOMER,
            previousStatus: UserStatus.ACTIVE,
            purgeAfter: record.purgeAfter.toISOString(),
            restorable: true,
            blockedReason: null,
          },
        ],
      });
    });

    it('keeps the e-mail reserved and sends no reset link', async () => {
      const user = await makeUser('reserved');
      await remove(user.id).expect(200);
      await server()
        .post('/v1/auth/forgot-password')
        .send({ email: user.email })
        .expect(200);
      expect(await prisma.authToken.count({ where: { userId: user.id } })).toBe(
        0,
      );
      await server().post('/v1/auth/register/start').send({
        email: user.email,
        password: PASSWORD,
        firstName: 'New',
        lastName: 'Person',
        phone: '+2348030000001',
      });
      expect(
        await prisma.pendingSignup.count({ where: { email: user.email } }),
      ).toBe(0);
    });

    it('closes public design share links until the account is restored', async () => {
      const user = await makeUser('sharer');
      const design = await makeDesign(user.id);
      await prisma.design.update({
        where: { id: design.id },
        data: { moderationStatus: ModerationStatus.APPROVED },
      });
      const token = mintDesignShareToken();
      await prisma.designShareLink.create({
        data: {
          designId: design.id,
          tokenHash: hashDesignShareToken(token),
          expiresAt: new Date(Date.now() + DAY),
          policyVersion: 'test',
        },
      });
      await server().get(`/v1/public/designs/${token}`).expect(200);
      await remove(user.id).expect(200);
      await server().get(`/v1/public/designs/${token}`).expect(404);
      await restore(user.id).expect(200);
      await server().get(`/v1/public/designs/${token}`).expect(200);
    });
  });

  describe('open business', () => {
    const cases: [string, (userId: string) => Promise<unknown>][] = [
      ['a paid order', (id) => makeOrder(id, OrderStatus.PAID)],
      ['an unpaid order', (id) => makeOrder(id, OrderStatus.PENDING_PAYMENT)],
      [
        'a partially refunded order not yet shipped',
        (id) => makeOrder(id, OrderStatus.PARTIALLY_REFUNDED),
      ],
      ['a draft campaign', (id) => makeCampaign(id, CampaignStatus.DRAFT)],
      ['an active campaign', (id) => makeCampaign(id, CampaignStatus.ACTIVE)],
      [
        'an unfinished payout',
        async (id) => {
          const campaign = await makeCampaign(id, CampaignStatus.ENDED);
          await prisma.payout.create({
            data: {
              campaignId: campaign.id,
              recipientUserId: id,
              status: PayoutStatus.PROCESSING,
              currency: 'NGN',
              amount: 100,
            },
          });
        },
      ],
      [
        "a buyer's unpaid order on an ended campaign",
        async (id) => {
          const campaign = await makeCampaign(id, CampaignStatus.ENDED);
          const buyer = await makeUser('buyer');
          const order = await makeOrder(buyer.id, OrderStatus.PENDING_PAYMENT, {
            campaignId: campaign.id,
          });
          await prisma.order.update({
            where: { id: order.id },
            data: { expiresAt: new Date(Date.now() + DAY) },
          });
        },
      ],
      [
        "a buyer's order still held by a suspension",
        async (id) => {
          const campaign = await makeCampaign(id, CampaignStatus.ENDED);
          const buyer = await makeUser('buyer');
          const order = await makeOrder(buyer.id, OrderStatus.PAID, {
            campaignId: campaign.id,
          });
          await prisma.accountSuspension.create({
            data: {
              userId: id,
              openUserId: id,
              reason: 'Held for review by support.',
              orderPolicy: 'FREEZE',
              suspendedByUserId: admin.id,
              items: {
                create: {
                  kind: 'ORDER',
                  targetId: order.id,
                  previousStatus: order.status,
                },
              },
            },
          });
        },
      ],
      [
        'money still owed on an ended campaign',
        (id) => makeCampaign(id, CampaignStatus.ENDED, 2500),
      ],
    ];

    it.each(cases)('refuses with %s', async (_label, arrange) => {
      const user = await makeUser('busy', { role: UserRole.ORGANIZER });
      await arrange(user.id);

      const response = await remove(user.id).expect(409);

      expect((response.body as { code: string }).code).toBe(
        'ACCOUNT_HAS_OPEN_BUSINESS',
      );
      expect((await userRow(user.id)).status).toBe(UserStatus.ACTIVE);
      expect(await deletions(user.id)).toHaveLength(0);
    });

    it('lets a partially refunded order go once its parcel has left', async () => {
      const user = await makeUser('shipped');
      const order = await makeOrder(user.id, OrderStatus.PARTIALLY_REFUNDED);
      await dispatchShipment(order.id);
      await remove(user.id).expect(200);
    });

    it('refuses while an erasure request is on hold', async () => {
      const user = await makeUser('held');
      await prisma.privacyRequest.create({
        data: {
          userId: user.id,
          type: PrivacyRequestType.ERASURE,
          status: PrivacyRequestStatus.HELD,
          policyVersion: 'test',
          legalHoldUntil: new Date(Date.now() + 365 * DAY),
        },
      });
      await remove(user.id).expect(409);
      expect((await userRow(user.id)).status).toBe(UserStatus.ACTIVE);
    });
  });

  describe('duplicates', () => {
    it('refuses a second deletion', async () => {
      const user = await makeUser('twice');
      await remove(user.id).expect(200);
      await remove(user.id).expect(409);
      expect(await deletions(user.id)).toHaveLength(1);
    });

    it('lets only one of two simultaneous deletions through', async () => {
      const user = await makeUser('race');
      const results = await Promise.all([remove(user.id), remove(user.id)]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await deletions(user.id)).toHaveLength(1);
      expect(
        await prisma.auditLog.count({
          where: { entityId: user.id, eventName: 'admin.user.deleted' },
        }),
      ).toBe(1);
    });
  });

  describe('restore', () => {
    it('gives the account back, without its old sessions', async () => {
      const user = await makeUser('back');
      const session = await login(user.email).expect(200);
      await remove(user.id).expect(200);

      await restore(user.id).expect(200);

      expect((await userRow(user.id)).status).toBe(UserStatus.ACTIVE);
      await profile(session).expect(401);
      await login(user.email).expect(200);
      const [record] = await deletions(user.id);
      expect(record.restoredByUserId).toBe(admin.id);
      expect(record.openUserId).toBeNull();
      await expect(
        prisma.auditLog.count({
          where: {
            entityId: user.id,
            eventName: 'admin.user.deletion_cancelled',
          },
        }),
      ).resolves.toBe(1);
      // The account can be deleted again later.
      await remove(user.id).expect(200);
    });

    it('brings a suspended account back suspended, suspension still open', async () => {
      const user = await makeUser('suspended', {
        status: UserStatus.SUSPENDED,
      });
      await prisma.accountSuspension.create({
        data: {
          userId: user.id,
          openUserId: user.id,
          reason: REASON,
          orderPolicy: SuspensionOrderPolicy.DELIVER,
          suspendedByUserId: admin.id,
        },
      });
      await remove(user.id).expect(200);
      await restore(user.id).expect(200);
      expect((await userRow(user.id)).status).toBe(UserStatus.SUSPENDED);
      await expect(
        prisma.accountSuspension.count({ where: { openUserId: user.id } }),
      ).resolves.toBe(1);
    });

    it('refuses an account that is not deleted, or restored twice', async () => {
      const user = await makeUser('plain');
      await restore(user.id).expect(404);
      await remove(user.id).expect(200);
      const results = await Promise.all([restore(user.id), restore(user.id)]);
      expect(results.filter((r) => r.status === 200)).toHaveLength(1);
      await restore(user.id).expect(404);
    });

    // Owner decision 2026-12-18: the 90 days are a minimum; restoring stays possible until the
    // erasure really starts, so an account whose erasure is blocked is never stuck.
    it('still restores after the 90 days while the erasure has not started', async () => {
      const user = await makeUser('late');
      await remove(user.id).expect(200);
      await prisma.accountDeletion.updateMany({
        where: { userId: user.id },
        data: { purgeAfter: new Date(Date.now() - 1000) },
      });
      await restore(user.id).expect(200);
      expect((await userRow(user.id)).status).toBe(UserStatus.ACTIVE);
    });
  });

  describe('scheduled erasure', () => {
    it('leaves an account alone before the 90 days', async () => {
      const user = await makeUser('early');
      await remove(user.id).expect(200);
      await purge.runOnce(new Date(Date.now() + 89 * DAY));
      expect((await userRow(user.id)).email).toBe(user.email);
    });

    it('anonymises after 90 days and keeps the records', async () => {
      const user = await makeUser('expired', { status: UserStatus.SUSPENDED });
      const order = await makeOrder(user.id, OrderStatus.DELIVERED);
      await prisma.accountSuspension.create({
        data: {
          userId: user.id,
          openUserId: user.id,
          reason: REASON,
          orderPolicy: SuspensionOrderPolicy.DELIVER,
          suspendedByUserId: admin.id,
        },
      });
      await remove(user.id).expect(200);

      await purge.runOnce(later());
      await purge.runOnce(later());

      const row = await userRow(user.id);
      expect(row.status).toBe(UserStatus.DELETED);
      expect(row.email).toBe(`deleted_${user.id}@privacy.invalid`);
      expect(row.firstName).toBe('Deleted');
      expect(row.passwordHash).toBeNull();
      const kept = await prisma.order.findUniqueOrThrow({
        where: { id: order.id },
      });
      expect(kept.shipLine1).toBe('REDACTED');
      expect(kept.totalAmount.toNumber()).toBe(5000);
      const requests = await prisma.privacyRequest.findMany({
        where: { userId: user.id },
      });
      expect(requests.map((r) => r.status)).toEqual([
        PrivacyRequestStatus.COMPLETED,
      ]);
      const [record] = await deletions(user.id);
      expect(record.erasedAt).not.toBeNull();
      expect(record.filesPurgedAt).not.toBeNull();
      await expect(
        prisma.accountSuspension.count({ where: { openUserId: user.id } }),
      ).resolves.toBe(0);
      await restore(user.id).expect(409);
      const deleted = await listDeleted(`&q=${user.id}`).expect(200);
      expect((deleted.body as { total: number }).total).toBe(0);
    });

    it('waits while money is owed, says why, then erases', async () => {
      const user = await makeUser('owed', { role: UserRole.ORGANIZER });
      const campaign = await makeCampaign(user.id, CampaignStatus.ENDED);
      await remove(user.id).expect(200);
      const entry = await addBalance(campaign.id, 900);

      await purge.runOnce(later());
      expect((await userRow(user.id)).email).toBe(user.email);
      expect((await deletions(user.id))[0].lastErrorCode).toBe('OPEN_BUSINESS');
      const listed = await listDeleted(`&q=${user.email}`).expect(200);
      expect(listed.body).toMatchObject({
        items: [{ blockedReason: 'OPEN_BUSINESS' }],
      });

      await prisma.campaignBalanceLedgerEntry.delete({
        where: { id: entry.id },
      });
      await purge.runOnce(later());
      expect((await userRow(user.id)).firstName).toBe('Deleted');
    });

    it('waits for a partially refunded order that has not shipped', async () => {
      const user = await makeUser('partial');
      await remove(user.id).expect(200);
      const order = await makeOrder(user.id, OrderStatus.PARTIALLY_REFUNDED);

      await purge.runOnce(later());
      expect((await userRow(user.id)).email).toBe(user.email);
      expect((await deletions(user.id))[0].lastErrorCode).toBe('OPEN_BUSINESS');

      await dispatchShipment(order.id);
      await purge.runOnce(later());
      expect((await userRow(user.id)).firstName).toBe('Deleted');
    });

    it('waits for the end of a legal hold', async () => {
      const user = await makeUser('legal');
      await remove(user.id).expect(200);
      await prisma.privacyRequest.create({
        data: {
          userId: user.id,
          type: PrivacyRequestType.ERASURE,
          status: PrivacyRequestStatus.HELD,
          policyVersion: 'test',
          legalHoldUntil: new Date(Date.now() + 365 * DAY),
        },
      });
      await purge.runOnce(later());
      expect((await userRow(user.id)).email).toBe(user.email);
      expect((await deletions(user.id))[0].lastErrorCode).toBe('LEGAL_HOLD');
    });

    it('erases once when two runs overlap', async () => {
      const user = await makeUser('overlap');
      await remove(user.id).expect(200);
      await Promise.all([purge.runOnce(later()), purge.runOnce(later())]);
      const requests = await prisma.privacyRequest.findMany({
        where: { userId: user.id, status: PrivacyRequestStatus.COMPLETED },
      });
      expect(requests).toHaveLength(1);
    });

    it('lets either the restoration or the erasure win, never both', async () => {
      for (let round = 0; round < 3; round += 1) {
        const user = await makeUser(`versus${round}`);
        await remove(user.id).expect(200);
        const [response] = await Promise.all([
          restore(user.id),
          purge.runOnce(later()),
        ]);
        const row = await userRow(user.id);
        if (response.status === 200) {
          expect(row.status).toBe(UserStatus.ACTIVE);
          expect(row.email).toBe(user.email);
        } else {
          expect([404, 409]).toContain(response.status);
          expect(row.status).toBe(UserStatus.DELETED);
          expect(row.firstName).toBe('Deleted');
        }
      }
    });
  });

  describe('files', () => {
    it('keeps what orders and sold campaigns need and erases the rest', async () => {
      const user = await makeUser('artist', {
        role: UserRole.ORGANIZER,
        avatarKey: `avatars/${RUN}`,
      });
      s3.objects.add(`avatars/${RUN}`);
      const buyer = await makeUser('buyer');

      const ordered = await makeUpload(user.id);
      const sold = await makeUpload(user.id);
      const unsold = await makeUpload(user.id);
      const loose = await makeUpload(user.id);
      const onProduct = await makeUpload(user.id);
      await prisma.productImage.create({
        data: {
          productId: catalogue.productId,
          mediaAssetId: onProduct.mediaAssetId,
        },
      });

      const orderedDesign = await makeDesign(user.id);
      await makeOrder(user.id, OrderStatus.DELIVERED, {
        designId: orderedDesign.id,
        designSnapshot: layers(ordered.id),
      });

      const soldCampaign = await makeCampaign(user.id, CampaignStatus.ENDED);
      const soldDesign = await makeDesign(user.id, {
        campaignId: soldCampaign.id,
        assetIds: [sold.id],
      });
      await makeOrder(buyer.id, OrderStatus.DELIVERED, {
        campaignId: soldCampaign.id,
      });

      const unsoldCampaign = await makeCampaign(user.id, CampaignStatus.ENDED);
      const unsoldDesign = await makeDesign(user.id, {
        assetIds: [unsold.id],
      });
      const offer = await prisma.campaignProduct.create({
        data: {
          campaignId: unsoldCampaign.id,
          productId: catalogue.productId,
          designId: unsoldDesign.id,
        },
      });

      await remove(user.id).expect(200);
      expect(s3.objects.has(loose.keys[0])).toBe(true);
      await purge.runOnce(later());

      for (const key of [...ordered.keys, ...sold.keys, ...onProduct.keys]) {
        expect(s3.objects.has(key)).toBe(true);
      }
      for (const key of [...unsold.keys, ...loose.keys, `avatars/${RUN}`]) {
        expect(s3.objects.has(key)).toBe(false);
      }
      for (const design of [orderedDesign, soldDesign]) {
        expect(s3.objects.has(designThumbnailKey(design.id))).toBe(true);
        await expect(
          prisma.design.count({ where: { id: design.id } }),
        ).resolves.toBe(1);
      }
      expect(s3.objects.has(designThumbnailKey(unsoldDesign.id))).toBe(false);
      await expect(
        prisma.design.count({ where: { id: unsoldDesign.id } }),
      ).resolves.toBe(0);
      const keptOffer = await prisma.campaignProduct.findUniqueOrThrow({
        where: { id: offer.id },
      });
      expect(keptOffer.designId).toBeNull();
      const erased = await prisma.mediaAsset.findUniqueOrThrow({
        where: { id: loose.mediaAssetId },
        include: { derivatives: true },
      });
      expect(erased.originalKey).toBeNull();
      expect(erased.derivatives).toHaveLength(0);
    });

    it('is not complete while storage fails, and finishes on a later run', async () => {
      const user = await makeUser('flaky', {
        avatarKey: `avatars/${RUN}-flaky`,
      });
      s3.objects.add(`avatars/${RUN}-flaky`);
      const upload = await makeUpload(user.id);
      const design = await makeDesign(user.id);
      await remove(user.id).expect(200);

      s3.failing = true;
      await purge.runOnce(later());
      let [record] = await deletions(user.id);
      expect(record.erasedAt).not.toBeNull();
      expect(record.filesPurgedAt).toBeNull();
      expect(record.lastErrorCode).toBe('FILE_DELETE_FAILED');
      await expect(
        prisma.mediaAsset.findUniqueOrThrow({
          where: { id: upload.mediaAssetId },
        }),
      ).resolves.toMatchObject({ originalKey: upload.keys[0] });

      s3.failing = false;
      await purge.runOnce(later());
      await purge.runOnce(later());
      [record] = await deletions(user.id);
      expect(record.filesPurgedAt).not.toBeNull();
      expect(record.lastErrorCode).toBeNull();
      for (const key of [
        ...upload.keys,
        designThumbnailKey(design.id),
        `avatars/${RUN}-flaky`,
      ]) {
        expect(s3.objects.has(key)).toBe(false);
      }
    });
  });
});
