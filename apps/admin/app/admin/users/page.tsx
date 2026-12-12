'use client';

import { PageAccessGate } from '@/components/page-access-gate';
import { AdminShell, formatAdminDate } from '@/components/admin-shell';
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
  Textarea,
} from '@tamiym/ui';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

const REASON_MIN = 10;
const REASON_MAX = 500;

type StatusFilter = 'ALL' | 'ACTIVE' | 'SUSPENDED';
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

  const usersQuery = useQuery({
    queryKey: ['admin-users', 'page', page, appliedQuery, roleFilter, statusFilter],
    queryFn: () =>
      getAdminUsersPage({
        page,
        q: appliedQuery || undefined,
        role: roleFilter === 'ALL' ? undefined : roleFilter,
        status: statusFilter === 'ALL' ? undefined : statusFilter,
      }),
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
    onSuccess: (updated) => {
      setPromotingId(null);
      setReason('');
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

  const trimmedReason = reason.trim();
  const reasonValid = trimmedReason.length >= REASON_MIN && trimmedReason.length <= REASON_MAX;
  const items = usersQuery.data?.items ?? [];

  return (
    <AdminShell
      activeNav="users"
      title="Users"
      description="Find customers and organizers. Admin access is managed on the Admin team page."
    >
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
              Making someone an organizer needs a reason and signs them out of their other sessions.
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

            {usersQuery.isError ? (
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
                        <TableHead className="px-4 py-3 font-semibold">
                          <span className="sr-only">Actions</span>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {items.map((u) => {
                        const promoting = promotingId === u.id && u.role === UserRole.CUSTOMER;
                        return (
                          <TableRow key={u.id} className="border-b border-black/6 last:border-0">
                            <TableCell className="px-4 py-3 align-top">
                              <div className="font-medium text-tamiym-blue">{u.email}</div>
                              <div className="text-black/55">
                                {u.firstName} {u.lastName}
                              </div>
                              {promoting ? (
                                <div className="mt-3 max-w-md space-y-2">
                                  <Label htmlFor={`reason-${u.id}`}>
                                    Reason for making {u.email} an organizer
                                  </Label>
                                  <Textarea
                                    id={`reason-${u.id}`}
                                    value={reason}
                                    maxLength={REASON_MAX}
                                    onChange={(e) => setReason(e.target.value)}
                                    className="rounded-xl"
                                    rows={3}
                                  />
                                  <p className="text-xs text-black/55">
                                    {REASON_MIN}–{REASON_MAX} characters. It is kept with the
                                    approved organizer application.
                                  </p>
                                </div>
                              ) : null}
                            </TableCell>
                            <TableCell className="px-4 py-3 align-top text-black/70">
                              {roleLabel(u.role)}
                            </TableCell>
                            <TableCell className="px-4 py-3 align-top text-black/70">
                              {u.status}
                            </TableCell>
                            <TableCell className="px-4 py-3 align-top text-black/70">
                              {formatAdminDate(u.createdAt)}
                            </TableCell>
                            <TableCell className="px-4 py-3 text-right align-top">
                              {u.role !== UserRole.CUSTOMER ||
                              !permissions.can('users.manage') ? null : promoting ? (
                                <div className="flex items-center justify-end gap-2">
                                  <Button
                                    type="button"
                                    size="sm"
                                    className="rounded-lg"
                                    disabled={!reasonValid || promoteMutation.isPending}
                                    onClick={() =>
                                      promoteMutation.mutate({ id: u.id, why: trimmedReason })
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
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="rounded-lg"
                                  disabled={promoteMutation.isPending}
                                  onClick={() => startPromotion(u)}
                                >
                                  Make organizer
                                </Button>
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
    </AdminShell>
  );
}

export default function AdminUsersPage() {
  return (
    <PageAccessGate
      activeNav="users"
      title="Users"
      description="Customers and organisers."
      allowed={(held) => held.has('users.view')}
      noAccessMessage='Seeing the list of customers and organisers needs the "See users" permission. Ask an admin who can edit roles.'
    >
      <AdminUsersPageContent />
    </PageAccessGate>
  );
}
