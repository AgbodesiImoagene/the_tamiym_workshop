import { summarizeProductCard } from '../../src/products/product-card-summary';
import { CATEGORIES, PRODUCTS, variantsOf } from './catalogue';

const unique = (values: string[]) => new Set(values).size === values.length;

describe('development catalogue (TTW-276)', () => {
  it('has the six categories of the design', () => {
    expect(CATEGORIES.map((category) => category.name)).toEqual([
      'T-Shirts',
      'Long Sleeve T-Shirts',
      'Polos',
      'Hoodies',
      'Sweatshirts',
      'Caps',
    ]);
  });

  it('has 3 to 6 products in each category', () => {
    for (const category of CATEGORIES) {
      const count = PRODUCTS.filter(
        (product) => product.categorySlug === category.slug,
      ).length;
      expect(count).toBeGreaterThanOrEqual(3);
      expect(count).toBeLessThanOrEqual(6);
    }
    const slugs = CATEGORIES.map((category) => category.slug);
    expect(PRODUCTS.every((p) => slugs.includes(p.categorySlug))).toBe(true);
  });

  it('never repeats an identifier, a slug, a name or a SKU', () => {
    const variants = PRODUCTS.flatMap(variantsOf);
    expect(unique(CATEGORIES.map((c) => c.id))).toBe(true);
    expect(unique(CATEGORIES.map((c) => c.slug))).toBe(true);
    expect(unique(PRODUCTS.map((p) => p.id))).toBe(true);
    expect(unique(PRODUCTS.map((p) => p.slug))).toBe(true);
    expect(unique(PRODUCTS.map((p) => p.name))).toBe(true);
    expect(unique(variants.map((v) => v.id))).toBe(true);
    expect(unique(variants.map((v) => v.sku))).toBe(true);
  });

  it('marks every identifier as seeded', () => {
    const ids = [
      ...CATEGORIES.map((c) => c.id),
      ...PRODUCTS.map((p) => p.id),
      ...PRODUCTS.flatMap(variantsOf).map((v) => v.id),
    ];
    expect(ids.every((id) => id.startsWith('seed-dev-'))).toBe(true);
  });

  it('offers about eight colours, each with a six-digit hex', () => {
    const colors = new Map(
      PRODUCTS.flatMap((p) => p.colors).map((c) => [c.code, c]),
    );
    expect(colors.size).toBe(8);
    for (const product of PRODUCTS) {
      expect(product.colors.length).toBeGreaterThanOrEqual(5);
      expect(unique(product.colors.map((c) => c.code))).toBe(true);
      for (const color of product.colors) {
        expect(color.hex).toMatch(/^#[0-9a-f]{6}$/);
      }
    }
  });

  it('sells S to 5XL, except caps which have one size', () => {
    for (const product of PRODUCTS) {
      expect(product.sizes.map((s) => s.name)).toEqual(
        product.categorySlug === 'caps'
          ? ['One Size']
          : ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL'],
      );
    }
  });

  it('makes one variant for each colour and size', () => {
    for (const product of PRODUCTS) {
      const variants = variantsOf(product);
      expect(variants).toHaveLength(
        product.colors.length * product.sizes.length,
      );
      expect(
        unique(variants.map((v) => `${v.color.code}/${v.size.code}`)),
      ).toBe(true);
    }
  });

  it('has tiers that follow one another and get cheaper, the best from 30 items', () => {
    for (const product of PRODUCTS) {
      const [first, second, ...rest] = product.tiers;
      expect(rest).toEqual([]);
      expect(first.minQuantity).toBeGreaterThan(1);
      expect(first.maxQuantity).toBe(second.minQuantity - 1);
      expect(second.minQuantity).toBe(30);
      expect(second.maxQuantity).toBeNull();
      expect(first.pricePerUnit).toBeLessThan(product.basePrice);
      expect(second.pricePerUnit).toBeLessThan(first.pricePerUnit);
      expect(second.pricePerUnit).toBeGreaterThan(0);
    }
  });

  it('gives the product card every colour, the size range and the 30-item price', () => {
    for (const product of PRODUCTS) {
      const summary = summarizeProductCard({
        variants: variantsOf(product).map((variant) => ({
          optionValues: [
            {
              option: { code: 'color' },
              optionValue: {
                valueCode: variant.color.code,
                displayName: variant.color.name,
                sortOrder: product.colors.indexOf(variant.color),
                metadata: { hex: variant.color.hex },
              },
            },
            {
              option: { code: 'size' },
              optionValue: {
                valueCode: variant.size.code,
                displayName: variant.size.name,
                sortOrder: product.sizes.indexOf(variant.size),
                metadata: null,
              },
            },
          ],
        })),
        bulkPricingTiers: product.tiers,
      });

      expect(summary.colors).toEqual(
        product.colors.map(({ code, name, hex }) => ({ code, name, hex })),
      );
      expect(summary.sizeRange).toBe(
        product.categorySlug === 'caps' ? 'One Size' : 'S-5XL',
      );
      expect(summary.bulkTier).toEqual({
        minQuantity: 30,
        pricePerUnit: product.tiers[1].pricePerUnit,
      });
    }
  });
});
