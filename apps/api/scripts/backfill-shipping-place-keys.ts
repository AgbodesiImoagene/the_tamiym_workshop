/**
 * TTW-242: one place, one active zone. The database enforces it through
 * `activePlaceKey` (rules) and `nameKey` (zones). Rows written before the
 * migration have neither, so this fills them.
 *
 * Usage (a dry run by default: it only lists what it found):
 * pnpm run shipping:backfill-place-keys
 * pnpm run shipping:backfill-place-keys -- --apply
 *
 * It never chooses between two zones. If a place is held by two active zones,
 * or two zones share a name, it lists them and writes NOTHING (exit code 1):
 * an admin fixes the zones in the admin screen, then the script is run again.
 * The release must not go live while this lists a problem.
 */
import 'dotenv/config';
import { placeKeyOf, zoneNameKey } from '../src/shipping/shipping-place-key';
import {
  closePrismaScriptContext,
  createPrismaScriptContext,
} from './_prisma-script-client';

async function main() {
  const apply = process.argv.includes('--apply');
  const context = createPrismaScriptContext();
  try {
    const zones = await context.prisma.shippingZone.findMany({
      select: { id: true, name: true, isActive: true, nameKey: true },
      orderBy: { createdAt: 'asc' },
    });
    const rules = await context.prisma.shippingZoneRule.findMany({
      select: {
        id: true,
        zoneId: true,
        countryCode: true,
        matchType: true,
        matchValue: true,
        matchContext: true,
        isActive: true,
        activePlaceKey: true,
      },
      orderBy: { createdAt: 'asc' },
    });
    const zoneById = new Map(zones.map((z) => [z.id, z]));

    const problems: string[] = [];
    const byName = new Map<string, string[]>();
    for (const zone of zones) {
      const key = zoneNameKey(zone.name);
      byName.set(key, [
        ...(byName.get(key) ?? []),
        `${zone.name} (${zone.id})`,
      ]);
    }
    for (const [key, names] of byName) {
      if (names.length > 1) {
        problems.push(`Zones with the same name "${key}": ${names.join(', ')}`);
      }
    }

    const byPlace = new Map<string, typeof rules>();
    for (const rule of rules) {
      if (!rule.isActive || !zoneById.get(rule.zoneId)?.isActive) continue;
      const key = placeKeyOf(rule);
      byPlace.set(key, [...(byPlace.get(key) ?? []), rule]);
    }
    for (const [key, held] of byPlace) {
      if (new Set(held.map((r) => r.zoneId)).size > 1 || held.length > 1) {
        const where = held
          .map(
            (r) =>
              `zone "${zoneById.get(r.zoneId)?.name}" (${r.zoneId}), rule ${r.id}`,
          )
          .join(' | ');
        problems.push(`Place ${key} is held more than once: ${where}`);
      }
    }

    if (problems.length > 0) {
      console.error(
        'Nothing was written. Fix these in the admin screen first:',
      );
      for (const problem of problems) console.error(` - ${problem}`);
      process.exitCode = 1;
      return;
    }

    let changed = 0;
    for (const zone of zones) {
      const nameKey = zoneNameKey(zone.name);
      if (zone.nameKey === nameKey) continue;
      changed += 1;
      console.log(
        `${apply ? 'Set' : 'Would set'} nameKey of zone ${zone.id} to "${nameKey}"`,
      );
      if (apply) {
        await context.prisma.shippingZone.update({
          where: { id: zone.id },
          data: { nameKey },
        });
      }
    }
    for (const rule of rules) {
      const active = rule.isActive && zoneById.get(rule.zoneId)?.isActive;
      const key = active ? placeKeyOf(rule) : null;
      if (rule.activePlaceKey === key) continue;
      changed += 1;
      console.log(
        `${apply ? 'Set' : 'Would set'} activePlaceKey of rule ${rule.id} to ${key}`,
      );
      if (apply) {
        await context.prisma.shippingZoneRule.update({
          where: { id: rule.id },
          data: { activePlaceKey: key },
        });
      }
    }
    console.log(`${apply ? 'Updated' : 'Would update'} ${changed} value(s).`);
    if (!apply && changed > 0) console.log('Run again with --apply to write.');
  } finally {
    await closePrismaScriptContext(context);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
