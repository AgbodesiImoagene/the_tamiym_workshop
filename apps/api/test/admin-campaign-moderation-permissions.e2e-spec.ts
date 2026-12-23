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
import {
  ADMIN_MANAGER_ROLE_ID,
  SUPER_ADMIN_ROLE_ID,
} from '../src/auth/admin-permissions';
import {
  AuthSurface,
  CampaignStatus,
  MediaSourceType,
  ModerationStatus,
  OrganizerApplicationStatus,
  ProductStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';

const PASSWORD = 'TestPassword1!';
const NONE = 'ttw325-none';

type Route = {
  method: 'get' | 'post' | 'patch' | 'delete';
  path: string;
  body?: Record<string, unknown>;
};

/** The 6 routes of `campaigns.review` that change something, aimed at an id that does not exist. */
const CAMPAIGN_REVIEW_WRITES: Route[] = [
  { method: 'post', path: `/v1/admin/campaigns/${NONE}/activate` },
  {
    method: 'post',
    path: `/v1/admin/campaigns/${NONE}/reject`,
    body: { rejectionReason: 'Not clear enough' },
  },
  { method: 'post', path: `/v1/admin/campaigns/${NONE}/resume` },
  {
    method: 'patch',
    path: `/v1/admin/campaigns/${NONE}/status`,
    body: { status: 'PAUSED' },
  },
  {
    method: 'post',
    path: `/v1/admin/organiser/applications/${NONE}/approve`,
    body: {},
  },
  {
    method: 'post',
    path: `/v1/admin/organiser/applications/${NONE}/reject`,
    body: { customerVisibleReason: 'Please add more detail about the use.' },
  },
];

const CAMPAIGN_REVIEW_READS: Route[] = [
  { method: 'get', path: '/v1/admin/organiser/applications' },
  { method: 'get', path: `/v1/admin/organiser/applications/${NONE}` },
];

const MODERATION_WRITES: Route[] = [
  {
    method: 'patch',
    path: `/v1/admin/designs/${NONE}/moderation`,
    body: { status: 'APPROVED' },
  },
  {
    method: 'patch',
    path: `/v1/admin/media/${NONE}/moderation`,
    body: { status: 'APPROVED' },
  },
  {
    method: 'post',
    path: `/v1/admin/moderation/appeals/${NONE}/resolve`,
    body: { resolution: 'UPHELD' },
  },
];

const MODERATION_READS: Route[] = [
  { method: 'get', path: '/v1/admin/designs' },
  { method: 'get', path: `/v1/admin/designs/${NONE}` },
  { method: 'get', path: '/v1/admin/media' },
  { method: 'get', path: `/v1/admin/media/${NONE}` },
  { method: 'get', path: '/v1/admin/moderation/appeals' },
  { method: 'get', path: `/v1/admin/moderation/appeals/${NONE}` },
];

/** Left open to any admin on purpose (reason A of the ticket): read-only campaign list and detail. */
const OPEN_READS: Route[] = [
  { method: 'get', path: '/v1/admin/campaigns' },
  { method: 'get', path: `/v1/admin/campaigns/${NONE}` },
];

/**
 * TTW-325: `campaigns.review` guards campaign decisions and organiser applications,
 * `moderation.manage` guards designs, media and appeals. Production AppModule, real Postgres.
 */
describe('Admin campaign and moderation permissions (TTW-325)', () => {
  const suffix = `${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  const userIds: string[] = [];
  const roleIds: string[] = [];
  const campaignIds: string[] = [];
  const designIds: string[] = [];
  const mediaIds: string[] = [];
  const applicationIds: string[] = [];
  const productIds: string[] = [];
  const categoryIds: string[] = [];
  let counter = 0;

  type Actor = { id: string; auth: string };
  let reviewer: Actor;
  let moderator: Actor;
  let superAdmin: Actor;
  let adminManager: Actor;
  let noRole: Actor;
  let customer: Actor;
  let organiser: Actor;
  let adminWithOwnCampaign: Actor;

  async function createRole(permissions: string[]): Promise<string> {
    counter += 1;
    const role = await prisma.adminRole.create({
      data: {
        name: `ttw325 role ${suffix}-${counter}`,
        permissions: {
          create: permissions.map((permission) => ({ permission })),
        },
      },
    });
    roleIds.push(role.id);
    return role.id;
  }

  async function createUser(
    role: UserRole,
    label: string,
    adminRoleId?: string | null,
  ): Promise<Actor> {
    counter += 1;
    const email = `ttw325-${label}-${suffix}-${counter}@example.com`;
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 4),
        role,
        adminRoleId: role === UserRole.ADMIN ? (adminRoleId ?? null) : null,
        status: UserStatus.ACTIVE,
        firstName: 'Campaign',
        lastName: label,
        emailVerifiedAt: new Date(),
      },
    });
    userIds.push(user.id);
    if (role === UserRole.ADMIN) {
      const challenge = await authService.login(
        { email, password: PASSWORD },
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
      return { id: user.id, auth: `Bearer ${session.access_token}` };
    }
    const login = await authService.login(
      { email, password: PASSWORD },
      AuthSurface.CUSTOMER,
    );
    if (isMfaChallengeResponse(login)) throw new Error('no MFA expected');
    return { id: user.id, auth: `Bearer ${login.access_token}` };
  }

  const call = (route: Route, actor: Actor) => {
    const req = request(app.getHttpServer())[route.method](route.path);
    req.set('Authorization', actor.auth);
    return route.body ? req.send(route.body) : req;
  };

  async function campaignOf(
    ownerId: string,
    status: CampaignStatus,
  ): Promise<string> {
    counter += 1;
    const campaign = await prisma.campaign.create({
      data: {
        organizerId: ownerId,
        title: `Perm campaign ${suffix}-${counter}`,
        slug: `perm-campaign-${suffix}-${counter}`,
        status,
        draftRevision: 1,
      },
    });
    campaignIds.push(campaign.id);
    return campaign.id;
  }

  async function seedDesign(ownerId: string): Promise<string> {
    counter += 1;
    const category = await prisma.category.create({
      data: {
        name: `Perm Cat ${suffix}-${counter}`,
        slug: `perm-cat-${suffix}-${counter}`,
      },
    });
    categoryIds.push(category.id);
    const product = await prisma.product.create({
      data: {
        name: `Perm Product ${suffix}-${counter}`,
        slug: `perm-product-${suffix}-${counter}`,
        status: ProductStatus.ACTIVE,
        categoryId: category.id,
      },
    });
    productIds.push(product.id);
    const design = await prisma.design.create({
      data: {
        userId: ownerId,
        productId: product.id,
        name: 'Perm design',
        designData: { version: 1, views: {} },
        moderationStatus: ModerationStatus.PENDING,
      },
    });
    designIds.push(design.id);
    return design.id;
  }

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);
    await resetAuthIpRateLimits();

    reviewer = await createUser(
      UserRole.ADMIN,
      'reviewer',
      await createRole(['campaigns.review']),
    );
    moderator = await createUser(
      UserRole.ADMIN,
      'moderator',
      await createRole(['moderation.manage']),
    );
    superAdmin = await createUser(UserRole.ADMIN, 'super', SUPER_ADMIN_ROLE_ID);
    adminManager = await createUser(
      UserRole.ADMIN,
      'manager',
      ADMIN_MANAGER_ROLE_ID,
    );
    noRole = await createUser(UserRole.ADMIN, 'norole', null);
    adminWithOwnCampaign = await createUser(
      UserRole.ADMIN,
      'owner',
      await createRole(['orders.view']),
    );
    customer = await createUser(UserRole.CUSTOMER, 'customer');
    organiser = await createUser(UserRole.ORGANIZER, 'organiser');
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { actorUserId: { in: userIds } },
            { entityId: { in: [...campaignIds, ...designIds, ...mediaIds] } },
          ],
        },
      });
      await prisma.moderationAppeal.deleteMany({
        where: { ownerUserId: { in: userIds } },
      });
      await prisma.moderationDecision.deleteMany({
        where: {
          subjectId: { in: [...campaignIds, ...designIds, ...mediaIds] },
        },
      });
      await prisma.campaign.deleteMany({ where: { id: { in: campaignIds } } });
      await prisma.design.deleteMany({ where: { id: { in: designIds } } });
      await prisma.product.deleteMany({ where: { id: { in: productIds } } });
      await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
      await prisma.mediaAsset.deleteMany({ where: { id: { in: mediaIds } } });
      await prisma.organizerApplication.deleteMany({
        where: { id: { in: applicationIds } },
      });
      await prisma.authSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      await prisma.adminRole.deleteMany({ where: { id: { in: roleIds } } });
    }
    await closeE2eApp(app);
  });

  it('covers the 6 + 2 campaigns.review routes and the 3 + 6 moderation.manage routes', () => {
    expect(CAMPAIGN_REVIEW_WRITES).toHaveLength(6);
    expect(CAMPAIGN_REVIEW_READS).toHaveLength(2);
    expect(MODERATION_WRITES).toHaveLength(3);
    expect(MODERATION_READS).toHaveLength(6);
  });

  describe.each([
    ['campaigns.review', [...CAMPAIGN_REVIEW_WRITES, ...CAMPAIGN_REVIEW_READS]],
    ['moderation.manage', [...MODERATION_WRITES, ...MODERATION_READS]],
  ] as const)('%s', (code, routes) => {
    const holder = () => (code === 'campaigns.review' ? reviewer : moderator);
    const other = () => (code === 'campaigns.review' ? moderator : reviewer);

    describe.each(routes)('$method $path', (route) => {
      it('refuses the other code, the Admin manager, an admin without a role and a customer', async () => {
        await call(route, other()).expect(403);
        await call(route, adminManager).expect(403);
        await call(route, noRole).expect(403);
        await call(route, customer).expect(403);
        await call(route, organiser).expect(403);
      });

      it('is passed by an admin holding only that code, and by a Super admin', async () => {
        for (const actor of [holder(), superAdmin]) {
          const response = await call(route, actor);
          expect(response.status).not.toBe(403);
          expect(response.status).not.toBe(401);
        }
      });

      it('refuses an unauthenticated request with 401', async () => {
        const req = request(app.getHttpServer())[route.method](route.path);
        await (route.body ? req.send(route.body) : req).expect(401);
      });
    });
  });

  describe.each(OPEN_READS)(
    'GET $path (reason A: open to any admin)',
    (route) => {
      it('stays open to an admin without any role and to the Admin manager', async () => {
        for (const actor of [noRole, adminManager]) {
          const response = await call(route, actor);
          expect(response.status).not.toBe(403);
          expect(response.status).not.toBe(401);
        }
      });

      it('still refuses a customer and an organiser', async () => {
        await call(route, customer).expect(403);
        await call(route, organiser).expect(403);
      });
    },
  );

  describe('the guard runs before validation and before the lookup', () => {
    it('answers 403, not 400 or 404, to an invalid body or unknown id from a refused admin', async () => {
      await request(app.getHttpServer())
        .post(`/v1/admin/campaigns/${NONE}/reject`)
        .set('Authorization', adminManager.auth)
        .send({ unexpected: true })
        .expect(403);
      await request(app.getHttpServer())
        .patch(`/v1/admin/designs/${NONE}/moderation`)
        .set('Authorization', noRole.auth)
        .send({})
        .expect(403);
    });
  });

  describe('a refused request changes nothing', () => {
    it('leaves a campaign in review, an active campaign and a pending application as they were', async () => {
      const inReview = await campaignOf(organiser.id, CampaignStatus.REVIEW);
      const active = await campaignOf(organiser.id, CampaignStatus.ACTIVE);
      const paused = await campaignOf(organiser.id, CampaignStatus.PAUSED);
      const applicant = await createUser(UserRole.CUSTOMER, 'applicant');
      const application = await prisma.organizerApplication.create({
        data: {
          userId: applicant.id,
          organisationName: 'Perm Club',
          intendedUse: 'Raise money for kit',
          termsVersion: 'test',
          termsAcceptedAt: new Date(),
          policyVersion: 'test',
        },
      });
      applicationIds.push(application.id);
      const refused = [moderator, adminManager, noRole];

      for (const actor of refused) {
        await request(app.getHttpServer())
          .post(`/v1/admin/campaigns/${inReview}/activate`)
          .set('Authorization', actor.auth)
          .expect(403);
        await request(app.getHttpServer())
          .post(`/v1/admin/campaigns/${inReview}/reject`)
          .set('Authorization', actor.auth)
          .send({ rejectionReason: 'Nope' })
          .expect(403);
        await request(app.getHttpServer())
          .patch(`/v1/admin/campaigns/${active}/status`)
          .set('Authorization', actor.auth)
          .send({ status: 'DISABLED' })
          .expect(403);
        await request(app.getHttpServer())
          .post(`/v1/admin/campaigns/${paused}/resume`)
          .set('Authorization', actor.auth)
          .expect(403);
        await request(app.getHttpServer())
          .post(`/v1/admin/organiser/applications/${application.id}/approve`)
          .set('Authorization', actor.auth)
          .send({})
          .expect(403);
        await request(app.getHttpServer())
          .post(`/v1/admin/organiser/applications/${application.id}/reject`)
          .set('Authorization', actor.auth)
          .send({ customerVisibleReason: 'Please add more detail on the use.' })
          .expect(403);
      }

      const rows = await prisma.campaign.findMany({
        where: { id: { in: [inReview, active, paused] } },
        select: { id: true, status: true, rejectionReason: true },
      });
      const byId = new Map(rows.map((r) => [r.id, r]));
      expect(byId.get(inReview)).toMatchObject({
        status: CampaignStatus.REVIEW,
        rejectionReason: null,
      });
      expect(byId.get(active)?.status).toBe(CampaignStatus.ACTIVE);
      expect(byId.get(paused)?.status).toBe(CampaignStatus.PAUSED);
      const appAfter = await prisma.organizerApplication.findUniqueOrThrow({
        where: { id: application.id },
      });
      expect(appAfter.status).toBe(OrganizerApplicationStatus.PENDING);
      const applicantAfter = await prisma.user.findUniqueOrThrow({
        where: { id: applicant.id },
      });
      expect(applicantAfter.role).toBe(UserRole.CUSTOMER);
    });

    it('leaves a pending design and a pending media asset as they were', async () => {
      const designId = await seedDesign(customer.id);
      const media = await prisma.mediaAsset.create({
        data: { sourceType: MediaSourceType.UPLOAD },
      });
      mediaIds.push(media.id);

      for (const actor of [reviewer, adminManager, noRole]) {
        await request(app.getHttpServer())
          .patch(`/v1/admin/designs/${designId}/moderation`)
          .set('Authorization', actor.auth)
          .send({ status: 'APPROVED' })
          .expect(403);
        await request(app.getHttpServer())
          .patch(`/v1/admin/media/${media.id}/moderation`)
          .set('Authorization', actor.auth)
          .send({ status: 'REJECTED', notes: 'x' })
          .expect(403);
      }

      const design = await prisma.design.findUniqueOrThrow({
        where: { id: designId },
      });
      expect(design.moderationStatus).toBe(ModerationStatus.PENDING);
      const mediaAfter = await prisma.mediaAsset.findUniqueOrThrow({
        where: { id: media.id },
      });
      expect(mediaAfter.moderationStatus).toBe(ModerationStatus.PENDING);
    });

    it('lets the holders through: the data changes', async () => {
      const inReview = await campaignOf(organiser.id, CampaignStatus.REVIEW);
      await request(app.getHttpServer())
        .post(`/v1/admin/campaigns/${inReview}/reject`)
        .set('Authorization', reviewer.auth)
        .send({ rejectionReason: 'Please explain the goal.' })
        .expect(200);
      const after = await prisma.campaign.findUniqueOrThrow({
        where: { id: inReview },
      });
      expect(after.status).toBe(CampaignStatus.DRAFT);

      const designId = await seedDesign(customer.id);
      await request(app.getHttpServer())
        .patch(`/v1/admin/designs/${designId}/moderation`)
        .set('Authorization', moderator.auth)
        .send({ status: 'APPROVED' })
        .expect(200);
      const design = await prisma.design.findUniqueOrThrow({
        where: { id: designId },
      });
      expect(design.moderationStatus).toBe(ModerationStatus.APPROVED);
    });
  });

  describe('the organiser routes stay as they were (reason B)', () => {
    it('an organiser still creates and reads their own campaign', async () => {
      const created = await request(app.getHttpServer())
        .post('/v1/campaigns')
        .set('Authorization', organiser.auth)
        .send({ title: `Own ${suffix}`, goalAmount: 1000 });
      expect(created.status).toBe(201);
      campaignIds.push(created.body.id as string);
      await request(app.getHttpServer())
        .get(`/v1/campaigns/${created.body.id}/preview`)
        .set('Authorization', organiser.auth)
        .expect(200);
    });

    it('an admin, whatever their role, reaches only their own campaign on these routes', async () => {
      const own = await campaignOf(
        adminWithOwnCampaign.id,
        CampaignStatus.DRAFT,
      );
      const foreign = await campaignOf(organiser.id, CampaignStatus.DRAFT);

      const ownPreview = await request(app.getHttpServer())
        .get(`/v1/campaigns/${own}/preview`)
        .set('Authorization', adminWithOwnCampaign.auth);
      expect(ownPreview.status).toBe(200);
      await request(app.getHttpServer())
        .get(`/v1/campaigns/${foreign}/preview`)
        .set('Authorization', adminWithOwnCampaign.auth)
        .expect(404);
      await request(app.getHttpServer())
        .get(`/v1/campaigns/${foreign}/orders`)
        .set('Authorization', noRole.auth)
        .expect(403); // existing behaviour: 'Access denied to this campaign' (not 404)
    });

    it('a customer is still refused on them', async () => {
      await request(app.getHttpServer())
        .get(`/v1/campaigns/${NONE}/preview`)
        .set('Authorization', customer.auth)
        .expect(403);
    });
  });

  describe('more real-data checks (TTW-325 review)', () => {
    it('a holder of campaigns.review changes a status and rejects an application', async () => {
      const active = await campaignOf(organiser.id, CampaignStatus.ACTIVE);
      await request(app.getHttpServer())
        .patch(`/v1/admin/campaigns/${active}/status`)
        .set('Authorization', reviewer.auth)
        .send({ status: 'PAUSED' })
        .expect(200);
      expect(
        (await prisma.campaign.findUniqueOrThrow({ where: { id: active } }))
          .status,
      ).toBe(CampaignStatus.PAUSED);

      const applicant = await createUser(UserRole.CUSTOMER, 'applicant2');
      const application = await prisma.organizerApplication.create({
        data: {
          userId: applicant.id,
          organisationName: 'Perm Club 2',
          intendedUse: 'Raise money for kit',
          termsVersion: 'test',
          termsAcceptedAt: new Date(),
          policyVersion: 'test',
        },
      });
      applicationIds.push(application.id);
      await request(app.getHttpServer())
        .post(`/v1/admin/organiser/applications/${application.id}/reject`)
        .set('Authorization', reviewer.auth)
        .send({ customerVisibleReason: 'Please add more detail on the use.' })
        .expect(200);
      expect(
        (
          await prisma.organizerApplication.findUniqueOrThrow({
            where: { id: application.id },
          })
        ).status,
      ).toBe(OrganizerApplicationStatus.REJECTED);
    });

    it('a holder of moderation.manage moderates a media asset', async () => {
      const media = await prisma.mediaAsset.create({
        data: { sourceType: MediaSourceType.UPLOAD },
      });
      mediaIds.push(media.id);
      await request(app.getHttpServer())
        .patch(`/v1/admin/media/${media.id}/moderation`)
        .set('Authorization', moderator.auth)
        .send({ status: 'APPROVED' })
        .expect(200);
      expect(
        (
          await prisma.mediaAsset.findUniqueOrThrow({
            where: { id: media.id },
          })
        ).moderationStatus,
      ).toBe(ModerationStatus.APPROVED);
    });

    it('an appeal is resolved by a holder of moderation.manage and left alone by everyone else', async () => {
      const designId = await seedDesign(customer.id);
      const decision = await prisma.moderationDecision.create({
        data: {
          subjectType: 'DESIGN',
          subjectId: designId,
          outcome: ModerationStatus.REJECTED,
          actorKind: 'SYSTEM',
          policyVersion: 'test',
          reasonCodes: ['TEST'],
        },
      });
      const appeal = await prisma.moderationAppeal.create({
        data: {
          decisionId: decision.id,
          ownerUserId: customer.id,
          statement: 'Please look again.',
          policyVersion: 'test',
        },
      });

      for (const actor of [reviewer, adminManager, noRole]) {
        await request(app.getHttpServer())
          .post(`/v1/admin/moderation/appeals/${appeal.id}/resolve`)
          .set('Authorization', actor.auth)
          .send({ resolution: 'UPHELD' })
          .expect(403);
      }
      const untouched = await prisma.moderationAppeal.findUniqueOrThrow({
        where: { id: appeal.id },
      });
      expect(untouched.status).toBe('PENDING');
      expect(untouched.resolutionDecisionId).toBeNull();

      await request(app.getHttpServer())
        .post(`/v1/admin/moderation/appeals/${appeal.id}/resolve`)
        .set('Authorization', moderator.auth)
        .send({ resolution: 'UPHELD', notes: 'The policy applies.' })
        .expect(200);
      const resolved = await prisma.moderationAppeal.findUniqueOrThrow({
        where: { id: appeal.id },
      });
      expect(resolved.status).not.toBe('PENDING');
    });

    it('lists both codes with their descriptions on the Roles screen endpoint', async () => {
      const response = await request(app.getHttpServer())
        .get('/v1/admin/roles/permissions')
        .set('Authorization', noRole.auth)
        .expect(200);
      const text = JSON.stringify(response.body);
      expect(text).toContain('campaigns.review');
      expect(text).toContain('moderation.manage');
      expect(text).toContain('organiser applications');
      expect(text).toContain('moderation appeals');
    });

    it('the nine organiser routes are not refused for an organiser who owns the campaign', async () => {
      const own = await campaignOf(organiser.id, CampaignStatus.DRAFT);
      const routes: Route[] = [
        { method: 'post', path: '/v1/campaigns', body: {} },
        { method: 'patch', path: `/v1/campaigns/${own}`, body: {} },
        { method: 'post', path: `/v1/campaigns/${own}/offers`, body: {} },
        {
          method: 'patch',
          path: `/v1/campaigns/${own}/offers/${NONE}`,
          body: {},
        },
        {
          method: 'delete',
          path: `/v1/campaigns/${own}/offers/${NONE}`,
          body: {},
        },
        { method: 'get', path: `/v1/campaigns/${own}/orders` },
        { method: 'get', path: `/v1/campaigns/${own}/preview` },
        { method: 'get', path: `/v1/campaigns/${own}/price-guidance` },
        { method: 'post', path: `/v1/campaigns/${own}/products`, body: {} },
      ];
      expect(routes).toHaveLength(9);
      for (const route of routes) {
        const response = await call(route, organiser);
        expect([route.path, response.status]).not.toEqual([route.path, 403]);
        expect(response.status).not.toBe(401);
      }
    });
  });

  describe('a right removed from a role', () => {
    it('applies to an open session at once', async () => {
      const roleId = await createRole(['campaigns.review']);
      const actor = await createUser(UserRole.ADMIN, 'revoked', roleId);
      const route = CAMPAIGN_REVIEW_WRITES[3];
      const before = await call(route, actor);
      expect(before.status).not.toBe(403);

      await prisma.adminRolePermission.deleteMany({
        where: { roleId, permission: 'campaigns.review' },
      });

      await call(route, actor).expect(403);
    });
  });
});
