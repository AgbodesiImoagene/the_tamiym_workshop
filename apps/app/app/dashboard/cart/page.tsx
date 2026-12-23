'use client';

import { formatCurrency } from '@/components/customer-dashboard-shell';
import { customerAssets } from '@/lib/assets';

import {
  cartLineKey,
  removeCartItem,
  updateCartItemQuantity,
  useCart,
  type CartItem,
} from '@/lib/cart-store';
import { ConfirmDialog } from '@tamiym/ui';
import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';

/** The product page of a line; with `designId` it opens on that design (TTW-293). */
function productHref({ productId, designId }: CartItem) {
  const path = `/dashboard/products/${encodeURIComponent(productId)}`;
  return designId ? `${path}?designId=${encodeURIComponent(designId)}` : path;
}

export default function DashboardCartPage() {
  const { items, subtotal, currency, itemCount, pendingOrderId } = useCart();
  // TTW-389: with an unpaid order, edits stay locked until the customer accepts to abandon it.
  const [confirmingEdit, setConfirmingEdit] = useState(false);
  const [editUnlocked, setEditUnlocked] = useState(false);
  const hasUnpaidOrder = items.length > 0 && Boolean(pendingOrderId);
  const locked = hasUnpaidOrder && !editUnlocked;

  return (
    <>
      <div className="mt-10 space-y-8 lg:mt-0">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <h1 className="text-[32px] font-bold tracking-[-0.02em] text-black/90">Cart</h1>
            <p className="text-sm text-black/70">
              Review the items you want to turn into an order before checkout.
            </p>
          </div>
          <Link
            href="/dashboard/products"
            className="hover:bg-black/5 transition rounded-full border border-black/15 px-4 py-2 text-sm font-semibold text-black"
          >
            Continue shopping
          </Link>
        </div>

        {hasUnpaidOrder ? (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-4 rounded-[20px] border border-black/10 bg-white p-5 shadow-[0_4px_12px_rgba(0,0,0,0.08)]"
          >
            <div className="space-y-1">
              <p className="text-base font-bold text-black/90">
                You have an unpaid order for these items
              </p>
              <p className="text-sm text-black/70">
                Pay it now, or edit your cart to start a new order.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href={`/orders/${pendingOrderId}/confirm`}
                className="hover:bg-tamiym-blue/90 transition rounded-lg bg-[#004385] px-5 py-2.5 text-sm font-bold text-white"
              >
                Pay now
              </Link>
              {editUnlocked ? null : (
                <button
                  type="button"
                  onClick={() => setConfirmingEdit(true)}
                  className="hover:bg-black/5 transition rounded-full border border-black/15 px-4 py-2 text-sm font-semibold text-black"
                >
                  Edit cart
                </button>
              )}
            </div>
          </div>
        ) : null}

        <ConfirmDialog
          open={confirmingEdit}
          onOpenChange={setConfirmingEdit}
          title="Edit your cart?"
          description="Your unpaid order will be abandoned and will not be paid. Any change you make starts a new order."
          confirmLabel="Edit anyway"
          onConfirm={() => setEditUnlocked(true)}
        />

        {items.length === 0 ? (
          <div className="grid gap-8 rounded-[32px] border border-black/10 bg-white p-8 shadow-[0_4px_20px_rgba(0,0,0,0.08)] lg:grid-cols-[260px_minmax(0,1fr)] lg:items-center">
            <div className="relative mx-auto h-[220px] w-full max-w-[220px]">
              <Image
                src={customerAssets.emptyCartIllustration}
                alt=""
                fill
                className="object-contain"
                sizes="220px"
              />
            </div>
            <div className="space-y-4">
              <h2 className="text-2xl font-bold text-black/90">Your cart is empty</h2>
              <p className="max-w-xl text-sm leading-6 text-black/70">
                Add a product from the catalog to start your order. We will carry it into checkout
                together with your shipping address and payment flow.
              </p>
              <Link
                href="/dashboard/products"
                className="hover:bg-tamiym-blue/90 transition inline-flex rounded-lg bg-[#004385] px-5 py-3 text-sm font-semibold text-white"
              >
                Browse products
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_320px]">
            <section className="space-y-5">
              {items.map((item) => (
                <article
                  key={cartLineKey(item)}
                  className="grid gap-5 rounded-[28px] border border-black/10 bg-white p-5 shadow-[0_4px_12px_rgba(0,0,0,0.08)] sm:grid-cols-[120px_minmax(0,1fr)]"
                >
                  {/* Same target as the name below, so keyboard and screen readers get one link. */}
                  <Link
                    href={productHref(item)}
                    aria-hidden="true"
                    tabIndex={-1}
                    className="relative block h-[140px] transition hover:opacity-90 overflow-hidden rounded-[20px] bg-[linear-gradient(180deg,#f8fbff_0%,#eef3fb_100%)]"
                  >
                    {item.imageUrl ? (
                      <Image
                        src={item.imageUrl}
                        alt={item.productName}
                        fill
                        // A design thumbnail is private: the browser loads it with the session
                        // cookie, the image optimizer (server side, no cookie) must not.
                        unoptimized={Boolean(item.designId)}
                        className="object-contain p-4"
                        sizes="120px"
                      />
                    ) : null}
                  </Link>

                  <div className="space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <h2 className="text-lg font-bold text-black">
                          <Link href={productHref(item)} className="hover:underline">
                            {item.productName}
                          </Link>
                        </h2>
                        <p className="text-sm text-black/70">{item.variantName}</p>
                        <p className="text-sm text-black/60">{item.optionSummary}</p>
                        {item.designId ? (
                          <p className="text-sm font-semibold text-black/80">
                            Your design: {item.designName || 'Saved design'}
                          </p>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => removeCartItem(cartLineKey(item))}
                        className="enabled:hover:opacity-80 disabled:opacity-40 transition text-sm font-semibold text-[#b10813]"
                      >
                        Remove
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={locked}
                          onClick={() =>
                            updateCartItemQuantity(
                              cartLineKey(item),
                              Math.max(1, item.quantity - 1)
                            )
                          }
                          className="enabled:hover:bg-black/5 disabled:opacity-40 transition h-10 w-10 rounded-full border border-black/15 text-lg"
                        >
                          -
                        </button>
                        <div className="min-w-10 text-center text-sm font-semibold">
                          {item.quantity}
                        </div>
                        <button
                          type="button"
                          disabled={locked}
                          onClick={() =>
                            updateCartItemQuantity(cartLineKey(item), item.quantity + 1)
                          }
                          className="enabled:hover:bg-black/5 disabled:opacity-40 transition h-10 w-10 rounded-full border border-black/15 text-lg"
                        >
                          +
                        </button>
                      </div>

                      <p className="text-base font-bold text-black">
                        {formatCurrency(item.unitPrice * item.quantity, item.currency)}
                      </p>
                    </div>
                  </div>
                </article>
              ))}
            </section>

            <aside className="h-fit rounded-[28px] border border-black/10 bg-white p-6 shadow-[0_4px_12px_rgba(0,0,0,0.08)]">
              <div className="space-y-5">
                <div>
                  <h2 className="text-xl font-bold text-black/90">Order Summary</h2>
                  <p className="mt-1 text-sm text-black/65">
                    {itemCount} item(s) ready for checkout
                  </p>
                </div>

                <div className="space-y-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="text-black/70">Subtotal</span>
                    <span className="font-semibold text-black">
                      {formatCurrency(subtotal, currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-black/70">Shipping</span>
                    <span className="text-black/60">Calculated in checkout</span>
                  </div>
                </div>

                {locked ? (
                  <button
                    type="button"
                    disabled
                    className="enabled:hover:bg-tamiym-blue/90 transition flex h-12 w-full items-center justify-center rounded-lg bg-[#004385] text-sm font-bold text-white disabled:opacity-40"
                  >
                    Proceed to checkout
                  </button>
                ) : (
                  <Link
                    href="/dashboard/checkout"
                    className="hover:bg-tamiym-blue/90 transition flex h-12 items-center justify-center rounded-lg bg-[#004385] text-sm font-bold text-white"
                  >
                    Proceed to checkout
                  </Link>
                )}
              </div>
            </aside>
          </div>
        )}
      </div>
    </>
  );
}
