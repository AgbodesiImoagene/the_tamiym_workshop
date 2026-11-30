import * as bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { CATEGORIES, PRODUCTS, variantsOf } from './catalogue';
import { printAreaOf } from './garment-picture';
import {
  DEV_PASSWORD,
  describeAccounts,
  seedDevCatalogue,
} from './seed-catalogue';

// Real pictures take about 100 ms each and are covered by garment-picture.spec.ts.
jest.mock('./garment-picture', () => ({
  ...jest.requireActual<typeof import('./garment-picture')>(
    './garment-picture',
  ),
  renderGarmentPicture: (
    garment: string,
    hex: string,
    width: number,
    frame = 'card',
    side = 'front',
  ) => {
    const height = frame === 'square' ? width : (width * 3) / 4;
    return Promise.resolve({
      dataUrl: `data:image/png;base64,${garment}-${side}-${hex}-${width}x${height}`,
      width,
      height,
      bytes: 1,
    });
  },
}));

// Each test seeds the whole catalogue, over 1,200 variants: slow on a busy machine.
jest.setTimeout(30_000);

type Row = Record<string, any>;

/** The unique keys of the schema that the seed can run into. */
const UNIQUE: Record<string, string[][]> = {
  category: [['id'], ['slug'], ['name']],
  product: [['id'], ['slug']],
  productOption: [['id'], ['productId', 'code']],
  productOptionValue: [['id'], ['optionId', 'valueCode']],
  productVariant: [['id'], ['sku']],
  variantOptionValue: [['variantId', 'optionId']],
  inventoryItem: [['variantId']],
  productPrice: [['id'], ['productId', 'currency']],
  bulkPricing: [['id']],
  mediaAsset: [['id']],
  mediaDerivative: [['assetId', 'type']],
  productImage: [['id']],
  productImageRole: [['id']],
  productView: [['id'], ['productId', 'key']],
  printArea: [['id'], ['productId', 'productViewId']],
  workshopTemplateLayer: [['id'], ['productViewId', 'key']],
  user: [['id'], ['email']],
};

const matches = (row: Row, where: Row): boolean =>
  Object.entries(where).every(([key, value]) => {
    if (key === 'OR') return (value as Row[]).some((w) => matches(row, w));
    // A compound unique key, such as `assetId_type: { assetId, type }`.
    if (value !== null && typeof value === 'object') {
      return matches(row, value as Row);
    }
    return row[key] === value;
  });

/** Like a Prisma call: what it throws arrives as a rejection. */
const later = <T>(work: () => T) =>
  new Promise<T>((resolve) => resolve(work()));

/** An in-memory stand-in that keeps rows, enforces unique keys and rolls back. */
function fakeDatabase() {
  let tables: Record<string, Row[]> = {};
  const writes: string[] = [];
  let failOn: ((model: string, row: Row) => boolean) | undefined;
  const rows = (model: string) => (tables[model] ??= []);

  const insert = (model: string, data: Row) => {
    if (!UNIQUE[model]) throw new Error(`Unexpected model ${model}`);
    if (failOn?.(model, data)) throw new Error(`Write refused on ${model}`);
    for (const key of UNIQUE[model]) {
      const clash = rows(model).some((row) =>
        key.every(
          (field) => data[field] !== undefined && row[field] === data[field],
        ),
      );
      if (clash) throw new Error(`Unique ${model} ${key.join('+')}`);
    }
    const row = { ...data };
    rows(model).push(row);
    writes.push(model);
    return row;
  };

  /** Models the seed may write outside a product's transaction. */
  const outsideProducts = ['category', 'user'];
  const delegate = (model: string, inTransaction: boolean) => {
    const write = <T>(work: () => T) =>
      later(() => {
        if (!inTransaction && !outsideProducts.includes(model)) {
          throw new Error(`${model} written outside the product transaction`);
        }
        return work();
      });
    return {
      findFirst: ({ where }: { where: Row }) =>
        Promise.resolve(rows(model).find((row) => matches(row, where)) ?? null),
      create: ({ data }: { data: Row }) => write(() => insert(model, data)),
      createMany: ({ data }: { data: Row[] }) =>
        write(() => {
          data.forEach((row) => insert(model, row));
          return { count: data.length };
        }),
      upsert: (args: { where: Row; create: Row; update: Row }) =>
        write(() => {
          const found = rows(model).find((row) => matches(row, args.where));
          if (!found) return insert(model, args.create);
          writes.push(model);
          return Object.assign(found, args.update);
        }),
    };
  };

  const clientFor = (inTransaction: boolean): any =>
    new Proxy(
      {},
      {
        get: (_target, name: string) => {
          if (name !== '$transaction') return delegate(name, inTransaction);
          return async (work: (tx: unknown) => Promise<unknown>) => {
            // Rows are only inserted into new products here, so copying the lists
            // undoes them. A change made by an upsert would not be undone.
            const before = Object.fromEntries(
              Object.entries(tables).map(([model, list]) => [model, [...list]]),
            );
            try {
              return await work(clientFor(true));
            } catch (error) {
              tables = before;
              throw error;
            }
          };
        },
      },
    );
  const client = clientFor(false);

  return {
    client: client as never,
    rows,
    writes,
    snapshot: () => structuredClone(tables),
    refuseWrites: (rule: (model: string, row: Row) => boolean) => {
      failOn = rule;
    },
    remove: (model: string, test: (row: Row) => boolean) => {
      tables[model] = rows(model).filter((row) => !test(row));
    },
  };
}

type FakeDatabase = ReturnType<typeof fakeDatabase>;

const DEV_URL = 'postgresql://postgres@localhost:5432/tamiym_workshop_dev';
const VARIANTS = PRODUCTS.flatMap(variantsOf).length;
/** Every garment but the cap has a back (TTW-288). */
const WITH_BACK = PRODUCTS.filter((product) => product.garment !== 'cap');
/** Made up at each run: no admin password is written in the repository. */
const ADMIN = { adminPassword: `Aa1!${randomUUID()}` };
const CUSTOMER_EMAIL = 'customer@dev.tamiym.test';
const ADMIN_EMAIL = 'admin@dev.tamiym.test';
const report = (email: string, outcome: string) => ({
  email,
  outcome,
  warnings: [],
});
const one = (db: FakeDatabase, model: string, where: Row) => {
  const found = db.rows(model).filter((row) => matches(row, where));
  expect(found).toHaveLength(1);
  return found[0];
};

async function seeded() {
  const db = fakeDatabase();
  await seedDevCatalogue(db.client, DEV_URL, ADMIN);
  return db;
}

/** What deleting a product in the admin removes: its rows, not its media asset. */
function deleteProduct(db: FakeDatabase, productId: string) {
  const ids = (model: string, key = 'productId') =>
    new Set(
      db
        .rows(model)
        .filter((row) => row[key] === productId)
        .map((row) => row.id as string),
    );
  const variants = ids('productVariant');
  const options = ids('productOption');
  db.remove('variantOptionValue', (row) => variants.has(row.variantId));
  db.remove('inventoryItem', (row) => variants.has(row.variantId));
  db.remove('productOptionValue', (row) => options.has(row.optionId));
  for (const model of [
    'productVariant',
    'productOption',
    'productPrice',
    'bulkPricing',
    'productImage',
    'productImageRole',
    'productView',
    'printArea',
    'workshopTemplateLayer',
  ]) {
    db.remove(model, (row) => row.productId === productId);
  }
  db.remove('product', (row) => row.id === productId);
}

describe('seedDevCatalogue (TTW-276)', () => {
  it('writes nothing when the database is not a development database', async () => {
    const db = fakeDatabase();

    await expect(
      seedDevCatalogue(
        db.client,
        'postgresql://postgres@localhost:5432/tamiym_workshop_test',
      ),
    ).rejects.toThrow(/Refusing/);
    expect(db.snapshot()).toEqual({});
  });

  it('reports what it created', async () => {
    const db = fakeDatabase();

    await expect(seedDevCatalogue(db.client, DEV_URL, ADMIN)).resolves.toEqual({
      categoriesCreated: CATEGORIES.length,
      productsCreated: PRODUCTS.length,
      productsKept: 0,
      variantsCreated: VARIANTS,
      accountsCreated: 2,
      accounts: [
        report(CUSTOMER_EMAIL, 'created'),
        report(ADMIN_EMAIL, 'created'),
      ],
    });
  });

  it('links every variant to one colour and one size of its own product', async () => {
    const db = await seeded();

    expect(db.rows('productVariant')).toHaveLength(VARIANTS);
    expect(db.rows('variantOptionValue')).toHaveLength(VARIANTS * 2);
    // Indexed and compared in one go: thousands of single assertions are slow.
    const byId = (model: string, key = 'id') =>
      new Map(db.rows(model).map((row) => [row[key] as string, row]));
    const rows = byId('productVariant');
    const options = byId('productOption');
    const values = byId('productOptionValue');
    const stock = byId('inventoryItem', 'variantId');
    const links = new Map<string, Row[]>();
    for (const link of db.rows('variantOptionValue')) {
      links.set(link.variantId, [...(links.get(link.variantId) ?? []), link]);
    }

    const written = [];
    const expected = [];
    for (const product of PRODUCTS) {
      for (const variant of variantsOf(product)) {
        const row = rows.get(variant.id);
        const linked = (links.get(variant.id) ?? []).map((link) => {
          const value = values.get(link.optionValueId);
          const option = options.get(link.optionId);
          return [
            option?.code,
            {
              value: value?.valueCode,
              // The link names the option that owns the value, on this product.
              valueOfThatOption: value?.optionId === link.optionId,
              productId: option?.productId,
            },
          ];
        });
        written.push({
          productId: row?.productId,
          name: row?.name,
          stock: stock.get(variant.id)?.stockOnHand,
          options: Object.fromEntries(linked),
        });
        const own = (value: string) => ({
          value,
          valueOfThatOption: true,
          productId: product.id,
        });
        expected.push({
          productId: product.id,
          // The order the application uses when it builds a variant name.
          name: `${variant.color.name} / ${variant.size.name}`,
          stock: 500,
          options: {
            color: own(variant.color.code),
            size: own(variant.size.code),
          },
        });
      }
    }
    expect(written).toEqual(expected);
  });

  it('writes active products with their hex colours, price and tiers', async () => {
    const db = await seeded();

    for (const product of PRODUCTS) {
      const row = one(db, 'product', { id: product.id });
      expect(row).toMatchObject({ status: 'ACTIVE', name: product.name });
      expect(one(db, 'category', { id: row.categoryId }).slug).toBe(
        product.categorySlug,
      );
      const colors = one(db, 'productOption', {
        productId: product.id,
        code: 'color',
      });
      for (const color of product.colors) {
        expect(
          one(db, 'productOptionValue', {
            optionId: colors.id,
            valueCode: color.code,
          }),
        ).toMatchObject({
          displayName: color.name,
          metadata: { hex: color.hex },
        });
      }
      expect(one(db, 'productPrice', { productId: product.id })).toMatchObject({
        currency: 'NGN',
        amount: product.basePrice,
      });
      expect(
        db
          .rows('bulkPricing')
          .filter((tier) => tier.productId === product.id)
          .map(({ minQuantity, maxQuantity, pricePerUnit }) => ({
            minQuantity,
            maxQuantity,
            pricePerUnit,
          })),
      ).toEqual(product.tiers);
    }
  });

  it('gives each product one thumbnail and a front view that fits together', async () => {
    const db = await seeded();

    for (const { id: productId } of PRODUCTS) {
      const image = one(db, 'productImage', {
        id: `seed-dev-image-${productId.replace('seed-dev-product-', '')}`,
        productId,
      });
      expect(one(db, 'productImageRole', { productId })).toMatchObject({
        role: 'THUMBNAIL',
        imageId: image.id,
      });
      const assetId = one(db, 'mediaAsset', { id: image.mediaAssetId }).id;
      // The workshop stretches DISPLAY over a square canvas; the list card is 4:3.
      for (const [type, ratio] of [
        ['DISPLAY', 1],
        ['THUMB', 0.75],
      ] as const) {
        const derivative = one(db, 'mediaDerivative', { assetId, type });
        expect(derivative.height / derivative.width).toBe(ratio);
        expect(derivative.url).toMatch(/^data:image\/png;base64,/);
      }
      const view = one(db, 'productView', { productId, key: 'front' });
      expect(view).toMatchObject({ isDefault: true });
      one(db, 'printArea', { productId, productViewId: view.id });
      expect(
        one(db, 'workshopTemplateLayer', { productViewId: view.id }),
      ).toMatchObject({ productId, imageId: image.id });
    }
  });

  it('gives every garment but the cap a back view that fits together (TTW-288)', async () => {
    const db = await seeded();

    expect(WITH_BACK.length).toBeLessThan(PRODUCTS.length);
    for (const { id: productId, garment, name } of WITH_BACK) {
      const view = one(db, 'productView', { productId, key: 'back' });
      expect(view).toMatchObject({
        displayName: 'Back',
        sortOrder: 1,
        isDefault: false,
      });
      expect(
        one(db, 'printArea', { productId, productViewId: view.id }),
      ).toMatchObject(printAreaOf(garment, 'back'));
      const layer = one(db, 'workshopTemplateLayer', {
        productViewId: view.id,
      });
      expect(layer).toMatchObject({ productId, layerType: 'BASE' });
      const image = one(db, 'productImage', { id: layer.imageId });
      // After the front, which stays the first picture and the thumbnail.
      expect(image).toMatchObject({
        productId,
        sortOrder: 1,
        altText: `${name} (back)`,
      });
      for (const type of ['DISPLAY', 'THUMB']) {
        const derivative = one(db, 'mediaDerivative', {
          assetId: image.mediaAssetId,
          type,
        });
        expect(derivative.url).toContain(`${garment}-back-`);
      }
      expect(
        db.rows('productImageRole').filter((role) => role.imageId === image.id),
      ).toEqual([]);
    }
  });

  it('writes one of each row per side, and no other (TTW-288)', async () => {
    const db = await seeded();

    for (const model of [
      'productImage',
      'productView',
      'printArea',
      'workshopTemplateLayer',
      'mediaAsset',
    ]) {
      expect([model, db.rows(model).length]).toEqual([
        model,
        PRODUCTS.length + WITH_BACK.length,
      ]);
    }
  });

  it('keeps the front as it was: identifiers, first place and print area (TTW-288)', async () => {
    const db = await seeded();

    for (const { id: productId, slug, garment } of PRODUCTS) {
      const imageId = `seed-dev-image-${slug}`;
      const viewId = `seed-dev-view-${slug}-front`;
      const assetId = `seed-dev-media-${slug}`;
      expect(one(db, 'productImage', { id: imageId })).toMatchObject({
        productId,
        mediaAssetId: assetId,
        sortOrder: 0,
      });
      expect(one(db, 'productView', { id: viewId })).toMatchObject({
        productId,
        sortOrder: 0,
      });
      expect(
        one(db, 'printArea', { id: `seed-dev-print-area-${slug}` }),
      ).toMatchObject({
        productViewId: viewId,
        ...printAreaOf(garment, 'front'),
      });
      expect(
        one(db, 'workshopTemplateLayer', { id: `seed-dev-layer-${slug}` }),
      ).toMatchObject({ productViewId: viewId, imageId });
      for (const type of ['DISPLAY', 'THUMB']) {
        expect(one(db, 'mediaDerivative', { assetId, type }).key).toBe(
          `seed-dev/${slug}/${type.toLowerCase()}.png`,
        );
      }
    }
  });

  it('gives the cap its front view only (TTW-288)', async () => {
    const db = await seeded();

    for (const { id: productId, garment } of PRODUCTS) {
      if (garment !== 'cap') continue;
      expect(one(db, 'productView', { productId }).key).toBe('front');
      one(db, 'productImage', { productId });
    }
  });

  it('creates a verified customer and admin', async () => {
    const db = await seeded();

    expect(
      db
        .rows('user')
        .map((user) => user.role)
        .sort(),
    ).toEqual(['ADMIN', 'CUSTOMER']);
    for (const user of db.rows('user')) {
      expect(user.email).toMatch(/@dev\.tamiym\.test$/);
      expect(user.status).toBe('ACTIVE');
      expect(user.emailVerifiedAt).toBeInstanceOf(Date);
      expect(user.passwordHash).toMatch(/^\$2[aby]\$/);
    }
  });

  it('gives the admin the chosen password, and the customer the committed one', async () => {
    const db = await seeded();

    const hashOf = (role: string) =>
      one(db, 'user', { role }).passwordHash as string;
    await expect(
      bcrypt.compare(ADMIN.adminPassword, hashOf('ADMIN')),
    ).resolves.toBe(true);
    await expect(bcrypt.compare(DEV_PASSWORD, hashOf('ADMIN'))).resolves.toBe(
      false,
    );
    await expect(
      bcrypt.compare(DEV_PASSWORD, hashOf('CUSTOMER')),
    ).resolves.toBe(true);
  });

  it.each([undefined, ''])(
    'creates no admin when the password is %p',
    async (adminPassword) => {
      const db = fakeDatabase();

      await expect(
        seedDevCatalogue(db.client, DEV_URL, { adminPassword }),
      ).resolves.toMatchObject({
        productsCreated: PRODUCTS.length,
        accountsCreated: 1,
      });
      expect(db.rows('user').map((user) => user.role)).toEqual(['CUSTOMER']);
    },
  );

  it('adds the admin on a later run that gives a password', async () => {
    const db = fakeDatabase();
    await seedDevCatalogue(db.client, DEV_URL);

    await expect(
      seedDevCatalogue(db.client, DEV_URL, ADMIN),
    ).resolves.toMatchObject({ productsCreated: 0, accountsCreated: 1 });
    expect(db.rows('user')).toHaveLength(2);
  });

  it('hashes both passwords at the cost the application uses', async () => {
    const db = await seeded();

    for (const user of db.rows('user')) {
      expect(user.passwordHash).toMatch(/^\$2[ab]\$10\$/);
    }
  });

  it('accepts a strong admin password of exactly eight characters', async () => {
    const db = fakeDatabase();

    await expect(
      seedDevCatalogue(db.client, DEV_URL, { adminPassword: 'Aa1!bcde' }),
    ).resolves.toMatchObject({ accountsCreated: 2 });
  });

  it.each([
    ['shorter than eight characters', 'Aa1!bcd'],
    ['without an upper case letter', 'aa1!bcdefg'],
    ['without a lower case letter', 'AA1!BCDEFG'],
    ['without a digit', 'Aaa!bcdefg'],
    ['without a symbol', 'Aa1abcdefg'],
    ['only spaces', '        '],
    ['a variant of the committed password', `${DEV_PASSWORD}!`],
    ['built on the word "password"', 'Test-PassWord-1'],
    ['the password committed in the repository', DEV_PASSWORD],
  ])(
    'refuses an admin password that is %s, before any write',
    async (_label, adminPassword) => {
      const db = fakeDatabase();

      const run = seedDevCatalogue(db.client, DEV_URL, { adminPassword });

      await expect(run).rejects.toThrow(/DEV_SEED_ADMIN_PASSWORD/);
      await expect(run).rejects.not.toThrow(adminPassword);
      expect(db.snapshot()).toEqual({});
    },
  );

  it('never prints a password, whether it is accepted or refused', async () => {
    const printed: unknown[] = [];
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(
      (method) =>
        jest.spyOn(console, method).mockImplementation((...args) => {
          printed.push(...args);
        }),
    );
    const weak = 'zzqq-weak';
    try {
      await seeded();
      await expect(
        seedDevCatalogue(fakeDatabase().client, DEV_URL, {
          adminPassword: weak,
        }),
      ).rejects.not.toThrow(weak);
    } finally {
      spies.forEach((spy) => spy.mockRestore());
    }

    const output = printed.map(String).join('\n');
    for (const secret of [weak, ADMIN.adminPassword, DEV_PASSWORD]) {
      expect(output).not.toContain(secret);
    }
  });

  it('leaves alone, and reports, an account that holds a seeded email', async () => {
    const db = fakeDatabase();
    const stranger = {
      id: 'registered-by-someone',
      email: ADMIN_EMAIL,
      role: 'CUSTOMER',
      passwordHash: 'not-ours',
    };
    db.rows('user').push({ ...stranger });

    const summary = await seedDevCatalogue(db.client, DEV_URL, ADMIN);

    expect(db.rows('user').filter((u) => u.email === ADMIN_EMAIL)).toEqual([
      stranger,
    ]);
    expect(summary.accountsCreated).toBe(1);
    const admin = summary.accounts.find((a) => a.email === ADMIN_EMAIL)!;
    expect(admin.outcome).toBe('kept');
    expect(admin.warnings.join(' ')).toMatch(/did not create/);
  });

  it('reports a seeded account that now has another email or role', async () => {
    const db = await seeded();
    const [customer, admin] = db.rows('user');
    customer.email = 'erased@invalid.test';
    admin.role = 'CUSTOMER';

    const { accounts } = await seedDevCatalogue(db.client, DEV_URL, ADMIN);

    expect(accounts[0].warnings.join(' ')).toMatch(/another email/);
    expect(accounts[1].warnings.join(' ')).toMatch(/CUSTOMER/);
  });

  it.each([undefined, ADMIN.adminPassword])(
    'warns about an admin that still has the committed password (given: %#)',
    async (adminPassword) => {
      const db = await seeded();
      const admin = db.rows('user').find((user) => user.role === 'ADMIN')!;
      admin.passwordHash = await bcrypt.hash(DEV_PASSWORD, 4);
      const before = db.snapshot();

      const { accounts } = await seedDevCatalogue(db.client, DEV_URL, {
        adminPassword,
      });

      expect(accounts[1]).toMatchObject({ outcome: 'kept' });
      expect(accounts[1].warnings.join(' ')).toMatch(/committed/);
      expect(db.snapshot()).toEqual(before);
    },
  );

  it('says for each account whether it was created, kept or left out', () => {
    const lines = describeAccounts([
      { email: 'a@x.test', outcome: 'created', warnings: [] },
      { email: 'b@x.test', outcome: 'kept', warnings: ['something is wrong'] },
      { email: 'c@x.test', outcome: 'not-created', warnings: [] },
    ]);

    expect(lines).toEqual([
      'a@x.test: created',
      'b@x.test: already exists, left as it is',
      'WARNING b@x.test: something is wrong',
      'c@x.test: not created (set DEV_SEED_ADMIN_PASSWORD to create it)',
    ]);
  });

  it('writes nothing on a second run', async () => {
    const db = await seeded();
    const before = db.snapshot();
    db.writes.length = 0;

    const summary = await seedDevCatalogue(db.client, DEV_URL, ADMIN);

    expect(db.writes).toEqual([]);
    expect(db.snapshot()).toEqual(before);
    expect(summary).toEqual({
      categoriesCreated: 0,
      productsCreated: 0,
      productsKept: PRODUCTS.length,
      variantsCreated: 0,
      accountsCreated: 0,
      accounts: [report(CUSTOMER_EMAIL, 'kept'), report(ADMIN_EMAIL, 'kept')],
    });
  });

  it('leaves a product a developer edited exactly as it is', async () => {
    const db = await seeded();
    const product = PRODUCTS[0];
    const productId = product.id;
    Object.assign(one(db, 'product', { id: productId }), {
      status: 'ARCHIVED',
      name: 'Renamed',
      slug: 'renamed',
    });
    one(db, 'productPrice', { productId }).amount = 1;
    // A colour deleted and added again: new value, new variants.
    const gone = variantsOf(product)[0];
    db.remove('productVariant', (row) => row.id === gone.id);
    db.remove('variantOptionValue', (row) => row.variantId === gone.id);
    db.remove('productView', (row) => row.productId === productId);
    db.remove('bulkPricing', (row) => row.productId === productId);
    db.remove('productImageRole', (row) => row.productId === productId);
    const before = db.snapshot();

    await seedDevCatalogue(db.client, DEV_URL, ADMIN);

    expect(db.snapshot()).toEqual(before);
  });

  it('creates a deleted product again, although its picture asset remained', async () => {
    const db = await seeded();
    const product = PRODUCTS[0];
    deleteProduct(db, product.id);

    const summary = await seedDevCatalogue(db.client, DEV_URL, ADMIN);

    expect(summary).toMatchObject({
      productsCreated: 1,
      variantsCreated: variantsOf(product).length,
    });
    expect(db.rows('productVariant')).toHaveLength(VARIANTS);
    expect(db.rows('mediaAsset')).toHaveLength(
      PRODUCTS.length + WITH_BACK.length,
    );
  });

  it('reuses a category found by its name or its identifier', async () => {
    const db = fakeDatabase();
    const named = CATEGORIES.find((c) => c.slug === 'hoodies')!;
    db.rows('category').push({
      id: 'made-by-hand',
      name: named.name,
      slug: 'hoodie',
    });
    const renamed = CATEGORIES.find((c) => c.slug === 'caps')!;
    db.rows('category').push({ id: renamed.id, name: 'Hats', slug: 'hats' });

    await seedDevCatalogue(db.client, DEV_URL, ADMIN);

    expect(db.rows('category')).toHaveLength(CATEGORIES.length);
    for (const product of PRODUCTS) {
      const { categoryId } = one(db, 'product', { id: product.id });
      if (product.categorySlug === 'hoodies') {
        expect(categoryId).toBe('made-by-hand');
      }
      if (product.categorySlug === 'caps') expect(categoryId).toBe(renamed.id);
    }
  });

  it('prefers the category with the slug, then the name, over the identifier', async () => {
    const db = fakeDatabase();
    const caps = CATEGORIES.find((c) => c.slug === 'caps')!;
    const hoodies = CATEGORIES.find((c) => c.slug === 'hoodies')!;
    // Renamed seeded categories, and others made by hand under their old slug or name.
    db.rows('category').push(
      { id: caps.id, name: 'Hats', slug: 'hats' },
      { id: 'caps-by-hand', name: 'Headwear', slug: caps.slug },
      { id: hoodies.id, name: 'Old', slug: 'old' },
      { id: 'hoodies-by-hand', name: hoodies.name, slug: 'hooded' },
    );

    await seedDevCatalogue(db.client, DEV_URL, ADMIN);

    for (const [slug, expected] of [
      ['caps', 'caps-by-hand'],
      ['hoodies', 'hoodies-by-hand'],
    ]) {
      const product = PRODUCTS.find((p) => p.categorySlug === slug)!;
      expect(one(db, 'product', { id: product.id }).categoryId).toBe(expected);
    }
  });

  it('leaves alone a product made by hand under a seeded slug', async () => {
    const db = fakeDatabase();
    const product = PRODUCTS[0];
    db.rows('product').push({ id: 'made-by-hand', slug: product.slug });

    const summary = await seedDevCatalogue(db.client, DEV_URL, ADMIN);

    expect(summary).toMatchObject({
      productsCreated: PRODUCTS.length - 1,
      productsKept: 1,
    });
    expect(
      db.rows('productOption').filter((row) => row.productId === product.id),
    ).toEqual([]);
  });

  it('does not recreate an account whose email was changed or erased', async () => {
    const db = await seeded();
    db.rows('user')[0].email = 'erased@invalid.test';

    await expect(
      seedDevCatalogue(db.client, DEV_URL, ADMIN),
    ).resolves.toMatchObject({
      accountsCreated: 0,
    });
    expect(db.rows('user')).toHaveLength(2);
  });

  it('leaves nothing of a product whose writing fails, and completes it next time', async () => {
    const db = fakeDatabase();
    const [first, second] = PRODUCTS;
    db.refuseWrites(
      (model, row) => model === 'printArea' && row.productId === second.id,
    );

    await expect(seedDevCatalogue(db.client, DEV_URL, ADMIN)).rejects.toThrow(
      /refused/,
    );
    expect(db.rows('product').map((row) => row.id)).toEqual([first.id]);
    expect(
      db.rows('productVariant').every((row) => row.productId === first.id),
    ).toBe(true);
    // The accounts do not wait for the catalogue.
    expect(db.rows('user')).toHaveLength(2);

    db.refuseWrites(() => false);
    await seedDevCatalogue(db.client, DEV_URL, ADMIN);
    expect(db.rows('product')).toHaveLength(PRODUCTS.length);
    expect(db.rows('productVariant')).toHaveLength(VARIANTS);
  });
});
