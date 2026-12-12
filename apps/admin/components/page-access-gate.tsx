'use client';

import { AdminShell, type AdminNavKey } from '@/components/admin-shell';
import { useMyAdminPermissions } from '@/lib/admin-permissions';
import { Button, Card, CardContent, Skeleton } from '@tamiym/ui';

/**
 * TTW-326: a whole admin page that needs one right. The API refuses its calls anyway; this keeps
 * the page, and its queries, away from an admin without the right. Nothing under it renders (so no
 * request leaves) until the right is confirmed. While the permissions load, a skeleton; if they
 * failed to load, a retry; without the right, a no-access state.
 */
export function PageAccessGate({
  activeNav,
  title,
  description,
  allowed,
  noAccessMessage,
  children,
}: {
  activeNav: AdminNavKey;
  title: string;
  description?: string;
  /** Receives the held codes once they are loaded. */
  allowed: (held: ReadonlySet<string>) => boolean;
  noAccessMessage: string;
  children: React.ReactNode;
}) {
  const permissions = useMyAdminPermissions();
  const loaded = !permissions.isLoading && !permissions.isError;

  if (loaded && allowed(permissions.held)) return <>{children}</>;

  return (
    <AdminShell activeNav={activeNav} title={title} description={description}>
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
        <Card className="rounded-[1.75rem] border-black/8 shadow-none" data-testid="no-access">
          <CardContent className="space-y-2 p-8">
            <h2 className="text-xl font-semibold text-tamiym-blue">You don&apos;t have access</h2>
            <p className="text-sm text-black/65">{noAccessMessage}</p>
          </CardContent>
        </Card>
      )}
    </AdminShell>
  );
}
