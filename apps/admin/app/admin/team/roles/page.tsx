'use client';

import { AdminShell } from '@/components/admin-shell';
import {
  createAdminRole,
  deleteAdminRole,
  getAdminPermissionCatalogue,
  getAdminRoles,
  updateAdminRole,
  type AdminRole,
} from '@/lib/dashboard';
import { canGiveRole, useMyAdminPermissions } from '@/lib/admin-permissions';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Input,
  Label,
} from '@tamiym/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

type Draft = { id: string | null; name: string; description: string; permissions: string[] };

const EMPTY_DRAFT: Draft = { id: null, name: '', description: '', permissions: [] };

export default function AdminRolesPage() {
  const queryClient = useQueryClient();
  const permissions = useMyAdminPermissions();
  const canManageRoles = permissions.can('roles.manage');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const rolesQuery = useQuery({ queryKey: ['admin-roles'], queryFn: () => getAdminRoles() });
  const catalogueQuery = useQuery({
    queryKey: ['admin-permission-catalogue'],
    queryFn: () => getAdminPermissionCatalogue(),
  });
  const roles = rolesQuery.data ?? [];
  const catalogue = catalogueQuery.data ?? [];

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-roles'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-my-permissions'] });
  };

  const saveMutation = useMutation({
    mutationFn: (d: Draft) =>
      d.id
        ? updateAdminRole(d.id, {
            name: d.name,
            description: d.description,
            permissions: d.permissions,
          })
        : createAdminRole({
            name: d.name,
            description: d.description,
            permissions: d.permissions,
          }),
    onSuccess: () => {
      setDraft(null);
      setError(null);
      refresh();
    },
    onError: (err: Error) => setError(err.message || 'Could not save the role'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteAdminRole(id),
    onSuccess: () => {
      setConfirmDeleteId(null);
      setError(null);
      refresh();
    },
    onError: (err: Error) => {
      setConfirmDeleteId(null);
      setError(err.message || 'Could not delete the role');
    },
  });

  function togglePermission(code: string) {
    setDraft((d) =>
      d
        ? {
            ...d,
            permissions: d.permissions.includes(code)
              ? d.permissions.filter((c) => c !== code)
              : [...d.permissions, code],
          }
        : d
    );
  }

  function submitDraft() {
    if (!draft) return;
    if (draft.name.trim().length < 2) {
      setError('Enter a role name (2 to 60 characters).');
      return;
    }
    if (draft.permissions.length === 0) {
      setError('Choose at least one permission.');
      return;
    }
    setError(null);
    saveMutation.mutate({ ...draft, name: draft.name.trim() });
  }

  return (
    <AdminShell
      activeNav="team"
      title="Admin roles"
      description="A role is a named set of permissions. Each admin has one role. System roles cannot be edited. A change applies to the admins holding the role on their next action, without signing in again."
      actions={
        <Button asChild variant="outline" className="rounded-xl">
          <Link href="/admin/team">Back to Admin team</Link>
        </Button>
      }
    >
      <div className="space-y-6">
        {error ? (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        ) : null}

        <Card className="rounded-[1.75rem] border-black/8 shadow-none">
          <CardHeader>
            <CardTitle>Roles</CardTitle>
            <CardDescription>
              {permissions.isLoading
                ? 'Checking what you may do…'
                : permissions.isError
                  ? 'Could not load your permissions, so editing is unavailable for now.'
                  : canManageRoles
                    ? 'You can create roles with permissions you hold yourself.'
                    : "You don't have access to edit roles. You can see what each role allows."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {permissions.isError ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="rounded-lg"
                onClick={() => void permissions.refetch()}
              >
                Retry permissions
              </Button>
            ) : null}
            {rolesQuery.isError ? (
              <div className="space-y-2">
                <p className="text-sm text-red-600">Could not load roles.</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="rounded-lg"
                  onClick={() => void rolesQuery.refetch()}
                >
                  Retry
                </Button>
              </div>
            ) : rolesQuery.isLoading ? (
              <p className="text-sm text-black/60">Loading…</p>
            ) : roles.length === 0 ? (
              <p className="text-sm text-black/60">No roles found.</p>
            ) : (
              <ul className="divide-y divide-black/6 rounded-xl border border-black/8">
                {roles.map((role: AdminRole) => (
                  <li
                    key={role.id}
                    className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="font-medium text-tamiym-blue">
                        {role.name}
                        {role.isSystem ? (
                          <span className="ml-2 text-xs font-semibold text-black/40">System</span>
                        ) : null}
                      </div>
                      {role.description ? (
                        <div className="text-sm text-black/55">{role.description}</div>
                      ) : null}
                      <div className="text-xs text-black/55">
                        {role.permissions.join(', ')} · {role.adminCount}{' '}
                        {role.adminCount === 1 ? 'admin' : 'admins'}
                      </div>
                    </div>
                    {canManageRoles &&
                    !role.isSystem &&
                    canGiveRole(permissions.held, role.permissions) ? (
                      confirmDeleteId === role.id ? (
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            className="rounded-lg"
                            disabled={deleteMutation.isPending}
                            onClick={() => deleteMutation.mutate(role.id)}
                          >
                            Confirm delete
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="rounded-lg"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="rounded-lg"
                            aria-label={`Edit ${role.name}`}
                            onClick={() => {
                              setError(null);
                              setDraft({
                                id: role.id,
                                name: role.name,
                                description: role.description,
                                permissions: role.permissions,
                              });
                            }}
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="rounded-lg"
                            aria-label={`Delete ${role.name}`}
                            onClick={() => setConfirmDeleteId(role.id)}
                          >
                            Delete
                          </Button>
                        </div>
                      )
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {canManageRoles && !draft ? (
              <Button
                type="button"
                className="rounded-xl"
                onClick={() => {
                  setError(null);
                  setDraft(EMPTY_DRAFT);
                }}
              >
                New role
              </Button>
            ) : null}
          </CardContent>
        </Card>

        {canManageRoles && draft ? (
          <Card className="rounded-[1.75rem] border-black/8 shadow-none">
            <CardHeader>
              <CardTitle>{draft.id ? 'Edit role' : 'New role'}</CardTitle>
              <CardDescription>
                You can only give permissions you hold yourself. Removing the last
                &quot;roles.manage&quot; from every admin is refused.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                className="max-w-xl space-y-4"
                noValidate
                onSubmit={(e) => {
                  e.preventDefault();
                  submitDraft();
                }}
              >
                <div className="space-y-2">
                  <Label htmlFor="role-name">Name</Label>
                  <Input
                    id="role-name"
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    maxLength={60}
                    className="rounded-xl"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="role-description">Description (optional)</Label>
                  <Input
                    id="role-description"
                    value={draft.description}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                    maxLength={300}
                    className="rounded-xl"
                  />
                </div>
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">Permissions</legend>
                  {catalogueQuery.isError ? (
                    <p className="text-sm text-red-600">Could not load the permission list.</p>
                  ) : null}
                  {catalogue.map((p) => {
                    const holdable =
                      canGiveRole(permissions.held, [p.code]) || draft.permissions.includes(p.code);
                    const id = `perm-${p.code}`;
                    return (
                      <div key={p.code} className="flex items-start gap-3">
                        <Checkbox
                          id={id}
                          checked={draft.permissions.includes(p.code)}
                          disabled={!holdable}
                          onCheckedChange={() => togglePermission(p.code)}
                        />
                        <Label htmlFor={id} className="space-y-0.5 font-normal">
                          <span className="block font-medium">{p.code}</span>
                          <span className="block text-xs text-black/55">
                            {p.description}
                            {holdable ? '' : ' (you do not hold this permission)'}
                          </span>
                        </Label>
                      </div>
                    );
                  })}
                </fieldset>
                <div className="flex gap-2">
                  <Button type="submit" className="rounded-xl" disabled={saveMutation.isPending}>
                    {saveMutation.isPending ? 'Saving…' : 'Save role'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="rounded-xl"
                    onClick={() => {
                      setDraft(null);
                      setError(null);
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </AdminShell>
  );
}
