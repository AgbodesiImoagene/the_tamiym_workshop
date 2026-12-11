'use client';

import { Card, CardContent } from '@tamiym/ui';
import type { ReactNode } from 'react';

/**
 * TTW-322: what a payout screen shows before its content. While the permissions load nothing is
 * shown; when they failed to load, a retry hint; without `payouts.view`, a no-access state. The
 * content (and so its money queries) renders only when `allowed`.
 */
export function PayoutAccessGate({
  isLoading,
  isError,
  allowed,
  children,
}: {
  isLoading: boolean;
  isError: boolean;
  allowed: boolean;
  children: ReactNode;
}) {
  if (isLoading) return <p className="text-sm text-black/55">Loading...</p>;
  if (isError) {
    return (
      <p className="text-sm text-red-700" role="alert">
        We could not check your access. Reload the page to try again.
      </p>
    );
  }
  if (!allowed) {
    return (
      <Card
        className="rounded-[1.75rem] border-black/8 shadow-none"
        data-testid="payouts-no-access"
      >
        <CardContent className="space-y-2 p-8">
          <h2 className="text-xl font-semibold text-tamiym-blue">You don&apos;t have access</h2>
          <p className="text-sm text-black/65">
            Seeing payouts needs the &quot;See payouts&quot; permission. Ask an admin who can edit
            roles.
          </p>
        </CardContent>
      </Card>
    );
  }
  return <>{children}</>;
}
