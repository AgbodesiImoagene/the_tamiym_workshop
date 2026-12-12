'use client';

import { AdminShell } from '@/components/admin-shell';
import { useMyAdminPermissions } from '@/lib/admin-permissions';
import { campaignAccess } from '@/lib/campaign-access';
import { Button, Card, CardContent, Skeleton } from '@tamiym/ui';

/**
 * TTW-325: the designs and media moderation screens need `moderation.manage`. The API refuses their
 * calls anyway; this keeps the screens, and their queries, away from an admin without the right.
 * Nothing under it renders (so no request leaves) until the right is confirmed.
 */
export function ModerationAccessGate({ children }: { children: React.ReactNode }) {
  const permissions = useMyAdminPermissions();
  const { canModerate } = campaignAccess(
    permissions.held,
    !permissions.isLoading && !permissions.isError
  );

  if (canModerate) return <>{children}</>;

  return (
    <AdminShell
      activeNav="moderation"
      title="Moderation"
      description="Designs, uploaded images and moderation appeals."
    >
      {permissions.isLoading ? (
        <Skeleton className="h-24 w-full rounded-2xl" />
      ) : permissions.isError ? (
        <Card className="rounded-[1.75rem] border-black/8 shadow-none">
          <CardContent className="space-y-3 p-6">
            <p className="text-sm text-black/70">We could not check your access.</p>
            <Button variant="secondary" onClick={() => void permissions.refetch()}>
              Try again
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card className="rounded-[1.75rem] border-black/8 shadow-none">
          <CardContent className="p-6">
            <p className="text-sm text-black/70">
              You don&apos;t have access to moderate designs and images. Ask an admin who can manage
              moderation.
            </p>
          </CardContent>
        </Card>
      )}
    </AdminShell>
  );
}
