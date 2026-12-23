import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { PrismaService } from '../src/prisma/prisma.service';
import { SUPER_ADMIN_ROLE_ID } from '../src/auth/admin-permissions';
import { ModerationDecisionService } from '../src/moderation/moderation-decision.service';
import {
  AuthSurface,
  ModerationActorKind,
  ModerationStatus,
  ModerationSubjectType,
  ProductStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';

const PASSWORD = 'TestPassword1!';

describe('Moderation appeals (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  let decisions: ModerationDecisionService;

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);
    decisions = app.get(ModerationDecisionService);
  });

  afterAll(async () => {
    await closeE2eApp(app);
  });

  async function createAdminBearer(): Promise<{
    id: string;
    accessToken: string;
  }> {
    const email = `mod-admin-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
    const passwordHash = await bcrypt.hash(PASSWORD, 10);
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        role: UserRole.ADMIN,
        adminRoleId: SUPER_ADMIN_ROLE_ID,
        status: UserStatus.ACTIVE,
        firstName: 'Mod',
        lastName: 'Admin',
        emailVerifiedAt: new Date(),
      },
    });
    const challenge = await authService.login(
      { email, password: PASSWORD },
      AuthSurface.ADMIN,
    );
    if (!isMfaChallengeResponse(challenge)) {
      throw new Error('expected MFA enrollment challenge');
    }
    const enrollment = await authService.adminMfaEnrollStart(
      challenge.mfa_token,
    );
    const totp = generateTotpCode(enrollment.secret);
    const session = await authService.adminMfaEnrollConfirm(
      challenge.mfa_token,
      totp,
    );
    return { id: user.id, accessToken: session.access_token };
  }

  it('appeals, withdraws, overturns, and rejects a second appeal', async () => {
    const stamp = Date.now();
    const passwordHash = await bcrypt.hash(PASSWORD, 10);
    const owner = await prisma.user.create({
      data: {
        email: `mod-owner-${stamp}@example.com`,
        passwordHash,
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        firstName: 'Owner',
        lastName: 'Appeal',
      },
    });

    const category = await prisma.category.create({
      data: {
        name: `Mod Cat ${stamp}`,
        slug: `mod-cat-${stamp}`,
      },
    });
    const product = await prisma.product.create({
      data: {
        name: `Mod Product ${stamp}`,
        slug: `mod-product-${stamp}`,
        status: ProductStatus.ACTIVE,
        categoryId: category.id,
      },
    });

    const design = await prisma.design.create({
      data: {
        userId: owner.id,
        productId: product.id,
        name: 'Appeal Design',
        designData: { version: 1, views: {} },
        moderationStatus: ModerationStatus.PENDING,
      },
    });

    const rejected = await decisions.recordAdminDecision({
      subjectType: ModerationSubjectType.DESIGN,
      subjectId: design.id,
      outcome: ModerationStatus.REJECTED,
      actorUserId: 'seed-admin',
      notes: 'internal: hate score 0.91',
      withdrawPendingAppeals: false,
    });

    const ownerSession = await authService.login(
      { email: owner.email, password: PASSWORD },
      AuthSurface.CUSTOMER,
    );
    const ownerAuth = `Bearer ${ownerSession.access_token}`;

    const createRes = await request(app.getHttpServer())
      .post('/v1/moderation/appeals')
      .set('Authorization', ownerAuth)
      .send({
        decisionId: rejected.id,
        statement: 'This design is school-safe artwork.',
      })
      .expect(201);

    expect(createRes.body.status).toBe('PENDING');
    expect(createRes.body.decision).not.toHaveProperty('internalEvidence');
    expect(JSON.stringify(createRes.body.decision ?? {})).not.toMatch(
      /Categories above|maxScore|harassment/i,
    );
    expect(
      String(createRes.body.decision?.customerExplanation ?? ''),
    ).not.toMatch(/hate|0\.91/i);

    const withdrawRes = await request(app.getHttpServer())
      .post(`/v1/moderation/appeals/${createRes.body.id}/withdraw`)
      .set('Authorization', ownerAuth)
      .expect(200);
    expect(withdrawRes.body.status).toBe('WITHDRAWN');

    const flagged = await decisions.recordAdminDecision({
      subjectType: ModerationSubjectType.DESIGN,
      subjectId: design.id,
      outcome: ModerationStatus.FLAGGED,
      actorUserId: 'seed-admin-2',
      notes: 'internal queue',
      withdrawPendingAppeals: true,
    });

    const appeal2 = await request(app.getHttpServer())
      .post('/v1/moderation/appeals')
      .set('Authorization', ownerAuth)
      .send({
        decisionId: flagged.id,
        statement: 'Please approve this flagged design.',
      })
      .expect(201);

    const admin = await createAdminBearer();
    const adminAuth = `Bearer ${admin.accessToken}`;

    // TTW-392: paginated queue with owner and moderated item, no internal evidence in rows.
    type Row = {
      id: string;
      owner: { email: string };
      subject: unknown;
      decision: object;
    };
    let row: Row | undefined;
    for (let page = 1; !row; page += 1) {
      const listRes = await request(app.getHttpServer())
        .get(
          `/v1/admin/moderation/appeals?status=PENDING&limit=50&page=${page}`,
        )
        .set('Authorization', adminAuth)
        .expect(200);
      expect(listRes.body).toMatchObject({ page, limit: 50 });
      row = (listRes.body.items as Row[]).find((a) => a.id === appeal2.body.id);
      if (page >= listRes.body.totalPages) break;
    }
    if (!row) throw new Error('the pending appeal is not in the queue');
    expect(row.owner.email).toBe(owner.email);
    expect(row.subject).toMatchObject({
      type: 'DESIGN',
      id: design.id,
      label: 'Appeal Design',
    });
    expect(row.decision).not.toHaveProperty('internalEvidence');

    // TTW-392: the detail carries the history of the moderated item, oldest first.
    const detailRes = await request(app.getHttpServer())
      .get(`/v1/admin/moderation/appeals/${appeal2.body.id}`)
      .set('Authorization', adminAuth)
      .expect(200);
    expect(detailRes.body.statement).toBe(
      'Please approve this flagged design.',
    );
    expect(detailRes.body.history.map((d: { id: string }) => d.id)).toEqual([
      rejected.id,
      flagged.id,
    ]);

    await request(app.getHttpServer())
      .get('/v1/admin/moderation/appeals?status=BOGUS')
      .set('Authorization', adminAuth)
      .expect(400);

    // TTW-392: a reason is required to resolve.
    await request(app.getHttpServer())
      .post(`/v1/admin/moderation/appeals/${appeal2.body.id}/resolve`)
      .set('Authorization', adminAuth)
      .send({ resolution: 'OVERTURNED' })
      .expect(400);
    await request(app.getHttpServer())
      .post(`/v1/admin/moderation/appeals/${appeal2.body.id}/resolve`)
      .set('Authorization', adminAuth)
      .send({ resolution: 'OVERTURNED', notes: '   ' })
      .expect(400);

    const resolveRes = await request(app.getHttpServer())
      .post(`/v1/admin/moderation/appeals/${appeal2.body.id}/resolve`)
      .set('Authorization', adminAuth)
      .send({ resolution: 'OVERTURNED', notes: 'Artwork is school-safe.' })
      .expect(200);

    expect(resolveRes.body.appeal.status).toBe('OVERTURNED');
    expect(resolveRes.body.resolutionDecision.outcome).toBe('APPROVED');
    expect(resolveRes.body.resolutionDecision.actorKind).toBe(
      ModerationActorKind.APPEAL_RESOLUTION,
    );

    await request(app.getHttpServer())
      .post('/v1/moderation/appeals')
      .set('Authorization', ownerAuth)
      .send({
        decisionId: flagged.id,
        statement: 'Trying again on an old decision',
      })
      .expect(400);
  });
});
