'use client';

import { AdminShell, formatAdminDate } from '@/components/admin-shell';
import {
  assignAdminRole,
  createAdminInvitation,
  getAdminInvitations,
  getAdminRoles,
  revokeAdminInvitation,
  searchAdminUsers,
  updateAdminUserRole,
  type AdminDirectoryUser,
} from '@/lib/dashboard';
import {
  INVITATION_REASON_MAX,
  INVITATION_REASON_MIN,
  validateInvitationForm,
  type InvitationFormInput,
} from '@/lib/admin-invitation-form';
import { authApi } from '@/lib/auth';
import { canGiveRole, useMyAdminPermissions } from '@/lib/admin-permissions';
import Link from 'next/link';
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

export default function AdminTeamPage() {
  const queryClient = useQueryClient();
  const [adminSearchDraft, setAdminSearchDraft] = useState('');
  const [adminQuery, setAdminQuery] = useState('');
  const [pending, setPending] = useState<PendingChange>(null);
  const [error, setError] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteFirstName, setInviteFirstName] = useState('');
  const [inviteLastName, setInviteLastName] = useState('');
  const [inviteReason, setInviteReason] = useState('');
  const [inviteRoleId, setInviteRoleId] = useState('');
  const [roleError, setRoleError] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteErrorField, setInviteErrorField] = useState<keyof InvitationFormInput | null>(null);
  const [inviteSent, setInviteSent] = useState<string | null>(null);
  const [revokingIds, setRevokingIds] = useState<string[]>([]);
  const [invitationsError, setInvitationsError] = useState<string | null>(null);

  const permissions = useMyAdminPermissions();
  const canInvite = permissions.can('admins.invite');
  const canManageAdmins = permissions.can('admins.manage');

  const rolesQuery = useQuery({ queryKey: ['admin-roles'], queryFn: () => getAdminRoles() });
  const roles = rolesQuery.data ?? [];
  // Only offer roles the signed-in admin could actually grant (the API checks it again).
  const grantableRoles = roles.filter((r) => canGiveRole(permissions.held, r.permissions));

  const meQuery = useQuery({ queryKey: ['admin-me'], queryFn: () => authApi.getMe() });
  const currentUserId = meQuery.data?.id ?? null;
  // Never offer to remove an admin until we know which row is the signed-in admin.
  const canRemoveAdmins = meQuery.isSuccess;

  const adminsQuery = useQuery({
    queryKey: ['admin-users', 'admins', adminQuery],
    queryFn: () => searchAdminUsers({ role: UserRole.ADMIN, q: adminQuery, take: 100 }),
  });
  const admins = adminsQuery.data ?? [];

  const invitationsQuery = useQuery({
    queryKey: ['admin-invitations'],
    queryFn: () => getAdminInvitations(),
    enabled: canInvite,
  });
  const invitations = invitationsQuery.data ?? [];

  const inviteMutation = useMutation({
    mutationFn: createAdminInvitation,
    onSuccess: (_data, input) => {
      setInviteEmail('');
      setInviteFirstName('');
      setInviteLastName('');
      setInviteReason('');
      setInviteRoleId('');
      setInviteError(null);
      setInviteErrorField(null);
      setInviteSent(input.email);
      void queryClient.invalidateQueries({ queryKey: ['admin-invitations'] });
    },
    // The API's refusal (existing email, throttle, cooldown, cap) is shown as received.
    onError: (err: Error) => {
      setInviteSent(null);
      setInviteErrorField(null);
      setInviteError(err.message || 'Invitation failed');
    },
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => revokeAdminInvitation(id),
    onMutate: (id) => setRevokingIds((ids) => [...ids, id]),
    onSuccess: () => {
      setInvitationsError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-invitations'] });
    },
    onError: (err: Error) => setInvitationsError(err.message || 'Could not revoke the invitation'),
    onSettled: (_data, _err, id) => setRevokingIds((ids) => ids.filter((x) => x !== id)),
  });

  function submitInvite() {
    setInviteSent(null);
    const result = validateInvitationForm({
      email: inviteEmail,
      firstName: inviteFirstName,
      lastName: inviteLastName,
      reason: inviteReason,
      adminRoleId: inviteRoleId,
    });
    if (!result.ok) {
      setInviteErrorField(result.field);
      setInviteError(result.message);
      return;
    }
    setInviteError(null);
    setInviteErrorField(null);
    inviteMutation.mutate(result.value);
  }

  const roleMutation = useMutation({
    mutationFn: ({ id, role }: { id: string; role: UserRole }) => updateAdminUserRole(id, role),
    onSuccess: () => {
      setPending(null);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
    },
    onError: (err: Error) => {
      setPending(null);
      setError(err.message || 'Update failed');
    },
  });

  const assignMutation = useMutation({
    mutationFn: ({ id, roleId }: { id: string; roleId: string }) => assignAdminRole(id, roleId),
    onSuccess: () => {
      setRoleError(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-roles'] });
    },
    onError: (err: Error) => setRoleError(err.message || 'Could not change the role'),
  });

  function applyAdminSearch() {
    setError(null);
    setPending(null);
    setAdminQuery(adminSearchDraft.trim());
  }

  function renderConfirm(user: AdminDirectoryUser, role: UserRole, label: string) {
    const isPending = pending?.id === user.id && pending.role === role;
    if (!isPending) {
      return (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="rounded-lg"
          disabled={roleMutation.isPending}
          onClick={() => {
            setError(null);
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
          disabled={roleMutation.isPending}
          onClick={() => roleMutation.mutate({ id: user.id, role })}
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
      description="Staff who can sign in to this console. Each admin has one role that decides what they may do. New admins are invited by email and set their own password. Removing admin access signs that person out of their other sessions. The last admin cannot be removed."
      actions={
        <Button asChild variant="outline" className="rounded-xl">
          <Link href="/admin/team/roles">Roles</Link>
        </Button>
      }
    >
      <div className="space-y-6">
        {error ? (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        ) : null}
        {roleError ? (
          <p role="alert" className="text-sm text-red-600">
            {roleError}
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
                      <TableHead className="px-4 py-3 font-semibold">Role</TableHead>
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
                          <TableCell className="px-4 py-3 text-black/70">
                            {canManageAdmins && !isSelf ? (
                              <select
                                aria-label={`Role of ${u.email}`}
                                value={u.adminRole?.id ?? ''}
                                disabled={assignMutation.isPending}
                                onChange={(e) =>
                                  e.target.value &&
                                  assignMutation.mutate({ id: u.id, roleId: e.target.value })
                                }
                                className="h-9 rounded-lg border border-black/10 bg-white px-2 text-sm"
                              >
                                {u.adminRole ? null : <option value="">No role</option>}
                                {/* The current role stays listed even if you could not grant it. */}
                                {roles
                                  .filter(
                                    (r) =>
                                      r.id === u.adminRole?.id ||
                                      canGiveRole(permissions.held, r.permissions)
                                  )
                                  .map((r) => (
                                    <option key={r.id} value={r.id}>
                                      {r.name}
                                    </option>
                                  ))}
                              </select>
                            ) : (
                              (u.adminRole?.name ?? 'No role')
                            )}
                          </TableCell>
                          <TableCell className="px-4 py-3 text-black/70">{u.status}</TableCell>
                          <TableCell className="px-4 py-3 text-black/70">
                            {formatAdminDate(u.createdAt)}
                          </TableCell>
                          <TableCell className="px-4 py-3 text-right">
                            {isSelf || !canRemoveAdmins || !canManageAdmins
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

        {permissions.isLoading ? null : canInvite ? (
          <>
            <Card className="rounded-[1.75rem] border-black/8 shadow-none">
              <CardHeader>
                <CardTitle>Invite an admin</CardTitle>
                <CardDescription>
                  Send a single-use link to a new email address. The person sets a password, then
                  signs in and enrols two-factor authentication. Use an address that has no account
                  yet.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  className="max-w-xl space-y-4"
                  noValidate
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitInvite();
                  }}
                >
                  <div className="space-y-2">
                    <Label htmlFor="invite-email">Email</Label>
                    <Input
                      id="invite-email"
                      aria-invalid={inviteErrorField === 'email' || undefined}
                      aria-describedby={inviteErrorField === 'email' ? 'invite-error' : undefined}
                      type="email"
                      autoComplete="off"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      className="rounded-xl"
                    />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="invite-first-name">First name</Label>
                      <Input
                        id="invite-first-name"
                        aria-invalid={inviteErrorField === 'firstName' || undefined}
                        aria-describedby={
                          inviteErrorField === 'firstName' ? 'invite-error' : undefined
                        }
                        value={inviteFirstName}
                        onChange={(e) => setInviteFirstName(e.target.value)}
                        className="rounded-xl"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="invite-last-name">Last name</Label>
                      <Input
                        id="invite-last-name"
                        aria-invalid={inviteErrorField === 'lastName' || undefined}
                        aria-describedby={
                          inviteErrorField === 'lastName' ? 'invite-error' : undefined
                        }
                        value={inviteLastName}
                        onChange={(e) => setInviteLastName(e.target.value)}
                        className="rounded-xl"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="invite-role">Role</Label>
                    <select
                      id="invite-role"
                      aria-invalid={inviteErrorField === 'adminRoleId' || undefined}
                      aria-describedby={
                        inviteErrorField === 'adminRoleId' ? 'invite-error' : undefined
                      }
                      value={inviteRoleId}
                      onChange={(e) => setInviteRoleId(e.target.value)}
                      className="h-11 w-full rounded-xl border border-black/10 bg-white px-3 text-sm"
                    >
                      <option value="">Choose a role</option>
                      {grantableRoles.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                    <p className="text-xs text-black/55">
                      You can only choose a role whose permissions you all hold.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="invite-reason">Reason for inviting this person</Label>
                    <Textarea
                      id="invite-reason"
                      aria-invalid={inviteErrorField === 'reason' || undefined}
                      aria-describedby={inviteErrorField === 'reason' ? 'invite-error' : undefined}
                      value={inviteReason}
                      maxLength={INVITATION_REASON_MAX}
                      onChange={(e) => setInviteReason(e.target.value)}
                      className="rounded-xl"
                      rows={3}
                    />
                    <p className="text-xs text-black/55">
                      {INVITATION_REASON_MIN}–{INVITATION_REASON_MAX} characters. It is kept in the
                      audit log.
                    </p>
                  </div>
                  {inviteError ? (
                    <p id="invite-error" role="alert" className="text-sm text-red-600">
                      {inviteError}
                    </p>
                  ) : null}
                  {inviteSent ? (
                    <p role="status" className="text-sm text-black/70">
                      Invitation sent to {inviteSent}. The link works once and expires in 3 days.
                    </p>
                  ) : null}
                  <Button type="submit" className="rounded-xl" disabled={inviteMutation.isPending}>
                    {inviteMutation.isPending ? 'Sending…' : 'Send invitation'}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="rounded-[1.75rem] border-black/8 shadow-none">
              <CardHeader>
                <CardTitle>Pending invitations</CardTitle>
                <CardDescription>
                  Invitations not yet accepted. Revoking one makes its link stop working at once.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {invitationsError ? (
                  <p role="alert" className="text-sm text-red-600">
                    {invitationsError}
                  </p>
                ) : null}
                {invitationsQuery.isError ? (
                  <div className="space-y-2">
                    <p className="text-sm text-red-600">Could not load invitations.</p>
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
                ) : invitationsQuery.isLoading ? (
                  <p className="text-sm text-black/60">Loading…</p>
                ) : invitations.length === 0 ? (
                  <p className="text-sm text-black/60">No pending invitation.</p>
                ) : (
                  <ul className="divide-y divide-black/6 rounded-xl border border-black/8">
                    {invitations.map((inv) => (
                      <li
                        key={inv.id}
                        className="flex items-center justify-between gap-4 px-4 py-3"
                      >
                        <div>
                          <div className="font-medium text-tamiym-blue">{inv.email}</div>
                          <div className="text-sm text-black/55">
                            {inv.firstName} {inv.lastName} · {inv.adminRole?.name ?? 'No role'} ·
                            expires {formatAdminDate(inv.expiresAt)}
                          </div>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="rounded-lg"
                          aria-label={`Revoke invitation for ${inv.email}`}
                          disabled={revokingIds.includes(inv.id)}
                          onClick={() => {
                            setInvitationsError(null);
                            revokeMutation.mutate(inv.id);
                          }}
                        >
                          Revoke
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </>
        ) : (
          <Card className="rounded-[1.75rem] border-black/8 shadow-none">
            <CardHeader>
              <CardTitle>Invitations</CardTitle>
              <CardDescription>
                You don&apos;t have access to invite admins. Ask an admin whose role includes this
                permission.
              </CardDescription>
            </CardHeader>
          </Card>
        )}
      </div>
    </AdminShell>
  );
}
