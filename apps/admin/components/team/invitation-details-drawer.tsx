'use client';

import { AdminStatusBadge } from '@/components/admin-status-badge';
import { formatAdminDate } from '@/components/admin-shell';
import { DetailItem, DetailList, TeamDetailDrawer } from '@/components/team/team-detail-drawer';
import type { AdminInvitationRow } from '@/lib/dashboard';
import { Button } from '@tamiym/ui';

interface InvitationDetailsDrawerProps {
  invitation: AdminInvitationRow | null;
  /** False when the invitation carries a role above the signed-in admin. */
  canAct: boolean;
  onClose: () => void;
  busy: boolean;
  error: string | null;
  onRevoke: (invitation: AdminInvitationRow) => void;
  onReinvite: (invitation: AdminInvitationRow) => void;
}

function inviterName(inv: AdminInvitationRow) {
  return inv.invitedBy ? `${inv.invitedBy.firstName} ${inv.invitedBy.lastName}`.trim() : '—';
}

/** TTW-319: details of one invitation (with the whole reason), and its Re-invite / Revoke actions. */
export function InvitationDetailsDrawer({
  invitation,
  canAct,
  onClose,
  busy,
  error,
  onRevoke,
  onReinvite,
}: InvitationDetailsDrawerProps) {
  return (
    <TeamDetailDrawer
      open={invitation !== null}
      onClose={onClose}
      title="Invitation details"
      description={invitation?.email ?? ''}
      returnFocusId={invitation?.id ?? ''}
      error={error}
      actions={
        invitation && !canAct ? (
          <p className="text-sm text-black/60">
            This invitation carries a role with permissions you don&apos;t have, so you cannot
            change it.
          </p>
        ) : invitation ? (
          <>
            {invitation.status === 'EXPIRED' && invitation.adminRole ? (
              <Button
                type="button"
                className="rounded-lg"
                disabled={busy}
                onClick={() => onReinvite(invitation)}
              >
                Re-invite
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              className="rounded-lg"
              disabled={busy}
              onClick={() => onRevoke(invitation)}
            >
              Revoke invitation
            </Button>
          </>
        ) : null
      }
    >
      {invitation ? (
        <DetailList>
          <DetailItem label="Name">
            {invitation.firstName} {invitation.lastName}
          </DetailItem>
          <DetailItem label="Status">
            <AdminStatusBadge value={invitation.status} />
          </DetailItem>
          <DetailItem label="Role">{invitation.adminRole?.name ?? 'No role'}</DetailItem>
          <DetailItem label="Invited by">{inviterName(invitation)}</DetailItem>
          <DetailItem label="Reason">{invitation.reason}</DetailItem>
          <DetailItem label="Sent">{formatAdminDate(invitation.createdAt)}</DetailItem>
          <DetailItem label="Expires">{formatAdminDate(invitation.expiresAt)}</DetailItem>
        </DetailList>
      ) : null}
    </TeamDetailDrawer>
  );
}
