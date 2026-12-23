'use client';

import { formatCurrency } from '@/components/customer-dashboard-shell';
import { ProductImagePlaceholder } from '@/components/product-image-placeholder';
import type { DashboardProduct } from '@/lib/products';
import Image from 'next/image';
import Link from 'next/link';

/** From the real bulk tier when there is one, else the base price, else a quote. Display only. */
function priceLine(product: DashboardProduct) {
  const price = product.prices[0];
  if (!price) return 'Quote on request';
  if (product.bulkTier) {
    const { pricePerUnit, minQuantity } = product.bulkTier;
    return `${formatCurrency(pricePerUnit, price.currency)} each for ${minQuantity} items`;
  }
  return `${formatCurrency(price.amount, price.currency)} each`;
}

function ExpressProductionTag({ id }: { id: string }) {
  return (
    <p
      id={id}
      className="flex w-fit items-center gap-1 rounded-full bg-primary-100 px-2 py-0.5 text-xs font-semibold text-tamiym-blue"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true" className="h-3 w-3 shrink-0" fill="currentColor">
        <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" />
      </svg>
      2-Day Express Production Available
    </p>
  );
}

/** The card of one product, in the product list and in "Related products". */
export function ProductCard({
  product,
  imageSizes,
}: {
  product: DashboardProduct;
  /** `sizes` of the photo: it depends on the grid that holds the card. */
  imageSizes: string;
}) {
  const imageUrl = product.productImageRoles[0]?.image?.url;
  const bestSellerId = `best-seller-${product.id}`;
  const expressId = `express-${product.id}`;
  // The badges are not part of the link's name, so they describe it.
  const badgeIds = [
    product.isBestSeller ? bestSellerId : null,
    product.expressProduction ? expressId : null,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    // The link is the product name, stretched over the card: the whole card
    // is clickable and the rest of its content stays readable.
    <article className="group relative h-full overflow-hidden rounded-3xl border border-border bg-background transition-shadow duration-200 hover:shadow-md focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-ring">
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted">
        {imageUrl ? (
          <Image
            src={imageUrl}
            alt={product.productImageRoles[0]?.image?.altText || product.name}
            fill
            className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            sizes={imageSizes}
          />
        ) : (
          <ProductImagePlaceholder />
        )}
        {product.isBestSeller ? (
          // The left padding keeps the text clear of the rounded corner.
          <span
            id={bestSellerId}
            className="absolute left-0 top-0 rounded-br-xl bg-tamiym-blue py-1.5 pl-5 pr-3 text-xs font-semibold text-primary-foreground"
          >
            Best Seller
          </span>
        ) : null}
      </div>

      <div className="space-y-2 px-4 pb-4 pt-3">
        {product.colors && product.colors.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {product.colors.map((color) => (
              <span
                key={`${product.id}-${color.code}`}
                data-testid="product-colour"
                role="img"
                aria-label={color.name}
                title={color.name}
                // Above the stretched link, so the colour name shows on hover.
                className="relative z-10 h-3.5 w-3.5 rounded-sm border border-foreground/10 bg-muted"
                style={color.hex ? { backgroundColor: color.hex } : undefined}
              />
            ))}
          </div>
        ) : null}
        <div className="space-y-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <Link
              href={`/dashboard/products/${product.id}`}
              aria-label={`View product: ${product.name}`}
              aria-describedby={badgeIds || undefined}
              className="text-base font-bold text-foreground outline-none transition hover:underline after:absolute after:inset-0"
            >
              {product.name}
            </Link>
            {product.sizeRange ? (
              <span className="border-l border-foreground/50 pl-1.5 text-sm text-foreground/70">
                {product.sizeRange}
              </span>
            ) : null}
          </div>
          <p className="text-sm text-foreground/80">{priceLine(product)}</p>
          <p className="text-sm text-foreground/70">No Minimum</p>
          {product.expressProduction ? <ExpressProductionTag id={expressId} /> : null}
        </div>
      </div>
    </article>
  );
}
