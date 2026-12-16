/**
 * The API e2e specs create products, categories and designs in the shared test database and
 * never remove them. Left alone they pile up (1,500+ products, 1,300+ categories at the time of
 * writing) until the admin lists the browser journeys read are too long to render in time, and
 * until "no archived product exists" stops being true.
 *
 * Two kinds of rows live in that database:
 * - seed rows (`seed:e2e`) have readable ids such as `e2e-product-classic-tee`;
 * - rows created while a spec or a journey runs get a generated id (`cuid`: `c` + 24 letters/digits).
 *
 * This removes the second kind (never users), in an order that frees the rows that block others. A row that
 * something still points at (an order line, a campaign, a product that still has designs...) is
 * refused by the database (`ON DELETE RESTRICT`) and simply stays: nothing is forced.
 *
 * Used by `global-teardown.ts` (only rows created since the run started, so it never touches
 * what another session created earlier) and by the one-off command below (everything):
 *
 *   pnpm --filter api exec ts-node -r dotenv/config -r tsconfig-paths/register \
 *     test/purge-spec-leftovers.ts [--dry-run]     (DOTENV_CONFIG_PATH=.env.test)
 */
import { Client } from 'pg';

const GENERATED_ID = '^c[a-z0-9]{24}$';

const STEPS = [
  { table: 'designs', label: 'designs' },
  // An order takes its lines, payments, refunds and shipments with it, and a campaign its ledger
  // and payouts. An order that has an invoice stays: invoices are immutable (a database rule
  // refuses their deletion, on purpose) and RESTRICT keeps their order.
  { table: 'orders', label: 'orders' },
  { table: 'campaigns', label: 'campaigns' },
  { table: 'products', label: 'products' },
  { table: 'categories', label: 'categories' },
] as const;

export interface PurgeReport {
  removed: Record<string, number>;
  kept: Record<string, number>;
}

export function assertTestDatabase(databaseUrl: string): void {
  const name = decodeURIComponent(
    new URL(databaseUrl).pathname.replace(/^\//, ''),
  );
  if (!/test|e2e/i.test(name)) {
    throw new Error(`Refusing to purge a non-test database (name="${name}")`);
  }
}

export async function purgeSpecLeftovers(
  databaseUrl: string,
  options: { since?: Date; dryRun?: boolean } = {},
): Promise<PurgeReport> {
  assertTestDatabase(databaseUrl);
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  const report: PurgeReport = { removed: {}, kept: {} };
  try {
    for (const { table, label } of STEPS) {
      const params: unknown[] = [];
      let where = `id ~ '${GENERATED_ID}'`;
      if (options.since) {
        params.push(options.since);
        where += ` AND "createdAt" >= $1`;
      }
      const { rows } = await client.query<{ id: string }>(
        `SELECT id FROM ${table} WHERE ${where}`,
        params,
      );
      let removed = 0;
      let kept = 0;
      for (const { id } of rows) {
        if (options.dryRun) {
          removed += 1;
          continue;
        }
        try {
          await client.query(`DELETE FROM ${table} WHERE id = $1`, [id]);
          removed += 1;
        } catch (err) {
          // 23503: still referenced (restrict). Anything else is a real problem.
          if ((err as { code?: string }).code !== '23503') throw err;
          kept += 1;
        }
      }
      report.removed[label] = removed;
      report.kept[label] = kept;
    }
  } finally {
    await client.end();
  }
  return report;
}

if (require.main === module) {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is required');
  const dryRun = process.argv.includes('--dry-run');
  void purgeSpecLeftovers(url, { dryRun }).then((report) => {
    console.log(dryRun ? 'Dry run (nothing deleted):' : 'Purged:', report);
  });
}
