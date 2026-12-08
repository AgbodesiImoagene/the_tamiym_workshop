'use client';

import { AdminStatusBadge } from '@/components/admin-status-badge';
import { formatAdminDate } from '@/components/admin-shell';
import { DetailItem, DetailList, TeamDetailDrawer } from '@/components/team/team-detail-drawer';
import type { AdminTeamMember } from '@/lib/dashboard';
import { Button } from '@tamiym/ui';

interface AdminDetailsDrawerProps {
  admin: AdminTeamMember | null;
  onClose: () => void;
  /** The signed-in admin: they can never remove their own access. */
  isSelf: boolean;
  /** True when the signed-in admin may change or delete this one (never before we know who we are). */
  canManage: boolean;
  /** Roles the signed-in admin may give. */
  assignableRoles: ReadonlyArray<{ id: string; name: string }>;
  onAssignRole: (admin: AdminTeamMember, roleId: string) => void;
  busy: boolean;
  error: string | null;
  onRemove: (admin: AdminTeamMember) => void;
}

/** TTW-319: details of one admin, and the only place to delete their account (removing an admin deletes the account). */
export function AdminDetailsDrawer({
  admin,
  onClose,
  isSelf,
  canManage,
  assignableRoles,
  onAssignRole,
  busy,
  error,
  onRemove,
}: AdminDetailsDrawerProps) {
  return (
    <TeamDetailDrawer
      open={admin !== null}
      onClose={onClose}
      title="Admin details"
      description={admin?.email ?? ''}
      returnFocusId={admin?.id ?? ''}
      error={error}
      actions={
        admin && isSelf ? (
          <p className="text-sm text-black/60">
            This is your own account, so you cannot delete it here.
          </p>
        ) : admin && canManage ? (
          <Button
            type="button"
            variant="outline"
            className="rounded-lg"
            disabled={busy}
            onClick={() => onRemove(admin)}
          >
            Delete admin account
          </Button>
        ) : null
      }
    >
      {admin ? (
        <DetailList>
          <DetailItem label="Name">
            {admin.firstName} {admin.lastName}
          </DetailItem>
          <DetailItem label="Role">
            {canManage && !isSelf ? (
              <select
                aria-label={`Role of ${admin.email}`}
                value={admin.adminRole?.id ?? ''}
                disabled={busy}
                onChange={(e) => e.target.value && onAssignRole(admin, e.target.value)}
                className="h-9 w-full rounded-lg border border-black/10 bg-white px-2 text-sm"
              >
                {admin.adminRole ? null : <option value="">No role</option>}
                {assignableRoles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            ) : (
              (admin.adminRole?.name ?? 'No role')
            )}
          </DetailItem>
          <DetailItem label="Status">
            <AdminStatusBadge value={admin.status} />
          </DetailItem>
          <DetailItem label="Two-factor">
            <AdminStatusBadge value={admin.mfaEnabled ? 'ENABLED' : 'NOT_SET_UP'} />
          </DetailItem>
          <DetailItem label="Last sign-in">
            {admin.lastLoginAt ? formatAdminDate(admin.lastLoginAt) : 'Never'}
          </DetailItem>
          <DetailItem label="Joined">{formatAdminDate(admin.createdAt)}</DetailItem>
        </DetailList>
      ) : null}
    </TeamDetailDrawer>
  );
}
