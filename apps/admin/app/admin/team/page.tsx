'use client';

import { AdminShell, formatAdminDate } from '@/components/admin-shell';
import { searchAdminUsers, updateAdminUserRole, type AdminDirectoryUser } from '@/lib/dashboard';
import { authApi } from '@/lib/auth';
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from '@tamiym/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

type PendingChange = { id: string; role: UserRole } | null;

const REASON_MIN = 10;
const REASON_MAX = 500;

export default function AdminTeamPage() {
  const queryClient = useQueryClient();
  const [searchDraft, setSearchDraft] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [adminSearchDraft, setAdminSearchDraft] = useState('');
  const [adminQuery, setAdminQuery] = useState('');
  const [pending, setPending] = useState<PendingChange>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const meQuery = useQuery({ queryKey: ['admin-me'], queryFn: () => authApi.getMe() });
  const currentUserId = meQuery.data?.id ?? null;
  // Never offer to remove an admin until we know which row is the signed-in admin.
  const canRemoveAdmins = meQuery.isSuccess;

  const adminsQuery = useQuery({
    queryKey: ['admin-users', 'admins', adminQuery],
    queryFn: () => searchAdminUsers({ role: UserRole.ADMIN, q: adminQuery, take: 100 }),
  });
  const admins = adminsQuery.data ?? [];

  const candidatesQuery = useQuery({
    queryKey: ['admin-users', 'candidates', appliedQuery],
    queryFn: () => searchAdminUsers({ q: appliedQuery, take: 20, excludeRole: UserRole.ADMIN }),
    enabled: appliedQuery.length > 0,
  });
  const candidates = candidatesQuery.data ?? [];

  const roleMutation = useMutation({
    mutationFn: ({ id, role, why }: { id: string; role: UserRole; why?: string }) =>
      updateAdminUserRole(id, role, why),
    onSuccess: () => {
      setPending(null);
      setReason('');
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err: Error) => {
      setPending(null);
      setReason('');
      setError(err.message || 'Update failed');
    },
  });

  function applySearch() {
    setError(null);
    setPending(null);
    setReason('');
    setAppliedQuery(searchDraft.trim());
  }

  function applyAdminSearch() {
    setError(null);
    setPending(null);
    setReason('');
    setAdminQuery(adminSearchDraft.trim());
  }

  const trimmedReason = reason.trim();
  const reasonValid = trimmedReason.length >= REASON_MIN && trimmedReason.length <= REASON_MAX;

  function renderConfirm(user: AdminDirectoryUser, role: UserRole, label: string) {
    const isPending = pending?.id === user.id && pending.role === role;
    if (!isPending) {
      return (
        <Button
          type="button"
          size="sm"
          variant={role === UserRole.ADMIN ? 'default' : 'outline'}
          className="rounded-lg"
          disabled={roleMutation.isPending}
          onClick={() => {
            setError(null);
            setReason('');
            setPending({ id: user.id, role });
          }}
        >
          {label}
        </Button>
      );
    }
    return (
      <div className="flex items-center justify-end gap-2">
        <Button
          type="button"
          size="sm"
          className="rounded-lg"
          disabled={roleMutation.isPending || (role === UserRole.ADMIN && !reasonValid)}
          onClick={() =>
            roleMutation.mutate({
              id: user.id,
              role,
              why: role === UserRole.ADMIN ? trimmedReason : undefined,
            })
          }
        >
          Confirm
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="rounded-lg"
          disabled={roleMutation.isPending}
          onClick={() => setPending(null)}
        >
          Cancel
        </Button>
      </div>
    );
  }

  return (
    <AdminShell
      activeNav="team"
      title="Admin team"
      description="Staff who can sign in to this console. Granting or removing admin access signs that person out of their other sessions. The last admin cannot be removed."
    >
      <div className="space-y-6">
        {error ? (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        ) : null}

        <Card className="rounded-[1.75rem] border-black/8 shadow-none">
          <CardHeader>
            <CardTitle>Admins</CardTitle>
            <CardDescription>Everyone with admin access today.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
              <div className="flex-1 space-y-2">
                <Label htmlFor="admin-list-search">Search admins</Label>
                <Input
                  id="admin-list-search"
                  value={adminSearchDraft}
                  onChange={(e) => setAdminSearchDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') applyAdminSearch();
                  }}
                  placeholder="email or name"
                  className="rounded-xl"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                className="rounded-xl"
                onClick={applyAdminSearch}
                aria-label="Search admins"
              >
                Search
              </Button>
            </div>
            {adminsQuery.isError ? (
              <div className="space-y-2">
                <p className="text-sm text-red-600">Could not load admins.</p>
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
            ) : adminsQuery.isLoading ? (
              <p className="text-sm text-black/60">Loading…</p>
            ) : admins.length === 0 ? (
              <p className="text-sm text-black/60">
                {adminQuery ? 'No admin matches this search.' : 'No admins found.'}
              </p>
            ) : (
              <div className="rounded-xl border border-black/8">
                <Table className="min-w-[560px]">
                  <TableHeader className="border-b border-black/8 bg-black/[0.02] text-xs uppercase tracking-wide text-black/55">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="px-4 py-3 font-semibold">Admin</TableHead>
                      <TableHead className="px-4 py-3 font-semibold">Status</TableHead>
                      <TableHead className="px-4 py-3 font-semibold">Joined</TableHead>
                      <TableHead className="px-4 py-3 font-semibold">
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {admins.map((u) => {
                      const isSelf = currentUserId === u.id;
                      return (
                        <TableRow key={u.id} className="border-b border-black/6 last:border-0">
                          <TableCell className="px-4 py-3">
                            <div className="font-medium text-tamiym-blue">{u.email}</div>
                            <div className="text-black/55">
                              {u.firstName} {u.lastName}
                              {isSelf ? (
                                <span className="ml-2 text-xs font-semibold text-black/40">
                                  (you)
                                </span>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell className="px-4 py-3 text-black/70">{u.status}</TableCell>
                          <TableCell className="px-4 py-3 text-black/70">
                            {formatAdminDate(u.createdAt)}
                          </TableCell>
                          <TableCell className="px-4 py-3 text-right">
                            {isSelf || !canRemoveAdmins
                              ? null
                              : renderConfirm(u, UserRole.CUSTOMER, 'Remove admin access')}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-[1.75rem] border-black/8 shadow-none">
          <CardHeader>
            <CardTitle>Add an admin</CardTitle>
            <CardDescription>
              Search an existing account by email or name, then grant admin access.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
              <div className="flex-1 space-y-2">
                <Label htmlFor="admin-candidate-search">Search accounts</Label>
                <Input
                  id="admin-candidate-search"
                  value={searchDraft}
                  onChange={(e) => setSearchDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') applySearch();
                  }}
                  placeholder="email or name"
                  className="rounded-xl"
                />
              </div>
              <Button
                type="button"
                className="rounded-xl"
                onClick={applySearch}
                disabled={candidatesQuery.isFetching}
              >
                Search
              </Button>
            </div>

            {appliedQuery.length === 0 ? null : candidatesQuery.isError ? (
              <p className="text-sm text-red-600">Could not search accounts. Try again.</p>
            ) : candidatesQuery.isLoading ? (
              <p className="text-sm text-black/60">Searching…</p>
            ) : candidates.length === 0 ? (
              <p className="text-sm text-black/60">No non-admin account matches this search.</p>
            ) : (
              <ul className="divide-y divide-black/6 rounded-xl border border-black/8">
                {candidates.map((u) => {
                  const verified = Boolean(u.emailVerifiedAt);
                  const active = u.status === 'ACTIVE';
                  const canGrant = verified && active;
                  const promoting = pending?.id === u.id && pending.role === UserRole.ADMIN;
                  return (
                    <li key={u.id} className="space-y-3 px-4 py-3">
                      <div className="flex items-center justify-between gap-4">
                        <div>
                          <div className="font-medium text-tamiym-blue">{u.email}</div>
                          <div className="text-sm text-black/55">
                            {u.firstName} {u.lastName}
                          </div>
                          {!active ? (
                            <p className="mt-1 text-xs text-black/60">
                              This account is not active, so it cannot be made an admin.
                            </p>
                          ) : verified ? null : (
                            <p className="mt-1 text-xs text-black/60">
                              Email not verified: this account could not sign in as an admin.
                            </p>
                          )}
                        </div>
                        {canGrant ? (
                          renderConfirm(u, UserRole.ADMIN, 'Make admin')
                        ) : (
                          <Button type="button" size="sm" className="rounded-lg" disabled>
                            Make admin
                          </Button>
                        )}
                      </div>
                      {promoting ? (
                        <div className="max-w-xl space-y-2">
                          <p role="note" className="text-sm text-black/70">
                            {u.email} will become an admin only. They will no longer be able to sign
                            in to the customer app, will be signed out everywhere, and their orders
                            and campaigns stay on this account. Prefer a dedicated work account over
                            someone&apos;s personal shopping account.
                          </p>
                          <Label htmlFor={`admin-reason-${u.id}`}>
                            Reason for making {u.email} an admin
                          </Label>
                          <Textarea
                            id={`admin-reason-${u.id}`}
                            value={reason}
                            maxLength={REASON_MAX}
                            onChange={(e) => setReason(e.target.value)}
                            className="rounded-xl"
                            rows={3}
                          />
                          <p className="text-xs text-black/55">
                            {REASON_MIN}–{REASON_MAX} characters. It is kept in the audit log.
                          </p>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </AdminShell>
  );
}
