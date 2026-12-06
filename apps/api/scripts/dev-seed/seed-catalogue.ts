/**
 * TTW-276: writes the development catalogue. It only creates what is missing: a category,
 * product or account that exists is never changed, so what a developer, an order or an
 * erasure did to it is kept. Each product is written in one transaction. Nothing is deleted.
 */
import * as bcrypt from 'bcrypt';
import { isStrongPassword } from 'class-validator';
import { createHash } from 'node:crypto';
import { SUPER_ADMIN_ROLE_ID } from '../../src/auth/admin-permissions';
import {
  CurrencyCode,
  ImageRole,
  MediaAssetStatus,
  MediaDerivativeType,
  MediaSourceType,
  ModerationStatus,
  ProductStatus,
  TemplateLayerType,
  UserRole,
  UserStatus,
  VirusScanStatus,
  type Prisma,
  type PrismaClient,
} from '../../src/generated/prisma/client';
import {
  CATEGORIES,
  PRODUCTS,
  variantsOf,
  type SeedProduct,
} from './catalogue';
import {
  hasBack,
  printAreaOf,
  renderGarmentPicture,
  type Side,
} from './garment-picture';
import { assertDevDatabase } from './guard';

/**
 * The customer's password: a test value, public in this repository. The admin never gets it,
 * since a development API can be reached from the local network.
 */
export const DEV_PASSWORD = 'DevPassword1!';
/** The rules of `RegisterDto`. */
const PASSWORD_RULES = {
  minLength: 8,
  minNumbers: 1,
  minSymbols: 1,
  minUppercase: 1,
  minLowercase: 1,
};

function assertAdminPassword(password: string) {
  // "password" rules out the committed development password and its variants. It does not
  // rule out every test value of this repository, nor every common password.
  if (
    isStrongPassword(password, PASSWORD_RULES) &&
    !/password/i.test(password)
  ) {
    return;
  }
  // The value is never printed.
  throw new Error(
    `DEV_SEED_ADMIN_PASSWORD must have at least ${PASSWORD_RULES.minLength} characters with an upper case letter, a lower case letter, a digit and a symbol, and must not contain the word "password".`,
  );
}

export const DEV_ACCOUNTS = [
  {
    id: 'seed-dev-user-customer',
    email: 'customer@dev.tamiym.test',
    role: UserRole.CUSTOMER,
    firstName: 'Dev',
    lastName: 'Customer',
  },
  {
    id: 'seed-dev-user-admin',
    email: 'admin@dev.tamiym.test',
    role: UserRole.ADMIN,
    adminRoleId: SUPER_ADMIN_ROLE_ID,
    firstName: 'Dev',
    lastName: 'Admin',
  },
];

const STOCK_PER_VARIANT = 500;

export interface SeedSummary {
  categoriesCreated: number;
  productsCreated: number;
  /** Products that were already there, left as they are. */
  productsKept: number;
  variantsCreated: number;
  accountsCreated: number;
  accounts: AccountReport[];
}

export interface AccountReport {
  email: string;
  outcome: 'created' | 'kept' | 'not-created';
  /** What the developer should look at on an account that was left as it is. */
  warnings: string[];
}

export function describeAccounts(accounts: AccountReport[]): string[] {
  const text = {
    created: 'created',
    kept: 'already exists, left as it is',
    'not-created': 'not created (set DEV_SEED_ADMIN_PASSWORD to create it)',
  };
  return accounts.flatMap(({ email, outcome, warnings }) => [
    `${email}: ${text[outcome]}`,
    ...warnings.map((warning) => `WARNING ${email}: ${warning}`),
  ]);
}

type DevAccount = (typeof DEV_ACCOUNTS)[number];

/** Reads only: an account that exists is reported, never changed. */
async function warningsFor(
  account: DevAccount,
  existing: {
    id: string;
    email: string;
    role: UserRole;
    passwordHash: string | null;
  },
) {
  const warnings: string[] = [];
  if (existing.id !== account.id) {
    warnings.push(
      'held by an account this command did not create: check that it is yours',
    );
  } else if (existing.email !== account.email) {
    warnings.push('the seeded account now has another email');
  }
  if (existing.role !== account.role) {
    warnings.push(`its role is ${existing.role}, not ${account.role}`);
  }
  const isAdmin = [existing.role, account.role].includes(UserRole.ADMIN);
  if (
    isAdmin &&
    existing.passwordHash &&
    (await bcrypt.compare(DEV_PASSWORD, existing.passwordHash))
  ) {
    warnings.push(
      'uses the password committed in the repository: change it or delete the account',
    );
  }
  return warnings;
}

async function seedAccount(
  prisma: PrismaClient,
  account: DevAccount,
  adminPassword: string | undefined,
): Promise<AccountReport> {
  const { email } = account;
  // The holder of the email first: it is the account a sign-in reaches.
  const existing =
    (await prisma.user.findFirst({ where: { email } })) ??
    (await prisma.user.findFirst({ where: { id: account.id } }));
  if (existing) {
    const warnings = await warningsFor(account, existing);
    return { email, outcome: 'kept', warnings };
  }
  const password =
    account.role === UserRole.ADMIN ? adminPassword : DEV_PASSWORD;
  if (!password) return { email, outcome: 'not-created', warnings: [] };
  await prisma.user.create({
    data: {
      ...account,
      passwordHash: await bcrypt.hash(password, 10),
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date(),
    },
  });
  return { email, outcome: 'created', warnings: [] };
}

/** Rendering is slow: it happens before the product's transaction opens. */
async function renderSide(product: SeedProduct, side: Side) {
  const { garment } = product;
  const { hex } = product.colors[0];
  // DISPLAY is the workshop's template layer, THUMB the small picture of the product.
  return {
    side,
    display: await renderGarmentPicture(garment, hex, 800, 'square', side),
    thumb: await renderGarmentPicture(garment, hex, 600, 'card', side),
  };
}

type SidePictures = Awaited<ReturnType<typeof renderSide>>;

/** The front, then the back of a garment that has one. */
async function renderPictures(product: SeedProduct) {
  const sides: Side[] = hasBack(product.garment)
    ? ['front', 'back']
    : ['front'];
  const pictures: SidePictures[] = [];
  for (const side of sides) pictures.push(await renderSide(product, side));
  return pictures;
}

/** The front keeps the identifiers it had before the products had a back (TTW-288). */
const suffixOf = (side: Side) => (side === 'front' ? '' : '-back');

async function writePictures(
  db: Prisma.TransactionClient,
  product: SeedProduct,
  { side, display, thumb }: SidePictures,
) {
  const assetId = `seed-dev-media-${product.slug}${suffixOf(side)}`;
  const asset = {
    sourceType: MediaSourceType.UPLOAD,
    status: MediaAssetStatus.READY,
    scanStatus: VirusScanStatus.CLEAN,
    moderationStatus: ModerationStatus.APPROVED,
    originalUrl: display.dataUrl,
    originalMime: 'image/png',
    originalBytes: display.bytes,
    originalWidth: display.width,
    originalHeight: display.height,
    checksum: createHash('sha256').update(display.dataUrl).digest('hex'),
  };
  // Upserts: deleting a product in the admin leaves its media asset behind.
  await db.mediaAsset.upsert({
    where: { id: assetId },
    create: { id: assetId, ...asset },
    update: asset,
  });

  for (const [type, picture] of [
    [MediaDerivativeType.DISPLAY, display],
    [MediaDerivativeType.THUMB, thumb],
  ] as const) {
    const derivative = {
      // No object is stored: the URL holds the picture itself.
      key: `seed-dev/${product.slug}/${type.toLowerCase()}${suffixOf(side)}.png`,
      url: picture.dataUrl,
      mimeType: 'image/png',
      sizeBytes: picture.bytes,
      width: picture.width,
      height: picture.height,
    };
    await db.mediaDerivative.upsert({
      where: { assetId_type: { assetId, type } },
      create: { assetId, type, ...derivative },
      update: derivative,
    });
  }

  return assetId;
}

/** One side of a product: its picture, design view, print area and workshop layer. */
async function createSide(
  db: Prisma.TransactionClient,
  product: SeedProduct,
  pictures: SidePictures,
) {
  const { side } = pictures;
  const productId = product.id;
  const id = (kind: 'image' | 'print-area') =>
    `seed-dev-${kind}-${product.slug}${suffixOf(side)}`;
  const front = side === 'front';

  const mediaAssetId = await writePictures(db, product, pictures);
  const imageId = id('image');
  await db.productImage.create({
    data: {
      id: imageId,
      productId,
      mediaAssetId,
      // The front comes first in the gallery.
      sortOrder: front ? 0 : 1,
      altText: front ? product.name : `${product.name} (back)`,
    },
  });
  if (front) {
    await db.productImageRole.create({
      data: {
        id: `seed-dev-thumbnail-${product.slug}`,
        productId,
        imageId,
        role: ImageRole.THUMBNAIL,
      },
    });
  }

  const productViewId = `seed-dev-view-${product.slug}-${side}`;
  await db.productView.create({
    data: {
      id: productViewId,
      productId,
      key: side,
      displayName: front ? 'Front' : 'Back',
      sortOrder: front ? 0 : 1,
      isDefault: front,
    },
  });
  await db.printArea.create({
    data: {
      id: id('print-area'),
      productId,
      productViewId,
      ...printAreaOf(product.garment, side),
    },
  });
  await db.workshopTemplateLayer.create({
    data: {
      id: `seed-dev-layer-${product.slug}${suffixOf(side)}`,
      productId,
      productViewId,
      key: 'base',
      displayName: 'Product picture',
      layerType: TemplateLayerType.BASE,
      imageId,
    },
  });
}

/** Creates one product and everything that belongs to it. The product must not exist. */
async function createProduct(
  db: Prisma.TransactionClient,
  product: SeedProduct,
  categoryId: string,
  pictures: SidePictures[],
) {
  const productId = product.id;
  await db.product.create({
    data: {
      id: productId,
      categoryId,
      name: product.name,
      slug: product.slug,
      description: product.description,
      status: ProductStatus.ACTIVE,
      weightGrams: product.weightGrams,
      createdAt: product.createdAt,
    },
  });

  const optionId = (code: 'color' | 'size') =>
    `seed-dev-option-${product.slug}-${code}`;
  const valueId = (code: 'color' | 'size', value: string) =>
    `seed-dev-value-${product.slug}-${code}-${value}`;
  const options = [
    {
      code: 'color' as const,
      name: 'Color',
      values: product.colors.map(({ code, name, hex }) => ({
        valueCode: code,
        displayName: name,
        metadata: { hex },
      })),
    },
    {
      code: 'size' as const,
      name: 'Size',
      values: product.sizes.map(({ code, name }) => ({
        valueCode: code,
        displayName: name,
      })),
    },
  ];
  for (const [sortOrder, { code, name, values }] of options.entries()) {
    await db.productOption.create({
      data: { id: optionId(code), productId, code, name, sortOrder },
    });
    await db.productOptionValue.createMany({
      data: values.map((value, valueOrder) => ({
        id: valueId(code, value.valueCode),
        optionId: optionId(code),
        sortOrder: valueOrder,
        ...value,
      })),
    });
  }

  const variants = variantsOf(product);
  await db.productVariant.createMany({
    data: variants.map(({ id, sku, name }) => ({ id, sku, name, productId })),
  });
  await db.variantOptionValue.createMany({
    data: variants.flatMap((variant) =>
      (['color', 'size'] as const).map((code) => ({
        variantId: variant.id,
        optionId: optionId(code),
        optionValueId: valueId(code, variant[code].code),
      })),
    ),
  });
  await db.inventoryItem.createMany({
    data: variants.map((variant) => ({
      variantId: variant.id,
      stockOnHand: STOCK_PER_VARIANT,
    })),
  });

  await db.productPrice.create({
    data: {
      id: `seed-dev-price-${product.slug}`,
      productId,
      currency: CurrencyCode.NGN,
      amount: product.basePrice,
    },
  });
  await db.bulkPricing.createMany({
    data: product.tiers.map((tier) => ({
      id: `seed-dev-tier-${product.slug}-${tier.minQuantity}`,
      productId,
      currency: CurrencyCode.NGN,
      ...tier,
    })),
  });

  for (const side of pictures) await createSide(db, product, side);
}

export async function seedDevCatalogue(
  prisma: PrismaClient,
  databaseUrl: string,
  /** Without a password, or with an empty one, no admin is created. */
  { adminPassword }: { adminPassword?: string } = {},
): Promise<SeedSummary> {
  assertDevDatabase(databaseUrl);
  if (adminPassword) assertAdminPassword(adminPassword);
  const summary: SeedSummary = {
    categoriesCreated: 0,
    productsCreated: 0,
    productsKept: 0,
    variantsCreated: 0,
    accountsCreated: 0,
    accounts: [],
  };

  // First: a product that cannot be written must not leave the developer without one.
  for (const account of DEV_ACCOUNTS) {
    const report = await seedAccount(prisma, account, adminPassword);
    summary.accounts.push(report);
    if (report.outcome === 'created') summary.accountsCreated += 1;
  }

  const categoryIds = new Map<string, string>();
  for (const { id, slug, name, description } of CATEGORIES) {
    // The developer may have created or renamed it in the admin: the slug the front
    // ends filter on wins, then the name, then the identifier of an earlier run.
    let category =
      (await prisma.category.findFirst({ where: { slug } })) ??
      (await prisma.category.findFirst({ where: { name } })) ??
      (await prisma.category.findFirst({ where: { id } }));
    if (!category) {
      category = await prisma.category.create({
        data: { id, slug, name, description },
      });
      summary.categoriesCreated += 1;
    }
    categoryIds.set(slug, category.id);
  }

  for (const product of PRODUCTS) {
    const existing = await prisma.product.findFirst({
      where: { OR: [{ id: product.id }, { slug: product.slug }] },
    });
    if (existing) {
      summary.productsKept += 1;
      continue;
    }
    const pictures = await renderPictures(product);
    await prisma.$transaction(
      (db) =>
        createProduct(
          db,
          product,
          categoryIds.get(product.categorySlug) as string,
          pictures,
        ),
      // A busy machine can take longer than the default 2 s to open a transaction.
      { maxWait: 10_000, timeout: 30_000 },
    );
    summary.productsCreated += 1;
    summary.variantsCreated += variantsOf(product).length;
  }

  return summary;
}
