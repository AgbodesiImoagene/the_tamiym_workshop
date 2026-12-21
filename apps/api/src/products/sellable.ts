import { BadRequestException } from '@nestjs/common';
import { DEFAULT_CURRENCY } from '../constants';
import { Prisma } from '../generated/prisma/client';
import { ProductStatus } from '../generated/prisma/enums';

/**
 * TTW-362: a product on sale needs a price for every available variant: the
 * variant's own price, else the product's, above zero (the checkout's rule).
 */
type Tx = Prisma.TransactionClient;

/** The key of "no available variant and no product price". */
const NO_PRODUCT_PRICE = 'product';

/**
 * Lock the product row until the transaction ends, so two writes cannot each
 * leave a price to the other. Take it after the advisory locks of the audit
 * journal, the order product deletion already uses.
 * NO KEY UPDATE: conflicts with the orders' FOR SHARE, not with new child rows.
 */
async function lockProduct(tx: Tx, productId: string): Promise<void> {
  await tx.$queryRaw`
    SELECT id FROM products WHERE id = ${productId} FOR NO KEY UPDATE`;
}

/** The product's status and what cannot be priced, as id → name. */
async function readPricing(tx: Tx, productId: string) {
  const currency = DEFAULT_CURRENCY;
  const product = await tx.product.findUnique({
    where: { id: productId },
    select: {
      status: true,
      prices: { where: { currency }, select: { amount: true } },
      variants: {
        where: { isAvailable: true },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          prices: { where: { currency }, select: { amount: true } },
        },
      },
    },
  });
  const base = Number(product?.prices?.[0]?.amount ?? 0);
  const variants = product?.variants ?? [];
  const unpriced = new Map<string, string>(
    variants
      .filter((v) => Number(v.prices?.[0]?.amount ?? base) <= 0)
      .map((v) => [v.id, v.name]),
  );
  if (variants.length === 0 && base <= 0) {
    unpriced.set(NO_PRODUCT_PRICE, 'the product');
  }
  return { status: product?.status, unpriced };
}

export function productNotPriced(message: string): BadRequestException {
  return new BadRequestException({ code: 'PRODUCT_NOT_PRICED', message });
}

/** Refuse to put on sale a product that has something without a price. */
export async function assertCanBeActivated(
  tx: Tx,
  productId: string,
): Promise<void> {
  await lockProduct(tx, productId);
  const { status, unpriced } = await readPricing(tx, productId);
  if (status === ProductStatus.ACTIVE || unpriced.size === 0) return;
  throw productNotPriced(
    `Set a price before making this product Active. No price for: ${[...unpriced.values()].join(', ')}.`,
  );
}

/**
 * Run a write that may remove a price or enable a variant. On an ACTIVE product
 * it is rolled back if it leaves something new without a price; what had none
 * before does not block it.
 */
export async function keepingSellable<T>(
  tx: Tx,
  productId: string,
  write: () => Promise<T>,
): Promise<T> {
  await lockProduct(tx, productId);
  const before = await readPricing(tx, productId);
  const result = await write();
  if (before.status !== ProductStatus.ACTIVE) return result;
  const after = await readPricing(tx, productId);
  const added = [...after.unpriced].filter(([id]) => !before.unpriced.has(id));
  if (added.length > 0) {
    throw productNotPriced(
      `This product is on sale. No price would be left for: ${added.map(([, name]) => name).join(', ')}. Add a price first, or set the product to Draft.`,
    );
  }
  return result;
}
