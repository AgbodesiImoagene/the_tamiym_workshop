'use client';

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@tamiym/ui';
import { useEffect, useRef, type ReactNode } from 'react';

interface TeamDetailDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** One line under the title (the email). */
  description: string;
  /** Id of the row whose "View details" button gets the focus back when the drawer closes. */
  returnFocusId: string;
  /** Shown above the actions, for a refused action. */
  error?: string | null;
  children: ReactNode;
  actions?: ReactNode;
}

/**
 * TTW-319: the drawer that opens from the right when a row of the Admin team tables is chosen.
 * Radix provides the focus trap, Escape and the overlay click; on close the focus goes back to
 * that row's "View details" button (the drawer has no trigger of its own: the row opens it).
 */
export function TeamDetailDrawer({
  open,
  onClose,
  title,
  description,
  returnFocusId,
  error,
  children,
  actions,
}: TeamDetailDrawerProps) {
  // The row is gone from the props when the drawer starts closing (the id leaves the URL), but
  // the focus is returned afterwards: keep the last known id.
  const lastRowId = useRef('');
  useEffect(() => {
    if (returnFocusId) lastRowId.current = returnFocusId;
  }, [returnFocusId]);

  return (
    <Sheet open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <SheetContent
        side="right"
        className="w-full overflow-y-auto sm:max-w-md"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          document
            .querySelector<HTMLElement>(`[data-detail-trigger="${lastRowId.current}"]`)
            ?.focus();
        }}
      >
        <SheetHeader className="border-b border-black/8 pr-12">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription className="break-all">{description}</SheetDescription>
        </SheetHeader>
        <div className="flex-1 space-y-4 px-4">{children}</div>
        {error ? (
          <p role="alert" className="px-4 text-sm text-red-700">
            {error}
          </p>
        ) : null}
        {actions ? <SheetFooter className="border-t border-black/8">{actions}</SheetFooter> : null}
      </SheetContent>
    </Sheet>
  );
}

/** A definition list: label above value, the value wraps instead of overflowing. */
export function DetailList({ children }: { children: ReactNode }) {
  return <dl className="space-y-3">{children}</dl>;
}

export function DetailItem({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-black/50">{label}</dt>
      <dd className="mt-1 break-words text-sm text-black/80">{children}</dd>
    </div>
  );
}
