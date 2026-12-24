import { INestApplication } from '@nestjs/common';
import { getStorageToken } from '@nestjs/throttler';
import * as bcrypt from 'bcrypt';
import request from 'supertest';
import { App } from 'supertest/types';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { SUPER_ADMIN_ROLE_ID } from '../src/auth/admin-permissions';
import { ModerationService } from '../src/moderation/moderation.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { assertDesignsOrderableBy } from '../src/pricing/design-order-eligibility';
import { PricingService } from '../src/pricing/pricing.service';
import { S3Service } from '../src/storage/s3.service';
import {
  AuthSurface,
  CampaignStatus,
  CurrencyCode,
  ModerationAppealStatus,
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
// 1x1 transparent PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

/** One text layer on the front, the way the editor saves it. */
const design = (text: string, left = 100) => ({
  version: 1,
  views: {
    front: {
      fabricJson: {
        objects: [{ type: 'i-text', text, left, top: 100 }],
      },
      isUsed: true,
      layerCount: 1,
    },
  },
});

/** The same document with its keys in another order. */
const reordered = (text: string) => ({
  views: {
    front: {
      layerCount: 1,
      isUsed: true,
      fabricJson: {
        objects: [{ top: 100, left: 100, text, type: 'i-text' }],
      },
    },
  },
  version: 1,
});

/**
 * TTW-286: a moderation verdict survives the owner saving or copying the design. Real
 * Postgres and real HTTP. The external AI is a stub that approves everything, which is the
 * setting where a verdict could be lifted by itself.
 */
describe('Design moderation across saves (e2e, TTW-286)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let authService: AuthService;
  let productId: string;
  let owner: { id: string; token: string };
  let admin: { id: string; token: string };
  /** Runs while the stub is "screening", before it answers. */
  let whileScreening: (() => Promise<unknown>) | undefined;
  /** What the stub answers next; it approves unless a test says otherwise. */
  let nextVerdict: ModerationStatus | undefined;
  let variantId: string;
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
          .overrideProvider(S3Service)
          .useValue({
            uploadPrivateObject: ({ key }: { key: string }) =>
              Promise.resolve({ key }),
          })
          .overrideProvider(ModerationService)
          .useValue({
            moderate: async () => {
              const during = whileScreening;
              const status = nextVerdict ?? ModerationStatus.APPROVED;
              whileScreening = undefined;
              nextVerdict = undefined;
              await during?.();
              return { status, notes: 'stub verdict', maxScore: 0 };
            },
          }),
    });
    // One listening server: without it, parallel requests each open their own.
    await app.listen(0);
    prisma = app.get(PrismaService);
    authService = app.get(AuthService);
    const category = await prisma.category.create({
      data: { name: `Resave Cat ${stamp}`, slug: `resave-cat-${stamp}` },
    });
    const product = await prisma.product.create({
      data: {
        name: `Resave Tee ${stamp}`,
        slug: `resave-tee-${stamp}`,
        status: ProductStatus.ACTIVE,
        categoryId: category.id,
      },
    });
    productId = product.id;
    const variant = await prisma.productVariant.create({
      data: { productId, name: 'Default', sku: `SKU-RESAVE-${stamp}` },
    });
    variantId = variant.id;
    owner = await createUser(UserRole.CUSTOMER);
    admin = await createUser(UserRole.ADMIN);
  });

  afterAll(async () => {
    // The uploads are stubbed, so no picture exists behind a thumbnail path: leave no row of
    // the shared database pointing at one (the admin pages would get a 404 for it).
    await prisma.design.updateMany({
      where: { productId },
      data: { thumbnailUrl: null },
    });
    await closeE2eApp(app);
    if (previousScreening === undefined) {
      delete process.env.AI_SCREENING_ENABLED;
    } else {
      process.env.AI_SCREENING_ENABLED = previousScreening;
    }
  });

  async function createUser(role: UserRole) {
    counter += 1;
    const user = await prisma.user.create({
      data: {
        email: `resave-${stamp}-${counter}@example.com`,
        passwordHash: await bcrypt.hash(PASSWORD, 10),
        role,
        adminRoleId: role === UserRole.ADMIN ? SUPER_ADMIN_ROLE_ID : null,
        status: UserStatus.ACTIVE,
        firstName: 'Re',
        lastName: 'Save',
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

  async function createDesign(text = 'Words') {
    const res = await http()
      .post('/v1/designs')
      .set(as(owner.token))
      .send({ name: 'Resave', productId, designData: design(text) })
      .expect(201);
    return res.body.id as string;
  }

  const save = (id: string, designData: object) =>
    http()
      .patch(`/v1/designs/${id}`)
      .set(as(owner.token))
      .send({ designData })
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

  async function appeal(id: string) {
    const decision = await prisma.moderationDecision.findFirstOrThrow({
      where: { subjectType: ModerationSubjectType.DESIGN, subjectId: id },
      orderBy: { createdAt: 'desc' },
    });
    const res = await http()
      .post('/v1/moderation/appeals')
      .set(as(owner.token))
      .send({ decisionId: decision.id, statement: 'Please look again' })
      .expect(201);
    return res.body.id as string;
  }

  const resolve = (appealId: string, resolution: string, token: string) =>
    http()
      .post(`/v1/admin/moderation/appeals/${appealId}/resolve`)
      .set(as(token))
      .send({ resolution, notes: 'Reviewed by a second admin.' })
      .expect((res) => expect([200, 201]).toContain(res.status));

  const row = (id: string) =>
    prisma.design.findUniqueOrThrow({ where: { id } });
  const status = async (id: string) => (await row(id)).moderationStatus;
  const decisions = (id: string) =>
    prisma.moderationDecision.count({ where: { subjectId: id } });
  const appealStatus = async (id: string) =>
    (await prisma.moderationAppeal.findUniqueOrThrow({ where: { id } })).status;

  async function moderated(verdict: ModerationStatus) {
    const id = await createDesign();
    await decide(id, verdict);
    return { id, appealId: await appeal(id) };
  }

  describe.each([ModerationStatus.REJECTED, ModerationStatus.FLAGGED])(
    'a %s design',
    (verdict) => {
      it.each([
        ['the same document', design('Words')],
        ['the same document, keys reordered', reordered('Words')],
      ])(
        'saved with %s keeps its status and appeal, with no new decision',
        async (_name, data) => {
          const { id, appealId } = await moderated(verdict);
          const before = await decisions(id);

          await save(id, data);

          expect(await status(id)).toBe(verdict);
          expect(await appealStatus(appealId)).toBe(
            ModerationAppealStatus.PENDING,
          );
          expect(await decisions(id)).toBe(before);
        },
      );

      it('saves a moved layer without touching status, decisions or appeal', async () => {
        const { id, appealId } = await moderated(verdict);
        const before = await decisions(id);

        await save(id, design('Words', 250));

        expect((await row(id)).designData).toEqual(design('Words', 250));
        expect(await status(id)).toBe(verdict);
        expect(await appealStatus(appealId)).toBe(
          ModerationAppealStatus.PENDING,
        );
        expect(await decisions(id)).toBe(before);
      });

      it('keeps its verdict on a copy, tells nobody, and cannot be approved through the copy', async () => {
        const { id } = await moderated(verdict);
        const mails = () =>
          prisma.notificationOutbox.count({
            where: { recipientUserId: owner.id },
          });
        const before = await mails();

        const copy = await http()
          .post(`/v1/designs/${id}/duplicate`)
          .set(as(owner.token))
          .expect(201);
        const copyId = copy.body.id as string;

        expect(await status(copyId)).toBe(verdict);
        expect(await mails()).toBe(before);
        await save(copyId, design('Other words'));
        await save(copyId, design('Still other words'));
        expect(await status(copyId)).not.toBe(ModerationStatus.APPROVED);
      });
    },
  );

  it('sends a changed rejected design to an admin, and never approves it by itself', async () => {
    const { id, appealId } = await moderated(ModerationStatus.REJECTED);

    await save(id, design('Corrected'));

    expect(await status(id)).toBe(ModerationStatus.PENDING);
    expect(await appealStatus(appealId)).toBe(ModerationAppealStatus.WITHDRAWN);
    await save(id, design('Corrected again'));
    await save(id, design('And again'));
    expect(await status(id)).toBe(ModerationStatus.PENDING);

    // A copy of it, while it waits, cannot be approved automatically either.
    const copy = await http()
      .post(`/v1/designs/${id}/duplicate`)
      .set(as(owner.token))
      .expect(201);
    await save(copy.body.id as string, design('On the copy'));
    expect(await status(copy.body.id as string)).toBe(ModerationStatus.PENDING);
  });

  it('keeps a changed flagged design flagged', async () => {
    const { id, appealId } = await moderated(ModerationStatus.FLAGGED);

    await save(id, design('Corrected'));
    await save(id, design('Corrected again'));

    expect(await status(id)).toBe(ModerationStatus.FLAGGED);
    expect(await appealStatus(appealId)).toBe(ModerationAppealStatus.WITHDRAWN);
  });

  it('screens normally again once an admin has approved the design', async () => {
    const { id } = await moderated(ModerationStatus.REJECTED);
    await save(id, design('Corrected'));
    await decide(id, ModerationStatus.APPROVED);

    await save(id, design('A later change'));

    expect(await status(id)).toBe(ModerationStatus.APPROVED);
  });

  it('screens a design with no such history as before', async () => {
    const id = await createDesign();
    expect(await status(id)).toBe(ModerationStatus.APPROVED);
    const before = await decisions(id);

    await save(id, design('Words'));
    expect(await decisions(id)).toBe(before);

    await save(id, design('New words'));
    expect(await status(id)).toBe(ModerationStatus.APPROVED);
    expect(await decisions(id)).toBe(before + 1);
  });

  it('does not overwrite a rejection that arrives while a save is being screened', async () => {
    const id = await createDesign();
    whileScreening = () => decide(id, ModerationStatus.REJECTED);

    await save(id, design('Changed during screening'));

    expect(await status(id)).toBe(ModerationStatus.REJECTED);
    expect((await row(id)).designData).toEqual(
      design('Changed during screening'),
    );
  });

  it('never ends approved when an admin rejection and a save run together', async () => {
    for (let round = 0; round < 5; round++) {
      const { id } = await moderated(ModerationStatus.FLAGGED);

      await Promise.all([
        decide(id, ModerationStatus.REJECTED),
        save(id, design(`Round ${round}`)),
      ]);

      expect([ModerationStatus.REJECTED, ModerationStatus.PENDING]).toContain(
        await status(id),
      );
    }
  });

  const copyOf = async (id: string) => {
    const res = await http()
      .post(`/v1/designs/${id}/duplicate`)
      .set(as(owner.token))
      .expect(201);
    return res.body.id as string;
  };

  /** The rule quotes and orders apply (TTW-239), against the real database. */
  const orderable = (designId: string) =>
    assertDesignsOrderableBy(prisma, owner.id, [{ variantId, designId }]);
  const refusal = { response: { code: 'DESIGN_REJECTED' } };

  describe('ordering after a rejection', () => {
    it('stays refused once the design is changed, and for its copies, until a person approves', async () => {
      const { id } = await moderated(ModerationStatus.REJECTED);

      await save(id, design('One character more'));
      expect(await status(id)).toBe(ModerationStatus.PENDING);
      await expect(orderable(id)).rejects.toMatchObject(refusal);
      await save(id, design('And another'));
      await expect(orderable(id)).rejects.toMatchObject(refusal);

      const copy = await copyOf(id);
      await expect(orderable(copy)).rejects.toMatchObject(refusal);
      await expect(orderable(await copyOf(copy))).rejects.toMatchObject(
        refusal,
      );

      await decide(id, ModerationStatus.APPROVED);
      await expect(orderable(id)).resolves.toBeUndefined();
    });

    it('stays refused when screening flags the changed design', async () => {
      const { id } = await moderated(ModerationStatus.REJECTED);
      nextVerdict = ModerationStatus.FLAGGED;

      await save(id, design('Changed'));

      expect(await status(id)).toBe(ModerationStatus.FLAGGED);
      await expect(orderable(id)).rejects.toMatchObject(refusal);
      await expect(orderable(await copyOf(id))).rejects.toMatchObject(refusal);
    });

    it('stays refused when a person flags it or upholds an appeal: only approval lifts', async () => {
      const { id } = await moderated(ModerationStatus.REJECTED);
      nextVerdict = ModerationStatus.FLAGGED;
      await save(id, design('Changed'));
      const other = await createUser(UserRole.ADMIN);

      await resolve(await appeal(id), 'UPHELD', other.token);
      expect(await status(id)).toBe(ModerationStatus.FLAGGED);
      await expect(orderable(id)).rejects.toMatchObject(refusal);
      await expect(orderable(await copyOf(id))).rejects.toMatchObject(refusal);

      await decide(id, ModerationStatus.FLAGGED);
      await expect(orderable(id)).rejects.toMatchObject(refusal);

      await decide(id, ModerationStatus.APPROVED);
      await expect(orderable(id)).resolves.toBeUndefined();
    });

    it('is allowed again when an appeal is overturned in favour of the design', async () => {
      const { id, appealId } = await moderated(ModerationStatus.REJECTED);
      const other = await createUser(UserRole.ADMIN);

      await resolve(appealId, 'OVERTURNED', other.token);

      await expect(orderable(id)).resolves.toBeUndefined();
    });

    it('does not touch designs that were never rejected', async () => {
      const flagged = await moderated(ModerationStatus.FLAGGED);
      await save(flagged.id, design('Changed'));
      await expect(orderable(flagged.id)).resolves.toBeUndefined();
      await expect(
        orderable(await copyOf(await createDesign())),
      ).resolves.toBeUndefined();
    });
  });

  describe('decisions taken while a save is being screened', () => {
    it('keeps a rejection confirmed during the screening', async () => {
      const { id } = await moderated(ModerationStatus.REJECTED);
      whileScreening = () => decide(id, ModerationStatus.REJECTED);

      await save(id, design('Changed'));

      expect(await status(id)).toBe(ModerationStatus.REJECTED);
    });

    it('keeps a rejection upheld on appeal during the screening', async () => {
      const { id, appealId } = await moderated(ModerationStatus.REJECTED);
      const other = await createUser(UserRole.ADMIN);
      whileScreening = () => resolve(appealId, 'UPHELD', other.token);

      await save(id, design('Changed'));

      expect(await status(id)).toBe(ModerationStatus.REJECTED);
    });

    it('keeps an approval given while a moved layer is screened', async () => {
      const { id } = await moderated(ModerationStatus.REJECTED);
      await save(id, design('Corrected'));
      nextVerdict = ModerationStatus.PENDING;
      whileScreening = () => decide(id, ModerationStatus.APPROVED);

      await save(id, design('Corrected', 300));

      expect(await status(id)).toBe(ModerationStatus.APPROVED);
    });

    it('records a stricter screening of new content even if the status moved meanwhile', async () => {
      const id = await createDesign();
      nextVerdict = ModerationStatus.REJECTED;
      whileScreening = () => decide(id, ModerationStatus.FLAGGED);

      await save(id, design('Much worse'));

      expect(await status(id)).toBe(ModerationStatus.REJECTED);
    });

    it('keeps a rejection given while a new thumbnail is screened', async () => {
      const id = await createDesign();
      nextVerdict = ModerationStatus.FLAGGED;
      whileScreening = () => decide(id, ModerationStatus.REJECTED);

      await http()
        .post(`/v1/designs/${id}/thumbnail`)
        .set(as(owner.token))
        .attach('thumbnail', PNG, {
          filename: 'thumb.png',
          contentType: 'image/png',
        })
        .expect(200);

      expect(await status(id)).toBe(ModerationStatus.REJECTED);
    });
  });

  describe('an appeal resolved while something else writes the design', () => {
    it.each([
      [
        'another admin decides',
        (id: string) =>
          http()
            .patch(`/v1/admin/designs/${id}/moderation`)
            .set(as(admin.token))
            .send({
              status: ModerationStatus.REJECTED,
              notes: 'again',
              reasonForOwner: 'Not suitable for printing',
            }),
      ],
      [
        'the owner saves a change',
        (id: string) =>
          http()
            .patch(`/v1/designs/${id}`)
            .set(as(owner.token))
            .send({ designData: design('Changed meanwhile') }),
      ],
    ])(
      'answers without a server error when %s',
      async (_name, write) => {
        const other = await createUser(UserRole.ADMIN);
        for (let round = 0; round < 10; round++) {
          const { id, appealId } = await moderated(ModerationStatus.REJECTED);

          const [resolved, written] = await Promise.all([
            http()
              .post(`/v1/admin/moderation/appeals/${appealId}/resolve`)
              .set(as(other.token))
              .send({ resolution: 'UPHELD' }),
            write(id),
          ]);

          // The resolution may find the appeal already withdrawn (400 or 409), never fail.
          expect([200, 201, 400, 409]).toContain(resolved.status);
          expect(written.status).toBe(200);
        }
      },
      60_000,
    );
  });

  describe('campaign quotes and orders', () => {
    let addressId: string;
    let organizerId: string;
    let buyer: { id: string; token: string };

    beforeAll(async () => {
      organizerId = (await createUser(UserRole.CUSTOMER)).id;
      buyer = await createUser(UserRole.CUSTOMER);
      await prisma.productPrice.create({
        data: { productId, currency: CurrencyCode.NGN, amount: 5000 },
      });
      await prisma.inventoryItem.create({
        data: {
          variantId,
          stockOnHand: 100,
          reserved: 0,
          trackInventory: true,
          lowStockThreshold: 0,
        },
      });
      await prisma.geoState.upsert({
        where: { code: 'LA' },
        update: { isActive: true },
        create: { code: 'LA', name: 'Lagos', isActive: true },
      });
      const zone = await prisma.shippingZone.create({
        data: { name: `Resave Lagos ${stamp}`, isActive: true },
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
      addressId = (
        await prisma.address.create({
          data: {
            userId: buyer.id,
            addressLine1: '1 Resave Street',
            city: 'Ikeja',
            state: 'Lagos',
            stateCode: 'LA',
            lgaId: (await ensureLga(prisma)).id,
            countryCode: 'NG',
            country: 'Nigeria',
          },
        })
      ).id;
    });

    /** A live campaign selling the design, as it is after its activation. */
    async function campaignFor(designId: string) {
      counter += 1;
      return prisma.campaign.create({
        data: {
          organizerId,
          title: `Resave Campaign ${stamp}-${counter}`,
          slug: `resave-campaign-${stamp}-${counter}`,
          status: CampaignStatus.ACTIVE,
          moderationStatus: ModerationStatus.APPROVED,
          endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          products: {
            create: {
              productId,
              designId,
              prices: { create: { currency: CurrencyCode.NGN, amount: 8000 } },
            },
          },
        },
      });
    }

    const send = (path: string, designId: string) =>
      http()
        .post(path)
        .set(as(buyer.token))
        .send({
          shippingAddressId: addressId,
          items: [{ variantId, designId, quantity: 1 }],
        });
    const orders = (id: string) => `/v1/campaigns/${id}/orders`;
    const stored = (campaignId: string) =>
      prisma.order.count({ where: { campaignId } });

    it('refuse a rejected design, changed or not, until a person approves it', async () => {
      const id = await createDesign();
      const campaign = await campaignFor(id);
      await send(`${orders(campaign.id)}/quote`, id).expect(200);

      for (const prepare of [
        () => decide(id, ModerationStatus.REJECTED),
        () => save(id, design('Changed after the rejection')),
      ]) {
        await prepare();
        for (const path of [
          `${orders(campaign.id)}/quote`,
          orders(campaign.id),
        ]) {
          const res = await send(path, id).expect(400);
          expect(res.body.code).toBe('DESIGN_REJECTED');
        }
      }
      expect(await stored(campaign.id)).toBe(0);

      await decide(id, ModerationStatus.APPROVED);
      await send(orders(campaign.id), id).expect(201);
    });

    it('refuse a rejection that lands between the quote and the order transaction', async () => {
      const id = await createDesign();
      const campaign = await campaignFor(id);
      const pricing = app.get(PricingService);
      const quote = pricing.quoteCampaign.bind(pricing);
      jest
        .spyOn(pricing, 'quoteCampaign')
        .mockImplementationOnce(async (...args) => {
          const result = await quote(...args);
          await decide(id, ModerationStatus.REJECTED);
          return result;
        });

      const res = await send(orders(campaign.id), id).expect(400);

      expect(res.body.code).toBe('DESIGN_REJECTED');
      expect(await stored(campaign.id)).toBe(0);
    });

    it('still accept a waiting design that was never rejected', async () => {
      const id = await createDesign();
      await prisma.design.update({
        where: { id },
        data: { moderationStatus: ModerationStatus.PENDING },
      });
      const campaign = await campaignFor(id);

      await send(`${orders(campaign.id)}/quote`, id).expect(200);
    });

    it('say nothing about a design the campaign does not sell', async () => {
      const campaign = await campaignFor(await createDesign());
      const other = await createDesign('Elsewhere');
      await decide(other, ModerationStatus.REJECTED);

      const res = await send(`${orders(campaign.id)}/quote`, other).expect(400);

      expect(res.body.code).not.toBe('DESIGN_REJECTED');
    });
  });

  describe('with screening turned off', () => {
    beforeAll(() => {
      process.env.AI_SCREENING_ENABLED = 'false';
    });
    afterAll(() => {
      process.env.AI_SCREENING_ENABLED = 'true';
    });

    it('keeps a rejection on an identical save and sends a change to an admin', async () => {
      const { id, appealId } = await moderated(ModerationStatus.REJECTED);

      await save(id, design('Words'));
      expect(await status(id)).toBe(ModerationStatus.REJECTED);
      expect(await appealStatus(appealId)).toBe(ModerationAppealStatus.PENDING);

      await save(id, design('Changed'));
      expect(await status(id)).toBe(ModerationStatus.PENDING);
      await expect(orderable(id)).rejects.toMatchObject(refusal);
    });
  });
});
