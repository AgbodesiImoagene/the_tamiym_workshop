/**
 * TTW-153: service level names are saved in capitals. Rates saved before that
 * may hold "Standard" or "express"; the quote reads them as their capitals
 * name, but this writes the rows the same way so the admin screen and the
 * database agree.
 *
 * Usage (a dry run by default: it only lists what it would change):
 * pnpm run shipping:normalize-service-levels
 * pnpm run shipping:normalize-service-levels -- --apply
 *
 * A name that is not a plausible service level once in capitals (see
 * SERVICE_LEVEL_PATTERN) is reported and left alone, for an admin to edit.
 * Two active rates of one zone that become the same name keep both rows: the
 * quote already offers the one with the lowest priority.
 */
import 'dotenv/config';
import {
  normalizeServiceLevel,
  SERVICE_LEVEL_PATTERN,
} from '../src/shipping/quotable-rate';
import {
  closePrismaScriptContext,
  createPrismaScriptContext,
} from './_prisma-script-client';

async function main() {
  const apply = process.argv.includes('--apply');
  const context = createPrismaScriptContext();
  try {
    const rates = await context.prisma.shippingRate.findMany({
      select: { id: true, zoneId: true, serviceLevel: true },
      orderBy: { createdAt: 'asc' },
    });
    let changed = 0;
    let skipped = 0;
    for (const rate of rates) {
      const name = normalizeServiceLevel(rate.serviceLevel);
      if (name === rate.serviceLevel) continue;
      if (!name || !SERVICE_LEVEL_PATTERN.test(name)) {
        skipped += 1;
        console.warn(
          `Left alone (not a plausible name): rate ${rate.id} "${rate.serviceLevel}"`,
        );
        continue;
      }
      console.log(
        `${apply ? 'Rename' : 'Would rename'} rate ${rate.id}: "${rate.serviceLevel}" -> "${name}"`,
      );
      if (apply) {
        await context.prisma.shippingRate.update({
          where: { id: rate.id },
          data: { serviceLevel: name },
        });
      }
      changed += 1;
    }
    console.log(
      `${apply ? 'Renamed' : 'Would rename'} ${changed} rate(s); left alone ${skipped}; ${rates.length} rate(s) checked.`,
    );
    if (!apply && changed > 0) console.log('Run again with --apply to write.');
  } finally {
    await closePrismaScriptContext(context);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
