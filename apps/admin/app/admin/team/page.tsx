'use client';

import { AdminShell } from '@/components/admin-shell';
import { AdminsTable } from '@/components/team/admins-table';
import { InvitationsTable } from '@/components/team/invitations-table';
import { InviteAdminDialog } from '@/components/team/invite-admin-dialog';
import { useMyAdminPermissions } from '@/lib/admin-permissions';
import { platformAccess } from '@/lib/platform-access';
import { getAdminInvitationsPage } from '@/lib/dashboard';
import {
  buildTeamSearch,
  defaultStatus,
  parseTeamDetail,
  parseTeamView,
  type TeamView,
} from '@/lib/team-view';
import { Button, Tabs, TabsContent, TabsList, TabsTrigger } from '@tamiym/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useMemo, useState } from 'react';

function AdminTeamPageContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const [inviteSent, setInviteSent] = useState<string | null>(null);
  const permissions = useMyAdminPermissions();
  const canInvite = permissions.can('admins.invite');
  const { canViewAdmins } = platformAccess(
    permissions.held,
    !permissions.isLoading && !permissions.isError
  );

  // The view (tab, search, filter, page) is the URL: shareable, and it survives a refresh.
  const paramString = searchParams.toString();
  const view = useMemo(() => parseTeamView(new URLSearchParams(paramString)), [paramString]);
  // The open details drawer (`?detail=<id>`).
  const detail = useMemo(() => parseTeamDetail(new URLSearchParams(paramString)), [paramString]);

  const setView = useCallback(
    (next: Partial<TeamView>, replace = false) => {
      const merged = { ...parseTeamView(new URLSearchParams(paramString)), ...next };
      // Changing the tab, the search, the filter or the page closes the drawer.
      const qs = buildTeamSearch(merged);
      // Each change is a history step, so Back undoes it; only a forced correction replaces.
      const url = qs ? `${pathname}?${qs}` : pathname;
      if (replace) router.replace(url, { scroll: false });
      else router.push(url, { scroll: false });
    },
    [paramString, pathname, router]
  );

  // Opening the drawer is a history step (Back closes it); closing replaces the entry, so Back
  // does not reopen it.
  const openDetail = useCallback(
    (id: string) => {
      const qs = buildTeamSearch(parseTeamView(new URLSearchParams(paramString)), id);
      router.push(`${pathname}?${qs}`, { scroll: false });
    },
    [paramString, pathname, router]
  );
  const closeDetail = useCallback(() => {
    const qs = buildTeamSearch(parseTeamView(new URLSearchParams(paramString)));
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [paramString, pathname, router]);

  const changeTab = useCallback(
    (tab: string) => {
      setInviteSent(null);
      const nextTab = tab === 'invitations' ? 'invitations' : 'admins';
      // A search or a filter of one tab means nothing on the other.
      setView({ tab: nextTab, q: '', status: defaultStatus(nextTab), page: 1 });
    },
    [setView]
  );

  // Badge of the Invitations tab: how many links still work, whatever the search or filter.
  const pendingQuery = useQuery({
    queryKey: ['admin-team', 'invitations-pending-count'],
    queryFn: () => getAdminInvitationsPage({ page: 1, limit: 1, status: 'PENDING' }),
    enabled: canInvite,
  });
  const pendingCount = pendingQuery.data?.total;

  // TTW-319: the button sits in the toolbar of both tables, not in the page header.
  const inviteAction = !canInvite ? null : (
    <InviteAdminDialog
      onInvited={(email) => {
        setInviteSent(email);
        void queryClient.invalidateQueries({ queryKey: ['admin-team'] });
        // Show the new pending invitation right away.
        setView({ tab: 'invitations', q: '', status: 'PENDING', page: 1 });
      }}
    />
  );

  return (
    <AdminShell
      activeNav="team"
      title="Admin team"
      description="Staff who can sign in to this console. New admins are invited by email and set their own password. Each admin has one role that decides what they may do. Removing an admin deletes their account and signs them out everywhere. The last admin cannot be removed."
      actions={
        <Button asChild variant="outline" className="rounded-xl">
          <Link href="/admin/team/roles">Roles</Link>
        </Button>
      }
    >
      <div className="space-y-4">
        {inviteSent ? (
          <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
            <p role="status" className="text-sm text-emerald-900">
              Invitation sent to {inviteSent}. The link works once and expires in 3 days.
            </p>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="rounded-lg"
              onClick={() => setInviteSent(null)}
            >
              Dismiss
            </Button>
          </div>
        ) : null}
        {permissions.isError ? (
          <div className="flex items-center gap-3">
            <p role="alert" className="text-sm text-red-700">
              Could not load your permissions.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-lg"
              onClick={() => void permissions.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : null}

        <Tabs value={view.tab} onValueChange={changeTab} className="gap-4">
          <TabsList variant="line" className="h-auto w-full justify-start border-b border-black/8">
            <TabsTrigger value="admins" className="flex-none px-4 py-2">
              Admins
            </TabsTrigger>
            <TabsTrigger value="invitations" className="flex-none gap-2 px-4 py-2">
              Invitations
              {pendingCount !== undefined ? (
                <span className="rounded-full bg-black/8 px-2 py-0.5 text-xs font-semibold text-black/70">
                  {pendingCount}
                  <span className="sr-only"> pending</span>
                </span>
              ) : null}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="admins">
            {/* A tab that is leaving stays mounted for a moment: it must not query with the other tab's filter. */}
            {view.tab !== 'admins' ? null : permissions.isLoading ? (
              <p className="text-sm text-black/60">Loading…</p>
            ) : permissions.isError ? null : !canViewAdmins ? (
              <p className="text-sm text-black/60" data-testid="admins-no-access">
                You don&apos;t have access to the list of admins. Ask an admin whose role includes
                this permission.
              </p>
            ) : (
              <AdminsTable
                view={view}
                onViewChange={setView}
                detail={detail}
                onOpenDetail={openDetail}
                onCloseDetail={closeDetail}
                toolbarAction={inviteAction}
              />
            )}
          </TabsContent>
          <TabsContent value="invitations">
            {view.tab !== 'invitations' ? null : permissions.isLoading ? (
              <p className="text-sm text-black/60">Loading…</p>
            ) : permissions.isError ? null : !canInvite ? (
              <p className="text-sm text-black/60">
                You don&apos;t have access to invite admins. Ask an admin whose role includes this
                permission.
              </p>
            ) : (
              <InvitationsTable
                view={view}
                onViewChange={setView}
                detail={detail}
                onOpenDetail={openDetail}
                onCloseDetail={closeDetail}
                toolbarAction={inviteAction}
              />
            )}
          </TabsContent>
        </Tabs>
      </div>
    </AdminShell>
  );
}

export default function AdminTeamPage() {
  return (
    <Suspense fallback={null}>
      <AdminTeamPageContent />
    </Suspense>
  );
}
