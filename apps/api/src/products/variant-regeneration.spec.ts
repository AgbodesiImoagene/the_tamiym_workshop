import {
  buildPlanFingerprint,
  hashFingerprint,
  isRetired,
  normaliseAmount,
  planNeedsConfirmation,
  planVariantChanges,
  stableStringify,
  type PlanOption,
  type PlanVariant,
  type VariantDataSnapshot,
} from './variant-regeneration';

const size: PlanOption = {
  id: 'size',
  values: [
    { id: 's', valueCode: 'S', displayName: 'Small' },
    { id: 'm', valueCode: 'M', displayName: 'Medium' },
  ],
};
const color: PlanOption = {
  id: 'color',
  values: [
    { id: 'r', valueCode: 'R', displayName: 'Red' },
    { id: 'b', valueCode: 'B', displayName: 'Blue' },
  ],
};

let n = 0;
function variant(
  id: string,
  pairs: [string, string][],
  over: Partial<PlanVariant> = {},
): PlanVariant {
  return {
    id,
    name: pairs.map(([, v]) => v).join(' / '),
    sku: `sku-${id}`,
    isAvailable: true,
    createdAt: new Date(2026, 0, 1, 0, 0, ++n),
    hasOrderOrHistory: false,
    hasData: false,
    optionValues: pairs.map(([optionId, optionValueId]) => ({
      optionId,
      optionValueId,
    })),
    ...over,
  };
}

describe('planVariantChanges (TTW-332)', () => {
  it('creates the missing combinations with unique SKUs and keeps the existing ones', () => {
    const existing = variant(
      'v1',
      [
        ['size', 's'],
        ['color', 'r'],
      ],
      { name: 'Small / Red' },
    );
    const plan = planVariantChanges({
      slug: 'tee',
      options: [size, color],
      variants: [existing],
    });
    expect(plan.keep).toEqual(['v1']);
    expect(plan.create).toHaveLength(3);
    expect(new Set(plan.create.map((c) => c.sku)).size).toBe(3);
    expect(plan.delete).toEqual([]);
    expect(plan.retire).toEqual([]);
  });

  it('never reuses the SKU of a retired variant', () => {
    const retired = variant('old', [], {
      isAvailable: false,
      hasOrderOrHistory: true,
      sku: 'tee-s',
    });
    const plan = planVariantChanges({
      slug: 'tee',
      options: [size],
      variants: [retired],
    });
    expect(plan.create.map((c) => c.sku)).toEqual(['tee-s-2', 'tee-m']);
  });

  it('renames a kept variant when a display name changes', () => {
    const plan = planVariantChanges({
      slug: 'tee',
      options: [size],
      variants: [variant('v1', [['size', 's']], { name: 'Old' })],
    });
    expect(plan.rename).toEqual([{ id: 'v1', name: 'Small' }]);
  });

  it('deletes a stale variant with no order and no history', () => {
    const plan = planVariantChanges({
      slug: 'tee',
      options: [size, color],
      variants: [variant('v1', [['size', 's']])], // misses color
    });
    expect(plan.delete).toEqual(['v1']);
    expect(plan.retire).toEqual([]);
  });

  it('retires, never deletes, a stale variant with an order or history', () => {
    const plan = planVariantChanges({
      slug: 'tee',
      options: [size, color],
      variants: [variant('v1', [['size', 's']], { hasOrderOrHistory: true })],
    });
    expect(plan.retire).toEqual(['v1']);
    expect(plan.delete).toEqual([]);
  });

  describe('survivor on a collision (owner rule)', () => {
    const pair = (id: string, over: Partial<PlanVariant>) =>
      variant(id, [['size', 's']], over);

    it.each([
      [
        'order or history beats price or stock',
        pair('a', { hasData: true }),
        pair('b', { hasOrderOrHistory: true }),
        'b',
      ],
      [
        'price or stock beats an empty variant',
        pair('a', {}),
        pair('b', { hasData: true }),
        'b',
      ],
      [
        'oldest wins when equal',
        pair('a', { createdAt: new Date(2026, 5, 2) }),
        pair('b', { createdAt: new Date(2026, 5, 1) }),
        'b',
      ],
      [
        'smallest id wins at the same date',
        pair('b', { createdAt: new Date(2026, 5, 1) }),
        pair('a', { createdAt: new Date(2026, 5, 1) }),
        'a',
      ],
    ])('%s', (_label, first, second, survivor) => {
      const plan = planVariantChanges({
        slug: 'tee',
        options: [{ id: 'size', values: [size.values[0]] }],
        variants: [first, second],
      });
      expect(plan.collisions[0].survivorId).toBe(survivor);
      expect(plan.keep).toEqual([survivor]);
    });

    it('is the same whatever the input order', () => {
      const a = pair('a', { hasData: true });
      const b = pair('b', {});
      const run = (variants: PlanVariant[]) =>
        planVariantChanges({
          slug: 'tee',
          options: [{ id: 'size', values: [size.values[0]] }],
          variants,
        }).collisions[0].survivorId;
      expect(run([a, b])).toBe(run([b, a]));
    });

    it('retires an ordered loser and deletes an empty one', () => {
      const plan = planVariantChanges({
        slug: 'tee',
        options: [{ id: 'size', values: [size.values[0]] }],
        variants: [
          pair('a', { hasOrderOrHistory: true, hasData: true }),
          pair('b', { hasOrderOrHistory: true }),
          pair('c', {}),
        ],
      });
      expect(plan.keep).toEqual(['a']);
      expect(plan.retire).toEqual(['b']);
      expect(plan.delete).toEqual(['c']);
    });
  });

  it('ignores a retired variant: it never collides or gets re-planned', () => {
    const retired = variant('r1', [], {
      isAvailable: false,
      hasOrderOrHistory: true,
    });
    expect(isRetired(retired)).toBe(true);
    const plan = planVariantChanges({
      slug: 'tee',
      options: [size],
      variants: [retired],
    });
    expect([...plan.delete, ...plan.retire, ...plan.keep]).not.toContain('r1');
  });

  it('with no option left, deletes the empty variants and retires the ordered ones', () => {
    const plan = planVariantChanges({
      slug: 'tee',
      options: [],
      variants: [
        variant('v1', [], {}),
        variant('v2', [], { hasOrderOrHistory: true }),
      ],
    });
    expect(plan.delete).toEqual(['v1']);
    expect(plan.retire).toEqual(['v2']);
    expect(plan.create).toEqual([]);
  });

  it('retires a variant whose combination left the matrix', () => {
    const plan = planVariantChanges({
      slug: 'tee',
      options: [{ id: 'size', values: [size.values[0]] }],
      variants: [
        variant('v1', [['size', 's']]),
        variant('v2', [['size', 'm']], { hasOrderOrHistory: true }),
      ],
    });
    expect(plan.keep).toEqual(['v1']);
    expect(plan.retire).toEqual(['v2']);
  });
});

describe('confirmation gate and hash (TTW-332)', () => {
  const snap = (
    over: Partial<VariantDataSnapshot> = {},
  ): VariantDataSnapshot => ({
    variantId: 'v1',
    name: 'x',
    sku: 'x',
    isAvailable: true,
    prices: [],
    stockOnHand: null,
    reserved: null,
    bulkTierIds: [],
    discountIds: [],
    imageIds: [],
    viewPricingIds: [],
    organizerPolicyIds: [],
    hasOrderOrHistory: false,
    ...over,
  });
  const emptyPlan = {
    create: [],
    rename: [],
    delete: ['v1'],
    retire: [],
    keep: [],
    collisions: [],
  };
  const none = { upcharges: [], templateEffectIds: [] };

  it('does not ask to confirm the removal of an empty variant', () => {
    expect(
      planNeedsConfirmation({
        plan: emptyPlan,
        snapshots: new Map([['v1', snap()]]),
        optionLevel: none,
      }),
    ).toBe(false);
  });

  it.each([
    ['a price', { prices: [{ currency: 'NGN', amount: '1' }] }],
    ['stock', { stockOnHand: 3 }],
    ['a reservation', { reserved: 1 }],
    ['a bulk tier', { bulkTierIds: ['t'] }],
    ['a discount link', { discountIds: ['d'] }],
    ['an image', { imageIds: ['i'] }],
  ])('asks to confirm when the variant holds %s', (_l, over) => {
    expect(
      planNeedsConfirmation({
        plan: emptyPlan,
        snapshots: new Map([['v1', snap(over)]]),
        optionLevel: none,
      }),
    ).toBe(true);
  });

  it('asks to confirm for option-level data and for any retire', () => {
    expect(
      planNeedsConfirmation({
        plan: { ...emptyPlan, delete: [] },
        snapshots: new Map(),
        optionLevel: { upcharges: [], templateEffectIds: ['e'] },
      }),
    ).toBe(true);
    expect(
      planNeedsConfirmation({
        plan: { ...emptyPlan, delete: [], retire: ['v1'] },
        snapshots: new Map(),
        optionLevel: none,
      }),
    ).toBe(true);
  });

  const hashOf = (s: VariantDataSnapshot, body: unknown = null, op = 'op') =>
    hashFingerprint(
      buildPlanFingerprint({
        operation: op,
        body,
        plan: emptyPlan,
        snapshots: new Map([['v1', s]]),
        optionLevel: none,
      }),
    );

  it('is stable and ignores array order', () => {
    const a = snap({ discountIds: ['b', 'a'] });
    const b = snap({ discountIds: ['a', 'b'] });
    expect(hashOf(a)).toBe(hashOf(b));
  });

  it('changes when the content changes, not only the ids', () => {
    const before = snap({ prices: [{ currency: 'NGN', amount: '100' }] });
    const after = snap({ prices: [{ currency: 'NGN', amount: '200' }] });
    expect(hashOf(before)).not.toBe(hashOf(after));
    expect(hashOf(snap({ reserved: 0 }))).not.toBe(
      hashOf(snap({ reserved: 1 })),
    );
  });

  it('is bound to the operation and the body', () => {
    expect(hashOf(snap(), null, 'a')).not.toBe(hashOf(snap(), null, 'b'));
    expect(hashOf(snap(), { x: 1 })).not.toBe(hashOf(snap(), { x: 2 }));
  });

  it('normalises amounts and sorts object keys', () => {
    expect(normaliseAmount('10')).toBe('10');
    expect(normaliseAmount('10.00')).toBe('10');
    expect(normaliseAmount('10.50')).toBe('10.5');
    expect(normaliseAmount('0.00')).toBe('0');
    expect(stableStringify({ b: 1, a: [2, { d: 1, c: 2 }] })).toBe(
      '{"a":[2,{"c":2,"d":1}],"b":1}',
    );
  });
});
