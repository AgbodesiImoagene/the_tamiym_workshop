import { INestApplication } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { App } from 'supertest/types';
import { AuthService } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { ModerationDecisionService } from '../src/moderation/moderation-decision.service';
import {
  AuthSurface,
  ModerationStatus,
  ModerationSubjectType,
  ProductStatus,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';

const PASSWORD = 'TestPassword1!';

/** TTW-393: what the owner of a design can read about its moderation, and nothing more. */
describe('Owner view of a design verdict (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  let decisions: ModerationDecisionService;
  const stamp = Date.now();

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);
    decisions = app.get(ModerationDecisionService);
  });

  afterAll(async () => {
    await closeE2eApp(app);
  });

  async function customer(tag: string) {
    const user = await prisma.user.create({
      data: {
        email: `own-mod-${tag}-${stamp}@example.com`,
        passwordHash: await bcrypt.hash(PASSWORD, 10),
        role: UserRole.CUSTOMER,
        status: UserStatus.ACTIVE,
        firstName: 'Own',
        lastName: tag,
      },
    });
    const session = await authService.login(
      { email: user.email, password: PASSWORD },
      AuthSurface.CUSTOMER,
    );
    return { user, auth: `Bearer ${session.access_token}` };
  }

  async function makeDesign(userId: string, name: string) {
    const category = await prisma.category.create({
      data: {
        name: `Own Cat ${name}${stamp}`,
        slug: `own-cat-${name}-${stamp}`,
      },
    });
    const product = await prisma.product.create({
      data: {
        name: `Own Product ${name}${stamp}`,
        slug: `own-product-${name}-${stamp}`,
        status: ProductStatus.ACTIVE,
        categoryId: category.id,
      },
    });
    return prisma.design.create({
      data: {
        userId,
        productId: product.id,
        name,
        designData: { version: 1, views: {} },
        moderationStatus: ModerationStatus.PENDING,
      },
    });
  }

  const reject = (designId: string, notes = 'internal: hate score 0.91') =>
    decisions.recordAdminDecision({
      subjectType: ModerationSubjectType.DESIGN,
      subjectId: designId,
      outcome: ModerationStatus.REJECTED,
      actorUserId: 'seed-admin',
      notes,
    });

  it('shows the owner the verdict and the appeal state, never internal data', async () => {
    const owner = await customer('a');
    const other = await customer('b');
    const design = await makeDesign(owner.user.id, 'Verdict');
    const http = app.getHttpServer();

    // Nothing adverse: no block.
    let res = await request(http)
      .get(`/v1/designs/${design.id}`)
      .set('Authorization', owner.auth)
      .expect(200);
    expect(res.body.moderation).toBeNull();

    const rejected = await reject(design.id);
    res = await request(http)
      .get(`/v1/designs/${design.id}`)
      .set('Authorization', owner.auth)
      .expect(200);
    expect(res.body.moderation).toMatchObject({
      decisionId: rejected.id,
      outcome: 'REJECTED',
      canAppeal: true,
      appeal: null,
    });
    expect(typeof res.body.moderation.customerExplanation).toBe('string');
    expect(res.body.moderation.appealableUntil).toBeDefined();
    const raw = JSON.stringify(res.body);
    expect(raw).not.toMatch(/internal|0\.91|internalEvidence|moderationNotes/);
    expect(res.body.moderation).not.toHaveProperty('reasonCodes');

    // The list carries the same block, for the owner's designs only.
    const list = await request(http)
      .get('/v1/designs?limit=50')
      .set('Authorization', owner.auth)
      .expect(200);
    const row = (list.body.items as { id: string; moderation: unknown }[]).find(
      (d) => d.id === design.id,
    );
    expect(row?.moderation).toMatchObject({ decisionId: rejected.id });

    // Another customer cannot read it.
    await request(http)
      .get(`/v1/designs/${design.id}`)
      .set('Authorization', other.auth)
      .expect(403);

    // Appeal: the block follows.
    const appeal = await request(http)
      .post('/v1/moderation/appeals')
      .set('Authorization', owner.auth)
      .send({ decisionId: rejected.id, statement: 'School-safe artwork.' })
      .expect(201);
    res = await request(http)
      .get(`/v1/designs/${design.id}`)
      .set('Authorization', owner.auth)
      .expect(200);
    expect(res.body.moderation).toMatchObject({
      canAppeal: false,
      appeal: { id: appeal.body.id, status: 'PENDING' },
    });

    // Withdrawn: appealable again, the withdrawn appeal is reported.
    await request(http)
      .post(`/v1/moderation/appeals/${appeal.body.id}/withdraw`)
      .set('Authorization', owner.auth)
      .expect(200);
    res = await request(http)
      .get(`/v1/designs/${design.id}`)
      .set('Authorization', owner.auth)
      .expect(200);
    expect(res.body.moderation).toMatchObject({
      canAppeal: true,
      appeal: { id: appeal.body.id, status: 'WITHDRAWN' },
    });

    // Overturned: design approved, the owner still reads the outcome of the appeal.
    const second = await request(http)
      .post('/v1/moderation/appeals')
      .set('Authorization', owner.auth)
      .send({ decisionId: rejected.id, statement: 'Please look again.' })
      .expect(201);
    await decisions.resolveAppeal('reviewer-2', second.body.id, {
      resolution: 'OVERTURNED',
      notes: 'looks fine',
      customerExplanation: 'We looked again and approved your design.',
    });
    res = await request(http)
      .get(`/v1/designs/${design.id}`)
      .set('Authorization', owner.auth)
      .expect(200);
    expect(res.body.moderationStatus).toBe('APPROVED');
    expect(res.body.moderation).toMatchObject({
      outcome: 'APPROVED',
      canAppeal: false,
      customerExplanation: 'We looked again and approved your design.',
      appeal: { id: second.body.id, status: 'OVERTURNED' },
    });
  });

  it('closes the appeal after 14 days but still shows the verdict', async () => {
    const owner = await customer('c');
    const design = await makeDesign(owner.user.id, 'Old');
    const rejected = await reject(design.id);
    await prisma.moderationDecision.update({
      where: { id: rejected.id },
      data: { createdAt: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000) },
    });
    const res = await request(app.getHttpServer())
      .get(`/v1/designs/${design.id}`)
      .set('Authorization', owner.auth)
      .expect(200);
    expect(res.body.moderation).toMatchObject({
      decisionId: rejected.id,
      outcome: 'REJECTED',
      canAppeal: false,
    });
  });

  it('keeps each owner to their own designs, handles several designs, a flag and an upheld appeal', async () => {
    const owner = await customer('d');
    const other = await customer('e');
    const http = app.getHttpServer();
    const flagged = await makeDesign(owner.user.id, 'Flagged');
    const upheld = await makeDesign(owner.user.id, 'Upheld');
    const clean = await makeDesign(owner.user.id, 'Clean');
    const theirs = await makeDesign(other.user.id, 'Theirs');
    await decisions.recordAdminDecision({
      subjectType: ModerationSubjectType.DESIGN,
      subjectId: flagged.id,
      outcome: ModerationStatus.FLAGGED,
      actorUserId: 'seed-admin',
    });
    const first = await reject(upheld.id);
    await reject(theirs.id);
    const appeal = await request(http)
      .post('/v1/moderation/appeals')
      .set('Authorization', owner.auth)
      .send({ decisionId: first.id, statement: 'Please look again.' })
      .expect(201);
    await decisions.resolveAppeal('reviewer-3', appeal.body.id, {
      resolution: 'UPHELD',
      notes: 'policy applies',
    });

    const list = await request(http)
      .get('/v1/designs?limit=50')
      .set('Authorization', owner.auth)
      .expect(200);
    type Row = { id: string; moderation: Record<string, unknown> | null };
    const rows = new Map((list.body.items as Row[]).map((d) => [d.id, d]));
    expect(rows.has(theirs.id)).toBe(false);
    expect(rows.get(clean.id)?.moderation).toBeNull();
    expect(rows.get(flagged.id)?.moderation).toMatchObject({
      outcome: 'FLAGGED',
      canAppeal: true,
      appeal: null,
    });
    // Upheld is final: the result is shown and nothing more can be appealed.
    expect(rows.get(upheld.id)?.moderation).toMatchObject({
      outcome: 'REJECTED',
      canAppeal: false,
      appeal: { id: appeal.body.id, status: 'UPHELD' },
    });
    expect(rows.get(upheld.id)?.moderation?.decisionId).not.toBe(first.id);
    const again = await request(http)
      .post('/v1/moderation/appeals')
      .set('Authorization', owner.auth)
      .send({
        decisionId: rows.get(upheld.id)?.moderation?.decisionId,
        statement: 'One more time.',
      })
      .expect(400);
    expect(JSON.stringify(again.body)).toMatch(/final/i);

    // The view never answers for designs that are not the caller's.
    const views = await decisions.ownerDesignViews(owner.user.id, [theirs.id]);
    expect(views.size).toBe(0);
  });
});
