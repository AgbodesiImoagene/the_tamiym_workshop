import { createHash } from 'node:crypto';

/**
 * TTW-332: pure planning for variant regeneration. No database access: the
 * service loads the state, asks for a plan, then executes it. The same plan is
 * used to warn the admin (409 VARIANT_DATA_LOSS) and to write, so the list the
 * admin confirms is exactly what is applied.
 */

export type PlanVariant = {
  id: string;
  name: string;
  sku: string;
  isAvailable: boolean;
  createdAt: Date;
  /** Has an OrderItem or an InventoryMovement: never deleted. */
  hasOrderOrHistory: boolean;
  /** Has a variant price, or stock (onHand or reserved above zero). */
  hasData: boolean;
  optionValues: { optionId: string; optionValueId: string }[];
};

export type PlanOption = {
  id: string;
  values: { id: string; valueCode: string; displayName: string }[];
};

export type VariantPlan = {
  create: {
    name: string;
    sku: string;
    pairs: { optionId: string; optionValueId: string }[];
  }[];
  rename: { id: string; name: string }[];
  /** Variants with no order and no history: removed. */
  delete: string[];
  /** Stale variants with an order or history: disabled and detached from options. */
  retire: string[];
  /** Variants that stay, in the matrix. */
  keep: string[];
  /** Collisions, for the warning: who stays and who goes. */
  collisions: { survivorId: string; loserIds: string[] }[];
};

/**
 * A retired variant is kept only for order history: disabled, with an order or
 * history, and no option rows. It never takes part in matching again.
 */
export function isRetired(variant: PlanVariant): boolean {
  return (
    variant.hasOrderOrHistory &&
    !variant.isAvailable &&
    variant.optionValues.length === 0
  );
}

function variantKey(optionIds: string[], map: Map<string, string>): string {
  return optionIds.map((id) => `${id}:${map.get(id) ?? ''}`).join('|');
}

function cartesian<T>(groups: T[][]): T[][] {
  if (groups.length === 0) return [];
  return groups.reduce<T[][]>(
    (acc, values) => acc.flatMap((prefix) => values.map((v) => [...prefix, v])),
    [[]],
  );
}

/** Owner rule: order or history first, then price or stock, then oldest, then id. */
function rank(a: PlanVariant, b: PlanVariant): number {
  if (a.hasOrderOrHistory !== b.hasOrderOrHistory) {
    return a.hasOrderOrHistory ? -1 : 1;
  }
  if (a.hasData !== b.hasData) return a.hasData ? -1 : 1;
  const byDate = a.createdAt.getTime() - b.createdAt.getTime();
  if (byDate !== 0) return byDate;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function uniqueSku(base: string, existing: Set<string>): string {
  let candidate = base;
  let suffix = 2;
  while (existing.has(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  existing.add(candidate);
  return candidate;
}

export function planVariantChanges(input: {
  slug: string;
  options: PlanOption[];
  variants: PlanVariant[];
}): VariantPlan {
  const { slug, options } = input;
  const plan: VariantPlan = {
    create: [],
    rename: [],
    delete: [],
    retire: [],
    keep: [],
    collisions: [],
  };
  // SKUs are unique across the table: retired variants keep theirs.
  const existingSkus = new Set(input.variants.map((v) => v.sku));
  const live = input.variants.filter((v) => !isRetired(v));

  const stale = (variant: PlanVariant) => {
    if (variant.hasOrderOrHistory) plan.retire.push(variant.id);
    else plan.delete.push(variant.id);
  };

  if (options.length === 0) {
    for (const variant of live) stale(variant);
    return plan;
  }

  const optionIds = options.map((o) => o.id);
  const groups = new Map<string, PlanVariant[]>();
  for (const variant of live) {
    const map = new Map(
      variant.optionValues.map((e) => [e.optionId, e.optionValueId]),
    );
    if (!optionIds.every((id) => map.has(id))) {
      stale(variant); // orphan: misses an option
      continue;
    }
    const key = variantKey(optionIds, map);
    const bucket = groups.get(key);
    if (bucket) bucket.push(variant);
    else groups.set(key, [variant]);
  }

  const survivorByKey = new Map<string, PlanVariant>();
  for (const [key, bucket] of groups) {
    const ranked = [...bucket].sort(rank);
    const [survivor, ...losers] = ranked;
    survivorByKey.set(key, survivor);
    if (losers.length > 0) {
      plan.collisions.push({
        survivorId: survivor.id,
        loserIds: losers.map((v) => v.id),
      });
      for (const loser of losers) stale(loser);
    }
  }

  const targetKeys = new Set<string>();
  for (const combo of cartesian(options.map((o) => o.values))) {
    const idByOption = new Map<string, string>();
    combo.forEach((value, index) =>
      idByOption.set(options[index].id, value.id),
    );
    const key = variantKey(optionIds, idByOption);
    targetKeys.add(key);
    const name = combo.map((v) => v.displayName).join(' / ');
    const survivor = survivorByKey.get(key);
    if (survivor) {
      plan.keep.push(survivor.id);
      if (survivor.name !== name) plan.rename.push({ id: survivor.id, name });
      continue;
    }
    plan.create.push({
      name,
      sku: uniqueSku(
        `${slug}-${combo.map((v) => v.valueCode.toLowerCase()).join('-')}`,
        existingSkus,
      ),
      pairs: combo.map((value, index) => ({
        optionId: options[index].id,
        optionValueId: value.id,
      })),
    });
  }

  // Survivors of a key that is no longer in the matrix are stale too.
  for (const [key, survivor] of survivorByKey) {
    if (!targetKeys.has(key)) stale(survivor);
  }

  // Deterministic output.
  plan.delete.sort();
  plan.retire.sort();
  plan.keep.sort();
  plan.rename.sort((a, b) => (a.id < b.id ? -1 : 1));
  plan.collisions.sort((a, b) => (a.survivorId < b.survivorId ? -1 : 1));
  return plan;
}

// ─── Data held by the variants a plan removes (for the warning and the hash) ──

export type VariantDataSnapshot = {
  variantId: string;
  name: string;
  sku: string;
  isAvailable: boolean;
  prices: { currency: string; amount: string }[];
  stockOnHand: number | null;
  reserved: number | null;
  bulkTierIds: string[];
  discountIds: string[];
  imageIds: string[];
  viewPricingIds: string[];
  organizerPolicyIds: string[];
  hasOrderOrHistory: boolean;
};

export type OptionLevelData = {
  upcharges: { optionValueId: string; currency: string; amount: string }[];
  templateEffectIds: string[];
};

/** Does this variant carry something an admin would be sorry to lose? */
export function holdsData(snapshot: VariantDataSnapshot): boolean {
  return (
    snapshot.prices.length > 0 ||
    (snapshot.stockOnHand ?? 0) > 0 ||
    (snapshot.reserved ?? 0) > 0 ||
    snapshot.bulkTierIds.length > 0 ||
    snapshot.discountIds.length > 0 ||
    snapshot.imageIds.length > 0 ||
    snapshot.viewPricingIds.length > 0 ||
    snapshot.organizerPolicyIds.length > 0
  );
}

export function hasOptionLevelData(data: OptionLevelData): boolean {
  return data.upcharges.length > 0 || data.templateEffectIds.length > 0;
}

/**
 * Does the plan lose anything that deserves a confirmation? A delete of a
 * variant holding data, a retire that changes an ordered variant (it becomes
 * unavailable and detached), or option-level data going away.
 */
export function planNeedsConfirmation(input: {
  plan: VariantPlan;
  snapshots: Map<string, VariantDataSnapshot>;
  optionLevel: OptionLevelData;
}): boolean {
  if (hasOptionLevelData(input.optionLevel)) return true;
  if (input.plan.retire.length > 0) return true;
  return input.plan.delete.some((id) => {
    const snapshot = input.snapshots.get(id);
    return snapshot ? holdsData(snapshot) : false;
  });
}

// ─── Canonical fingerprint and hash ─────────────────────────────────

/** JSON with sorted keys and no undefined: stable across runs. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries
    .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`)
    .join(',')}}`;
}

/** "10", "10.0" and "10.00" are the same amount. */
export function normaliseAmount(amount: { toString(): string }): string {
  const text = amount.toString();
  if (!text.includes('.')) return text;
  const trimmed = text.replace(/0+$/, '').replace(/\.$/, '');
  return trimmed === '' ? '0' : trimmed;
}

export function buildPlanFingerprint(input: {
  operation: string;
  body: unknown;
  plan: VariantPlan;
  snapshots: Map<string, VariantDataSnapshot>;
  optionLevel: OptionLevelData;
}): unknown {
  const affected = [...input.plan.delete, ...input.plan.retire].sort();
  return {
    operation: input.operation,
    body: input.body ?? null,
    delete: input.plan.delete,
    retire: input.plan.retire,
    collisions: input.plan.collisions,
    variants: affected.map((id) => {
      const s = input.snapshots.get(id);
      if (!s) return { variantId: id };
      return {
        ...s,
        prices: [...s.prices].sort((a, b) =>
          a.currency < b.currency ? -1 : 1,
        ),
        bulkTierIds: [...s.bulkTierIds].sort(),
        discountIds: [...s.discountIds].sort(),
        imageIds: [...s.imageIds].sort(),
        viewPricingIds: [...s.viewPricingIds].sort(),
        organizerPolicyIds: [...s.organizerPolicyIds].sort(),
      };
    }),
    optionLevel: {
      upcharges: [...input.optionLevel.upcharges].sort((a, b) =>
        `${a.optionValueId}:${a.currency}` < `${b.optionValueId}:${b.currency}`
          ? -1
          : 1,
      ),
      templateEffectIds: [...input.optionLevel.templateEffectIds].sort(),
    },
  };
}

export function hashFingerprint(fingerprint: unknown): string {
  return createHash('sha256')
    .update(stableStringify(fingerprint))
    .digest('hex');
}
