/**
 * TTW-276: runs the real `seed-dev-catalogue.ts` against PostgreSQL, in a database this
 * suite creates and drops. Nothing is written to the e2e database itself: its URL only
 * says which local server and account to use.
 */
import * as bcrypt from 'bcrypt';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { Client } from 'pg';
import { PRODUCTS, variantsOf } from '../scripts/dev-seed/catalogue';
import { DEV_PASSWORD } from '../scripts/dev-seed/seed-catalogue';

const run = promisify(execFile);
const apiRoot = resolve(__dirname, '..');
const LONG = 240_000;

const suffix = randomBytes(4).toString('hex');
const databaseName = `ttw276_it_${suffix}_dev`;
const urlOf = (name: string) => {
  const url = new URL(process.env.DATABASE_URL as string);
  url.pathname = `/${name}`;
  return url.toString();
};

async function query<T>(databaseUrl: string, sql: string): Promise<T[]> {
  const url = new URL(databaseUrl);
  url.search = '';
  const client = new Client({ connectionString: url.toString() });
  await client.connect();
  try {
    return (await client.query(sql)).rows as T[];
  } finally {
    await client.end();
  }
}

/** The command as a developer runs it, but reading no environment file. */
async function seed(adminPassword: string, databaseUrl = urlOf(databaseName)) {
  const options = {
    cwd: apiRoot,
    maxBuffer: 10 * 1024 * 1024,
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      DEV_SEED_ADMIN_PASSWORD: adminPassword,
      DOTENV_CONFIG_PATH: resolve(apiRoot, 'no-such-env-file'),
    },
  };
  const args = [
    'exec',
    'ts-node',
    '-r',
    'dotenv/config',
    '-r',
    'tsconfig-paths/register',
    'scripts/seed-dev-catalogue.ts',
  ];
  try {
    const { stdout, stderr } = await run('pnpm', args, options);
    return { code: 0, output: stdout + stderr };
  } catch (error) {
    const failed = error as { code: number; stdout: string; stderr: string };
    return { code: failed.code, output: failed.stdout + failed.stderr };
  }
}

/** Row count and latest change of every table the seed writes. */
async function state() {
  const tables = [
    'categories',
    'products',
    'product_options',
    'product_option_values',
    'product_variants',
    'variant_option_values',
    'inventory_items',
    'product_prices',
    'bulk_pricing',
    'media_assets',
    'media_derivatives',
    'product_images',
    'product_image_roles',
    'product_views',
    'print_areas',
    'workshop_template_layers',
    'users',
  ];
  const rows = await query<{ name: string; count: number; digest: string }>(
    urlOf(databaseName),
    tables
      .map(
        (table) =>
          `select '${table}' as name, count(*)::int as count, md5(coalesce(string_agg(t::text, ',' order by t::text), '')) as digest from ${table} t`,
      )
      .join(' union all '),
  );
  return Object.fromEntries(rows.map((row) => [row.name, row]));
}

const users = () =>
  query<{ email: string; role: string; passwordHash: string }>(
    urlOf(databaseName),
    'select email, role, "passwordHash" from users order by role',
  );

describe('seed:dev against PostgreSQL (TTW-276)', () => {
  const strong = `Aa1!${randomBytes(12).toString('hex')}`;

  beforeAll(async () => {
    const { hostname } = new URL(process.env.DATABASE_URL as string);
    if (!['localhost', '127.0.0.1'].includes(hostname)) {
      throw new Error('This suite creates a database: local servers only');
    }
    await query(urlOf('postgres'), `create database ${databaseName}`);
    await run('pnpm', ['exec', 'prisma', 'migrate', 'deploy'], {
      cwd: apiRoot,
      env: { ...process.env, DATABASE_URL: urlOf(databaseName) },
    });
  }, LONG);

  afterAll(async () => {
    await query(
      urlOf('postgres'),
      `drop database if exists ${databaseName} with (force)`,
    );
  }, LONG);

  it(
    'refuses a database whose name does not end in _dev',
    async () => {
      // A name that does not exist: a broken guard could not damage anything.
      const result = await seed('', urlOf(`ttw276_it_${suffix}_other`));

      expect(result.code).not.toBe(0);
      expect(result.output).toContain('Refusing');
    },
    LONG,
  );

  it(
    'writes nothing and prints no password when the admin password is weak',
    async () => {
      const weak = `zzqq${suffix}`;

      const result = await seed(weak);

      expect(result.code).not.toBe(0);
      expect(result.output).toContain('DEV_SEED_ADMIN_PASSWORD');
      expect(result.output).not.toContain(weak);
      const rows = await state();
      expect(Object.values(rows).filter((row) => row.count > 0)).toEqual([]);
    },
    LONG,
  );

  it(
    'writes the catalogue and only the customer without an admin password',
    async () => {
      const result = await seed('');

      expect(result.output).toContain('admin@dev.tamiym.test: not created');
      expect(result.code).toBe(0);
      const rows = await state();
      expect(rows.categories.count).toBe(6);
      expect(rows.products.count).toBe(PRODUCTS.length);
      expect(rows.product_variants.count).toBe(
        PRODUCTS.flatMap(variantsOf).length,
      );
      expect(rows.variant_option_values.count).toBe(
        PRODUCTS.flatMap(variantsOf).length * 2,
      );
      expect((await users()).map((user) => user.role)).toEqual(['CUSTOMER']);
      expect(result.output).not.toContain(DEV_PASSWORD);
    },
    LONG,
  );

  it(
    'adds the admin with the given password, without printing it',
    async () => {
      const result = await seed(strong);

      expect(result.code).toBe(0);
      expect(result.output).toContain('admin@dev.tamiym.test: created');
      expect(result.output).not.toContain(strong);
      const admin = (await users()).find((user) => user.role === 'ADMIN');
      expect(admin?.email).toBe('admin@dev.tamiym.test');
      await expect(
        bcrypt.compare(strong, admin?.passwordHash ?? ''),
      ).resolves.toBe(true);
    },
    LONG,
  );

  it(
    'changes no row on a further run',
    async () => {
      const before = await state();

      const result = await seed(strong);

      expect(result.code).toBe(0);
      expect(result.output).toContain('already exists, left as it is');
      expect(await state()).toEqual(before);
    },
    LONG,
  );
});
