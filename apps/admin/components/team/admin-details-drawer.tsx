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
  /** False until we know who the signed-in admin is: nobody is removable before that. */
  canRemove: boolean;
  busy: boolean;
  error: string | null;
  onRemove: (admin: AdminTeamMember) => void;
}

/** TTW-319: details of one admin, and the only place to delete their account (removing an admin deletes the account). */
export function AdminDetailsDrawer({
  admin,
  onClose,
  isSelf,
  canRemove,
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
        ) : admin && canRemove ? (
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
