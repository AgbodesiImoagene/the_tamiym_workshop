/**
 * TTW-276: the development catalogue as plain data. Identifiers are fixed, so a second run
 * of the seed updates the same rows. Prices are in naira, the only currency of the schema.
 */
import type { Garment } from './garment-picture';

export interface SeedColor {
  code: string;
  name: string;
  hex: string;
}

export interface SeedSize {
  code: string;
  name: string;
}

export interface SeedTier {
  minQuantity: number;
  maxQuantity: number | null;
  pricePerUnit: number;
}

export interface SeedCategory {
  id: string;
  slug: string;
  name: string;
  description: string;
}

export interface SeedProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  categorySlug: string;
  garment: Garment;
  /** The first colour is the one of the product picture. */
  colors: SeedColor[];
  sizes: SeedSize[];
  basePrice: number;
  tiers: SeedTier[];
  weightGrams: number;
  createdAt: Date;
}

export interface SeedVariant {
  id: string;
  sku: string;
  name: string;
  color: SeedColor;
  size: SeedSize;
}

const COLORS = {
  WHITE: { code: 'WHITE', name: 'White', hex: '#ffffff' },
  BLACK: { code: 'BLACK', name: 'Black', hex: '#161616' },
  GRAY: { code: 'GRAY', name: 'Gray', hex: '#9aa0a6' },
  NAVY: { code: 'NAVY', name: 'Navy', hex: '#1f2a5a' },
  BLUE: { code: 'BLUE', name: 'Blue', hex: '#0b8fbf' },
  RED: { code: 'RED', name: 'Red', hex: '#c8102e' },
  GREEN: { code: 'GREEN', name: 'Green', hex: '#1e6b45' },
  ORANGE: { code: 'ORANGE', name: 'Orange', hex: '#f26a1b' },
} satisfies Record<string, SeedColor>;

type ColorCode = keyof typeof COLORS;

const APPAREL_SIZES: SeedSize[] = [
  'S',
  'M',
  'L',
  'XL',
  '2XL',
  '3XL',
  '4XL',
  '5XL',
].map((size) => ({ code: size, name: size }));

const CAP_SIZES: SeedSize[] = [{ code: 'ONE', name: 'One Size' }];

interface ProductLine {
  name: string;
  description: string;
  basePrice: number;
  weightGrams: number;
  colors: ColorCode[];
}

interface CategoryLine {
  slug: string;
  name: string;
  description: string;
  garment: Garment;
  products: ProductLine[];
}

const ALL: ColorCode[] = [
  'WHITE',
  'BLACK',
  'GRAY',
  'NAVY',
  'BLUE',
  'RED',
  'GREEN',
  'ORANGE',
];

/** All eight colours, starting with the one the picture shows. */
const startingWith = (first: ColorCode): ColorCode[] => [
  first,
  ...ALL.filter((code) => code !== first),
];

const LINES: CategoryLine[] = [
  {
    slug: 't-shirts',
    name: 'T-Shirts',
    description: 'Everyday short sleeve tees for teams and events.',
    garment: 'tee',
    products: [
      {
        name: 'Classic Cotton Tee',
        description: 'Midweight ringspun cotton with a ribbed crew neck.',
        basePrice: 6500,
        weightGrams: 180,
        colors: startingWith('BLUE'),
      },
      {
        name: 'Heavyweight Street Tee',
        description: 'Thick boxy cotton that keeps its shape wash after wash.',
        basePrice: 8800,
        weightGrams: 260,
        colors: startingWith('BLACK'),
      },
      {
        name: 'Soft Blend Tee',
        description:
          'A light cotton and polyester blend with a soft hand feel.',
        basePrice: 7200,
        weightGrams: 160,
        colors: startingWith('RED'),
      },
      {
        name: 'Performance Dry Tee',
        description: 'Quick-drying fabric for sports days and fun runs.',
        basePrice: 7900,
        weightGrams: 150,
        colors: ['GREEN', 'WHITE', 'BLACK', 'NAVY', 'BLUE', 'ORANGE'],
      },
    ],
  },
  {
    slug: 'long-sleeve-t-shirts',
    name: 'Long Sleeve T-Shirts',
    description: 'Long sleeve tees for cooler days.',
    garment: 'long-sleeve',
    products: [
      {
        name: 'Essential Long Sleeve Tee',
        description: 'Cotton long sleeve tee with ribbed cuffs.',
        basePrice: 8500,
        weightGrams: 230,
        colors: startingWith('NAVY'),
      },
      {
        name: 'Heavy Cotton Long Sleeve',
        description: 'Durable heavy cotton for workwear and merchandise.',
        basePrice: 9900,
        weightGrams: 290,
        colors: startingWith('GRAY'),
      },
      {
        name: 'Active Long Sleeve Tee',
        description: 'Breathable long sleeve tee for outdoor training.',
        basePrice: 9400,
        weightGrams: 200,
        colors: ['ORANGE', 'WHITE', 'BLACK', 'NAVY', 'BLUE', 'GREEN'],
      },
      {
        name: 'Relaxed Fit Long Sleeve',
        description: 'Loose fit with dropped shoulders in brushed cotton.',
        basePrice: 10500,
        weightGrams: 260,
        colors: startingWith('GREEN'),
      },
    ],
  },
  {
    slug: 'polos',
    name: 'Polos',
    description: 'Collared shirts for staff and uniforms.',
    garment: 'polo',
    products: [
      {
        name: 'Classic Pique Polo',
        description: 'Cotton pique with a knitted collar and two buttons.',
        basePrice: 11500,
        weightGrams: 240,
        colors: startingWith('WHITE'),
      },
      {
        name: 'Corporate Stretch Polo',
        description: 'A smart stretch polo that stays neat all day.',
        basePrice: 13800,
        weightGrams: 230,
        colors: ['NAVY', 'WHITE', 'BLACK', 'GRAY', 'BLUE'],
      },
      {
        name: 'Sport Mesh Polo',
        description: 'Open mesh knit that keeps air moving.',
        basePrice: 10800,
        weightGrams: 190,
        colors: startingWith('RED'),
      },
      {
        name: 'Premium Cotton Polo',
        description: 'Long-staple cotton with a smooth finish.',
        basePrice: 14500,
        weightGrams: 250,
        colors: startingWith('GREEN'),
      },
    ],
  },
  {
    slug: 'hoodies',
    name: 'Hoodies',
    description: 'Hooded sweatshirts with a front pocket.',
    garment: 'hoodie',
    products: [
      {
        name: 'Campus Pullover Hoodie',
        description: 'Fleece-lined pullover with a kangaroo pocket.',
        basePrice: 18500,
        weightGrams: 520,
        colors: startingWith('NAVY'),
      },
      {
        name: 'Heavy Fleece Hoodie',
        description: 'Extra thick fleece with a double-layer hood.',
        basePrice: 22500,
        weightGrams: 640,
        colors: startingWith('BLACK'),
      },
      {
        name: 'Lightweight Hoodie',
        description: 'A thin hoodie for layering in mild weather.',
        basePrice: 15800,
        weightGrams: 380,
        colors: startingWith('GRAY'),
      },
      {
        name: 'Premium Oversized Hoodie',
        description: 'Roomy cut in heavy brushed cotton.',
        basePrice: 24800,
        weightGrams: 680,
        colors: ['ORANGE', 'WHITE', 'BLACK', 'GRAY', 'BLUE', 'GREEN'],
      },
    ],
  },
  {
    slug: 'sweatshirts',
    name: 'Sweatshirts',
    description: 'Crew neck sweatshirts without a hood.',
    garment: 'sweatshirt',
    products: [
      {
        name: 'Crewneck Sweatshirt',
        description: 'The classic fleece crewneck with ribbed trims.',
        basePrice: 14800,
        weightGrams: 450,
        colors: startingWith('RED'),
      },
      {
        name: 'Vintage Wash Sweatshirt',
        description: 'Garment-washed cotton with a worn-in feel.',
        basePrice: 17500,
        weightGrams: 470,
        colors: startingWith('BLUE'),
      },
      {
        name: 'Heavyweight Sweatshirt',
        description: 'Dense fleece made to last through many events.',
        basePrice: 19800,
        weightGrams: 580,
        colors: startingWith('GREEN'),
      },
      {
        name: 'Everyday Fleece Sweatshirt',
        description: 'A soft, affordable sweatshirt for large orders.',
        basePrice: 12900,
        weightGrams: 400,
        colors: startingWith('GRAY'),
      },
    ],
  },
  {
    slug: 'caps',
    name: 'Caps',
    description: 'Adjustable caps ready for embroidery or print.',
    garment: 'cap',
    products: [
      {
        name: 'Six Panel Cotton Cap',
        description: 'Structured cotton twill cap with a curved brim.',
        basePrice: 5500,
        weightGrams: 90,
        colors: startingWith('BLACK'),
      },
      {
        name: 'Classic Dad Cap',
        description: 'Soft unstructured cap with a metal buckle.',
        basePrice: 5000,
        weightGrams: 80,
        colors: startingWith('BLUE'),
      },
      {
        name: 'Snapback Cap',
        description: 'Flat brim cap with a snap closure.',
        basePrice: 6800,
        weightGrams: 110,
        colors: ['NAVY', 'WHITE', 'BLACK', 'GRAY', 'RED'],
      },
      {
        name: 'Mesh Trucker Cap',
        description: 'Foam front panel with a breathable mesh back.',
        basePrice: 4800,
        weightGrams: 85,
        colors: startingWith('ORANGE'),
      },
    ],
  },
];

const slugOf = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const roundTo50 = (amount: number) => Math.round(amount / 50) * 50;

/** 8% off from 10 items, 15% off from 30 items: the price the product card shows. */
function tiersFor(basePrice: number): SeedTier[] {
  return [
    {
      minQuantity: 10,
      maxQuantity: 29,
      pricePerUnit: roundTo50(basePrice * 0.92),
    },
    {
      minQuantity: 30,
      maxQuantity: null,
      pricePerUnit: roundTo50(basePrice * 0.85),
    },
  ];
}

export const CATEGORIES: SeedCategory[] = LINES.map(
  ({ slug, name, description }) => ({
    id: `seed-dev-category-${slug}`,
    slug,
    name,
    description,
  }),
);

/** The list sorts newest first: these dates mix the categories on the first page. */
const NEWEST = Date.UTC(2026, 0, 31);

export const PRODUCTS: SeedProduct[] = LINES.flatMap((category, column) =>
  category.products.map((line, row) => {
    const slug = slugOf(line.name);
    return {
      id: `seed-dev-product-${slug}`,
      slug,
      name: line.name,
      description: line.description,
      categorySlug: category.slug,
      garment: category.garment,
      colors: line.colors.map((code) => COLORS[code]),
      sizes: category.garment === 'cap' ? CAP_SIZES : APPAREL_SIZES,
      basePrice: line.basePrice,
      tiers: tiersFor(line.basePrice),
      weightGrams: line.weightGrams,
      createdAt: new Date(NEWEST - (row * LINES.length + column) * 60_000),
    };
  }),
);

export function variantsOf(product: SeedProduct): SeedVariant[] {
  return product.colors.flatMap((color) =>
    product.sizes.map((size) => ({
      id: `seed-dev-variant-${product.slug}-${color.code}-${size.code}`,
      sku: `DEV-${product.slug}-${color.code}-${size.code}`.toUpperCase(),
      // Colour then size: the order the API uses when it renames variants.
      name: `${color.name} / ${size.name}`,
      color,
      size,
    })),
  );
}
