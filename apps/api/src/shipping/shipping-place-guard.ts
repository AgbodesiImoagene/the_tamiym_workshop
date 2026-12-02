import { ConflictException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { ShippingRuleMatchType } from '../generated/prisma/enums';
import {
  placeKeyOf,
  SHIPPING_EXCEPTION_NEEDS_CONFIRMATION,
  SHIPPING_PLACE_ALREADY_IN_ZONE,
  SHIPPING_PLACES_WOULD_CHANGE_ZONE,
} from './shipping-place-key';

/** TTW-242: the checks that keep one place in one active zone. */

export type PlaceRuleInput = {
  id?: string;
  countryCode: string;
  matchType: ShippingRuleMatchType;
  matchValue: string;
  matchContext: string | null;
};

type Tx = Prisma.TransactionClient;

/** A readable name for a place: the state or LGA name, else the stored value. */
export async function placeLabels(
  tx: Tx,
  rules: PlaceRuleInput[],
): Promise<Map<PlaceRuleInput, string>> {
  const stateCodes = new Set<string>();
  const lgaIds = new Set<string>();
  for (const r of rules) {
    if (r.countryCode !== 'NG') continue;
    if (r.matchType === ShippingRuleMatchType.ADMIN1)
      stateCodes.add(r.matchValue);
    if (r.matchType === ShippingRuleMatchType.ADMIN2) lgaIds.add(r.matchValue);
  }
  const [states, lgas] = await Promise.all([
    stateCodes.size
      ? tx.geoState.findMany({ where: { code: { in: [...stateCodes] } } })
      : [],
    lgaIds.size
      ? tx.geoLga.findMany({ where: { id: { in: [...lgaIds] } } })
      : [],
  ]);
  const stateName = new Map(states.map((s) => [s.code, s.name]));
  const lgaName = new Map(lgas.map((l) => [l.id, l.name]));
  const labels = new Map<PlaceRuleInput, string>();
  for (const r of rules) {
    let label = r.matchValue;
    if (r.matchType === ShippingRuleMatchType.ADMIN1) {
      label = stateName.get(r.matchValue) ?? label;
    } else if (r.matchType === ShippingRuleMatchType.ADMIN2) {
      label = lgaName.get(r.matchValue) ?? label;
    } else if (r.matchContext) {
      label = `${r.matchValue} (${stateName.get(r.matchContext) ?? r.matchContext})`;
    }
    labels.set(r, label);
  }
  return labels;
}

/** Throws 409 when another active zone already holds one of these places. */
export async function assertPlacesFree(
  tx: Tx,
  rules: PlaceRuleInput[],
  zoneId: string,
): Promise<void> {
  if (rules.length === 0) return;
  const keyed = rules.map((rule) => ({ rule, key: placeKeyOf(rule) }));
  const holders = await tx.shippingZoneRule.findMany({
    where: {
      activePlaceKey: { in: keyed.map((k) => k.key) },
      NOT: { id: { in: rules.flatMap((r) => (r.id ? [r.id] : [])) } },
    },
    select: {
      activePlaceKey: true,
      zone: { select: { id: true, name: true } },
    },
  });
  if (holders.length === 0) return;
  const labels = await placeLabels(tx, rules);
  const byKey = new Map(holders.map((h) => [h.activePlaceKey, h.zone]));
  const conflicts = keyed.flatMap(({ rule, key }) => {
    const zone = byKey.get(key);
    return zone
      ? [
          {
            place: labels.get(rule) ?? rule.matchValue,
            zoneId: zone.id,
            zoneName: zone.name,
            sameZone: zone.id === zoneId,
          },
        ]
      : [];
  });
  throw placeConflict(conflicts);
}

export function placeConflict(
  conflicts: Array<{ place: string; zoneId: string; zoneName: string }>,
) {
  const first = conflicts[0];
  const more =
    conflicts.length > 1 ? ` (and ${conflicts.length - 1} more)` : '';
  return new ConflictException({
    code: SHIPPING_PLACE_ALREADY_IN_ZONE,
    message: `${first.place} is already in the active zone "${first.zoneName}"${more}. A place can be in only one active zone: remove it there first.`,
    conflicts,
  });
}

export type PriceException = {
  lgaId: string;
  lgaName: string;
  stateCode: string;
  stateName: string;
  lgaZoneName: string;
  stateZoneName: string;
};

/**
 * Exceptions these rules would create in `zone`: an LGA in this zone whose
 * state is in another active zone, or a state in this zone with LGAs in other
 * active zones. Rules already in place are not exceptions to confirm again.
 */
export async function exceptionsCreatedBy(
  tx: Tx,
  zone: { id: string; name: string },
  rules: PlaceRuleInput[],
): Promise<PriceException[]> {
  const ng = rules.filter((r) => r.countryCode === 'NG');
  const lgaRules = ng.filter(
    (r) => r.matchType === ShippingRuleMatchType.ADMIN2,
  );
  const stateRules = ng.filter(
    (r) => r.matchType === ShippingRuleMatchType.ADMIN1,
  );
  const pairs: Array<{
    lgaId: string;
    stateCode: string;
    lgaZoneId: string;
    stateZoneId: string;
  }> = [];

  if (lgaRules.length) {
    const holders = await tx.shippingZoneRule.findMany({
      where: {
        countryCode: 'NG',
        matchType: ShippingRuleMatchType.ADMIN1,
        activePlaceKey: { not: null },
        matchValue: { in: lgaRules.map((r) => r.matchContext ?? '') },
        zoneId: { not: zone.id },
      },
      select: { matchValue: true, zoneId: true },
    });
    for (const r of lgaRules) {
      const holder = holders.find((h) => h.matchValue === r.matchContext);
      if (holder) {
        pairs.push({
          lgaId: r.matchValue,
          stateCode: r.matchContext ?? '',
          lgaZoneId: zone.id,
          stateZoneId: holder.zoneId,
        });
      }
    }
  }
  if (stateRules.length) {
    const holders = await tx.shippingZoneRule.findMany({
      where: {
        countryCode: 'NG',
        matchType: ShippingRuleMatchType.ADMIN2,
        activePlaceKey: { not: null },
        matchContext: { in: stateRules.map((r) => r.matchValue) },
        zoneId: { not: zone.id },
      },
      select: { matchValue: true, matchContext: true, zoneId: true },
    });
    for (const h of holders) {
      pairs.push({
        lgaId: h.matchValue,
        stateCode: h.matchContext ?? '',
        lgaZoneId: h.zoneId,
        stateZoneId: zone.id,
      });
    }
  }
  if (pairs.length === 0) return [];
  return describePairs(tx, pairs, zone);
}

async function describePairs(
  tx: Tx,
  pairs: Array<{
    lgaId: string;
    stateCode: string;
    lgaZoneId: string;
    stateZoneId: string;
  }>,
  zone: { id: string; name: string },
): Promise<PriceException[]> {
  const [lgas, states, zones] = await Promise.all([
    tx.geoLga.findMany({ where: { id: { in: pairs.map((p) => p.lgaId) } } }),
    tx.geoState.findMany({
      where: { code: { in: pairs.map((p) => p.stateCode) } },
    }),
    tx.shippingZone.findMany({
      where: {
        id: { in: pairs.flatMap((p) => [p.lgaZoneId, p.stateZoneId]) },
      },
      select: { id: true, name: true },
    }),
  ]);
  const zoneName = new Map(zones.map((z) => [z.id, z.name]));
  zoneName.set(zone.id, zone.name);
  return pairs
    .map((p) => ({
      lgaId: p.lgaId,
      lgaName: lgas.find((l) => l.id === p.lgaId)?.name ?? p.lgaId,
      stateCode: p.stateCode,
      stateName:
        states.find((s) => s.code === p.stateCode)?.name ?? p.stateCode,
      lgaZoneName: zoneName.get(p.lgaZoneId) ?? p.lgaZoneId,
      stateZoneName: zoneName.get(p.stateZoneId) ?? p.stateZoneId,
    }))
    .sort((a, b) => a.lgaName.localeCompare(b.lgaName));
}

export function exceptionNeedsConfirmation(exceptions: PriceException[]) {
  const first = exceptions[0];
  return new ConflictException({
    code: SHIPPING_EXCEPTION_NEEDS_CONFIRMATION,
    message:
      exceptions.length === 1
        ? `${first.lgaName} (zone "${first.lgaZoneName}") will have a different price from the rest of ${first.stateName} (zone "${first.stateZoneName}"). Confirm to continue.`
        : `${exceptions.length} LGAs will have a different price from the rest of their state. Confirm to continue.`,
    exceptions,
  });
}

export type PlaceChange = {
  lgaId: string;
  lgaName: string;
  fromZoneName: string;
  toZoneName: string;
};

/**
 * LGAs that would change zone if these active rules left their zone: an LGA
 * whose state is in another active zone falls back to the state's zone.
 */
export async function placeChangesCausedByRemoving(
  tx: Tx,
  removed: Array<PlaceRuleInput & { zoneId: string }>,
): Promise<PlaceChange[]> {
  const lgaRules = removed.filter(
    (r) =>
      r.countryCode === 'NG' && r.matchType === ShippingRuleMatchType.ADMIN2,
  );
  if (lgaRules.length === 0) return [];
  const holders = await tx.shippingZoneRule.findMany({
    where: {
      countryCode: 'NG',
      matchType: ShippingRuleMatchType.ADMIN1,
      activePlaceKey: { not: null },
      matchValue: { in: lgaRules.map((r) => r.matchContext ?? '') },
    },
    select: { matchValue: true, zoneId: true },
  });
  const moves = lgaRules.flatMap((r) => {
    const holder = holders.find(
      (h) => h.matchValue === r.matchContext && h.zoneId !== r.zoneId,
    );
    return holder ? [{ rule: r, to: holder.zoneId }] : [];
  });
  if (moves.length === 0) return [];
  const [lgas, zones] = await Promise.all([
    tx.geoLga.findMany({
      where: { id: { in: moves.map((m) => m.rule.matchValue) } },
    }),
    tx.shippingZone.findMany({
      where: { id: { in: moves.flatMap((m) => [m.rule.zoneId, m.to]) } },
      select: { id: true, name: true },
    }),
  ]);
  const zoneName = new Map(zones.map((z) => [z.id, z.name]));
  return moves
    .map((m) => ({
      lgaId: m.rule.matchValue,
      lgaName:
        lgas.find((l) => l.id === m.rule.matchValue)?.name ?? m.rule.matchValue,
      fromZoneName: zoneName.get(m.rule.zoneId) ?? m.rule.zoneId,
      toZoneName: zoneName.get(m.to) ?? m.to,
    }))
    .sort((a, b) => a.lgaName.localeCompare(b.lgaName));
}

export function placesWouldChange(changes: PlaceChange[]) {
  const names = changes.map((c) => `${c.lgaName} (to zone "${c.toZoneName}")`);
  return new ConflictException({
    code: SHIPPING_PLACES_WOULD_CHANGE_ZONE,
    message: `These LGAs would change zone, so their delivery price changes: ${names.join(', ')}. Confirm to continue.`,
    changes,
  });
}
