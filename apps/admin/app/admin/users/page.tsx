'use client';

import { AdminStatusBadge } from '@/components/admin-status-badge';
import { PageAccessGate } from '@/components/page-access-gate';
import { formatAdminDate } from '@/components/admin-shell';
import { OrganizerReasonField, isValidReason } from '@/components/users/organizer-reason';
import { DeletedAccounts } from '@/components/users/deleted-accounts';
import { UserDetailsDrawer } from '@/components/users/user-details-drawer';
import { useMyAdminPermissions } from '@/lib/admin-permissions';
import { getAdminUsersPage, updateAdminUserRole, type AdminDirectoryUser } from '@/lib/dashboard';
import { UserRole } from '@tamiym/types';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@tamiym/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type MouseEvent } from 'react';

type StatusFilter = 'ALL' | 'ACTIVE' | 'SUSPENDED' | 'DELETED';
type RoleFilter = 'ALL' | typeof UserRole.CUSTOMER | typeof UserRole.ORGANIZER;

function roleLabel(role: UserRole) {
  return role === UserRole.ORGANIZER ? 'Organizer' : 'Customer';
}

function AdminUsersPageContent() {
  const queryClient = useQueryClient();
  const permissions = useMyAdminPermissions();
  const [searchDraft, setSearchDraft] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [page, setPage] = useState(1);
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // The account stays while the drawer closes, so it does not empty during the animation.
  const [detailUser, setDetailUser] = useState<AdminDirectoryUser | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerStart, setDrawerStart] = useState<'suspend' | 'reinstate' | 'delete' | null>(null);
  const showDeleted = statusFilter === 'DELETED';

  const usersQuery = useQuery({
    queryKey: ['admin-users', 'page', page, appliedQuery, roleFilter, statusFilter],
    queryFn: () =>
      getAdminUsersPage({
        page,
        q: appliedQuery || undefined,
        role: roleFilter === 'ALL' ? undefined : roleFilter,
        status: statusFilter === 'ALL' || statusFilter === 'DELETED' ? undefined : statusFilter,
      }),
    enabled: !showDeleted,
    placeholderData: keepPreviousData,
  });
  const totalPages = usersQuery.data?.totalPages ?? 1;
  // A page that no longer exists (accounts changed elsewhere): fall back to the last one.
  if (usersQuery.data && page > usersQuery.data.totalPages) {
    setPage(usersQuery.data.totalPages);
  }

  const promoteMutation = useMutation({
    mutationFn: ({ id, why }: { id: string; why: string }) =>
      updateAdminUserRole(id, UserRole.ORGANIZER, why),
    onSuccess: (updated, { id }) => {
      // A promotion made from the drawer leaves what is being typed on another row.
      if (promotingId === id) {
        setPromotingId(null);
        setReason('');
      }
      setError(null);
      setMessage(`${updated.email} is now an organizer.`);
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err: Error) => {
      setMessage(null);
      setError(err.message || 'We could not promote this account.');
    },
  });

  function resetPaging() {
    setPage(1);
    setPromotingId(null);
    setReason('');
    setError(null);
    setMessage(null);
  }

  function changePage(next: (current: number) => number) {
    setPromotingId(null);
    setReason('');
    setError(null);
    setMessage(null);
    setPage(next);
  }

  function applySearch() {
    resetPaging();
    setAppliedQuery(searchDraft.trim());
  }

  function startPromotion(user: AdminDirectoryUser) {
    setError(null);
    setMessage(null);
    setReason('');
    setPromotingId(user.id);
  }

  function openDetails(
    user: AdminDirectoryUser,
    startWith: 'suspend' | 'reinstate' | 'delete' | null = null
  ) {
    // Resetting a promotion in progress would re-enable its buttons and lose its outcome.
    if (!promoteMutation.isPending) promoteMutation.reset();
    setDetailUser(user);
    setDrawerStart(startWith);
    setDrawerOpen(true);
  }

  // A click on a row opens its account, unless it was on one of the row's own controls.
  function openFromRow(event: MouseEvent<HTMLElement>, user: AdminDirectoryUser) {
    const target = event.target as HTMLElement;
    if (target.closest('button, a, input, textarea, label, [data-row-ignore]')) return;
    openDetails(user);
  }

  const reasonValid = isValidReason(reason);
  const isForDrawer = detailUser !== null && promoteMutation.variables?.id === detailUser.id;
  const items = usersQuery.data?.items ?? [];
  const canManage = permissions.can('users.manage');
  const canDelete = permissions.can('users.delete');

  return (
    <>
      <div className="space-y-6">
        <Card className="rounded-[1.75rem] border-black/8 shadow-none">
          <CardHeader>
            <CardTitle>Find accounts</CardTitle>
            <CardDescription>
              Search by email or name, and narrow by role or status.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem_11rem_auto] sm:items-end">
            <div className="space-y-2">
              <Label htmlFor="users-search">Search</Label>
              <Input
                id="users-search"
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') applySearch();
                }}
                placeholder="email or name"
                className="rounded-xl"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="users-role-filter">Role</Label>
              <Select
                value={roleFilter}
                // The deleted list has no role filter.
                disabled={showDeleted}
                onValueChange={(value) => {
                  resetPaging();
                  setRoleFilter(value as RoleFilter);
                }}
              >
                <SelectTrigger id="users-role-filter" className="rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All roles</SelectItem>
                  <SelectItem value={UserRole.CUSTOMER}>Customers</SelectItem>
                  <SelectItem value={UserRole.ORGANIZER}>Organizers</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="users-status-filter">Status</Label>
              <Select
                value={statusFilter}
                onValueChange={(value) => {
                  resetPaging();
                  setStatusFilter(value as StatusFilter);
                }}
              >
                <SelectTrigger id="users-status-filter" className="rounded-xl">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All statuses</SelectItem>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                  <SelectItem value="SUSPENDED">Suspended</SelectItem>
                  {permissions.can('users.delete') ? (
                    <SelectItem value="DELETED">Deleted</SelectItem>
                  ) : null}
                </SelectContent>
              </Select>
            </div>
            <Button type="button" className="rounded-xl" onClick={applySearch}>
              Search
            </Button>
          </CardContent>
        </Card>

        <Card className="rounded-[1.75rem] border-black/8 shadow-none">
          <CardHeader>
            <CardTitle>Accounts</CardTitle>
            <CardDescription>
              {showDeleted
                ? 'Deleted accounts can be restored until the date shown, then they are erased.'
                : 'Making someone an organizer needs a reason and signs them out of their other sessions.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {message ? (
              <p role="status" className="text-sm text-black/70">
                {message}
              </p>
            ) : null}
            {error ? (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            ) : null}

            {showDeleted ? (
              <DeletedAccounts key={appliedQuery} query={appliedQuery} />
            ) : usersQuery.isError ? (
              <div className="space-y-2">
                <p role="alert" className="text-sm text-red-700">
                  We could not load accounts right now.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="rounded-lg"
                  onClick={() => void usersQuery.refetch()}
                >
                  Retry
                </Button>
              </div>
            ) : usersQuery.isLoading ? (
              <p className="text-sm text-black/60">Loading…</p>
            ) : items.length === 0 ? (
              <p className="text-sm text-black/60">No account matches these filters.</p>
            ) : (
              <>
                <div className="rounded-xl border border-black/8">
                  <Table className="min-w-[640px]">
                    <TableHeader className="border-b border-black/8 bg-black/[0.02] text-xs uppercase tracking-wide text-black/55">
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="px-4 py-3 font-semibold">User</TableHead>
                        <TableHead className="px-4 py-3 font-semibold">Role</TableHead>
                        <TableHead className="px-4 py-3 font-semibold">Status</TableHead>
                        <TableHead className="px-4 py-3 font-semibold">Joined</TableHead>
                        <TableHead className="px-4 py-3 text-right font-semibold">
                          Actions
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {items.map((u) => {
                        const promoting = promotingId === u.id && u.role === UserRole.CUSTOMER;
                        return (
                          <TableRow
                            key={u.id}
                            className="cursor-pointer border-b border-black/6 last:border-0"
                            onClick={(event) => openFromRow(event, u)}
                          >
                            <TableCell className="px-4 py-3 align-top">
                              <div className="font-medium text-tamiym-blue">{u.email}</div>
                              <div className="text-black/55">
                                {u.firstName} {u.lastName}
                              </div>
                              {promoting ? (
                                <div className="mt-3 max-w-md cursor-auto" data-row-ignore>
                                  <OrganizerReasonField
                                    id={`reason-${u.id}`}
                                    email={u.email}
                                    value={reason}
                                    onChange={setReason}
                                  />
                                </div>
                              ) : null}
                            </TableCell>
                            <TableCell className="px-4 py-3 align-top text-black/70">
                              {roleLabel(u.role)}
                            </TableCell>
                            <TableCell className="px-4 py-3 align-top text-black/70">
                              <AdminStatusBadge value={u.status} />
                            </TableCell>
                            <TableCell className="px-4 py-3 align-top text-black/70">
                              {formatAdminDate(u.createdAt)}
                            </TableCell>
                            {/* A greyed-out button lets the click through to the cell. */}
                            <TableCell
                              className="cursor-auto px-4 py-3 text-right align-top"
                              data-row-ignore
                            >
                              {promoting ? (
                                <div className="flex items-center justify-end gap-2">
                                  <Button
                                    type="button"
                                    size="sm"
                                    className="rounded-lg"
                                    disabled={!reasonValid || promoteMutation.isPending}
                                    onClick={() =>
                                      promoteMutation.mutate({ id: u.id, why: reason.trim() })
                                    }
                                  >
                                    Confirm
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="rounded-lg"
                                    disabled={promoteMutation.isPending}
                                    onClick={() => setPromotingId(null)}
                                  >
                                    Cancel
                                  </Button>
                                </div>
                              ) : (
                                <DropdownMenu modal={false}>
                                  <DropdownMenuTrigger asChild>
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="outline"
                                      className="rounded-lg"
                                      data-detail-trigger={u.id}
                                      aria-label={`Actions for ${u.email}`}
                                    >
                                      <svg
                                        aria-hidden
                                        viewBox="0 0 16 16"
                                        className="size-4"
                                        fill="currentColor"
                                      >
                                        <circle cx="3" cy="8" r="1.4" />
                                        <circle cx="8" cy="8" r="1.4" />
                                        <circle cx="13" cy="8" r="1.4" />
                                      </svg>
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent data-row-ignore>
                                    <DropdownMenuItem onSelect={() => openDetails(u)}>
                                      View details
                                    </DropdownMenuItem>
                                    {canManage &&
                                    u.role === UserRole.CUSTOMER &&
                                    u.status === 'ACTIVE' ? (
                                      <DropdownMenuItem
                                        disabled={promoteMutation.isPending}
                                        onSelect={() => startPromotion(u)}
                                      >
                                        Make organizer
                                      </DropdownMenuItem>
                                    ) : null}
                                    {canManage ? (
                                      <DropdownMenuItem
                                        onSelect={() =>
                                          openDetails(
                                            u,
                                            u.status === 'SUSPENDED' ? 'reinstate' : 'suspend'
                                          )
                                        }
                                      >
                                        {u.status === 'SUSPENDED' ? 'Reinstate' : 'Suspend'}
                                      </DropdownMenuItem>
                                    ) : null}
                                    {canDelete ? (
                                      <DropdownMenuItem
                                        variant="destructive"
                                        onSelect={() => openDetails(u, 'delete')}
                                      >
                                        Delete
                                      </DropdownMenuItem>
                                    ) : null}
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
                <nav
                  aria-label="Users pagination"
                  className="flex items-center justify-between gap-3 pt-2"
                >
                  <Button
                    variant="outline"
                    onClick={() => changePage((current) => Math.max(current - 1, 1))}
                    disabled={page <= 1 || usersQuery.isFetching}
                  >
                    Previous
                  </Button>
                  <p className="text-xs text-black/60" aria-live="polite">
                    Page {page} of {totalPages} · {usersQuery.data?.total ?? 0} account(s)
                  </p>
                  <Button
                    variant="outline"
                    onClick={() => changePage((current) => Math.min(current + 1, totalPages))}
                    disabled={page >= totalPages || usersQuery.isFetching}
                  >
                    Next
                  </Button>
                </nav>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <UserDetailsDrawer
        user={detailUser}
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        canManage={permissions.can('users.manage')}
        canDelete={permissions.can('users.delete')}
        onDeleted={(text) => {
          setDrawerOpen(false);
          setError(null);
          setMessage(text);
        }}
        startWith={drawerStart}
        busy={promoteMutation.isPending}
        onMakeOrganizer={(id, why) => promoteMutation.mutate({ id, why })}
        error={isForDrawer && promoteMutation.isError ? error : null}
        message={isForDrawer && promoteMutation.isSuccess ? message : null}
      />
    </>
  );
}

export default function AdminUsersPage() {
  return (
    <PageAccessGate
      activeNav="users"
      title="Users"
      description="Find customers and organizers. Admin access is managed on the Admin team page."
      allowed={(held) => held.has('users.view')}
      noAccessMessage='Seeing the list of customers and organisers needs the "See users" permission. Ask an admin who can edit roles.'
    >
      <AdminUsersPageContent />
    </PageAccessGate>
  );
}
