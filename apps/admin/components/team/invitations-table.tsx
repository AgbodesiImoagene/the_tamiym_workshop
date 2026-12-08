'use client';

import { AdminStatusBadge } from '@/components/admin-status-badge';
import { formatAdminDate } from '@/components/admin-shell';
import { InvitationDetailsDrawer } from '@/components/team/invitation-details-drawer';
import { TableSkeletonRows, TeamToolbar } from '@/components/team/team-toolbar';
import { TeamPager } from '@/components/team/team-pager';
import {
  createAdminInvitation,
  getAdminInvitationsPage,
  revokeAdminInvitation,
  type AdminInvitationRow,
} from '@/lib/dashboard';
import { isWithinReach, useAdminRoles, useMyAdminPermissions } from '@/lib/admin-permissions';
import { TEAM_PAGE_SIZE, type TeamView } from '@/lib/team-view';
import { Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@tamiym/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';

const STATUS_OPTIONS = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'EXPIRED', label: 'Expired' },
  { value: 'ALL', label: 'All invitations' },
] as const;

const COLUMN_COUNT = 7;

interface InvitationsTableProps {
  view: TeamView;
  onViewChange: (next: Partial<TeamView>, replace?: boolean) => void;
  /** Id of the invitation whose drawer is open (`?detail=`), or ''. */
  detail: string;
  onOpenDetail: (id: string) => void;
  onCloseDetail: () => void;
  /** The "Invite an admin" button, shown in the toolbar. */
  toolbarAction?: ReactNode;
}

function inviterName(inv: AdminInvitationRow) {
  return inv.invitedBy ? `${inv.invitedBy.firstName} ${inv.invitedBy.lastName}`.trim() : '—';
}

/** TTW-318: the Invitations tab. Pending and expired; the pager is the table footer. */
export function InvitationsTable({
  view,
  onViewChange,
  detail,
  onOpenDetail,
  onCloseDetail,
  toolbarAction,
}: InvitationsTableProps) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<string[]>([]);

  const invitationsQuery = useQuery({
    queryKey: ['admin-team', 'invitations', view.page, view.q, view.status],
    queryFn: () =>
      getAdminInvitationsPage({
        page: view.page,
        q: view.q || undefined,
        status: view.status === 'ALL' ? undefined : (view.status as 'PENDING' | 'EXPIRED'),
      }),
    placeholderData: keepPreviousData,
  });
  const data = invitationsQuery.data;
  const permissions = useMyAdminPermissions();
  const rolesQuery = useAdminRoles();

  useEffect(() => {
    if (data && view.page > data.totalPages) onViewChange({ page: data.totalPages }, true);
  }, [data, view.page, onViewChange]);

  const revokeMutation = useMutation({
    mutationFn: (id: string) => revokeAdminInvitation(id),
    onMutate: (id) => setBusyIds((ids) => [...ids, id]),
    onSuccess: () => {
      setError(null);
      setMessage(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-team'] });
    },
    onError: (err: Error) => setError(err.message || 'Could not revoke the invitation'),
    onSettled: (_data, _err, id) => setBusyIds((ids) => ids.filter((x) => x !== id)),
  });

  // Re-inviting sends a fresh link to the same person with the same reason: the API replaces the
  // expired row (and applies the same limits as a new invitation).
  const reinviteMutation = useMutation({
    mutationFn: (inv: AdminInvitationRow) =>
      createAdminInvitation({
        email: inv.email,
        firstName: inv.firstName,
        lastName: inv.lastName,
        reason: inv.reason,
        // The drawer offers "Re-invite" only when the invitation carries a role.
        adminRoleId: inv.adminRole?.id ?? '',
      }),
    onMutate: (inv) => setBusyIds((ids) => [...ids, inv.id]),
    onSuccess: (_data, inv) => {
      setError(null);
      setMessage(
        `Invitation sent again to ${inv.email}. The new link works once and expires in 3 days.`
      );
      void queryClient.invalidateQueries({ queryKey: ['admin-team'] });
    },
    onError: (err: Error) => {
      setMessage(null);
      setError(err.message || 'Could not send the invitation again');
    },
    onSettled: (_data, _err, inv) => setBusyIds((ids) => ids.filter((x) => x !== inv.id)),
  });

  const items = data?.items ?? [];
  // Revoking or re-inviting makes the row disappear: the drawer then closes by itself.
  const detailInvitation = detail ? (items.find((i) => i.id === detail) ?? null) : null;
  const filtered = view.q !== '' || view.status !== 'PENDING';

  return (
    <div className="space-y-4">
      {error && !detailInvitation ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="text-sm text-black/70" aria-live="polite">
          {message}
        </p>
      ) : null}
      <TeamToolbar
        action={toolbarAction}
        idPrefix="invitation-list"
        searchLabel="Search invitations"
        appliedQuery={view.q}
        onSearch={(q) => {
          setError(null);
          setMessage(null);
          onViewChange({ q, page: 1 });
        }}
        statusLabel="Show"
        status={view.status}
        statusOptions={STATUS_OPTIONS}
        onStatusChange={(status) => {
          setError(null);
          setMessage(null);
          onViewChange({ status, page: 1 });
        }}
      />

      <div className="overflow-hidden rounded-xl border border-black/8">
        {invitationsQuery.isError && !data ? (
          <div className="space-y-3 px-4 py-8 text-center">
            <p role="alert" className="text-sm text-red-700">
              Could not load invitations.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-lg"
              onClick={() => void invitationsQuery.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : (
          <>
            <Table className="min-w-[760px]" aria-busy={invitationsQuery.isFetching}>
              <TableHeader className="border-b border-black/8 bg-black/[0.02] text-xs uppercase tracking-wide text-black/55">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="px-4 py-3 font-semibold">Invitee</TableHead>
                  <TableHead className="px-4 py-3 font-semibold">Role</TableHead>
                  <TableHead className="px-4 py-3 font-semibold">Status</TableHead>
                  <TableHead className="px-4 py-3 font-semibold">Invited by</TableHead>
                  <TableHead className="px-4 py-3 font-semibold">Sent</TableHead>
                  <TableHead className="px-4 py-3 font-semibold">Expires</TableHead>
                  <TableHead className="px-4 py-3 font-semibold">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invitationsQuery.isLoading ? (
                  <TableSkeletonRows columns={COLUMN_COUNT} />
                ) : items.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={COLUMN_COUNT} className="px-4 py-10 text-center">
                      <p className="text-sm text-black/60">
                        {filtered
                          ? 'No invitation matches these filters.'
                          : 'No pending invitation. Use “Invite an admin” to send one.'}
                      </p>
                      {filtered ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="mt-3 rounded-lg"
                          onClick={() => onViewChange({ q: '', status: 'PENDING', page: 1 })}
                        >
                          Clear filters
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((inv) => {
                    return (
                      <TableRow
                        key={inv.id}
                        className="cursor-pointer border-b border-black/6 last:border-0"
                        onClick={() => onOpenDetail(inv.id)}
                      >
                        <TableCell className="px-4 py-3">
                          <div
                            className="max-w-[18rem] truncate font-medium text-tamiym-blue"
                            title={inv.email}
                          >
                            {inv.email}
                          </div>
                          <div className="text-black/55">
                            {inv.firstName} {inv.lastName}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-4 py-3 text-black/70">
                          {inv.adminRole?.name ?? 'No role'}
                        </TableCell>
                        <TableCell className="px-4 py-3">
                          <AdminStatusBadge value={inv.status} />
                        </TableCell>
                        <TableCell className="px-4 py-3 text-black/70">
                          {inviterName(inv)}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-black/70">
                          {formatAdminDate(inv.createdAt)}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-black/70">
                          {inv.status === 'EXPIRED' ? 'Expired ' : 'Expires '}
                          {formatAdminDate(inv.expiresAt)}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="rounded-lg"
                            data-detail-trigger={inv.id}
                            aria-label={`View details for ${inv.email}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenDetail(inv.id);
                            }}
                          >
                            View details
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
            {data && data.total > 0 ? (
              <TeamPager
                label="Invitations"
                page={view.page}
                totalPages={data.totalPages}
                total={data.total}
                pageSize={TEAM_PAGE_SIZE}
                noun="invitation"
                busy={invitationsQuery.isFetching}
                onPageChange={(page) => {
                  setError(null);
                  setMessage(null);
                  onViewChange({ page });
                }}
              />
            ) : null}
          </>
        )}
      </div>

      <InvitationDetailsDrawer
        invitation={detailInvitation}
        canAct={isWithinReach(permissions.held, rolesQuery.data, detailInvitation?.adminRole?.id)}
        onClose={onCloseDetail}
        busy={detailInvitation !== null && busyIds.includes(detailInvitation.id)}
        error={error}
        onRevoke={(inv) => {
          setError(null);
          setMessage(null);
          revokeMutation.mutate(inv.id);
        }}
        onReinvite={(inv) => {
          setError(null);
          setMessage(null);
          reinviteMutation.mutate(inv);
        }}
      />
    </div>
  );
}
