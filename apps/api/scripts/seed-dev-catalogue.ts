/**
 * Fill a local development database with a realistic catalogue (TTW-276).
 *
 * Usage:
 * pnpm --filter api seed:dev
 *
 * Safe to run again. Writes only to a local database whose name ends in `_dev`.
 * The admin account is created only when DEV_SEED_ADMIN_PASSWORD is set.
 * See docs/11-development-setup.md.
 */
import 'dotenv/config';
import {
  closePrismaScriptContext,
  createPrismaScriptContext,
} from './_prisma-script-client';
import { assertDevDatabase } from './dev-seed/guard';
import { describeAccounts, seedDevCatalogue } from './dev-seed/seed-catalogue';

async function main() {
  assertDevDatabase(process.env['DATABASE_URL'] ?? '');
  const context = createPrismaScriptContext();

  try {
    const { accounts, ...catalogue } = await seedDevCatalogue(
      context.prisma,
      context.databaseUrl,
      { adminPassword: process.env['DEV_SEED_ADMIN_PASSWORD'] },
    );
    console.log('Development catalogue written:', catalogue);
    for (const line of describeAccounts(accounts)) console.log(line);
    console.log(
      'The customer password is DEV_PASSWORD in scripts/dev-seed/seed-catalogue.ts',
    );
  } finally {
    await closePrismaScriptContext(context);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
