'use client';

import { AdminStatusBadge } from '@/components/admin-status-badge';
import { formatAdminDate } from '@/components/admin-shell';
import { AdminDetailsDrawer } from '@/components/team/admin-details-drawer';
import { TableSkeletonRows, TeamToolbar } from '@/components/team/team-toolbar';
import { TeamPager } from '@/components/team/team-pager';
import {
  assignAdminRole,
  deleteAdminAccount,
  getAdminsPage,
  type AdminTeamMember,
} from '@/lib/dashboard';
import {
  canGiveRole,
  isWithinReach,
  useAdminRoles,
  useMyAdminPermissions,
} from '@/lib/admin-permissions';
import { deleteAdminConfirmation } from '@/lib/admin-delete-copy';
import { authApi } from '@/lib/auth';
import { TEAM_PAGE_SIZE, type TeamView } from '@/lib/team-view';
import {
  Button,
  ConfirmDialog,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@tamiym/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type ReactNode } from 'react';

const STATUS_OPTIONS = [
  { value: 'ALL', label: 'All statuses' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'SUSPENDED', label: 'Suspended' },
] as const;

const COLUMN_COUNT = 7;

const joinedFormat = new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium' });
function formatJoined(value: string) {
  return joinedFormat.format(new Date(value));
}

interface AdminsTableProps {
  view: TeamView;
  onViewChange: (next: Partial<TeamView>, replace?: boolean) => void;
  /** Id of the admin whose drawer is open (`?detail=`), or ''. */
  detail: string;
  onOpenDetail: (id: string) => void;
  onCloseDetail: () => void;
  /** The "Invite an admin" button, shown in the toolbar. */
  toolbarAction?: ReactNode;
}

/** TTW-318: the Admins tab. The pager is the table footer: nothing is rendered below it. */
export function AdminsTable({
  view,
  onViewChange,
  detail,
  onOpenDetail,
  onCloseDetail,
  toolbarAction,
}: AdminsTableProps) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<AdminTeamMember | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const meQuery = useQuery({ queryKey: ['admin-me'], queryFn: () => authApi.getMe() });
  const currentUserId = meQuery.data?.id ?? null;
  const permissions = useMyAdminPermissions();
  const rolesQuery = useAdminRoles();

  const adminsQuery = useQuery({
    queryKey: ['admin-team', 'admins', view.page, view.q, view.status],
    queryFn: () =>
      getAdminsPage({
        page: view.page,
        q: view.q || undefined,
        status: view.status === 'ALL' ? undefined : (view.status as 'ACTIVE' | 'SUSPENDED'),
      }),
    placeholderData: keepPreviousData,
  });
  const data = adminsQuery.data;

  // A page that no longer exists (admins removed elsewhere): fall back to the last one.
  useEffect(() => {
    if (data && view.page > data.totalPages) onViewChange({ page: data.totalPages }, true);
  }, [data, view.page, onViewChange]);

  const removeMutation = useMutation({
    mutationFn: (id: string) => deleteAdminAccount(id),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-team'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err: Error) => setError(err.message || 'Could not delete the account'),
  });

  const assignMutation = useMutation({
    mutationFn: ({ id, roleId }: { id: string; roleId: string }) => assignAdminRole(id, roleId),
    onSuccess: () => {
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-team'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-roles'] });
    },
    onError: (err: Error) => setError(err.message || 'Could not change the role'),
  });

  const items = data?.items ?? [];
  // The drawer shows only a row of the loaded page: an id from another page shows nothing, and the
  // drawer closes by itself when its admin disappears (removed here or elsewhere).
  const detailAdmin = detail ? (items.find((u) => u.id === detail) ?? null) : null;
  const filtered = view.q !== '' || view.status !== 'ALL';
  // Never offer to change or remove an admin until we know which row is the signed-in admin, and
  // never one whose role is above ours. The API enforces both.
  const canManageDetail =
    meQuery.isSuccess &&
    permissions.can('admins.manage') &&
    isWithinReach(permissions.held, rolesQuery.data, detailAdmin?.adminRole?.id);
  const assignableRoles = (rolesQuery.data ?? []).filter((r) =>
    canGiveRole(permissions.held, r.permissions)
  );

  return (
    <div className="space-y-4">
      {error && !detailAdmin ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
      <TeamToolbar
        action={toolbarAction}
        idPrefix="admin-list"
        searchLabel="Search admins"
        appliedQuery={view.q}
        onSearch={(q) => {
          setError(null);
          onViewChange({ q, page: 1 });
        }}
        statusLabel="Status"
        status={view.status}
        statusOptions={STATUS_OPTIONS}
        onStatusChange={(status) => {
          setError(null);
          onViewChange({ status, page: 1 });
        }}
      />

      <div className="overflow-hidden rounded-xl border border-black/8">
        {adminsQuery.isError && !data ? (
          <div className="space-y-3 px-4 py-8 text-center">
            <p role="alert" className="text-sm text-red-700">
              Could not load admins.
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-lg"
              onClick={() => void adminsQuery.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : (
          <>
            <Table className="min-w-[760px]" aria-busy={adminsQuery.isFetching}>
              <TableHeader className="border-b border-black/8 bg-black/[0.02] text-xs uppercase tracking-wide text-black/55">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="px-4 py-3 font-semibold">Admin</TableHead>
                  <TableHead className="px-4 py-3 font-semibold">Role</TableHead>
                  <TableHead className="px-4 py-3 font-semibold">Status</TableHead>
                  <TableHead className="px-4 py-3 font-semibold">Two-factor</TableHead>
                  <TableHead className="px-4 py-3 font-semibold">Last sign-in</TableHead>
                  <TableHead className="px-4 py-3 font-semibold">Joined</TableHead>
                  <TableHead className="px-4 py-3 font-semibold">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {adminsQuery.isLoading ? (
                  <TableSkeletonRows columns={COLUMN_COUNT} />
                ) : items.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={COLUMN_COUNT} className="px-4 py-10 text-center">
                      <p className="text-sm text-black/60">
                        {filtered ? 'No admin matches these filters.' : 'No admins found.'}
                      </p>
                      {filtered ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="mt-3 rounded-lg"
                          onClick={() => onViewChange({ q: '', status: 'ALL', page: 1 })}
                        >
                          Clear filters
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ) : (
                  items.map((u) => {
                    const isSelf = currentUserId === u.id;
                    return (
                      <TableRow
                        key={u.id}
                        className="cursor-pointer border-b border-black/6 last:border-0"
                        onClick={() => onOpenDetail(u.id)}
                      >
                        <TableCell className="px-4 py-3">
                          <div
                            className="max-w-[18rem] truncate font-medium text-tamiym-blue"
                            title={u.email}
                          >
                            {u.email}
                          </div>
                          <div className="text-black/55">
                            {u.firstName} {u.lastName}
                            {isSelf ? (
                              <span className="ml-2 text-xs font-semibold text-black/40">
                                (you)
                              </span>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-4 py-3 text-black/70">
                          {u.adminRole?.name ?? 'No role'}
                        </TableCell>
                        <TableCell className="px-4 py-3">
                          <AdminStatusBadge value={u.status} />
                        </TableCell>
                        <TableCell className="px-4 py-3">
                          <AdminStatusBadge value={u.mfaEnabled ? 'ENABLED' : 'NOT_SET_UP'} />
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-4 py-3 text-black/70">
                          {u.lastLoginAt ? formatAdminDate(u.lastLoginAt) : 'Never'}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-4 py-3 text-black/70">
                          {formatJoined(u.createdAt)}
                        </TableCell>
                        <TableCell className="px-4 py-3 text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="rounded-lg"
                            data-detail-trigger={u.id}
                            aria-label={`View details for ${u.email}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenDetail(u.id);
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
                label="Admins"
                page={view.page}
                totalPages={data.totalPages}
                total={data.total}
                pageSize={TEAM_PAGE_SIZE}
                noun="admin"
                busy={adminsQuery.isFetching}
                onPageChange={(page) => {
                  setError(null);
                  onViewChange({ page });
                }}
              />
            ) : null}
          </>
        )}
      </div>

      <AdminDetailsDrawer
        admin={detailAdmin}
        onClose={onCloseDetail}
        isSelf={detailAdmin !== null && currentUserId === detailAdmin.id}
        canManage={canManageDetail}
        assignableRoles={assignableRoles}
        busy={removeMutation.isPending || assignMutation.isPending}
        onAssignRole={(admin, roleId) => {
          setError(null);
          assignMutation.mutate({ id: admin.id, roleId });
        }}
        error={error}
        onRemove={(admin) => {
          setError(null);
          setRemoveTarget(admin);
          setConfirmOpen(true);
        }}
      />

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        destructive
        {...deleteAdminConfirmation(removeTarget?.email)}
        onConfirm={() => {
          if (removeTarget) removeMutation.mutate(removeTarget.id);
        }}
      />
    </div>
  );
}
