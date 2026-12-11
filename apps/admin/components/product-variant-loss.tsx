'use client';

import { formatAdminCurrency } from '@/components/admin-shell';
import {
  enableAdminVariants,
  listAdminProductVariants,
  readVariantsNotReady,
  type AdminProductVariant,
  type VariantDataLoss,
  type VariantDataLossDetail,
} from '@/lib/products';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@tamiym/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

// ─── Warning before data is lost (TTW-332) ───────────────────────────────────

function heldList(detail: VariantDataLossDetail): string[] {
  const held: string[] = [];
  for (const price of detail.prices ?? []) {
    held.push(`price ${formatAdminCurrency(Number(price.amount), price.currency)}`);
  }
  if ((detail.stockOnHand ?? 0) > 0) held.push(`${detail.stockOnHand} in stock`);
  if ((detail.reserved ?? 0) > 0) held.push(`${detail.reserved} reserved`);
  const add = (n: number | undefined, one: string, many: string) => {
    if (n && n > 0) held.push(`${n} ${n === 1 ? one : many}`);
  };
  add(detail.bulkTierIds?.length, 'bulk price tier', 'bulk price tiers');
  add(detail.discountIds?.length, 'discount link', 'discount links');
  add(detail.imageIds?.length, 'variant image', 'variant images');
  add(detail.viewPricingIds?.length, 'print-side price', 'print-side prices');
  add(detail.organizerPolicyIds?.length, 'organizer pricing rule', 'organizer pricing rules');
  return held;
}

/**
 * Lists exactly what the API said it would lose, and applies it only on
 * confirmation (the caller resends the request with `plan.planHash`).
 */
export function VariantDataLossDialog({
  plan,
  actionLabel,
  pending,
  onConfirm,
  onCancel,
}: {
  plan: VariantDataLoss | null;
  /** What the admin was doing, for the title, e.g. "Delete option". */
  actionLabel: string;
  pending: boolean;
  onConfirm: (planHash: string) => void;
  onCancel: () => void;
}) {
  const totals = plan?.totals;
  const variants = plan?.plan.variants ?? [];
  const deleted = variants.filter((v) => v.action === 'delete');
  const retired = variants.filter((v) => v.action === 'retire');
  const upcharges = plan?.plan.optionLevel.upcharges ?? [];
  const hidden = totals ? totals.variantsDeleted + totals.variantsRetired - variants.length : 0;

  return (
    <Dialog open={plan !== null} onOpenChange={(open) => !open && !pending && onCancel()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{actionLabel}: this will remove data</DialogTitle>
          <DialogDescription>
            Nothing has been changed yet. Review what will be lost, then confirm. Variants with
            orders or stock history are never deleted; they are kept disabled for order history.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 text-sm" data-testid="variant-data-loss">
          {deleted.length > 0 && (
            <section>
              <h3 className="font-semibold">Will be deleted ({totals?.variantsDeleted})</h3>
              <ul className="mt-1 space-y-1">
                {deleted.map((v) => (
                  <li key={v.variantId}>
                    <span className="font-medium">{v.name || v.variantId}</span>
                    {v.sku ? <span className="text-muted-foreground"> · {v.sku}</span> : null}
                    <span className="text-muted-foreground">
                      {' '}
                      — {heldList(v).join(', ') || 'no data'}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {retired.length > 0 && (
            <section>
              <h3 className="font-semibold">
                Will be disabled and kept for order history ({totals?.variantsRetired})
              </h3>
              <p className="text-muted-foreground">
                They have orders or stock history. They stop being sold and are detached from the
                options, but their prices and stock stay.
              </p>
              <ul className="mt-1 space-y-1">
                {retired.map((v) => (
                  <li key={v.variantId}>
                    <span className="font-medium">{v.name || v.variantId}</span>
                    {v.sku ? <span className="text-muted-foreground"> · {v.sku}</span> : null}
                    <span className="text-muted-foreground">
                      {' '}
                      — {heldList(v).join(', ') || 'no data'}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {hidden > 0 && (
            <p className="text-muted-foreground">
              And {hidden} more variant{hidden === 1 ? '' : 's'} not listed here. They are included
              in what you confirm.
            </p>
          )}

          {(plan?.plan.collisions.length ?? 0) > 0 && (
            <section>
              <h3 className="font-semibold">Variants that become identical</h3>
              <p className="text-muted-foreground">
                When several variants end up with the same options, one is kept: first the one with
                orders, then the one with a price or stock, then the oldest. The others are removed
                as listed above. A kept variant keeps its SKU, which may still mention a removed
                option value.
              </p>
            </section>
          )}

          {(totals?.upchargesLost ?? 0) > 0 && (
            <section>
              <h3 className="font-semibold">
                Size or option surcharges lost ({totals?.upchargesLost})
              </h3>
              <ul className="mt-1 list-disc pl-5">
                {upcharges.map((u) => (
                  <li key={`${u.optionValueId}-${u.currency}`}>
                    {u.amount} {u.currency} on option value {u.optionValueId}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {(totals?.templateEffectsLost ?? 0) > 0 && (
            <section>
              <h3 className="font-semibold">
                Workshop template effects lost ({totals?.templateEffectsLost})
              </h3>
              <p className="text-muted-foreground">
                Colour or tint rules attached to the deleted option or value in the design workshop.
              </p>
            </section>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={pending || !plan}
            onClick={() => plan && onConfirm(plan.planHash)}
          >
            {pending ? 'Applying…' : 'Confirm and apply'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── New variants are created unavailable (TTW-332) ──────────────────────────

function isReady(v: AdminProductVariant) {
  return v.prices.length > 0 && v.inventory?.trackInventory === true;
}

/**
 * Shown after options or values created variants. They start unavailable so
 * nothing is sold before a price and a stock are set. The admin can enable
 * them all at once, knowing which ones have no own price or no tracked stock.
 */
export function NewVariantsNotice({
  productId,
  variantIds,
  onChanged,
  onDismiss,
}: {
  productId: string;
  variantIds: string[];
  onChanged: () => void;
  onDismiss: () => void;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const variantsQuery = useQuery({
    queryKey: ['admin-product-variants', productId],
    queryFn: () => listAdminProductVariants(productId),
  });

  const waiting = (variantsQuery.data ?? []).filter(
    (v) => variantIds.includes(v.id) && !v.isAvailable
  );
  const ready = waiting.filter(isReady);
  const notReady = waiting.filter((v) => !isReady(v));

  const enable = useMutation({
    mutationFn: (args: { ids: string[]; acknowledge: boolean }) =>
      enableAdminVariants(productId, {
        variantIds: args.ids,
        ...(args.acknowledge ? { acknowledgeUnpriced: true } : {}),
      }),
    onSuccess: async () => {
      setOpen(false);
      setError(null);
      await queryClient.invalidateQueries({ queryKey: ['admin-product-variants', productId] });
      await queryClient.invalidateQueries({ queryKey: ['admin-product-detail', productId] });
      onChanged();
    },
    onError: (e: Error & { message?: string }) => {
      const stale = readVariantsNotReady(e);
      setError(
        stale
          ? 'Some variants changed in the meantime. Review the list and try again.'
          : e.message || 'Could not enable the variants'
      );
      void queryClient.invalidateQueries({ queryKey: ['admin-product-variants', productId] });
    },
  });

  if (waiting.length === 0) return null;

  return (
    <>
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-muted/40 p-4 text-sm"
        data-testid="new-variants-notice"
      >
        <p>
          <strong>
            {waiting.length} new variant{waiting.length === 1 ? ' was' : 's were'} created
            unavailable.
          </strong>{' '}
          Set their price and stock below, then enable them. Nothing is sold until you do.
        </p>
        <div className="flex gap-2">
          <Button type="button" size="sm" onClick={() => setOpen(true)}>
            Enable new variants…
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onDismiss}>
            Dismiss
          </Button>
        </div>
      </div>

      <Dialog open={open} onOpenChange={(next) => !enable.isPending && setOpen(next)}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Enable new variants</DialogTitle>
            <DialogDescription>
              A variant without its own price sells at the product base price. A variant without a
              tracked stock row has unlimited stock.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-sm">
            <p>
              <strong>{ready.length}</strong> ready (own price and tracked stock).{' '}
              <strong>{notReady.length}</strong> not ready.
            </p>
            {notReady.length > 0 && (
              <ul className="list-disc pl-5" data-testid="not-ready-variants">
                {notReady.map((v) => (
                  <li key={v.id}>
                    {v.name}
                    <span className="text-muted-foreground">
                      {' '}
                      —{' '}
                      {[
                        v.prices.length === 0 ? 'no own price' : null,
                        v.inventory?.trackInventory === true ? null : 'no tracked stock',
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {error && <p className="text-red-600">{error}</p>}
          </div>

          <DialogFooter className="flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={enable.isPending}
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            {ready.length > 0 && (
              <Button
                type="button"
                disabled={enable.isPending}
                onClick={() => enable.mutate({ ids: ready.map((v) => v.id), acknowledge: false })}
              >
                Enable the {ready.length} ready
              </Button>
            )}
            {notReady.length > 0 && (
              <Button
                type="button"
                variant="destructive"
                disabled={enable.isPending}
                onClick={() => enable.mutate({ ids: waiting.map((v) => v.id), acknowledge: true })}
              >
                Enable all {waiting.length}, including {notReady.length} not ready
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
