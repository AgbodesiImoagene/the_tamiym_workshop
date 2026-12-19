import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import {
  closeE2eApp,
  createE2eApp,
  resetAuthIpRateLimits,
} from './utils/create-e2e-app';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { SUPER_ADMIN_ROLE_ID } from '../src/auth/admin-permissions';
import {
  AuthSurface,
  CampaignStatus,
  MediaSourceType,
  ModerationStatus,
  PayoutMode,
  PayoutRunStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

const PASSWORD = 'TestPassword1!';

/**
 * TTW-354: `GET /admin/orders` is paginated with the shared contract. Real Postgres and HTTP.
 * Every order of the test shares one `createdAt`, the case that makes an unstable order repeat or
 * skip rows between pages. The customer email carries a unique tag, searched with `q`, so rows
 * of other tests never leak in.
 */
describe('Admin queue pagination (TTW-355)', () => {
  const tag = `ttw355-${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let auth: string;
  const userIds: string[] = [];
  const campaignIds: string[] = [];
  const designIds: string[] = [];
  const mediaIds: string[] = [];
  const runIds: string[] = [];
  const productIds: string[] = [];
  const categoryIds: string[] = [];

  const get = (path: string) =>
    request(app.getHttpServer()).get(`/v1${path}`).set('Authorization', auth);

  /** Walks every page of a list and returns all ids, checking the page shape on the way. */
  async function walk(path: string, limit = 5) {
    const ids: string[] = [];
    let total = -1;
    for (let page = 1; page <= 200; page += 1) {
      const sep = path.includes('?') ? '&' : '?';
      const res = await get(`${path}${sep}limit=${limit}&page=${page}`).expect(
        200,
      );
      total = res.body.total;
      ids.push(...res.body.items.map((i: { id: string }) => i.id));
      if (page >= res.body.totalPages) break;
    }
    return { ids, total };
  }

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    const authService = app.get(AuthService);
    await resetAuthIpRateLimits();

    const admin = await prisma.user.create({
      data: {
        email: `${tag}-admin@example.com`,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role: UserRole.ADMIN,
        adminRoleId: SUPER_ADMIN_ROLE_ID,
        firstName: 'Paged',
        lastName: 'Admin',
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(admin.id);
    const challenge = await authService.login(
      { email: admin.email, password: PASSWORD },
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
    auth = `Bearer ${session.access_token}`;

    const buyer = await prisma.user.create({
      data: {
        email: `${tag}-owner@example.com`,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role: UserRole.ORGANIZER,
        status: UserStatus.ACTIVE,
        firstName: 'Queue',
        lastName: 'Owner',
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(buyer.id);
    const category = await prisma.category.create({
      data: { name: `${tag} cat`, slug: `${tag}-cat` },
    });
    categoryIds.push(category.id);
    const product = await prisma.product.create({
      data: {
        categoryId: category.id,
        name: `${tag} product`,
        slug: `${tag}-product`,
      },
    });
    productIds.push(product.id);
    const createdAt = new Date('2026-01-01T10:00:00.000Z');

    // 5 campaigns with one createdAt: REVIEW, REVIEW (one design not approved), ACTIVE, PAUSED, DRAFT.
    const specs: [CampaignStatus, ModerationStatus][] = [
      [CampaignStatus.REVIEW, ModerationStatus.APPROVED],
      [CampaignStatus.REVIEW, ModerationStatus.FLAGGED],
      [CampaignStatus.ACTIVE, ModerationStatus.APPROVED],
      [CampaignStatus.PAUSED, ModerationStatus.APPROVED],
      [CampaignStatus.DRAFT, ModerationStatus.PENDING],
    ];
    let n = 0;
    for (const [status, moderationStatus] of specs) {
      n += 1;
      const c = await prisma.campaign.create({
        data: {
          organizerId: buyer.id,
          title: `${tag} campaign ${n}`,
          slug: `${tag}-campaign-${n}`,
          status,
          moderationStatus,
          createdAt,
        },
      });
      campaignIds.push(c.id);
    }

    for (let i = 0; i < 7; i += 1) {
      const d = await prisma.design.create({
        data: {
          userId: buyer.id,
          productId: product.id,
          name: `${tag} design ${i}`,
          designData: {},
          moderationStatus: ModerationStatus.FLAGGED,
          createdAt,
        },
      });
      designIds.push(d.id);
      const m = await prisma.mediaAsset.create({
        data: {
          sourceType: MediaSourceType.UPLOAD,
          moderationStatus: ModerationStatus.FLAGGED,
          createdAt,
        },
      });
      mediaIds.push(m.id);
    }

    // The ACTIVE campaign gets a design that is not approved: it is blocked too.
    await prisma.campaignProduct.create({
      data: {
        campaignId: campaignIds[2],
        productId: product.id,
        designId: designIds[0],
      },
    });

    for (let i = 0; i < 4; i += 1) {
      const r = await prisma.payoutRun.create({
        data: {
          scheduledFor: createdAt,
          cutoffAt: createdAt,
          mode: PayoutMode.MANUAL,
          status: PayoutRunStatus.CANCELLED,
        },
      });
      runIds.push(r.id);
    }
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.payoutRun.deleteMany({ where: { id: { in: runIds } } });
      await prisma.campaignProduct.deleteMany({
        where: { campaignId: { in: campaignIds } },
      });
      await prisma.mediaAsset.deleteMany({ where: { id: { in: mediaIds } } });
      await prisma.design.deleteMany({ where: { id: { in: designIds } } });
      await prisma.campaign.deleteMany({ where: { id: { in: campaignIds } } });
      await prisma.product.deleteMany({ where: { id: { in: productIds } } });
      await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
      await prisma.auditLog.deleteMany({
        where: { actorUserId: { in: userIds } },
      });
      await prisma.authSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await closeE2eApp(app);
  });

  describe('campaigns', () => {
    it('walks every page without a duplicate or a gap, even with one createdAt', async () => {
      const { ids, total } = await walk(`/admin/campaigns?q=${tag}`, 2);
      expect(total).toBe(5);
      expect(new Set(ids).size).toBe(5);
      expect([...ids].sort()).toEqual([...campaignIds].sort());
    });

    it('filters by status, queue and attention on the server', async () => {
      const q = `q=${tag}`;
      expect(
        (await get(`/admin/campaigns?${q}&status=ACTIVE`).expect(200)).body
          .total,
      ).toBe(1);
      expect(
        (await get(`/admin/campaigns?${q}&queue=review`).expect(200)).body
          .total,
      ).toBe(2);
      expect(
        (await get(`/admin/campaigns?${q}&queue=live`).expect(200)).body.total,
      ).toBe(1);
      // blocked: the FLAGGED campaign, and the ACTIVE one whose design is not approved
      expect(
        (await get(`/admin/campaigns?${q}&queue=blocked`).expect(200)).body
          .total,
      ).toBe(2);
      // attention: REVIEW x2 + PAUSED
      expect(
        (await get(`/admin/campaigns?${q}&attention=true`).expect(200)).body
          .total,
      ).toBe(3);
    });

    it('serves queue counts and light options', async () => {
      const counts = (await get('/admin/campaigns/queue-counts').expect(200))
        .body;
      expect(counts.review).toBeGreaterThanOrEqual(2);
      expect(counts.live).toBeGreaterThanOrEqual(1);
      expect(counts.blocked).toBeGreaterThanOrEqual(1);
      const options = (
        await get('/admin/campaigns/options?status=ACTIVE').expect(200)
      ).body;
      expect(
        options.find((o: { id: string }) => o.id === campaignIds[2]),
      ).toEqual({
        id: campaignIds[2],
        title: `${tag} campaign 3`,
        status: 'ACTIVE',
      });
    });

    it('refuses bad input with 400', async () => {
      await get('/admin/campaigns?limit=51').expect(400);
      await get('/admin/campaigns?queue=nope').expect(400);
      await get('/admin/campaigns?status=nope').expect(400);
    });
  });

  describe('designs and media moderation', () => {
    it('pages designs without duplicate or gap and keeps the total', async () => {
      const { ids, total } = await walk('/admin/designs?status=FLAGGED', 3);
      expect(ids.length).toBe(total);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of designIds) expect(ids).toContain(id);
    });

    it('pages media without duplicate or gap and keeps the total', async () => {
      const { ids, total } = await walk('/admin/media?status=FLAGGED', 3);
      expect(ids.length).toBe(total);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of mediaIds) expect(ids).toContain(id);
    });

    it('refuses a bad status or limit', async () => {
      await get('/admin/designs?status=nope').expect(400);
      await get('/admin/media?limit=0').expect(400);
    });
  });

  describe('payout runs', () => {
    it('pages runs and keeps the total', async () => {
      const { ids, total } = await walk(
        '/admin/payout-runs?status=CANCELLED',
        3,
      );
      expect(ids.length).toBe(total);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of runIds) expect(ids).toContain(id);
    });

    it('returns one run by id, with its payouts, and 404 for an unknown id', async () => {
      const res = await get(`/admin/payout-runs/${runIds[0]}`).expect(200);
      expect(res.body).toMatchObject({
        id: runIds[0],
        status: 'CANCELLED',
        payouts: [],
      });
      await get('/admin/payout-runs/does-not-exist').expect(404);
    });

    it('still serves the preview route (not shadowed by :id)', async () => {
      const cutoff = encodeURIComponent(new Date().toISOString());
      const res = await get(`/admin/payout-runs/preview?cutoffAt=${cutoff}`);
      expect(res.status).not.toBe(404);
    });
  });

  it('still needs a signed-in admin', async () => {
    await request(app.getHttpServer()).get('/v1/admin/campaigns').expect(401);
    await request(app.getHttpServer())
      .get('/v1/admin/payout-runs/x')
      .expect(401);
  });
});
