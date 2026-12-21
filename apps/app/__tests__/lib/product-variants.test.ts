/**
 * TTW-092: the product page offers colours and sizes built from the variants the API
 * returns, and only variants that can really be bought are selectable.
 */
import {
  bulkTierRange,
  bulkTierTables,
  groupVariantsByColor,
  headlinePrice,
  imagesForColor,
} from '@/lib/product-variants';
import type { DashboardProductDetail } from '@/lib/products';

function variant(
  id: string,
  color: [string, string] | null,
  size: [string, string] | null,
  extra: Partial<DashboardProductDetail['variants'][number]> = {}
): DashboardProductDetail['variants'][number] {
  const optionValues = [
    ...(color
      ? [
          {
            option: { code: 'color', name: 'Colour' },
            optionValue: { valueCode: color[0], displayName: color[1] },
          },
        ]
      : []),
    ...(size
      ? [
          {
            option: { code: 'size', name: 'Size' },
            optionValue: { valueCode: size[0], displayName: size[1] },
          },
        ]
      : []),
  ];
  return {
    id,
    name: `${color?.[1] ?? ''} ${size?.[1] ?? ''}`.trim() || 'Default',
    sku: `SKU-${id}`,
    isAvailable: true,
    inStock: true,
    availableQuantity: null,
    resolvedPrice: 5000,
    resolvedCompareAt: null,
    resolvedCurrency: 'NGN',
    optionValues,
    ...extra,
  };
}

function product(
  variants: DashboardProductDetail['variants'],
  images: DashboardProductDetail['images'] = []
): DashboardProductDetail {
  return {
    id: 'p1',
    name: 'Classic Tee',
    slug: 'classic-tee',
    prices: [],
    productImageRoles: [],
    resolvedBasePrice: 4500,
    resolvedCurrency: 'NGN',
    variants,
    images,
  };
}

describe('groupVariantsByColor', () => {
  it('groups sizes under each colour, in the order the API lists them', () => {
    const groups = groupVariantsByColor(
      product([
        variant('v1', ['BLACK', 'Black'], ['S', 'S']),
        variant('v2', ['BLACK', 'Black'], ['M', 'M']),
        variant('v3', ['WHITE', 'White'], ['S', 'S']),
      ])
    );

    expect(groups.map((group) => group.label)).toEqual(['Black', 'White']);
    expect(groups[0].choices.map((choice) => [choice.variantId, choice.sizeLabel])).toEqual([
      ['v1', 'S'],
      ['v2', 'M'],
    ]);
    expect(groups[1].choices.map((choice) => choice.variantId)).toEqual(['v3']);
  });

  it('marks unavailable and out-of-stock variants as not purchasable', () => {
    const [group] = groupVariantsByColor(
      product([
        variant('v1', ['BLACK', 'Black'], ['S', 'S']),
        variant('v2', ['BLACK', 'Black'], ['M', 'M'], { isAvailable: false }),
        variant('v3', ['BLACK', 'Black'], ['L', 'L'], { inStock: false, availableQuantity: 0 }),
      ])
    );

    expect(group.choices.map((choice) => choice.purchasable)).toEqual([true, false, false]);
  });

  it('marks a variant without a price as not purchasable (TTW-361)', () => {
    const detail = product([variant('v1', null, null, { resolvedPrice: null })]);
    const [group] = groupVariantsByColor({ ...detail, resolvedBasePrice: null });

    expect(group.choices[0].purchasable).toBe(false);
  });

  it('caps the quantity at the tracked stock and leaves untracked stock uncapped', () => {
    const [group] = groupVariantsByColor(
      product([
        variant('v1', ['BLACK', 'Black'], ['S', 'S'], { availableQuantity: 7 }),
        variant('v2', ['BLACK', 'Black'], ['M', 'M'], { availableQuantity: null }),
      ])
    );

    expect(group.choices.map((choice) => choice.maxQuantity)).toEqual([7, null]);
  });

  it('prices each choice from the variant, then the product base price', () => {
    const [group] = groupVariantsByColor(
      product([
        variant('v1', ['BLACK', 'Black'], ['S', 'S'], { resolvedPrice: 6000 }),
        variant('v2', ['BLACK', 'Black'], ['M', 'M'], { resolvedPrice: null }),
      ])
    );

    expect(group.choices.map((choice) => choice.unitPrice)).toEqual([6000, 4500]);
    expect(group.choices[0].currency).toBe('NGN');
  });

  it('keeps a readable summary for the cart line', () => {
    const [group] = groupVariantsByColor(product([variant('v1', ['BLACK', 'Black'], ['S', 'S'])]));

    expect(group.choices[0].optionSummary).toBe('Colour: Black • Size: S');
  });

  it('falls back to one default colour group when the product has no colour option', () => {
    const groups = groupVariantsByColor(
      product([variant('v1', null, ['S', 'S']), variant('v2', null, ['M', 'M'])])
    );

    expect(groups).toHaveLength(1);
    expect(groups[0].label).toBe('Default');
    expect(groups[0].choices.map((choice) => choice.sizeLabel)).toEqual(['S', 'M']);
  });

  it('returns no groups for a product without variants', () => {
    expect(groupVariantsByColor(product([]))).toEqual([]);
  });
});

describe('imagesForColor', () => {
  const imageList: DashboardProductDetail['images'] = [
    { id: 'i1', variantId: 'v1', url: '/black-front.png', altText: 'Black front' },
    { id: 'i2', variantId: 'v3', url: '/white-front.png', altText: null },
    { id: 'i3', variantId: null, url: '/generic.png', altText: null },
  ];

  it('returns the images of the chosen colour first', () => {
    const detail = product(
      [
        variant('v1', ['BLACK', 'Black'], ['S', 'S']),
        variant('v3', ['WHITE', 'White'], ['S', 'S']),
      ],
      imageList
    );
    const [black, white] = groupVariantsByColor(detail);

    expect(imagesForColor(detail, black).map((image) => image.url)).toEqual(['/black-front.png']);
    expect(imagesForColor(detail, white).map((image) => image.url)).toEqual(['/white-front.png']);
  });

  it('falls back to images that belong to no variant when the colour has none', () => {
    const detail = product([variant('v9', ['RED', 'Red'], ['S', 'S'])], imageList);
    const [red] = groupVariantsByColor(detail);

    expect(imagesForColor(detail, red).map((image) => image.url)).toEqual(['/generic.png']);
  });

  it('falls back to the product main image (the one the list shows) when no gallery image fits', () => {
    const detail: DashboardProductDetail = {
      ...product(
        [variant('v9', ['RED', 'Red'], ['S', 'S'])],
        [{ id: 'i1', variantId: 'v1', url: '/other-colour.png', altText: null }]
      ),
      productImageRoles: [{ image: { url: '/main.png', altText: 'Main' } }],
    };
    const [red] = groupVariantsByColor(detail);

    expect(imagesForColor(detail, red).map((image) => image.url)).toEqual(['/main.png']);
  });

  it("never shows another colour's photo as the main image (TTW-253)", () => {
    const detail: DashboardProductDetail = {
      ...product(
        [variant('v9', ['RED', 'Red'], ['S', 'S'])],
        [{ id: 'i1', variantId: 'v1', url: '/black-front.png', altText: null }]
      ),
      productImageRoles: [{ image: { id: 'i1', url: '/black-thumb.png', altText: null } }],
    };
    const [red] = groupVariantsByColor(detail);

    expect(imagesForColor(detail, red)).toEqual([]);
  });

  it('lists a main image only once when it has several roles (TTW-253)', () => {
    const main = { image: { id: 'm1', url: '/main.png', altText: null } };
    const detail: DashboardProductDetail = {
      ...product([variant('v9', ['RED', 'Red'], ['S', 'S'])]),
      productImageRoles: [main, main],
    };
    const [red] = groupVariantsByColor(detail);

    expect(imagesForColor(detail, red).map((image) => image.url)).toEqual(['/main.png']);
  });

  it('shows the shared photo of a product that has no variant (TTW-309)', () => {
    const detail = product([], imageList);

    expect(imagesForColor(detail, undefined).map((image) => image.url)).toEqual(['/generic.png']);
  });

  it('shows the main image of a product that has no variant and no shared photo (TTW-309)', () => {
    const detail: DashboardProductDetail = {
      ...product([], [{ id: 'i1', variantId: 'v1', url: '/other-colour.png', altText: null }]),
      productImageRoles: [{ image: { id: 'm1', url: '/main.png', altText: null } }],
    };

    expect(imagesForColor(detail, undefined).map((image) => image.url)).toEqual(['/main.png']);
  });

  it('returns nothing when the product has no usable image', () => {
    const detail = product([variant('v9', ['RED', 'Red'], ['S', 'S'])]);
    const [red] = groupVariantsByColor(detail);

    expect(imagesForColor(detail, red)).toEqual([]);
  });
});

describe('colour swatches (TTW-268)', () => {
  function withMetadata(metadata: unknown) {
    const base = variant('v1', ['NAVY', 'Navy'], ['S', 'S']);
    return {
      ...base,
      optionValues: base.optionValues.map((entry) =>
        entry.option.code === 'color'
          ? { ...entry, optionValue: { ...entry.optionValue, metadata } }
          : entry
      ),
    };
  }

  it.each(['#abc', '#1e39d2', '#1e39d2ff'])(
    'reads the hex %s of the colour option value',
    (hex) => {
      const [group] = groupVariantsByColor(product([withMetadata({ hex })]));

      expect(group).toMatchObject({ isColor: true, hex });
    }
  );

  it.each([
    ['no metadata', undefined],
    ['null metadata', null],
    ['no hex', {}],
    ['a hex that is not a string', { hex: 12 }],
    ['a value that is not a hex colour', { hex: 'url(https://example.com/x.png)' }],
  ])('has no hex with %s', (_label, metadata) => {
    const [group] = groupVariantsByColor(product([withMetadata(metadata)]));

    expect(group).toMatchObject({ isColor: true, hex: null });
  });

  it('marks the default group as not being a colour', () => {
    const [group] = groupVariantsByColor(product([variant('v1', null, ['S', 'S'])]));

    expect(group).toMatchObject({ isColor: false, hex: null });
  });
});

describe('headlinePrice (TTW-268)', () => {
  const black: [string, string] = ['BLACK', 'Black'];
  const priced = (id: string, extra: Partial<DashboardProductDetail['variants'][number]>) =>
    variant(id, black, [id, id], extra);

  function priceOf(detail: DashboardProductDetail) {
    return headlinePrice(detail, groupVariantsByColor(detail)[0]);
  }

  it('gives the single price of the sizes of a colour', () => {
    expect(priceOf(product([priced('S', {}), priced('M', {})]))).toEqual({
      amount: 5000,
      compareAt: null,
      currency: 'NGN',
      from: false,
    });
  });

  it('gives the lowest price, as "from", with the compare-at price of that size', () => {
    const detail = product([
      priced('S', { resolvedPrice: 7000, resolvedCompareAt: 9000 }),
      priced('M', { resolvedPrice: 6000, resolvedCompareAt: 8000 }),
    ]);

    expect(priceOf(detail)).toMatchObject({ amount: 6000, compareAt: 8000, from: true });
  });

  it('strikes a former price only when every size at the lowest price has one', () => {
    const discounted = priced('S', { resolvedCompareAt: 8000 });
    const full = priced('M', {});
    expect(priceOf(product([discounted, full]))?.compareAt).toBeNull();
    expect(priceOf(product([full, discounted]))?.compareAt).toBeNull();

    const smaller = priced('M', { resolvedCompareAt: 7000 });
    expect(priceOf(product([discounted, smaller]))?.compareAt).toBe(7000);
    expect(priceOf(product([smaller, discounted]))?.compareAt).toBe(7000);
  });

  it('ignores a compare-at price that is not higher than the price', () => {
    expect(priceOf(product([priced('S', { resolvedCompareAt: 5000 })]))?.compareAt).toBeNull();
    expect(priceOf(product([priced('S', { resolvedCompareAt: 4000 })]))?.compareAt).toBeNull();
  });

  it('compares decimal strings from the API as numbers', () => {
    const detail = product([
      priced('S', {
        resolvedPrice: '10000.00' as unknown as number,
        resolvedCompareAt: '12000.00' as unknown as number,
      }),
      priced('M', { resolvedPrice: '9000.00' as unknown as number }),
    ]);

    expect(priceOf(detail)).toMatchObject({ amount: 9000, from: true });
  });

  it('prices from the sizes that can be bought, else from all of them', () => {
    const soldOutCheaper = product([
      priced('S', { resolvedPrice: 3000, inStock: false, availableQuantity: 0 }),
      priced('M', { resolvedPrice: 6000 }),
    ]);
    expect(priceOf(soldOutCheaper)).toMatchObject({ amount: 6000, from: false });

    const allSoldOut = product([
      priced('S', { resolvedPrice: 3000, isAvailable: false }),
      priced('M', { resolvedPrice: 6000, isAvailable: false }),
    ]);
    expect(priceOf(allSoldOut)).toMatchObject({ amount: 3000, from: true });
  });

  it('uses the product base price and compare-at when there is no variant', () => {
    const detail = { ...product([]), resolvedBaseCompareAt: 5500 };

    expect(headlinePrice(detail, undefined)).toEqual({
      amount: 4500,
      compareAt: 5500,
      currency: 'NGN',
      from: false,
    });
  });

  it('gives nothing, never zero, when no price exists', () => {
    const detail = {
      ...product([priced('S', { resolvedPrice: null })]),
      resolvedBasePrice: null,
    };

    expect(priceOf(detail)).toBeNull();
    expect(headlinePrice({ ...detail, variants: [] }, undefined)).toBeNull();
  });
});

describe('bulkTierRange (TTW-277)', () => {
  const tier = { pricePerUnit: 4000, currency: 'NGN' };

  it('writes a closed range, an open range and a single quantity', () => {
    expect(bulkTierRange({ ...tier, minQuantity: 10, maxQuantity: 24 })).toBe('10–24');
    expect(bulkTierRange({ ...tier, minQuantity: 25, maxQuantity: null })).toBe('25 or more');
    expect(bulkTierRange({ ...tier, minQuantity: 5, maxQuantity: 5 })).toBe('5');
  });
});

describe('bulkTierTables (TTW-277)', () => {
  const productTiers = [
    { minQuantity: 10, maxQuantity: 24, pricePerUnit: 4000, currency: 'NGN' },
    { minQuantity: 25, maxQuantity: null, pricePerUnit: 3500, currency: 'NGN' },
  ];
  const ownTiers = [{ minQuantity: 5, maxQuantity: null, pricePerUnit: 4200, currency: 'NGN' }];
  const BLACK: [string, string] = ['BLACK', 'Black'];
  const WHITE: [string, string] = ['WHITE', 'White'];

  const tables = (detail: DashboardProductDetail, colour = 0) =>
    bulkTierTables(detail, groupVariantsByColor(detail)[colour]);
  const withProductTiers = (variants: DashboardProductDetail['variants']) => ({
    ...product(variants),
    bulkPricingTiers: productTiers,
  });

  it('gives one table without size names when every size has the product tiers', () => {
    const detail = withProductTiers([
      variant('v1', BLACK, ['S', 'S'], { bulkPricingTiers: [] }),
      variant('v2', BLACK, ['M', 'M'], { bulkPricingTiers: [] }),
    ]);

    expect(tables(detail)).toEqual([{ sizes: [], tiers: productTiers }]);
  });

  it('replaces the product tiers with the tiers of a variant, and names the sizes', () => {
    const detail = withProductTiers([
      variant('v1', BLACK, ['S', 'S']),
      variant('v2', BLACK, ['M', 'M']),
      variant('v3', BLACK, ['XL', 'XL'], { bulkPricingTiers: ownTiers }),
    ]);

    expect(tables(detail)).toEqual([
      { sizes: ['S', 'M'], tiers: productTiers },
      { sizes: ['XL'], tiers: ownTiers },
    ]);
  });

  it('shares one table between variants whose own tiers are the same', () => {
    const detail = withProductTiers([
      variant('v1', BLACK, ['S', 'S'], { bulkPricingTiers: ownTiers }),
      variant('v2', BLACK, ['M', 'M'], { bulkPricingTiers: [{ ...ownTiers[0] }] }),
    ]);

    expect(tables(detail)).toEqual([{ sizes: [], tiers: ownTiers }]);
  });

  it('looks only at the sizes of the chosen colour', () => {
    const detail = withProductTiers([
      variant('v1', BLACK, ['S', 'S']),
      variant('v2', WHITE, ['S', 'S'], { bulkPricingTiers: ownTiers }),
    ]);

    expect(tables(detail, 0)).toEqual([{ sizes: [], tiers: productTiers }]);
    expect(tables(detail, 1)).toEqual([{ sizes: [], tiers: ownTiers }]);
  });

  it('names the sizes of the only table when other sizes have no bulk price', () => {
    const detail = product([
      variant('v1', BLACK, ['S', 'S']),
      variant('v2', BLACK, ['M', 'M'], { bulkPricingTiers: ownTiers }),
    ]);

    expect(tables(detail)).toEqual([{ sizes: ['M'], tiers: ownTiers }]);
  });

  it('ignores sizes that cannot be bought while another one can', () => {
    const detail = withProductTiers([
      variant('v1', BLACK, ['S', 'S']),
      variant('v2', BLACK, ['M', 'M'], { isAvailable: false, bulkPricingTiers: ownTiers }),
    ]);

    expect(tables(detail)).toEqual([{ sizes: [], tiers: productTiers }]);
  });

  it('looks at every size when none can be bought', () => {
    const detail = withProductTiers([
      variant('v1', BLACK, ['S', 'S'], { inStock: false, availableQuantity: 0 }),
      variant('v2', BLACK, ['M', 'M'], { isAvailable: false, bulkPricingTiers: ownTiers }),
    ]);

    expect(tables(detail).map((table) => table.sizes)).toEqual([['S'], ['M']]);
  });

  it('names sizes by their variant when two variants share a size label', () => {
    const detail = withProductTiers([
      variant('v1', BLACK, ['M', 'M'], { name: 'Black M Slim' }),
      variant('v2', BLACK, ['M', 'M'], { name: 'Black M Loose', bulkPricingTiers: ownTiers }),
      variant('v3', BLACK, ['L', 'L']),
    ]);

    expect(tables(detail).map((table) => table.sizes)).toEqual([
      ['Black M Slim', 'L'],
      ['Black M Loose'],
    ]);
  });

  it('gives the product tiers of a product without variants', () => {
    expect(bulkTierTables(withProductTiers([]), undefined)).toEqual([
      { sizes: [], tiers: productTiers },
    ]);
  });

  it('gives nothing without tiers, including an answer without the fields', () => {
    expect(tables(product([variant('v1', BLACK, ['S', 'S'])]))).toEqual([]);
    expect(
      tables({ ...product([variant('v1', BLACK, ['S', 'S'])]), bulkPricingTiers: [] })
    ).toEqual([]);
    expect(bulkTierTables(product([]), undefined)).toEqual([]);
  });
});

describe('options other than colour and size (TTW-297)', () => {
  const BLACK: [string, string] = ['BLACK', 'Black'];
  const ownTiers = [{ minQuantity: 5, maxQuantity: null, pricePerUnit: 4200, currency: 'NGN' }];

  /** A variant with one more option, put first or last among the options the API lists. */
  function withOption(
    base: DashboardProductDetail['variants'][number],
    option: { code: string; name: string },
    value: [string, string],
    position: 'first' | 'last' = 'last'
  ): DashboardProductDetail['variants'][number] {
    const extra = {
      option,
      optionValue: { valueCode: value[0], displayName: value[1] },
    };
    return {
      ...base,
      name: `${base.name} / ${value[1]}`,
      optionValues:
        position === 'first' ? [extra, ...base.optionValues] : [...base.optionValues, extra],
    };
  }
  const fit = { code: 'fit', name: 'Fit' };
  const material = { code: 'material', name: 'Material' };

  it('tells apart two sizes of a colour that differ only by another option', () => {
    const [group] = groupVariantsByColor(
      product([
        withOption(variant('v1', BLACK, ['M', 'M']), fit, ['SLIM', 'Slim']),
        withOption(variant('v2', BLACK, ['M', 'M']), fit, ['REGULAR', 'Regular']),
        withOption(variant('v3', BLACK, ['L', 'L']), fit, ['SLIM', 'Slim']),
      ])
    );

    expect(group.choices.map((choice) => [choice.variantId, choice.sizeLabel])).toEqual([
      ['v1', 'M · Slim'],
      ['v2', 'M · Regular'],
      ['v3', 'L · Slim'],
    ]);
  });

  it('puts the size first, whatever the order in which the options are listed', () => {
    const [group] = groupVariantsByColor(
      product([withOption(variant('v1', BLACK, ['M', 'M']), fit, ['SLIM', 'Slim'], 'first')])
    );

    expect(group.choices[0].sizeLabel).toBe('M · Slim');
  });

  it('lists every other option, in the order the API gives them, up to five options', () => {
    const base = variant('v1', BLACK, ['M', 'M']);
    const rich = withOption(
      withOption(withOption(base, fit, ['SLIM', 'Slim']), material, ['COTTON', 'Cotton']),
      { code: 'sleeve', name: 'Sleeve' },
      ['LONG', 'Long']
    );
    const [group] = groupVariantsByColor(product([rich]));

    expect(group.choices[0].sizeLabel).toBe('M · Slim · Cotton · Long');
    expect(group.choices[0].optionSummary).toBe(
      'Colour: Black • Size: M • Fit: Slim • Material: Cotton • Sleeve: Long'
    );
  });

  it('names a row by the other options when the product has no size option', () => {
    const [group] = groupVariantsByColor(
      product([
        withOption(variant('v1', BLACK, null), fit, ['SLIM', 'Slim']),
        withOption(variant('v2', BLACK, null), fit, ['REGULAR', 'Regular']),
      ])
    );

    expect(group.choices.map((choice) => choice.sizeLabel)).toEqual(['Slim', 'Regular']);
  });

  it('leaves out an option value that has no display name instead of leaving a dangling dot', () => {
    const [group] = groupVariantsByColor(
      product([withOption(variant('v1', BLACK, ['M', 'M']), fit, ['SLIM', ''])])
    );

    expect(group.choices[0].sizeLabel).toBe('M');
  });

  it('keeps the variant name for a variant with neither a size nor another option', () => {
    const [group] = groupVariantsByColor(product([variant('v1', BLACK, null)]));

    expect(group.choices[0].sizeLabel).toBe('Black');
  });

  it('keeps the same quantity, price and cart summary as before for size and colour', () => {
    const [group] = groupVariantsByColor(product([variant('v1', BLACK, ['M', 'M'])]));

    expect(group.choices[0]).toMatchObject({
      sizeLabel: 'M',
      optionSummary: 'Colour: Black • Size: M',
      unitPrice: 5000,
    });
  });

  it('names the sizes of a bulk-price table with the same labels as the rows', () => {
    const detail = product([
      withOption(variant('v1', BLACK, ['M', 'M']), fit, ['SLIM', 'Slim']),
      {
        ...withOption(variant('v2', BLACK, ['M', 'M']), fit, ['REGULAR', 'Regular']),
        bulkPricingTiers: ownTiers,
      },
    ]);

    expect(
      bulkTierTables(detail, groupVariantsByColor(detail)[0]).map((table) => table.sizes)
    ).toEqual([['M · Regular']]);
  });
});
