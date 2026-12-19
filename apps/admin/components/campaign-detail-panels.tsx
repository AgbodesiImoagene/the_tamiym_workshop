'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@tamiym/ui';
import { formatAdminCurrency } from '@/components/admin-shell';
import type { AdminCampaignDetail } from '@/lib/dashboard';
import { designThumbnailSrc } from '@/lib/design-thumbnail';

type Offer = AdminCampaignDetail['products'][number];

const DESIGN_STATUS_BADGE: Record<
  string,
  { variant: 'brand' | 'accent' | 'neutral' | 'danger'; label: string }
> = {
  PENDING: { variant: 'neutral', label: 'Design pending' },
  APPROVED: { variant: 'accent', label: 'Design approved' },
  REJECTED: { variant: 'danger', label: 'Design rejected' },
  FLAGGED: { variant: 'brand', label: 'Design flagged' },
};

const PHASE_LABEL: Record<string, string> = {
  SUBMIT: 'Checks to submit for review',
  ACTIVATE: 'Checks to activate',
  RESUME: 'Checks to resume',
};

/** A picture that opens larger in a dialog. Esc, the Close button or a click outside close it. */
function EnlargeableImage({
  src,
  alt,
  caption,
  label,
  emptyLabel,
}: {
  src: string | null;
  alt: string;
  /** Visible line under the picture; differs from `alt` so the two are not read the same twice. */
  caption: string;
  label: string;
  emptyLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  if (!src) {
    return (
      <div className="flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card p-2 text-center text-xs text-muted-foreground">
        {emptyLabel}
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        aria-label={label}
        onClick={() => setOpen(true)}
        className="h-24 w-24 shrink-0 cursor-zoom-in overflow-hidden rounded-xl border border-border bg-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- admin media comes from the API host */}
        <img src={src} alt="" className="h-full w-full object-cover" />
      </button>
      <dialog
        ref={dialogRef}
        aria-label={alt}
        onClose={() => setOpen(false)}
        onClick={(event) => {
          // The dialog has no padding of its own, so only a click on the backdrop targets it.
          if (event.target === dialogRef.current) setOpen(false);
        }}
        className="m-auto max-h-[90vh] max-w-[90vw] rounded-2xl bg-card p-0 backdrop:bg-foreground/60"
      >
        {/* The big picture only exists while open, so a closed dialog does not hold a second copy. */}
        {open ? (
          <div className="p-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- admin media comes from the API host */}
            <img
              src={src}
              alt={alt}
              className="max-h-[75vh] max-w-full rounded-xl object-contain"
            />
            <div className="mt-3 flex items-center justify-between gap-4 text-sm text-muted-foreground">
              <span className="truncate">{caption}</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-border px-3 py-1 font-medium text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                Close
              </button>
            </div>
          </div>
        ) : null}
      </dialog>
    </>
  );
}

/** Product pictures come as a link or, for catalogue seed data, as an inline `data:image/...` URI. */
function productImageSrc(url: string | null | undefined): string | null {
  const value = url?.trim();
  if (value && /^data:image\/(png|jpe?g|webp|gif);base64,/i.test(value)) return value;
  return designThumbnailSrc(value);
}

function priceOf(offer: Offer, currency: string): string | null {
  // Only the campaign currency counts: a price in another currency would look valid but cannot be sold.
  // `?? []` keeps the page up while an older API (without `prices`) is still running.
  const price = (offer.prices ?? []).find((entry) => entry.currency === currency);
  if (!price) return null;
  return formatAdminCurrency(Number(price.amount), price.currency);
}

function OfferRow({
  offer,
  currency,
  canModerate,
}: {
  offer: Offer;
  currency: string;
  canModerate: boolean;
}) {
  const designBadge = offer.design
    ? (DESIGN_STATUS_BADGE[offer.design.moderationStatus] ?? {
        variant: 'neutral' as const,
        label: offer.design.moderationStatus,
      })
    : null;
  const price = priceOf(offer, currency);
  const productInactive = Boolean(offer.product.status) && offer.product.status !== 'ACTIVE';

  return (
    <div
      data-testid="campaign-offer"
      className="flex flex-wrap items-start gap-4 rounded-2xl border border-border bg-muted p-4"
    >
      <EnlargeableImage
        src={productImageSrc(offer.product.thumbnailUrl)}
        alt={`Photo of ${offer.product.name}`}
        caption={`Product: ${offer.product.name}`}
        label={`Enlarge product image: ${offer.product.name}`}
        emptyLabel="No product image"
      />
      <EnlargeableImage
        src={designThumbnailSrc(offer.design?.thumbnailUrl)}
        alt={offer.design?.name ?? 'Design'}
        caption={`Design: ${offer.design?.name ?? 'none'}`}
        label={`Enlarge design image: ${offer.design?.name ?? 'Design'}`}
        emptyLabel={offer.design ? 'No design image' : 'No design attached'}
      />

      {/* Full width under the pictures on a phone, beside them from `sm` up. */}
      <div className="min-w-0 basis-full space-y-2 sm:basis-0 sm:flex-1">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Product
          </p>
          <Link
            href={`/admin/catalog/products/${offer.product.id}`}
            className="text-sm font-semibold text-tamiym-blue hover:underline"
          >
            {offer.product.name}
          </Link>
        </div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Design
          </p>
          {offer.design ? (
            canModerate ? (
              <Link
                href={`/admin/moderation/designs/${offer.design.id}`}
                className="text-sm font-semibold text-tamiym-blue hover:underline"
              >
                {offer.design.name}
              </Link>
            ) : (
              <p className="text-sm font-semibold text-foreground">{offer.design.name}</p>
            )
          ) : (
            <p className="text-sm text-muted-foreground">No design attached</p>
          )}
          {offer.design?.moderationNotes ? (
            <p className="mt-1 border-l-2 border-warning pl-2 text-xs text-foreground">
              {offer.design.moderationNotes}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          {designBadge ? <Badge variant={designBadge.variant}>{designBadge.label}</Badge> : null}
          {productInactive ? <Badge variant="danger">Product not active</Badge> : null}
        </div>
      </div>

      <div className="sm:text-right">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          Selling price
        </p>
        {price ? (
          <p className="mt-1 text-lg font-semibold text-tamiym-blue">{price}</p>
        ) : (
          <p className="mt-1 text-sm font-medium text-error">No price set</p>
        )}
      </div>
    </div>
  );
}

/** Every offer of the campaign with its images, links, price and the problems an admin should see. */
export function CampaignOffersPanel({
  campaign,
  canModerate,
}: {
  campaign: AdminCampaignDetail;
  canModerate: boolean;
}) {
  return (
    <section aria-label="Offers">
      <Card className="rounded-[1.75rem] border-border shadow-none">
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle>Offers</CardTitle>
            <span className="text-sm text-muted-foreground">
              {campaign.products.length} in this campaign
            </span>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {campaign.products.length ? (
            campaign.products.map((offer) => (
              <OfferRow
                key={offer.id}
                offer={offer}
                currency={campaign.currency}
                canModerate={canModerate}
              />
            ))
          ) : (
            <p className="text-sm text-muted-foreground">
              This campaign has no product offers yet.
            </p>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

/** What stops this campaign from moving forward, and the admin notes already on it. */
export function CampaignReadinessPanel({ campaign }: { campaign: AdminCampaignDetail }) {
  const readiness = campaign.readiness;
  const hasNotes = Boolean(campaign.rejectionReason || campaign.moderationNotes);
  if (!readiness && !hasNotes) return null;

  return (
    <section aria-label="Readiness">
      <Card className="rounded-[1.75rem] border-border shadow-none">
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <CardTitle>Readiness</CardTitle>
            {readiness ? (
              <Badge variant={readiness.ready ? 'accent' : 'danger'}>
                {readiness.ready ? 'Ready' : 'Not ready'}
              </Badge>
            ) : null}
          </div>
          {readiness ? (
            <p className="text-sm text-muted-foreground">
              {PHASE_LABEL[readiness.phase.toUpperCase()] ?? readiness.phase}
            </p>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          {readiness?.blockers.length ? (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-error">
                Blockers
              </p>
              <ul className="list-disc space-y-1 pl-5 text-foreground">
                {readiness.blockers.map((issue, index) => (
                  <li key={`${issue.code}-${index}`}>{issue.message}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {readiness?.warnings.length ? (
            <div>
              <p className="mb-1 border-l-2 border-warning pl-2 text-xs font-semibold uppercase tracking-wider text-foreground">
                Warnings
              </p>
              <ul className="list-disc space-y-1 pl-5 text-foreground">
                {readiness.warnings.map((issue, index) => (
                  <li key={`${issue.code}-${index}`}>{issue.message}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {readiness && !readiness.blockers.length && !readiness.warnings.length ? (
            <p className="text-muted-foreground">No blockers or warnings.</p>
          ) : null}
          {campaign.rejectionReason ? (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Rejection reason
              </p>
              <p className="text-foreground">{campaign.rejectionReason}</p>
            </div>
          ) : null}
          {campaign.moderationNotes ? (
            <div>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Moderation notes
              </p>
              <p className="text-foreground">{campaign.moderationNotes}</p>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </section>
  );
}
