import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { SUPER_ADMIN_ROLE_ID } from '../src/auth/admin-permissions';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  AuthSurface,
  ModerationStatus,
  ProductStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';

const PASSWORD = 'TestPassword1!';
const NOTE = 'INTERNAL-NOTE: copied logo, looks like a repeat offender';
const REASON = 'The logo on the front belongs to another brand.';

describe('Design rejection: reason for the owner (TTW-394, e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let adminAuth: string;
  let ownerHash: string;

  beforeAll(async () => {
    app = await createE2eApp();
    ownerHash = await bcrypt.hash(PASSWORD, 10);
    prisma = app.get(PrismaService);
    const authService = app.get(AuthService);
    const email = `reason-admin-${Date.now()}@example.com`;
    await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 10),
        role: UserRole.ADMIN,
        adminRoleId: SUPER_ADMIN_ROLE_ID,
        status: UserStatus.ACTIVE,
        firstName: 'Reason',
        lastName: 'Admin',
        emailVerifiedAt: new Date(),
      },
    });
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
    adminAuth = `Bearer ${session.access_token}`;
  });

  afterAll(async () => {
    await closeE2eApp(app);
  });

  async function createDesign() {
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const owner = await prisma.user.create({
      data: {
        email: `reason-owner-${stamp}@example.com`,
        passwordHash: ownerHash,
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        firstName: 'Ada',
        lastName: 'Owner',
      },
    });
    const category = await prisma.category.create({
      data: { name: `RS Cat ${stamp}`, slug: `rs-cat-${stamp}` },
    });
    const product = await prisma.product.create({
      data: {
        name: `RS Product ${stamp}`,
        slug: `rs-product-${stamp}`,
        status: ProductStatus.ACTIVE,
        categoryId: category.id,
      },
    });
    const design = await prisma.design.create({
      data: {
        userId: owner.id,
        productId: product.id,
        name: 'Team shirt',
        designData: { version: 1, views: {} },
        moderationStatus: ModerationStatus.PENDING,
      },
    });
    return { owner, design };
  }

  const decide = (designId: string, body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .patch(`/v1/admin/designs/${designId}/moderation`)
      .set('Authorization', adminAuth)
      .send(body);

  const emailsFor = (designId: string) =>
    prisma.notificationOutbox.findMany({
      where: {
        eventName: 'DesignModerationRejected',
        payload: { path: ['designId'], equals: designId },
      },
    });

  it('rejecting with a reason puts the reason, not the notes, in the e-mail', async () => {
    const { owner, design } = await createDesign();
    const res = await decide(design.id, {
      status: 'REJECTED',
      notes: NOTE,
      reasonForOwner: `  ${REASON}  `,
    });
    expect(res.status).toBe(200);

    const rows = await emailsFor(design.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].recipient).toBe(owner.email);
    expect(rows[0].payload).toMatchObject({
      reason: REASON,
      canAppeal: true,
      firstName: 'Ada',
    });
    expect(JSON.stringify(rows[0])).not.toContain('INTERNAL-NOTE');

    const stored = await prisma.design.findUniqueOrThrow({
      where: { id: design.id },
    });
    expect(stored.moderationNotes).toBe(NOTE);
    const decision = await prisma.moderationDecision.findFirstOrThrow({
      where: { subjectId: design.id },
      orderBy: { createdAt: 'desc' },
    });
    expect(decision.customerExplanation).toBe(REASON);
    expect(JSON.stringify(decision.customerExplanation)).not.toContain(
      'INTERNAL-NOTE',
    );
  });

  it('the owner reads the design without the internal notes', async () => {
    const { owner, design } = await createDesign();
    await decide(design.id, {
      status: 'REJECTED',
      notes: NOTE,
      reasonForOwner: REASON,
    });
    const session = await app
      .get(AuthService)
      .login({ email: owner.email, password: PASSWORD }, AuthSurface.CUSTOMER);
    if (isMfaChallengeResponse(session)) throw new Error('unexpected MFA');
    const res = await request(app.getHttpServer())
      .get(`/v1/designs/${design.id}`)
      .set('Authorization', `Bearer ${session.access_token}`);
    expect(res.status).toBe(200);
    expect(res.body.moderationStatus).toBe('REJECTED');
    expect(JSON.stringify(res.body)).not.toContain('INTERNAL-NOTE');
    expect(res.body).not.toHaveProperty('moderationNotes');
  });

  it.each([
    ['no reason', { status: 'REJECTED', notes: NOTE }],
    ['a blank reason', { status: 'REJECTED', reasonForOwner: '   ' }],
    [
      'a reason with a score',
      { status: 'REJECTED', reasonForOwner: 'hate score 0.91' },
    ],
    [
      'a reason over 500 characters',
      { status: 'REJECTED', reasonForOwner: 'a'.repeat(501) },
    ],
    [
      'a reason on an approval',
      { status: 'APPROVED', reasonForOwner: 'Looks good' },
    ],
    ['a reason on a flag', { status: 'FLAGGED', reasonForOwner: 'Maybe' }],
  ])('answers 400 and records nothing for %s', async (_label, body) => {
    const { design } = await createDesign();
    const res = await decide(design.id, body);
    expect(res.status).toBe(400);
    expect(await emailsFor(design.id)).toHaveLength(0);
    const decisions = await prisma.moderationDecision.count({
      where: { subjectId: design.id },
    });
    expect(decisions).toBe(0);
    const stored = await prisma.design.findUniqueOrThrow({
      where: { id: design.id },
    });
    expect(stored.moderationStatus).toBe(ModerationStatus.PENDING);
  });

  it('a repeated rejection sends no second e-mail', async () => {
    const { design } = await createDesign();
    await decide(design.id, { status: 'REJECTED', reasonForOwner: REASON });
    await decide(design.id, { status: 'REJECTED', reasonForOwner: REASON });
    expect(await emailsFor(design.id)).toHaveLength(1);
  });

  it('the media endpoint does not accept a reason for the owner', async () => {
    const res = await request(app.getHttpServer())
      .patch('/v1/admin/media/does-not-matter/moderation')
      .set('Authorization', adminAuth)
      .send({ status: 'REJECTED', reasonForOwner: REASON });
    expect(res.status).toBe(400);
  });
});
