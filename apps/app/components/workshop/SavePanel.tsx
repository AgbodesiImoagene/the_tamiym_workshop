'use client';

import Link from 'next/link';
import { Input, Label, Skeleton } from '@tamiym/ui';
import { Button } from '@tamiym/ui';

interface SavePanelProps {
  designId?: string;
  /** Product of the design: where "Order this design" leads. */
  productId?: string;
  designName: string;
  isSaving: boolean;
  onNameChange: (name: string) => void;
  onSave: () => void;
  /** TTW-290: saves the design and takes its picture, then opens the product page. */
  onOrder?: () => void;
  /** The order is being prepared. */
  isOrdering?: boolean;
  orderError?: string | null;
  onCaptureThumbnail?: () => Promise<Blob | null>;
}

/**
 * Panel with a design name input and Save / Auto-save indicator.
 * The parent component owns saving state; this is a pure UI shell.
 */
export default function SavePanel({
  designId,
  productId,
  designName,
  isSaving,
  onNameChange,
  onSave,
  onOrder,
  isOrdering = false,
  orderError,
}: SavePanelProps) {
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4">
      <h3 className="text-sm font-semibold text-zinc-900">Save Design</h3>

      <div className="space-y-1.5">
        <Label htmlFor="design-name" className="text-xs text-zinc-500">
          Design name
        </Label>
        {isSaving ? (
          <Skeleton className="h-11 w-full rounded-xl" />
        ) : (
          <Input
            id="design-name"
            type="text"
            value={designName}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="My design"
            disabled={isSaving || isOrdering}
          />
        )}
      </div>

      <Button size="sm" onClick={onSave} disabled={isSaving || isOrdering || !designName.trim()}>
        {isSaving ? 'Saving…' : 'Save'}
      </Button>

      {/* Always there, so that what appears in it is announced. */}
      <span aria-live="polite" className="sr-only">
        {isOrdering ? 'Preparing your design for ordering' : ''}
      </span>
      <div className="text-center">
        {/* It stays while the order is prepared: removing it would lose the keyboard focus. */}
        {designId && productId && (isOrdering || !isSaving) ? (
          <Link
            href={`/dashboard/products/${productId}?designId=${designId}`}
            // It saves before it leaves: no question on the way (TTW-291).
            data-leave-guard={onOrder ? 'off' : undefined}
            aria-disabled={isOrdering || undefined}
            onClick={
              onOrder
                ? (event) => {
                    // "Open in a new tab" is left to the browser.
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                    event.preventDefault();
                    onOrder();
                  }
                : undefined
            }
            className="text-sm font-semibold text-primary hover:underline aria-disabled:text-muted-foreground"
          >
            {isOrdering ? 'Preparing your order…' : 'Order this design'}
          </Link>
        ) : null}
      </div>
      {orderError ? (
        <p role="alert" className="text-sm text-destructive">
          {orderError}
        </p>
      ) : null}
    </div>
  );
}
