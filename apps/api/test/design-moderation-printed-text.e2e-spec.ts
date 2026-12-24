import { INestApplication } from '@nestjs/common';
import { getStorageToken } from '@nestjs/throttler';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { App } from 'supertest/types';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { SUPER_ADMIN_ROLE_ID } from '../src/auth/admin-permissions';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { ModerationService } from '../src/moderation/moderation.service';
import type { ModerationInput } from '../src/moderation/moderation.types';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  AuthSurface,
  CurrencyCode,
  ModerationStatus,
  ModerationSubjectType,
  ProductStatus,
  ShippingRateProvider,
  ShippingRuleMatchType,
  UserRole,
  UserStatus,
} from '../src/generated/prisma/enums';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';
import { ensureLga } from './utils/geo-fixtures';

const PASSWORD = 'TestPassword1!';
const BANNED = 'forbidden';
const BORDERLINE = 'borderline';

const text = (words: string, type = 'IText', extra: object = {}) => ({
  type,
  text: words,
  ...extra,
});
const side = (objects: unknown[], layers?: unknown[]) => ({
  fabricJson: { objects },
  ...(layers && { layers }),
});
const documentOf = (views: Record<string, unknown>) => ({ version: 1, views });

interface StoredSnapshot {
  views: Array<{ layers: Array<{ kind: string; text?: string }> }>;
}

/**
 * TTW-287: the screening reads the texts the print shop prints. Real Postgres and real HTTP.
 * The external AI is a stub that rejects one word, flags another and approves the rest.
 */
describe('Design moderation reads every printed text (e2e, TTW-287)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  let productId: string;
  let variantId: string;
  let addressId: string;
  let owner: { id: string; token: string };
  let admin: { id: string; token: string };
  /** The texts the stub was asked to read, latest last. */
  const screened: Array<string | undefined> = [];
  /** Runs while the stub is "screening", before it answers. */
  let whileScreening: (() => Promise<unknown>) | undefined;
  const previousScreening = process.env.AI_SCREENING_ENABLED;
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let counter = 0;

  beforeAll(async () => {
    process.env.AI_SCREENING_ENABLED = 'true';
    app = await createE2eApp({
      configure: (b) =>
        b
          // These journeys write more designs a minute than the request limit allows.
          .overrideProvider(getStorageToken())
          .useValue({
            increment: () =>
              Promise.resolve({
                totalHits: 1,
                timeToExpire: 0,
                isBlocked: false,
                timeToBlockExpire: 0,
              }),
          })
          .overrideProvider(ModerationService)
          .useValue({
            moderate: async (input: ModerationInput) => {
              screened.push(input.text);
              const during = whileScreening;
              whileScreening = undefined;
              await during?.();
              const status = input.text?.includes(BANNED)
                ? ModerationStatus.REJECTED
                : input.text?.includes(BORDERLINE)
                  ? ModerationStatus.FLAGGED
                  : ModerationStatus.APPROVED;
              return { status, notes: 'stub verdict', maxScore: 0 };
            },
          }),
    });
    await app.listen(0);
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);
    owner = await createUser(UserRole.CUSTOMER);
    admin = await createUser(UserRole.ADMIN);
    const category = await prisma.category.create({
      data: { name: `Printed Cat ${stamp}`, slug: `printed-cat-${stamp}` },
    });
    const product = await prisma.product.create({
      data: {
        name: `Printed Tee ${stamp}`,
        slug: `printed-tee-${stamp}`,
        status: ProductStatus.ACTIVE,
        categoryId: category.id,
        prices: { create: { currency: CurrencyCode.NGN, amount: 5000 } },
        views: {
          create: [
            { key: 'front', displayName: 'Front', sortOrder: 0 },
            { key: 'back', displayName: 'Back', sortOrder: 1 },
          ],
        },
      },
    });
    productId = product.id;
    const variant = await prisma.productVariant.create({
      data: { productId, name: 'Default', sku: `SKU-PRINTED-${stamp}` },
    });
    variantId = variant.id;
    await prisma.inventoryItem.create({
      data: {
        variantId,
        stockOnHand: 100,
        reserved: 0,
        trackInventory: true,
        lowStockThreshold: 0,
      },
    });
    await seedShipping();
  });

  afterAll(async () => {
    await closeE2eApp(app);
    if (previousScreening === undefined) {
      delete process.env.AI_SCREENING_ENABLED;
    } else {
      process.env.AI_SCREENING_ENABLED = previousScreening;
    }
  });

  async function seedShipping() {
    await prisma.geoState.upsert({
      where: { code: 'LA' },
      update: { isActive: true },
      create: { code: 'LA', name: 'Lagos', isActive: true },
    });
    const zone = await prisma.shippingZone.create({
      data: { name: `Printed Lagos ${stamp}`, isActive: true },
    });
    await prisma.shippingZoneRule.create({
      data: {
        zoneId: zone.id,
        countryCode: 'NG',
        matchType: ShippingRuleMatchType.ADMIN1,
        matchValue: 'LA',
        priority: 100,
        isActive: true,
      },
    });
    await prisma.shippingRate.create({
      data: {
        zoneId: zone.id,
        provider: ShippingRateProvider.INTERNAL,
        serviceLevel: 'STANDARD',
        currency: CurrencyCode.NGN,
        flatFee: 2000,
        priority: 100,
        isActive: true,
        minDeliveryDays: 2,
        maxDeliveryDays: 4,
      },
    });
    const address = await prisma.address.create({
      data: {
        userId: owner.id,
        addressLine1: '1 Printed Street',
        city: 'Ikeja',
        state: 'Lagos',
        stateCode: 'LA',
        lgaId: (await ensureLga(prisma)).id,
        countryCode: 'NG',
        country: 'Nigeria',
      },
    });
    addressId = address.id;
  }

  async function createUser(role: UserRole) {
    counter += 1;
    const user = await prisma.user.create({
      data: {
        email: `printed-${stamp}-${counter}@example.com`,
        passwordHash: await bcrypt.hash(PASSWORD, 10),
        role,
        adminRoleId: role === UserRole.ADMIN ? SUPER_ADMIN_ROLE_ID : null,
        status: UserStatus.ACTIVE,
        firstName: 'Printed',
        lastName: 'Text',
        emailVerifiedAt: new Date(),
      },
    });
    if (role === UserRole.ADMIN) {
      const challenge = await authService.login(
        { email: user.email, password: PASSWORD },
        AuthSurface.ADMIN,
      );
      if (!isMfaChallengeResponse(challenge)) {
        throw new Error('expected MFA enrollment challenge');
      }
      const enrollment = await authService.adminMfaEnrollStart(
        challenge.mfa_token,
      );
      const session = await authService.adminMfaEnrollConfirm(
        challenge.mfa_token,
        generateTotpCode(enrollment.secret),
      );
      return { id: user.id, token: session.access_token };
    }
    const session = await authService.login(
      { email: user.email, password: PASSWORD },
      AuthSurface.CUSTOMER,
    );
    return { id: user.id, token: session.access_token };
  }

  const http = () => request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function createDesign(views: Record<string, unknown>) {
    const res = await http()
      .post('/v1/designs')
      .set(as(owner.token))
      .send({ name: 'Printed', productId, designData: documentOf(views) })
      .expect(201);
    return res.body.id as string;
  }

  const save = (id: string, views: Record<string, unknown>) =>
    http()
      .patch(`/v1/designs/${id}`)
      .set(as(owner.token))
      .send({ designData: documentOf(views) })
      .expect(200);

  const decide = (id: string, status: ModerationStatus) =>
    http()
      .patch(`/v1/admin/designs/${id}/moderation`)
      .set(as(admin.token))
      .send({
        status,
        notes: 'admin decision',
        // TTW-394: a rejection needs the reason the owner reads.
        ...(status === ModerationStatus.REJECTED
          ? { reasonForOwner: 'Not suitable for printing' }
          : {}),
      })
      .expect(200);

  const status = async (id: string) =>
    (await prisma.design.findUniqueOrThrow({ where: { id } })).moderationStatus;

  const latestDecision = (id: string) =>
    prisma.moderationDecision.findFirstOrThrow({
      where: { subjectType: ModerationSubjectType.DESIGN, subjectId: id },
      orderBy: { createdAt: 'desc' },
    });

  /** A clean side the old extraction did read: what let such a design be approved. */
  const clean = { sleeve: side([text('Clean')]) };

  const bypasses: Array<[string, Record<string, unknown>]> = [
    ['spelled Textbox', { front: side([text(BANNED, 'Textbox')]) }],
    ['spelled ITEXT', { front: side([text(BANNED, 'ITEXT')]) }],
    ['spelled Text', { back: side([text(BANNED, 'Text')]) }],
    [
      'in `layers` beside an empty `objects` list',
      { front: side([], [{ type: 'text', content: BANNED }]) },
    ],
    [
      'in `layers` beside hidden objects only',
      {
        front: side(
          [text('Hidden', 'IText', { visible: false })],
          [text(BANNED, 'Textbox')],
        ),
      },
    ],
  ];

  it.each(bypasses)(
    'rejects a new design with a banned word %s',
    async (_name, views) => {
      const id = await createDesign({ ...clean, ...views });

      expect(await status(id)).toBe(ModerationStatus.REJECTED);
      expect((await latestDecision(id)).outcome).toBe(
        ModerationStatus.REJECTED,
      );
    },
  );

  it.each(bypasses)(
    'rejects an approved design saved with a banned word %s',
    async (_name, views) => {
      const id = await createDesign({ front: side([text('Clean')]) });
      expect(await status(id)).toBe(ModerationStatus.APPROVED);

      await save(id, { ...clean, ...views });

      expect(await status(id)).toBe(ModerationStatus.REJECTED);
    },
  );

  it('reads exactly the texts the print copy of a real order keeps', async () => {
    const id = await createDesign({
      front: side(
        [
          text('First', 'Textbox'),
          text(BANNED, 'IText', { visible: false }),
          text('Second', 'TEXT'),
        ],
        [text(BANNED)],
      ),
      back: side([], [{ type: 'I-Text', content: 'Third' }]),
    });
    const read = screened.at(-1);
    expect(await status(id)).toBe(ModerationStatus.APPROVED);

    const order = await http()
      .post('/v1/orders')
      .set(as(owner.token))
      .send({
        shippingAddressId: addressId,
        items: [{ variantId, designId: id, quantity: 1 }],
      })
      .expect(201);
    const item = await prisma.orderItem.findFirstOrThrow({
      where: { orderId: order.body.id as string },
    });
    const printed = (
      item.designSnapshot as unknown as StoredSnapshot
    ).views.flatMap((view) =>
      view.layers.flatMap((layer) =>
        layer.kind === 'text' ? [layer.text] : [],
      ),
    );

    expect(printed).toEqual(['First', 'Second', 'Third']);
    expect(read?.split(' | ').sort()).toEqual([...printed].sort());
  });

  it('screens a hidden text when a save shows it', async () => {
    const hidden = { front: side([text(BANNED, 'IText', { visible: false })]) };
    const id = await createDesign({
      front: side([text(BANNED, 'IText', { visible: false }), text('Clean')]),
    });
    expect(await status(id)).toBe(ModerationStatus.APPROVED);

    await save(id, hidden);
    expect(await status(id)).toBe(ModerationStatus.PENDING);
    await save(id, { front: side([text(BANNED)]) });

    expect(await status(id)).toBe(ModerationStatus.REJECTED);
  });

  it('does not lose that screening when an admin approves meanwhile', async () => {
    const shown = (visible: boolean) => ({
      front: side([text('Clean'), text(BANNED, 'IText', { visible })]),
    });
    const id = await createDesign(shown(false));
    expect(await status(id)).toBe(ModerationStatus.APPROVED);
    whileScreening = () => decide(id, ModerationStatus.APPROVED);

    await save(id, shown(true));

    expect(await status(id)).toBe(ModerationStatus.REJECTED);
  });

  describe('under a flag, which can still be ordered', () => {
    const order = (designId: string) =>
      http()
        .post('/v1/orders')
        .set(as(owner.token))
        .send({
          shippingAddressId: addressId,
          items: [{ variantId, designId, quantity: 1 }],
        });
    const mild = (visible = true) => text(BORDERLINE, 'IText', { visible });

    it.each([
      [
        'a hidden banned text is shown',
        { front: side([mild(), text(BANNED, 'IText', { visible: false })]) },
        { front: side([mild(), text(BANNED)]) },
      ],
      [
        'hiding a layer makes a banned legacy text printable',
        { front: side([mild()], [text(BANNED)]) },
        { front: side([mild(false)], [text(BANNED)]) },
      ],
    ])('rejects the design when %s', async (_name, before, after) => {
      const id = await createDesign(before);
      expect(await status(id)).toBe(ModerationStatus.FLAGGED);

      await save(id, after);

      expect(await status(id)).toBe(ModerationStatus.REJECTED);
      expect((await latestDecision(id)).outcome).toBe(
        ModerationStatus.REJECTED,
      );
      const res = await order(id).expect(400);
      expect(res.body.code).toBe('DESIGN_REJECTED');
    });

    it('rejects it too when an admin flags it during that screening', async () => {
      const id = await createDesign({
        front: side([text('Clean'), text(BANNED, 'IText', { visible: false })]),
      });
      whileScreening = () => decide(id, ModerationStatus.FLAGGED);

      await save(id, { front: side([text('Clean'), text(BANNED)]) });

      expect(await status(id)).toBe(ModerationStatus.REJECTED);
    });
  });
});
