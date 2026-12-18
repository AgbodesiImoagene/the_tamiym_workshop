'use client';

import { AdminShell } from '@/components/admin-shell';
import { RoleFormDrawer, type RoleDraft } from '@/components/team/role-form-drawer';
import {
  createAdminRole,
  deleteAdminRole,
  getAdminPermissionCatalogue,
  getAdminRoles,
  updateAdminRole,
  type AdminRole,
} from '@/lib/dashboard';
import { canGiveRole, useMyAdminPermissions } from '@/lib/admin-permissions';
import { areaLabel, groupPermissions } from '@/lib/role-permissions';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@tamiym/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

const PAGE_SIZE = 10;

const EMPTY_DRAFT: RoleDraft = { id: null, name: '', description: '', permissions: [] };

export default function AdminRolesPage() {
  const queryClient = useQueryClient();
  const permissions = useMyAdminPermissions();
  const canManageRoles = permissions.can('roles.manage');
  const [draft, setDraft] = useState<RoleDraft | null>(null);
  // The form has its own error: the page is hidden behind the drawer.
  const [formError, setFormError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const rolesQuery = useQuery({ queryKey: ['admin-roles'], queryFn: () => getAdminRoles() });
  const catalogueQuery = useQuery({
    queryKey: ['admin-permission-catalogue'],
    queryFn: () => getAdminPermissionCatalogue(),
  });
  const roles = rolesQuery.data ?? [];
  // TTW-348: the API returns every role (other screens need the full list), so pages are cut here.
  const [page, setPage] = useState(1);
  const totalPages = Math.max(1, Math.ceil(roles.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRoles = roles.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const catalogue = catalogueQuery.data ?? [];

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-roles'] });
    void queryClient.invalidateQueries({ queryKey: ['admin-my-permissions'] });
  };

  const saveMutation = useMutation({
    mutationFn: (d: RoleDraft) =>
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
      setFormError(null);
      refresh();
    },
    onError: (err: Error) => setFormError(err.message || 'Could not save the role'),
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

  function openForm(next: RoleDraft, from: HTMLElement) {
    opener.current = from;
    setError(null);
    setFormError(null);
    setDraft(next);
  }

  function submitDraft() {
    if (!draft) return;
    if (draft.name.trim().length < 2) {
      setFormError('Enter a role name (2 to 60 characters).');
      return;
    }
    if (draft.permissions.length === 0) {
      setFormError('Choose at least one permission.');
      return;
    }
    setFormError(null);
    saveMutation.mutate({ ...draft, name: draft.name.trim() });
  }

  return (
    <AdminShell
      activeNav="roles"
      title="Admin roles"
      description="A role is a set of permissions, and each admin has exactly one. A change applies on the admin's next action, without signing in again."
    >
      <div className="space-y-6">
        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : null}

        <Card className="rounded-[1.75rem] border-black/8 shadow-none">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1.5">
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
            </div>
            {canManageRoles ? (
              <Button
                type="button"
                className="shrink-0 rounded-xl"
                onClick={(event) => openForm(EMPTY_DRAFT, event.currentTarget)}
              >
                New role
              </Button>
            ) : null}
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
            {catalogueQuery.isError ? (
              <div className="space-y-2">
                <p className="text-sm text-red-700">Could not load the permission details.</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="rounded-lg"
                  onClick={() => void catalogueQuery.refetch()}
                >
                  Retry details
                </Button>
              </div>
            ) : null}
            {rolesQuery.isError ? (
              <div className="space-y-2">
                <p className="text-sm text-red-700">Could not load roles.</p>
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
              <ul className="space-y-3">
                {pageRoles.map((role: AdminRole) => {
                  const held = new Set(role.permissions);
                  const groups = groupPermissions(catalogue)
                    .map((g) => ({
                      ...g,
                      permissions: g.permissions.filter((p) => held.has(p.code)),
                    }))
                    .filter((g) => g.permissions.length > 0);
                  const areas = [...new Set(role.permissions.map((c) => c.split('.')[0] ?? c))];
                  const editable =
                    canManageRoles &&
                    !role.isSystem &&
                    canGiveRole(permissions.held, role.permissions);
                  const inUse = role.adminCount > 0;
                  return (
                    <li key={role.id} className="space-y-3 rounded-2xl border border-black/8 p-4">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="space-y-1">
                          <div className="font-semibold text-tamiym-blue">
                            {role.name}
                            {role.isSystem ? (
                              <span className="ml-2 rounded-full bg-black/6 px-2 py-0.5 text-xs font-semibold text-black/60">
                                System
                              </span>
                            ) : null}
                          </div>
                          {role.description ? (
                            <p className="text-sm text-black/60">{role.description}</p>
                          ) : null}
                          <p className="text-xs text-black/55">
                            {role.adminCount} {role.adminCount === 1 ? 'admin' : 'admins'} ·{' '}
                            {role.permissions.length}
                            {catalogue.length ? ` of ${catalogue.length}` : ''}{' '}
                            {role.permissions.length === 1 ? 'permission' : 'permissions'}
                          </p>
                        </div>
                        {editable ? (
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
                                onClick={(event) =>
                                  openForm(
                                    {
                                      id: role.id,
                                      name: role.name,
                                      description: role.description,
                                      permissions: role.permissions,
                                    },
                                    event.currentTarget
                                  )
                                }
                              >
                                Edit
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="rounded-lg"
                                aria-label={`Delete ${role.name}`}
                                aria-describedby={inUse ? `in-use-${role.id}` : undefined}
                                disabled={inUse}
                                onClick={() => setConfirmDeleteId(role.id)}
                              >
                                Delete
                              </Button>
                            </div>
                          )
                        ) : null}
                      </div>
                      {editable && inUse ? (
                        <p id={`in-use-${role.id}`} className="text-xs text-black/55">
                          To delete this role, first give its admins another role.
                        </p>
                      ) : null}
                      <div className="flex flex-wrap gap-1.5">
                        {areas.map((area) => (
                          <span
                            key={area}
                            className="rounded-full border border-black/8 bg-[#f7f9fc] px-2.5 py-1 text-xs text-black/70"
                          >
                            {areaLabel(area)}
                          </span>
                        ))}
                      </div>
                      {groups.length === 0 ? null : (
                        <details className="text-sm">
                          <summary className="cursor-pointer text-xs font-semibold text-tamiym-blue">
                            What this role can do
                          </summary>
                          <div className="mt-3 grid gap-3 sm:grid-cols-2">
                            {groups.map((group) => (
                              <div key={group.area}>
                                <p className="font-semibold">{group.label}</p>
                                {group.permissions.map((p) => (
                                  <p key={p.code} className="mt-1 text-black/70">
                                    {p.description}
                                    <span className="block text-xs text-black/45">{p.code}</span>
                                  </p>
                                ))}
                              </div>
                            ))}
                          </div>
                        </details>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {roles.length > PAGE_SIZE ? (
              <nav
                aria-label="Role list pagination"
                className="flex items-center justify-between gap-3 pt-4"
              >
                <Button
                  variant="outline"
                  onClick={() => setPage(Math.max(currentPage - 1, 1))}
                  disabled={currentPage <= 1}
                >
                  Previous
                </Button>
                <p className="text-xs text-muted-foreground" aria-live="polite">
                  Page {currentPage} of {totalPages} · {roles.length} role(s)
                </p>
                <Button
                  variant="outline"
                  onClick={() => setPage(Math.min(currentPage + 1, totalPages))}
                  disabled={currentPage >= totalPages}
                >
                  Next
                </Button>
              </nav>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <RoleFormDrawer
        draft={canManageRoles ? draft : null}
        onChange={setDraft}
        onClose={() => {
          setDraft(null);
          setFormError(null);
        }}
        onSubmit={submitDraft}
        catalogue={catalogue}
        catalogueError={catalogueQuery.isError}
        onRetryCatalogue={() => void catalogueQuery.refetch()}
        held={permissions.held}
        error={formError}
        saving={saveMutation.isPending}
        returnFocusTo={() => opener.current}
      />
    </AdminShell>
  );
}
