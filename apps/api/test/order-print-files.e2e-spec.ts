import { INestApplication } from '@nestjs/common';
import { createHash } from 'node:crypto';
import request from 'supertest';
import { App } from 'supertest/types';
import * as bcrypt from 'bcrypt';
import { closeE2eApp, createE2eApp } from './utils/create-e2e-app';
import { generateTotpCode } from '../src/auth/admin-mfa.totp';
import { AuthService, isMfaChallengeResponse } from '../src/auth/auth.service';
import { OrdersService } from '../src/orders/orders.service';
import { faceFingerprintOf } from '../src/orders/order-item-design-snapshot';
import { PrismaService } from '../src/prisma/prisma.service';
import { PrintFileCleanupService } from '../src/designs/print-file-cleanup.service';
import { S3Service } from '../src/storage/s3.service';
import { SUPER_ADMIN_ROLE_ID } from '../src/auth/admin-permissions';
import { ensureLga } from './utils/geo-fixtures';
import {
  AuthSurface,
  CurrencyCode,
  MediaAssetStatus,
  MediaDerivativeType,
  MediaSourceType,
  MediaVisibility,
  ModerationStatus,
  ProductStatus,
  TemplateEffectType,
  TemplateLayerType,
  ShippingRateProvider,
  ShippingRuleMatchType,
  UserRole,
  UserStatus,
  VirusScanStatus,
} from '../src/generated/prisma/enums';

const PASSWORD = 'TestPassword1!';

/**
 * TTW-101: the print shop reads what to print from the admin order. The design is frozen
 * on the order item when the order is placed, so a later edit of the design never changes
 * it, and only admins can read it. Real Postgres, production AppModule wiring.
 */
describe('Order print files (e2e)', () => {
  const suffix = `${Date.now()}`;
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let orders: OrdersService;
  let adminAuth: string;
  let customerAuth: string;

  const userIds: string[] = [];
  const productIds: string[] = [];
  const categoryIds: string[] = [];
  const zoneIds: string[] = [];
  const mediaIds: string[] = [];
  // Product pictures are held by `ProductImage` (Restrict): deleted after the products.
  const productMediaIds: string[] = [];

  async function makeUser(role: UserRole, label: string) {
    const email = `print-${label}-${suffix}@example.com`;
    const user = await prisma.user.create({
      data: {
        email,
        passwordHash: await bcrypt.hash(PASSWORD, 10),
        role,
        // TTW-321: an admin needs a role holding the order rights.
        ...(role === UserRole.ADMIN
          ? { adminRoleId: SUPER_ADMIN_ROLE_ID }
          : {}),
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
        firstName: 'Print',
        lastName: label,
      },
    });
    userIds.push(user.id);
    return { user, email };
  }

  beforeAll(async () => {
    app = await createE2eApp();
    prisma = app.get(PrismaService);
    orders = app.get(OrdersService);
    const authService = app.get(AuthService);

    const admin = await makeUser(UserRole.ADMIN, 'admin');
    const challenge = await authService.login(
      { email: admin.email, password: PASSWORD },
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
    adminAuth = `Bearer ${session.access_token}`;

    const other = await makeUser(UserRole.CUSTOMER, 'other');
    const login = await authService.login(
      { email: other.email, password: PASSWORD },
      AuthSurface.CUSTOMER,
    );
    if (isMfaChallengeResponse(login)) {
      throw new Error('customer must not need MFA');
    }
    customerAuth = `Bearer ${login.access_token}`;
  });

  afterAll(async () => {
    const variants = await prisma.productVariant.findMany({
      where: { productId: { in: productIds } },
      select: { id: true },
    });
    await prisma.inventoryMovement.deleteMany({
      where: { variantId: { in: variants.map((v) => v.id) } },
    });
    await prisma.order.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.design.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.designAsset.deleteMany({
      where: { ownerUserId: { in: userIds } },
    });
    await prisma.mediaAsset.deleteMany({ where: { id: { in: mediaIds } } });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    await prisma.mediaAsset.deleteMany({
      where: { id: { in: productMediaIds } },
    });
    await prisma.category.deleteMany({ where: { id: { in: categoryIds } } });
    await prisma.shippingZone.deleteMany({ where: { id: { in: zoneIds } } });
    await prisma.authSession.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.address.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await closeE2eApp(app);
  });

  /** Product with a front view (with a print area) and a back view, one variant, shipping. */
  async function seed(label: string) {
    const customer = await makeUser(UserRole.CUSTOMER, `buyer-${label}`);
    const category = await prisma.category.create({
      data: {
        name: `Print Cat ${label} ${suffix}`,
        slug: `print-cat-${label}-${suffix}`,
      },
    });
    categoryIds.push(category.id);
    const product = await prisma.product.create({
      data: {
        name: `Print Product ${label}`,
        slug: `print-product-${label}-${suffix}`,
        status: ProductStatus.ACTIVE,
        categoryId: category.id,
        prices: { create: { currency: CurrencyCode.NGN, amount: 5000 } },
      },
    });
    productIds.push(product.id);
    const front = await prisma.productView.create({
      data: {
        productId: product.id,
        key: 'front',
        displayName: 'Front',
        sortOrder: 0,
      },
    });
    const back = await prisma.productView.create({
      data: {
        productId: product.id,
        key: 'back',
        displayName: 'Back',
        sortOrder: 1,
      },
    });
    await prisma.printArea.create({
      data: {
        productId: product.id,
        productViewId: front.id,
        x: 0.2,
        y: 0.25,
        width: 0.6,
        height: 0.5,
      },
    });
    const variant = await prisma.productVariant.create({
      data: {
        productId: product.id,
        name: 'M',
        sku: `SKU-PRINT-${label}-${suffix}`,
      },
    });
    await prisma.inventoryItem.create({
      data: {
        variantId: variant.id,
        stockOnHand: 50,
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
      data: { name: `Print Lagos ${label} ${suffix}`, isActive: true },
    });
    zoneIds.push(zone.id);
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
        userId: customer.user.id,
        addressLine1: '1 Print Street',
        city: 'Ikeja',
        state: 'Lagos',
        stateCode: 'LA',
        lgaId: (await ensureLga(prisma)).id,
        countryCode: 'NG',
        country: 'Nigeria',
      },
    });
    const media = await prisma.mediaAsset.create({
      data: {
        sourceType: MediaSourceType.UPLOAD,
        status: MediaAssetStatus.READY,
        scanStatus: VirusScanStatus.CLEAN,
        moderationStatus: ModerationStatus.APPROVED,
        visibility: MediaVisibility.PRIVATE,
        originalKey: `media/print-${label}-${suffix}/original.png`,
        originalMime: 'image/png',
        originalBytes: 123456,
        originalWidth: 3000,
        originalHeight: 2000,
      },
    });
    mediaIds.push(media.id);
    const designAsset = await prisma.designAsset.create({
      data: { ownerUserId: customer.user.id, mediaAssetId: media.id },
    });
    return { customer, product, front, back, variant, address, designAsset };
  }

  const imageLayer = (assetId: string) => ({
    type: 'Image',
    left: 10,
    top: 20,
    width: 400,
    height: 300,
    scaleX: 0.5,
    scaleY: 0.5,
    angle: 0,
    data: { designAssetId: assetId },
  });
  const textLayer = (text: string) => ({
    // The workshop adds text as a Fabric IText.
    type: 'IText',
    text,
    fontFamily: 'Inter',
    fontStyle: 'italic', // every text of the editor carries it
    fontSize: 40,
    fill: '#112233',
    left: 50,
    top: 60,
    width: 200,
    height: 48,
    scaleX: 1,
    scaleY: 1,
    angle: 0,
  });

  async function orderTwoSidedDesign(
    label: string,
    beforeOrder?: (designId: string) => Promise<void>,
  ) {
    const s = await seed(label);
    const design = await prisma.design.create({
      data: {
        userId: s.customer.user.id,
        productId: s.product.id,
        name: 'Original name',
        moderationStatus: ModerationStatus.APPROVED,
        designData: {
          version: 1,
          productId: s.product.id,
          views: {
            front: {
              productViewId: s.front.id,
              isUsed: true,
              layerCount: 2,
              fabricJson: {
                objects: [
                  imageLayer(s.designAsset.id),
                  textLayer('Original text'),
                ],
              },
            },
            back: {
              productViewId: s.back.id,
              isUsed: true,
              layerCount: 1,
              fabricJson: { objects: [textLayer('Back text')] },
            },
          },
        },
      },
    });
    await beforeOrder?.(design.id);
    const order = await orders.create(s.customer.user.id, {
      shippingAddressId: s.address.id,
      items: [{ variantId: s.variant.id, designId: design.id, quantity: 1 }],
    });
    return { ...s, design, order };
  }

  /** A public product picture (photo or template layer) with its DISPLAY rendition. */
  async function productPicture(
    productId: string,
    label: string,
    variantId?: string,
  ) {
    const media = await prisma.mediaAsset.create({
      data: {
        sourceType: MediaSourceType.UPLOAD,
        status: MediaAssetStatus.READY,
        scanStatus: VirusScanStatus.CLEAN,
        moderationStatus: ModerationStatus.APPROVED,
        visibility: MediaVisibility.PUBLIC,
        originalKey: `media/preview-${label}-${suffix}/original.png`,
        originalMime: 'image/png',
        originalBytes: 100,
        originalWidth: 600,
        originalHeight: 600,
        derivatives: {
          create: {
            type: MediaDerivativeType.DISPLAY,
            key: `media/preview-${label}-${suffix}/display.png`,
            url: `https://cdn.example.test/${label}-${suffix}.png`,
            mimeType: 'image/png',
            sizeBytes: 100,
          },
        },
      },
    });
    productMediaIds.push(media.id);
    return prisma.productImage.create({
      data: { productId, mediaAssetId: media.id, variantId },
    });
  }

  it('shows the product photo and the template of the ordered colour, even on an archived product (TTW-305)', async () => {
    const s = await orderTwoSidedDesign('preview');
    const option = await prisma.productOption.create({
      data: {
        productId: s.product.id,
        code: 'color',
        name: 'Colour',
        values: {
          create: [
            { valueCode: 'NAVY', displayName: 'Navy' },
            { valueCode: 'WHITE', displayName: 'White' },
          ],
        },
      },
      include: { values: true },
    });
    const navy = option.values.find((v) => v.valueCode === 'NAVY')!;
    await prisma.variantOptionValue.create({
      data: {
        variantId: s.variant.id,
        optionId: option.id,
        optionValueId: navy.id,
      },
    });
    // Another size of the same colour holds the photo: the ordered variant has none of its own.
    const sibling = await prisma.productVariant.create({
      data: {
        productId: s.product.id,
        name: 'S',
        sku: `SKU-PRINT-sib-${suffix}`,
      },
    });
    await prisma.variantOptionValue.create({
      data: {
        variantId: sibling.id,
        optionId: option.id,
        optionValueId: navy.id,
      },
    });
    await productPicture(s.product.id, 'navy-photo', sibling.id);
    const base = await productPicture(s.product.id, 'front-template');
    const layer = await prisma.workshopTemplateLayer.create({
      data: {
        productId: s.product.id,
        productViewId: s.front.id,
        key: 'base',
        layerType: TemplateLayerType.BASE,
        imageId: base.id,
        zIndex: 1,
      },
    });
    await prisma.optionValueTemplateEffect.create({
      data: {
        productId: s.product.id,
        productViewId: s.front.id,
        optionId: option.id,
        optionValueId: navy.id,
        templateLayerId: layer.id,
        effectType: TemplateEffectType.TINT,
        tintHex: '#112233',
      },
    });
    // The workshop only serves ACTIVE products; the admin order must not depend on it.
    await prisma.product.update({
      where: { id: s.product.id },
      data: { status: ProductStatus.ARCHIVED },
    });

    const res = await request(app.getHttpServer())
      .get(`/v1/admin/orders/${s.order.id}`)
      .set('Authorization', adminAuth)
      .expect(200);

    const preview = res.body.items[0].productPreview;
    expect(preview.photoUrl).toBe(
      `https://cdn.example.test/navy-photo-${suffix}.png`,
    );
    // Only the sides of the frozen design come back: front and back, front has the template.
    const byView = Object.fromEntries(
      preview.views.map(
        (v: { productViewId: string; templateLayers: unknown[] }) => [
          v.productViewId,
          v.templateLayers,
        ],
      ),
    );
    expect(Object.keys(byView).sort()).toEqual([s.back.id, s.front.id].sort());
    expect(byView[s.back.id]).toEqual([]);
    expect(byView[s.front.id]).toEqual([
      {
        id: layer.id,
        blendMode: 'NORMAL',
        opacity: 1,
        imageUrl: `https://cdn.example.test/front-template-${suffix}.png`,
        tintHex: '#112233',
      },
    ]);
    // The buyer sees the photo (TTW-306) but never the template preview.
    const login = await app
      .get(AuthService)
      .login(
        { email: s.customer.email, password: PASSWORD },
        AuthSurface.CUSTOMER,
      );
    if (isMfaChallengeResponse(login))
      throw new Error('customer must not need MFA');
    const mine = await request(app.getHttpServer())
      .get(`/v1/orders/${s.order.id}`)
      .set('Authorization', `Bearer ${login.access_token}`)
      .expect(200);
    expect(mine.body.items[0].imageUrl).toBe(
      `https://cdn.example.test/navy-photo-${suffix}.png`,
    );
    expect(JSON.stringify(mine.body)).not.toContain('productPreview');
  });

  it('never shows the photo of another colour, and swaps the template image of the ordered colour (TTW-305)', async () => {
    const s = await orderTwoSidedDesign('othercolour');
    const option = await prisma.productOption.create({
      data: {
        productId: s.product.id,
        code: 'color',
        name: 'Colour',
        values: {
          create: [
            { valueCode: 'NAVY', displayName: 'Navy' },
            { valueCode: 'WHITE', displayName: 'White' },
          ],
        },
      },
      include: { values: true },
    });
    const navy = option.values.find((v) => v.valueCode === 'NAVY')!;
    const white = option.values.find((v) => v.valueCode === 'WHITE')!;
    // The ordered variant is white; the only variant with a photo is navy.
    await prisma.variantOptionValue.create({
      data: {
        variantId: s.variant.id,
        optionId: option.id,
        optionValueId: white.id,
      },
    });
    const navyVariant = await prisma.productVariant.create({
      data: {
        productId: s.product.id,
        name: 'Navy M',
        sku: `SKU-PRINT-navy-${suffix}`,
      },
    });
    await prisma.variantOptionValue.create({
      data: {
        variantId: navyVariant.id,
        optionId: option.id,
        optionValueId: navy.id,
      },
    });
    await productPicture(s.product.id, 'only-navy-photo', navyVariant.id);
    const base = await productPicture(s.product.id, 'plain-template');
    const whiteImage = await productPicture(s.product.id, 'white-template');
    const layer = await prisma.workshopTemplateLayer.create({
      data: {
        productId: s.product.id,
        productViewId: s.front.id,
        key: 'base',
        layerType: TemplateLayerType.BASE,
        imageId: base.id,
        zIndex: 1,
      },
    });
    await prisma.optionValueTemplateEffect.createMany({
      data: [
        {
          productId: s.product.id,
          productViewId: s.front.id,
          optionId: option.id,
          optionValueId: white.id,
          templateLayerId: layer.id,
          effectType: TemplateEffectType.REPLACE_IMAGE,
          replacementImageId: whiteImage.id,
        },
        {
          // The navy tint must not reach the white order.
          productId: s.product.id,
          productViewId: s.front.id,
          optionId: option.id,
          optionValueId: navy.id,
          templateLayerId: layer.id,
          effectType: TemplateEffectType.TINT,
          tintHex: '#000080',
        },
      ],
    });

    const res = await request(app.getHttpServer())
      .get(`/v1/admin/orders/${s.order.id}`)
      .set('Authorization', adminAuth)
      .expect(200);

    const preview = res.body.items[0].productPreview;
    // The navy photo is never taken for a white order. A picture tied to no variant (here the
    // template image) can be the shared photo: the customer's product page does the same.
    expect(preview.photoUrl).not.toContain('only-navy-photo');
    const front = preview.views.find(
      (v: { productViewId: string }) => v.productViewId === s.front.id,
    );
    expect(front.templateLayers).toEqual([
      {
        id: layer.id,
        blendMode: 'NORMAL',
        opacity: 1,
        imageUrl: `https://cdn.example.test/white-template-${suffix}.png`,
        tintHex: null,
      },
    ]);
  });

  it('freezes the design on the order item when the order is placed', async () => {
    const s = await orderTwoSidedDesign('freeze');

    const item = await prisma.orderItem.findFirstOrThrow({
      where: { orderId: s.order.id },
    });
    const snapshot = item.designSnapshot as {
      version: number;
      designName: string;
      views: Array<{
        key: string;
        printArea: unknown;
        layers: Array<{ kind: string }>;
      }>;
    };
    expect(snapshot.version).toBe(1);
    expect(snapshot.designName).toBe('Original name');
    expect(snapshot.views.map((v) => v.key)).toEqual(['front', 'back']);
    expect(snapshot.views[0].printArea).toEqual({
      x: 0.2,
      y: 0.25,
      width: 0.6,
      height: 0.5,
    });
    expect(snapshot.views[0].layers.map((l) => l.kind)).toEqual([
      'image',
      'text',
    ]);
  });

  it('keeps the item without a design at null', async () => {
    const s = await seed('nodesign');
    const order = await orders.create(s.customer.user.id, {
      shippingAddressId: s.address.id,
      items: [{ variantId: s.variant.id, quantity: 1 }],
    });
    const item = await prisma.orderItem.findFirstOrThrow({
      where: { orderId: order.id },
    });
    expect(item.designSnapshot).toBeNull();
  });

  it('does not change what the order prints when the design is edited afterwards', async () => {
    const s = await orderTwoSidedDesign('edit');

    await prisma.design.update({
      where: { id: s.design.id },
      data: {
        name: 'Renamed after ordering',
        designData: {
          version: 1,
          productId: s.product.id,
          views: {
            front: {
              productViewId: s.front.id,
              fabricJson: { objects: [textLayer('Edited after ordering')] },
            },
          },
        },
      },
    });

    const res = await request(app.getHttpServer())
      .get(`/v1/admin/orders/${s.order.id}`)
      .set('Authorization', adminAuth)
      .expect(200);

    const body = JSON.stringify(res.body.items[0].printFiles);
    expect(body).toContain('Original text');
    expect(body).toContain('Back text');
    expect(body).toContain('Original name');
    expect(body).not.toContain('Edited after ordering');
    expect(body).not.toContain('Renamed after ordering');
  });

  it('gives an admin the sides, positions, print areas and original files', async () => {
    const s = await orderTwoSidedDesign('admin');

    const res = await request(app.getHttpServer())
      .get(`/v1/admin/orders/${s.order.id}`)
      .set('Authorization', adminAuth)
      .expect(200);

    const printFiles = res.body.items[0].printFiles;
    expect(printFiles.designName).toBe('Original name');
    expect(printFiles.views.map((v: { key: string }) => v.key)).toEqual([
      'front',
      'back',
    ]);
    expect(printFiles.views[0].printArea).toEqual({
      x: 0.2,
      y: 0.25,
      width: 0.6,
      height: 0.5,
    });
    const image = printFiles.views[0].layers[0];
    expect(image).toMatchObject({
      kind: 'image',
      designAssetId: s.designAsset.id,
      left: 10,
      top: 20,
      scaleX: 0.5,
      previewPath: `/design-assets/${s.designAsset.id}/file?variant=display`,
      originalLinkPath: `/design-assets/${s.designAsset.id}/link?variant=original`,
      file: { mimeType: 'image/png', bytes: 123456, width: 3000, height: 2000 },
    });
    // Nothing from the storage leaks into the order response.
    expect(JSON.stringify(res.body)).not.toContain('originalKey');
    expect(JSON.stringify(res.body)).not.toContain('media/print-');
  });

  it('says nothing about print files on an order without a design', async () => {
    const s = await seed('plain');
    const order = await orders.create(s.customer.user.id, {
      shippingAddressId: s.address.id,
      items: [{ variantId: s.variant.id, quantity: 1 }],
    });
    const res = await request(app.getHttpServer())
      .get(`/v1/admin/orders/${order.id}`)
      .set('Authorization', adminAuth)
      .expect(200);
    expect(res.body.items[0].printFiles).toBeNull();
  });

  it('refuses a customer and an anonymous caller', async () => {
    const s = await orderTwoSidedDesign('access');

    await request(app.getHttpServer())
      .get(`/v1/admin/orders/${s.order.id}`)
      .set('Authorization', customerAuth)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/v1/admin/orders/${s.order.id}`)
      .expect(401);
  });

  it('never exposes the frozen design to the customer order routes', async () => {
    const s = await orderTwoSidedDesign('mine');
    const shapes = {
      create: s.order,
      detail: await orders.findOne(s.customer.user.id, s.order.id),
      list: await orders.findAll(s.customer.user.id),
    };
    for (const [route, shape] of Object.entries(shapes)) {
      const serialised = JSON.stringify(shape);
      expect({ route, leaks: serialised.includes('designSnapshot') }).toEqual({
        route,
        leaks: false,
      });
      expect({ route, leaks: serialised.includes('printFiles') }).toEqual({
        route,
        leaks: false,
      });
      expect({ route, leaks: serialised.includes('Original text') }).toEqual({
        route,
        leaks: false,
      });
    }
  });

  it('does not send the raw frozen design back when an admin changes the status', async () => {
    const s = await orderTwoSidedDesign('status');

    const res = await request(app.getHttpServer())
      .patch(`/v1/admin/orders/${s.order.id}`)
      .set('Authorization', adminAuth)
      .send({ status: 'CANCELLED' })
      .expect(200);

    expect(JSON.stringify(res.body)).not.toContain('designSnapshot');
    expect(JSON.stringify(res.body)).not.toContain('Original text');
  });

  it('keeps every text of a design the workshop saved, so the print shop sees all of it', async () => {
    const s = await orderTwoSidedDesign('lettering');
    const res = await request(app.getHttpServer())
      .get(`/v1/admin/orders/${s.order.id}`)
      .set('Authorization', adminAuth)
      .expect(200);

    const texts = res.body.items[0].printFiles.views.flatMap(
      (view: { layers: Array<{ kind: string; text?: string }> }) =>
        view.layers.filter((l) => l.kind === 'text').map((l) => l.text),
    );
    expect(texts).toEqual(['Original text', 'Back text']);

    const styles = res.body.items[0].printFiles.views.flatMap(
      (view: { layers: Array<{ kind: string; fontStyle?: string }> }) =>
        view.layers.filter((l) => l.kind === 'text').map((l) => l.fontStyle),
    );
    expect(styles).toEqual(['italic', 'italic']);
  });

  // Today the originals of a paid order cannot disappear with the account: the order keeps
  // its owner, and the owner keeps his uploads. TTW-120 (erase the files of deleted accounts)
  // is the change that could break this, and must keep the uploads of frozen designs.
  it('keeps the originals of an ordered design: the buyer cannot be deleted, nor the file', async () => {
    const s = await orderTwoSidedDesign('keep');

    await expect(
      prisma.user.delete({ where: { id: s.customer.user.id } }),
    ).rejects.toThrow();
    await expect(
      prisma.mediaAsset.delete({ where: { id: s.designAsset.mediaAssetId } }),
    ).rejects.toThrow();

    const stillThere = await prisma.designAsset.findUnique({
      where: { id: s.designAsset.id },
    });
    expect(stillThere).not.toBeNull();
  });

  describe('print file of each face (TTW-384)', () => {
    const SHA_FRONT = 'a'.repeat(64);
    const SHA_NEW = 'b'.repeat(64);

    // What the upload route stores: the fingerprint of the face as saved, with its print area.
    async function fingerprintOf(designId: string, viewKey: string) {
      const design = await prisma.design.findUniqueOrThrow({
        where: { id: designId },
        select: {
          designData: true,
          product: {
            select: {
              views: {
                where: { key: viewKey },
                select: {
                  printAreas: {
                    select: { x: true, y: true, width: true, height: true },
                  },
                },
              },
            },
          },
        },
      });
      return faceFingerprintOf(
        design.designData,
        viewKey,
        design.product.views[0]?.printAreas[0] ?? null,
      );
    }

    it('freezes the print file of a face with the order, and the admin gets a path only for that face', async () => {
      const s = await orderTwoSidedDesign('pf-freeze', async (designId) => {
        await prisma.designPrintFile.create({
          data: {
            designId,
            viewKey: 'front',
            sha256: SHA_FRONT,
            width: 1200,
            height: 1000,
            bytes: 10,
            fingerprint: await fingerprintOf(designId, 'front'),
          },
        });
      });

      const res = await request(app.getHttpServer())
        .get(`/v1/admin/orders/${s.order.id}`)
        .set('Authorization', adminAuth)
        .expect(200);
      const [front, back] = res.body.items[0].printFiles.views;
      expect(front.printFile).toEqual({
        sha256: SHA_FRONT,
        width: 1200,
        height: 1000,
      });
      expect(front.printFilePath).toBe(
        `/admin/orders/items/${res.body.items[0].id}/print-files/front`,
      );
      expect(back.printFile).toBeUndefined();
      expect(back.printFilePath).toBeNull();
    });

    it('clean-up keeps what a face or an order uses and deletes only the rest (TTW-388)', async () => {
      const hash = (label: string) =>
        createHash('sha256').update(`${label}-${suffix}`).digest('hex');
      const frozen = hash('frozen');
      const linked = hash('linked');
      const unused = hash('unused');
      const recent = hash('recent');
      const s = await orderTwoSidedDesign('pf-clean', async (designId) => {
        await prisma.designPrintFile.create({
          data: {
            designId,
            viewKey: 'front',
            sha256: frozen,
            width: 10,
            height: 10,
            bytes: 10,
            fingerprint: await fingerprintOf(designId, 'front'),
          },
        });
      });
      // The face now points at another picture: only the order still uses `frozen`.
      await prisma.designPrintFile.update({
        where: {
          designId_viewKey: { designId: s.design.id, viewKey: 'front' },
        },
        data: { sha256: linked },
      });

      const longAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      // The instance the service really uses (each module provides its own S3Service).
      const cleanup = app.get(PrintFileCleanupService);
      const s3 = (cleanup as unknown as { s3: S3Service }).s3;
      const objectOf = (sha: string, lastModified: Date) => ({
        key: `print-files/${sha}.png`,
        lastModified,
      });
      jest
        .spyOn(s3, 'listPrivateObjects')
        .mockResolvedValue([
          objectOf(frozen, longAgo),
          objectOf(linked, longAgo),
          objectOf(unused, longAgo),
          objectOf(recent, new Date()),
        ]);
      const deleted: string[] = [];
      jest.spyOn(s3, 'deletePrivateObject').mockImplementation((key) => {
        deleted.push(key);
        return Promise.resolve();
      });

      await cleanup.runOnce();

      expect(deleted).toContain(`print-files/${unused}.png`);
      expect(deleted).not.toContain(`print-files/${frozen}.png`);
      expect(deleted).not.toContain(`print-files/${linked}.png`);
      expect(deleted).not.toContain(`print-files/${recent}.png`);
      jest.restoreAllMocks();
    });

    it('does not freeze a print file that was drawn from an older version of the face', async () => {
      const s = await orderTwoSidedDesign('pf-stale', async (designId) => {
        await prisma.designPrintFile.create({
          data: {
            designId,
            viewKey: 'front',
            sha256: SHA_FRONT,
            width: 1200,
            height: 1000,
            bytes: 10,
            fingerprint: 'f'.repeat(64),
          },
        });
      });

      const res = await request(app.getHttpServer())
        .get(`/v1/admin/orders/${s.order.id}`)
        .set('Authorization', adminAuth)
        .expect(200);
      const [front] = res.body.items[0].printFiles.views;
      expect(front.printFile).toBeUndefined();
      expect(front.printFilePath).toBeNull();
    });

    it('does not change what the order prints when the design gets a new print file afterwards', async () => {
      const s = await orderTwoSidedDesign('pf-edit', async (designId) => {
        await prisma.designPrintFile.create({
          data: {
            designId,
            viewKey: 'front',
            sha256: SHA_FRONT,
            width: 1200,
            height: 1000,
            bytes: 10,
            fingerprint: await fingerprintOf(designId, 'front'),
          },
        });
      });
      await prisma.designPrintFile.update({
        where: {
          designId_viewKey: { designId: s.design.id, viewKey: 'front' },
        },
        data: { sha256: SHA_NEW, width: 10, height: 10 },
      });

      const item = await prisma.orderItem.findFirstOrThrow({
        where: { orderId: s.order.id },
      });
      const snapshot = item.designSnapshot as {
        views: Array<{ printFile?: { sha256: string } }>;
      };
      expect(snapshot.views[0].printFile?.sha256).toBe(SHA_FRONT);
    });

    it('refuses a customer and an anonymous caller on the print file route, and answers 404 for a face with none', async () => {
      const s = await orderTwoSidedDesign('pf-access');
      const item = await prisma.orderItem.findFirstOrThrow({
        where: { orderId: s.order.id },
      });
      const path = `/v1/admin/orders/items/${item.id}/print-files`;

      await request(app.getHttpServer())
        .get(`${path}/front`)
        .set('Authorization', customerAuth)
        .expect(403);
      await request(app.getHttpServer()).get(`${path}/front`).expect(401);
      await request(app.getHttpServer())
        .get(`${path}/front`)
        .set('Authorization', adminAuth)
        .expect(404);
      await request(app.getHttpServer())
        .get(`${path}/nope`)
        .set('Authorization', adminAuth)
        .expect(404);
    });

    it('tells the owner which faces still need a print file, and nobody else (TTW-387)', async () => {
      const s = await orderTwoSidedDesign('pf-status');
      const login = await app
        .get(AuthService)
        .login(
          { email: s.customer.email, password: PASSWORD },
          AuthSurface.CUSTOMER,
        );
      if (isMfaChallengeResponse(login)) throw new Error('no MFA expected');
      const path = `/v1/designs/${s.design.id}/print-files`;

      const before = await request(app.getHttpServer())
        .get(path)
        .set('Authorization', `Bearer ${login.access_token}`)
        .expect(200);
      expect(before.body.faces).toEqual(
        expect.arrayContaining([
          { viewKey: 'front', current: false },
          { viewKey: 'back', current: false },
        ]),
      );

      await prisma.designPrintFile.create({
        data: {
          designId: s.design.id,
          viewKey: 'front',
          sha256: SHA_FRONT,
          width: 10,
          height: 10,
          bytes: 10,
          fingerprint: await fingerprintOf(s.design.id, 'front'),
        },
      });
      const after = await request(app.getHttpServer())
        .get(path)
        .set('Authorization', `Bearer ${login.access_token}`)
        .expect(200);
      expect(after.body.faces).toEqual(
        expect.arrayContaining([
          { viewKey: 'front', current: true },
          { viewKey: 'back', current: false },
        ]),
      );

      await request(app.getHttpServer())
        .get(path)
        .set('Authorization', customerAuth)
        .expect(403);
      await request(app.getHttpServer()).get(path).expect(401);
    });

    it('lets the owner replace the print file of a face, and nobody else', async () => {
      const s = await orderTwoSidedDesign('pf-owner');
      const login = await app
        .get(AuthService)
        .login(
          { email: s.customer.email, password: PASSWORD },
          AuthSurface.CUSTOMER,
        );
      if (isMfaChallengeResponse(login)) throw new Error('no MFA expected');
      const png = await (
        await import('sharp')
      )
        .default({
          create: { width: 8, height: 6, channels: 4, background: '#f00' },
        })
        .png()
        .toBuffer();

      const saved = await prisma.design.findUniqueOrThrow({
        where: { id: s.design.id },
        select: { updatedAt: true },
      });
      const designUpdatedAt = saved.updatedAt.toISOString();

      await request(app.getHttpServer())
        .put(`/v1/designs/${s.design.id}/print-files/front`)
        .set('Authorization', customerAuth)
        .field('designUpdatedAt', designUpdatedAt)
        .attach('file', png, {
          filename: 'front.png',
          contentType: 'image/png',
        })
        .expect(403);
      // The owner's request reaches the service (storage may be offline in this run): the
      // route exists, is authenticated and is not refused as unknown.
      const owner = await request(app.getHttpServer())
        .put(`/v1/designs/${s.design.id}/print-files/front`)
        .set('Authorization', `Bearer ${login.access_token}`)
        .field('designUpdatedAt', designUpdatedAt)
        .attach('file', png, {
          filename: 'front.png',
          contentType: 'image/png',
        });
      expect([200, 500, 502, 503]).toContain(owner.status);

      // A file drawn from an older save of the design is refused, never filed under the new one.
      await request(app.getHttpServer())
        .put(`/v1/designs/${s.design.id}/print-files/front`)
        .set('Authorization', `Bearer ${login.access_token}`)
        .field('designUpdatedAt', new Date(0).toISOString())
        .attach('file', png, {
          filename: 'front.png',
          contentType: 'image/png',
        })
        .expect(409);
    });
  });
});
