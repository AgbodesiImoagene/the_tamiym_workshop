'use client';

import { formatCurrency } from '@/components/customer-dashboard-shell';
import { ProductCard } from '@/components/product-card';
import { ProductImagePlaceholder } from '@/components/product-image-placeholder';
import { ProductLikeButton } from '@/components/product-like-button';
import {
  useDesignFacePictures,
  useUploadPrintFiles,
  useWaitForPrintFiles,
} from '@/components/workshop/design-face-pictures';
import { ApiError } from '@/lib/auth';
import { addCartItem } from '@/lib/cart-store';
import { quoteOrder, type OrderQuote } from '@/lib/checkout';
import { designThumbnailSrc } from '@/lib/design-thumbnail';
import { getDesign } from '@/lib/designs';
import { getUserAddresses } from '@/lib/profile';
import {
  bulkTierRange,
  bulkTierTables,
  groupVariantsByColor,
  headlinePrice,
  imagesForColor,
  type BulkTierTable,
} from '@/lib/product-variants';
import { getDashboardProductDetail, getDashboardProducts } from '@/lib/products';
import { Badge, Button } from '@tamiym/ui';
import { useQuery } from '@tanstack/react-query';
import Image from 'next/image';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useRef, useState } from 'react';
import { useCurrentUser } from '@/lib/current-user';

const MAX_UNTRACKED_QUANTITY = 999;
const MAX_RELATED_PRODUCTS = 4;
/** The gallery entry of the stored picture of the ordered design (TTW-289). */
const DESIGN_IMAGE_ID = 'ordered-design';

interface GalleryImage {
  id: string;
  url: string;
  altText: string | null;
  /** Name of the thumbnail button of a design picture; a product photo is numbered. */
  designLabel?: string;
}

function clampQuantity(raw: string, max: number | null) {
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.min(parsed, max ?? MAX_UNTRACKED_QUANTITY);
}

/** Remounts per product so a related-product link starts with a clean selection. */
export default function ProductDetailPage() {
  const params = useParams<{ id: string }>();
  return (
    <Suspense fallback={null}>
      <ProductDetailContent key={params.id} productId={params.id} />
    </Suspense>
  );
}

type QuoteStatus = 'idle' | 'loading' | 'error' | 'no-address';

function ProductDetailContent({ productId }: { productId: string }) {
  // TTW-058: opened from a saved design, the page orders that design.
  const designId = useSearchParams().get('designId');
  const router = useRouter();

  const { user } = useCurrentUser();
  const [selectedColor, setSelectedColor] = useState<string | null>(null);
  // Null: the first picture of the gallery.
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  // The design picture that did not load (see `designImageVersion`).
  const [brokenDesignImage, setBrokenDesignImage] = useState<string | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [cartMessage, setCartMessage] = useState<string | null>(null);
  const [quote, setQuote] = useState<OrderQuote | null>(null);
  const [quoteStatus, setQuoteStatus] = useState<QuoteStatus>('idle');
  // A quote that comes back after the quantities changed must not be shown.
  const quoteRequestId = useRef(0);

  const productQuery = useQuery({
    queryKey: ['dashboard-product', productId],
    queryFn: () => getDashboardProductDetail(productId),
    enabled: !!user && !!productId,
    retry: false,
  });

  const designQuery = useQuery({
    queryKey: ['dashboard-design', designId],
    queryFn: () => getDesign(designId as string),
    enabled: !!user && !!designId,
    retry: false,
  });
  const design = designQuery.data;

  const product = productQuery.data;
  const categorySlug = product?.category?.slug;
  // Products of the same category only; one extra leaves room for the current product.
  const listQuery = useQuery({
    queryKey: ['dashboard-related-products', categorySlug],
    queryFn: () => getDashboardProducts({ categorySlug, limit: MAX_RELATED_PRODUCTS + 1 }),
    enabled: !!user && !!categorySlug,
  });
  const groups = useMemo(() => (product ? groupVariantsByColor(product) : []), [product]);
  const activeGroup = groups.find((group) => group.code === selectedColor) ?? groups[0];
  const images = useMemo(
    () => (product ? imagesForColor(product, activeGroup) : []),
    [product, activeGroup]
  );
  const price = product ? headlinePrice(product, activeGroup) : null;
  const bulkTables = product ? bulkTierTables(product, activeGroup) : [];
  const inStock = activeGroup?.choices.some((choice) => choice.purchasable) ?? false;
  // TTW-361: a colour without any price is unavailable, which is not the same as sold out.
  const unpriced = activeGroup?.choices.every((choice) => choice.unitPrice <= 0) ?? false;
  const showColours = groups.length > 1 || !!activeGroup?.isColor;
  const canBuy = groups.some((group) => group.choices.some((choice) => choice.purchasable));

  const chosen = groups.flatMap((group) =>
    group.choices
      .filter((choice) => choice.purchasable && (quantities[choice.variantId] ?? 0) > 0)
      .map((choice) => ({
        group,
        choice,
        // Stock may have dropped since the customer typed (the query refetches on focus).
        quantity: Math.min(
          quantities[choice.variantId],
          choice.maxQuantity ?? MAX_UNTRACKED_QUANTITY
        ),
      }))
  );
  const totalQuantity = chosen.reduce((sum, entry) => sum + entry.quantity, 0);

  // Why the design cannot be ordered here, or null when it can (or when there is none).
  const designError = designId
    ? designQuery.isError
      ? (designQuery.error as ApiError | null)?.statusCode === 404
        ? 'This design could not be found.'
        : 'We could not load this design.'
      : design && product && design.productId !== product.id
        ? `"${design.name}" is not a design of this product.`
        : design?.moderationStatus === 'REJECTED'
          ? `"${design.name}" was rejected and cannot be ordered.`
          : null
    : null;
  const designPending = !!designId && !designError && !design;

  // TTW-289: the pictures of a design that can be ordered lead the gallery.
  const orderable = product && design && !designError ? design : undefined;
  // TTW-292: one picture per side with artwork, drawn from the saved design.
  const { faces, printFiles, busy: drawingFaces, drawing } = useDesignFacePictures(orderable);
  const { pending: sendingFiles } = useUploadPrintFiles(orderable, printFiles);
  // TTW-384: an order placed now would freeze no print file for the sides still in the making.
  const preparingFiles = useWaitForPrintFiles(drawingFaces || sendingFiles);
  const designImage = designThumbnailSrc(design?.thumbnailUrl);
  // The address never changes: a design saved again is another picture, worth another try.
  const designImageVersion = `${designImage} ${design?.updatedAt}`;
  const dropDesignImage = () => setBrokenDesignImage(designImageVersion);
  // Until every side is drawn, and when one cannot be, the stored picture stands for them.
  const designPictures: GalleryImage[] = !orderable
    ? []
    : faces.length > 0
      ? faces.map((face) => ({
          id: `${DESIGN_IMAGE_ID}-${face.key}`,
          url: face.url,
          altText: `Your design: ${orderable.name}, ${face.label}`,
          designLabel: `Show your design: ${face.label}`,
        }))
      : designImage && designImageVersion !== brokenDesignImage
        ? [
            {
              id: DESIGN_IMAGE_ID,
              url: designImage,
              altText: `Your design: ${orderable.name}`,
              designLabel: 'Show your design',
            },
          ]
        : [];
  const gallery: GalleryImage[] = [...designPictures, ...images];
  const mainImage = gallery.find((image) => image.id === selectedImageId) ?? gallery[0];

  const changeQuantities = () => {
    quoteRequestId.current += 1;
    setCartMessage(null);
    setQuote(null);
    setQuoteStatus('idle');
  };

  const getPrice = async () => {
    if (!designId || totalQuantity === 0) return;
    const requestId = ++quoteRequestId.current;
    setQuote(null);
    setQuoteStatus('loading');
    try {
      const addresses = await getUserAddresses();
      if (requestId !== quoteRequestId.current) return;
      const address = addresses.find((entry) => entry.isDefault) ?? addresses[0];
      if (!address) {
        setQuoteStatus('no-address');
        return;
      }
      const result = await quoteOrder({
        shippingAddressId: address.id,
        items: chosen.map(({ choice, quantity }) => ({
          variantId: choice.variantId,
          quantity,
          designId,
        })),
      });
      if (requestId !== quoteRequestId.current) return;
      setQuote(result);
      setQuoteStatus('idle');
    } catch {
      if (requestId === quoteRequestId.current) setQuoteStatus('error');
    }
  };

  const related = (listQuery.data ?? [])
    .filter(
      (entry) =>
        entry.id !== productId &&
        !!product?.category?.id &&
        entry.category?.id === product.category.id
    )
    .slice(0, MAX_RELATED_PRODUCTS);

  const addToCart = () => {
    if (!product || totalQuantity === 0) return;
    for (const { group, choice, quantity } of chosen) {
      // The quote (when asked for) includes the design's view surcharge. Display only: checkout quotes again.
      const quoted = quote?.items.find((line) => line.variantId === choice.variantId);
      addCartItem({
        productId: product.id,
        productName: product.name,
        variantId: choice.variantId,
        variantName: choice.variantName,
        optionSummary: choice.optionSummary,
        quantity,
        unitPrice: quoted?.unitFinalPrice ?? choice.unitPrice,
        currency: choice.currency,
        imageUrl: designImage ?? imagesForColor(product, group)[0]?.url ?? null,
        ...(design ? { designId: design.id, designName: design.name } : {}),
      });
    }
    setQuantities({});
    changeQuantities();
    setCartMessage(
      totalQuantity === 1
        ? '1 item was added to your cart.'
        : `${totalQuantity} items were added to your cart.`
    );
  };

  const proceedToCheckout = () => {
    if (!product || totalQuantity === 0) return;
    // Also empties the selection, which disables the button: a second click adds nothing.
    addToCart();
    router.push('/dashboard/checkout');
  };

  const productError = productQuery.error as ApiError | null;

  return (
    <>
      {drawing}
      <div className="mt-10 space-y-8 lg:mt-0">
        <Link
          href="/dashboard/products"
          className="text-sm font-semibold text-primary hover:underline"
        >
          Back to products
        </Link>

        {!user || productQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading product...</p>
        ) : productQuery.isError && productError?.statusCode === 404 ? (
          <div className="space-y-3">
            <p className="text-sm text-foreground">This product could not be found.</p>
          </div>
        ) : productQuery.isError ? (
          <div className="space-y-3">
            <p className="text-sm text-destructive">We could not load this product.</p>
            <button
              type="button"
              onClick={() => void productQuery.refetch()}
              className="enabled:hover:bg-black/5 transition rounded-full border border-border px-4 py-2 text-sm font-semibold text-foreground"
            >
              Try again
            </button>
          </div>
        ) : product ? (
          <>
            <div className="grid gap-8 lg:grid-cols-2">
              <div className="space-y-3">
                <div className="relative h-[360px] w-full overflow-hidden rounded-[28px] border border-border bg-muted">
                  {mainImage ? (
                    <Image
                      // One element per picture: none inherits the load or error of another.
                      key={mainImage.id}
                      src={mainImage.url}
                      alt={mainImage.altText || product.name}
                      fill
                      // A design picture is private: the browser loads it with the session cookie.
                      unoptimized={!!mainImage.designLabel}
                      onError={mainImage.id === DESIGN_IMAGE_ID ? dropDesignImage : undefined}
                      className="object-contain p-5"
                      sizes="(min-width: 1024px) 45vw, 100vw"
                    />
                  ) : (
                    <ProductImagePlaceholder />
                  )}
                </div>
                {gallery.length > 1 ? (
                  <div className="flex flex-wrap gap-2">
                    {gallery.map((image) => (
                      <button
                        key={image.id}
                        type="button"
                        aria-label={
                          image.designLabel ??
                          `Show image ${images.findIndex(({ id }) => id === image.id) + 1}`
                        }
                        aria-pressed={image.id === mainImage?.id}
                        onClick={() => setSelectedImageId(image.id)}
                        className="relative h-16 w-16 overflow-hidden rounded-md border border-border bg-muted aria-pressed:border-primary"
                      >
                        <Image
                          src={image.url}
                          alt=""
                          fill
                          unoptimized={!!image.designLabel}
                          onError={image.id === DESIGN_IMAGE_ID ? dropDesignImage : undefined}
                          className="object-contain p-1"
                          sizes="64px"
                        />
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="space-y-6">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-4">
                    <p className="text-sm text-muted-foreground">{product.category?.name}</p>
                    {typeof product.likeCount === 'number' ? (
                      <ProductLikeButton
                        productId={product.id}
                        userId={user.id}
                        initialCount={product.likeCount}
                      />
                    ) : null}
                  </div>
                  <h1 className="text-[32px] font-bold tracking-[-0.02em] text-foreground">
                    {product.name}
                  </h1>
                  {activeGroup ? (
                    <Badge data-testid="stock-status" variant={inStock ? 'accent' : 'danger'}>
                      {inStock ? 'In stock' : unpriced ? 'Unavailable' : 'Out of stock'}
                    </Badge>
                  ) : null}
                  {product.description ? (
                    <p className="text-sm text-foreground/80">{product.description}</p>
                  ) : null}
                  <p className="flex flex-wrap items-baseline gap-x-3 pt-1">
                    <span
                      data-testid="product-price"
                      className="text-2xl font-bold text-foreground"
                    >
                      {price
                        ? `${price.from ? 'From ' : ''}${formatCurrency(price.amount, price.currency)}`
                        : 'Quote on request'}
                    </span>
                    {price?.compareAt ? (
                      <s
                        data-testid="product-compare-at"
                        className="text-base text-muted-foreground"
                      >
                        <span className="sr-only">Original price: </span>
                        {formatCurrency(price.compareAt, price.currency)}
                      </s>
                    ) : null}
                  </p>
                </div>

                {bulkTables.length > 0 ? <BulkPrices tables={bulkTables} /> : null}

                {designId ? (
                  <div className="flex items-center gap-3 rounded-2xl border border-border px-4 py-3">
                    {design?.thumbnailUrl && designThumbnailSrc(design.thumbnailUrl) ? (
                      <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md border border-border bg-muted">
                        <Image
                          src={designThumbnailSrc(design.thumbnailUrl) as string}
                          alt={design.name}
                          fill
                          // Private picture: loaded by the browser with the session cookie.
                          unoptimized
                          className="object-contain"
                          sizes="56px"
                        />
                      </div>
                    ) : null}
                    <div className="space-y-0.5">
                      <p className="text-xs text-muted-foreground">Ordering your design</p>
                      <p className="text-sm font-semibold text-foreground">
                        {design && !designError ? design.name : designPending ? 'Loading…' : ''}
                      </p>
                    </div>
                  </div>
                ) : null}

                {designError ? (
                  <div className="space-y-3">
                    <p role="alert" className="text-sm text-destructive">
                      {designError}
                    </p>
                    <Link
                      href="/dashboard/design"
                      className="text-sm font-semibold text-primary hover:underline"
                    >
                      Back to my designs
                    </Link>
                  </div>
                ) : designPending ? null : !canBuy ? (
                  <p className="rounded-2xl border border-dashed border-border px-5 py-4 text-sm text-muted-foreground">
                    This product is not available to order yet.
                  </p>
                ) : (
                  <>
                    {showColours ? (
                      <div className="space-y-2">
                        <p className="text-sm font-semibold text-foreground">
                          Colour
                          {activeGroup?.isColor ? (
                            <span
                              data-testid="selected-colour"
                              className="ml-2 font-normal text-muted-foreground"
                            >
                              {activeGroup.label}
                            </span>
                          ) : null}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {groups.map((group) => (
                            <button
                              key={group.code}
                              type="button"
                              aria-label={group.label}
                              title={group.label}
                              aria-pressed={group.code === activeGroup?.code}
                              onClick={() => {
                                setSelectedColor(group.code);
                                setSelectedImageId(null);
                              }}
                              className={
                                group.hex
                                  ? 'h-8 w-8 rounded-md border border-border aria-pressed:ring-2 aria-pressed:ring-primary aria-pressed:ring-offset-2'
                                  : 'rounded-full border border-border px-4 py-2 text-sm font-medium text-foreground aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground'
                              }
                              style={group.hex ? { backgroundColor: group.hex } : undefined}
                            >
                              {group.hex ? null : group.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    <div className="space-y-2">
                      <p className="text-sm font-semibold text-foreground">Quantity per size</p>
                      <ul className="space-y-2">
                        {activeGroup?.choices.map((choice) => (
                          <li
                            key={choice.variantId}
                            className="flex items-center justify-between gap-4 rounded-2xl border border-border px-4 py-3"
                          >
                            <div className="space-y-0.5">
                              <p className="text-sm font-semibold text-foreground">
                                {choice.purchasable
                                  ? choice.sizeLabel
                                  : `${choice.sizeLabel} · ${choice.unitPrice > 0 ? 'Out of stock' : 'Unavailable'}`}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {choice.unitPrice > 0
                                  ? `${formatCurrency(choice.unitPrice, choice.currency)} each`
                                  : 'No price yet'}
                              </p>
                            </div>
                            <input
                              type="number"
                              inputMode="numeric"
                              min={0}
                              max={choice.maxQuantity ?? MAX_UNTRACKED_QUANTITY}
                              aria-label={`Quantity for ${choice.sizeLabel}`}
                              disabled={!choice.purchasable}
                              value={quantities[choice.variantId] ?? 0}
                              onChange={(event) => {
                                changeQuantities();
                                setQuantities((current) => ({
                                  ...current,
                                  [choice.variantId]: clampQuantity(
                                    event.target.value,
                                    choice.maxQuantity
                                  ),
                                }));
                              }}
                              className="w-20 rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground disabled:opacity-50"
                            />
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-2">
                      <label
                        htmlFor="product-total-quantity"
                        className="block text-sm font-semibold text-foreground"
                      >
                        Total quantity
                      </label>
                      {/* Not an <output>: that has the `status` role of the cart message. */}
                      <input
                        id="product-total-quantity"
                        readOnly
                        value={totalQuantity}
                        className="w-40 rounded-lg border border-border bg-muted px-3 py-2 text-sm text-foreground"
                      />
                    </div>

                    {totalQuantity > 0 ? (
                      <p data-testid="selection-summary" className="text-sm text-foreground">
                        {chosen
                          .map(
                            ({ group, choice, quantity }) =>
                              `${groups.length > 1 ? `${group.label} · ` : ''}${choice.sizeLabel} × ${quantity}`
                          )
                          .join(', ')}
                      </p>
                    ) : null}
                    {totalQuantity === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        Choose a quantity for at least one size.
                      </p>
                    ) : null}
                    {designId ? (
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => void getPrice()}
                          disabled={totalQuantity === 0 || quoteStatus === 'loading'}
                          className="enabled:hover:bg-black/5 transition rounded-full border border-border px-6 py-3 text-sm font-semibold text-foreground disabled:opacity-60"
                        >
                          Get price
                        </button>
                        {quote ? (
                          <div className="space-y-1 text-sm text-foreground">
                            <ul className="space-y-1">
                              {chosen.map(({ choice }) => {
                                const line = quote.items.find(
                                  (entry) => entry.variantId === choice.variantId
                                );
                                return line ? (
                                  <li key={choice.variantId} className="flex justify-between gap-4">
                                    <span>
                                      {choice.sizeLabel} × {line.quantity}
                                    </span>
                                    <span>
                                      {formatCurrency(line.unitFinalPrice, quote.currency)} each
                                    </span>
                                  </li>
                                ) : null;
                              })}
                            </ul>
                            <p className="font-semibold">
                              Subtotal: {formatCurrency(quote.subtotalAmount, quote.currency)}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Delivery and tax are added at checkout.
                            </p>
                          </div>
                        ) : null}
                        {quoteStatus === 'no-address' ? (
                          <p role="status" className="text-sm text-muted-foreground">
                            Add a{' '}
                            <Link
                              href="/dashboard/settings"
                              className="font-semibold text-primary hover:underline"
                            >
                              delivery address
                            </Link>{' '}
                            to see the price.
                          </p>
                        ) : null}
                        {quoteStatus === 'error' ? (
                          <p role="alert" className="text-sm text-destructive">
                            We could not get the price. Try again.
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-4">
                      <Button
                        type="button"
                        onClick={proceedToCheckout}
                        disabled={totalQuantity === 0 || preparingFiles}
                        className="h-11 px-6 font-semibold"
                      >
                        Proceed To Checkout
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={addToCart}
                        disabled={totalQuantity === 0 || preparingFiles}
                        className="h-11 px-6 font-semibold"
                      >
                        Add to cart
                      </Button>
                      <Link
                        href="/dashboard/cart"
                        className="text-sm font-semibold text-primary hover:underline"
                      >
                        Go to cart
                      </Link>
                    </div>
                    {preparingFiles ? (
                      <p role="status" className="text-sm text-muted-foreground">
                        Preparing your print files…
                      </p>
                    ) : null}
                    {cartMessage ? (
                      <p role="status" className="text-sm text-primary">
                        {cartMessage}
                      </p>
                    ) : null}
                  </>
                )}

                {designId ? null : (
                  <Button asChild variant="secondary" className="h-11 px-6 font-semibold">
                    <Link href={`/dashboard/design/new/${product.id}`}>Start Designing</Link>
                  </Button>
                )}
              </div>
            </div>

            {related.length > 0 ? (
              <section aria-labelledby="related-products-heading" className="space-y-4">
                <h2 id="related-products-heading" className="text-xl font-bold text-foreground">
                  Related products
                </h2>
                <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {related.map((entry) => (
                    <li key={entry.id}>
                      <ProductCard
                        product={entry}
                        imageSizes="(min-width: 1280px) 240px, (min-width: 640px) 45vw, 100vw"
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        ) : null}
      </div>
    </>
  );
}

/** Volume prices of the chosen colour (TTW-277). Display only: the quote gives the price. */
function BulkPrices({ tables }: { tables: BulkTierTable[] }) {
  return (
    <section aria-labelledby="bulk-prices-heading" className="space-y-2">
      <h2 id="bulk-prices-heading" className="text-sm font-semibold text-foreground">
        Bulk prices
      </h2>
      {tables.map((table, index) => (
        <table key={index} className="w-full max-w-sm border-collapse text-sm text-foreground">
          <caption
            className={
              table.sizes.length > 0
                ? 'pb-1 text-left text-xs font-semibold text-foreground'
                : 'sr-only'
            }
          >
            {table.sizes.length > 0
              ? `${table.sizes.length === 1 ? 'Size' : 'Sizes'} ${table.sizes.join(', ')}`
              : 'Bulk prices for every size'}
          </caption>
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th scope="col" className="py-1 text-left font-medium">
                {table.sizes.length > 0 ? 'Quantity of this size' : 'Total quantity'}
              </th>
              <th scope="col" className="py-1 text-right font-medium">
                Price each
              </th>
            </tr>
          </thead>
          <tbody>
            {table.tiers.map((tier) => (
              <tr key={tier.minQuantity} className="border-b border-border">
                <td className="py-1.5">{bulkTierRange(tier)}</td>
                <td className="py-1.5 text-right font-semibold">
                  {formatCurrency(tier.pricePerUnit, tier.currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
      <p className="text-xs text-muted-foreground">
        Prices for every size count the total quantity of this product across colours and sizes.
        Prices for a named size count that size only. Extra charges may apply; the final price is
        calculated at checkout.
      </p>
    </section>
  );
}
