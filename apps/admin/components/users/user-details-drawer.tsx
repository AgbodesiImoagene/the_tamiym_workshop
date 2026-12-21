'use client';

import { fundraisingEnabled } from '@/lib/features';
import { AccountAccess } from '@/components/users/account-access';
import { DeleteAccount } from '@/components/users/delete-account';
import { AdminStatusBadge } from '@/components/admin-status-badge';
import { formatAdminDate } from '@/components/admin-shell';
import { DetailItem, DetailList, TeamDetailDrawer } from '@/components/team/team-detail-drawer';
import { OrganizerReasonField, isValidReason } from '@/components/users/organizer-reason';
import { getAdminUserDetails, type AdminUserDetails } from '@/lib/dashboard';
import { UserRole } from '@tamiym/types';
import { Button } from '@tamiym/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

interface UserDetailsDrawerProps {
  /** The account of the row that was chosen; kept while the drawer closes. */
  user: { id: string; email: string; firstName: string; lastName: string } | null;
  open: boolean;
  onClose: () => void;
  /** The signed-in admin holds `users.manage`. */
  canManage: boolean;
  /** The signed-in admin holds `users.delete`. */
  canDelete: boolean;
  /** The account was deleted from the drawer. */
  onDeleted: (message: string) => void;
  /** The row action that opened the drawer. */
  startWith: 'suspend' | 'reinstate' | 'delete' | null;
  busy: boolean;
  onMakeOrganizer: (id: string, reason: string) => void;
  /** Outcome of a promotion made for this account. */
  error: string | null;
  message: string | null;
}

/** TTW-339: the account drawer of the Users page. */
export function UserDetailsDrawer({
  user,
  open,
  onClose,
  canManage,
  canDelete,
  onDeleted,
  startWith,
  busy,
  onMakeOrganizer,
  error,
  message,
}: UserDetailsDrawerProps) {
  const userId = user?.id ?? '';
  // Once deleted, the account can no longer be read: nothing may ask for it again while the
  // drawer closes. Forgotten at the next opening (the account may have been restored).
  const [deleted, setDeleted] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setDeleted(false);
  }
  const query = useQuery({
    queryKey: ['admin-users', 'detail', userId],
    queryFn: () => getAdminUserDetails(userId),
    enabled: open && userId !== '',
  });
  // A failed re-read (account deleted or turned admin meanwhile) wins over the cached details.
  const details = query.isError ? undefined : query.data;

  return (
    <TeamDetailDrawer
      open={open}
      onClose={onClose}
      title={
        details
          ? `${details.firstName} ${details.lastName}`
          : user
            ? `${user.firstName} ${user.lastName}`
            : 'Account'
      }
      description={details?.email ?? user?.email ?? ''}
      returnFocusId={userId}
      error={error}
      actions={
        fundraisingEnabled &&
        details &&
        canManage &&
        details.status === 'ACTIVE' &&
        details.role === UserRole.CUSTOMER &&
        !message ? (
          <MakeOrganizer
            key={`${details.id}-${open}`}
            user={details}
            busy={busy}
            onConfirm={(reason) => onMakeOrganizer(details.id, reason)}
          />
        ) : undefined
      }
    >
      {message ? (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      ) : null}
      {details ? (
        <>
          <Details details={details} />
          {canManage && !deleted ? (
            <AccountAccess
              key={`${details.id}-${open}-${startWith}`}
              details={details}
              startWith={startWith === 'delete' ? null : startWith}
            />
          ) : null}
          {canDelete && !deleted ? (
            <DeleteAccount
              key={`delete-${details.id}-${open}-${startWith}`}
              user={details}
              startOpen={startWith === 'delete'}
              onDeleted={(message) => {
                setDeleted(true);
                onDeleted(message);
              }}
            />
          ) : null}
        </>
      ) : query.isError ? (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-destructive">
            We could not load this account.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="rounded-lg"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : (
        <p role="status" className="text-sm text-muted-foreground">
          Loading…
        </p>
      )}
    </TeamDetailDrawer>
  );
}

function Details({ details }: { details: AdminUserDetails }) {
  const application = details.organizerApplication;
  return (
    <div className="space-y-6 pb-4">
      <DetailList>
        <DetailItem label="First name">{details.firstName}</DetailItem>
        <DetailItem label="Last name">{details.lastName}</DetailItem>
        <DetailItem label="Phone">{details.phone || 'Not provided'}</DetailItem>
        <DetailItem label="Role">
          {details.role === UserRole.ORGANIZER ? 'Organizer' : 'Customer'}
        </DetailItem>
        <DetailItem label="Status">
          <AdminStatusBadge value={details.status} />
        </DetailItem>
        <DetailItem label="Email confirmed">
          {details.emailVerifiedAt ? formatAdminDate(details.emailVerifiedAt) : 'Not confirmed'}
        </DetailItem>
        <DetailItem label="Joined">{formatAdminDate(details.createdAt)}</DetailItem>
        <DetailItem label="Last sign-in">
          {details.lastLoginAt ? formatAdminDate(details.lastLoginAt) : 'Never'}
        </DetailItem>
      </DetailList>

      <dl className="grid grid-cols-2 gap-3 border-t border-border pt-4">
        <DetailItem label="Orders">{details.counts.orders}</DetailItem>
        {fundraisingEnabled && (
          <DetailItem label="Campaigns">{details.counts.campaigns}</DetailItem>
        )}
        <DetailItem label="Designs">{details.counts.designs}</DetailItem>
        {fundraisingEnabled && <DetailItem label="Payouts">{details.counts.payouts}</DetailItem>}
      </dl>

      {fundraisingEnabled && (
        <div className="border-t border-border pt-4">
          <DetailList>
            <DetailItem label="Organizer application">
              {application ? (
                <div className="space-y-1">
                  <AdminStatusBadge value={application.status} />
                  <p className="font-medium">{application.organisationName}</p>
                  <p>{application.intendedUse}</p>
                  <p className="text-muted-foreground">
                    Submitted {formatAdminDate(application.createdAt)}
                    {application.reviewedAt
                      ? ` · Reviewed ${formatAdminDate(application.reviewedAt)}`
                      : ''}
                  </p>
                  {application.customerVisibleReason ? (
                    <p>Message to the applicant: {application.customerVisibleReason}</p>
                  ) : null}
                </div>
              ) : (
                'None'
              )}
            </DetailItem>
            <DetailItem label="Addresses">
              {details.addresses.length === 0 ? (
                'None'
              ) : (
                <ul className="space-y-3">
                  {details.addresses.map((address) => (
                    <li key={address.id}>
                      <p className="font-medium">
                        {address.recipientName || `${details.firstName} ${details.lastName}`}
                        {address.isDefault ? (
                          <span className="ml-2 text-xs text-muted-foreground">Default</span>
                        ) : null}
                      </p>
                      <p>
                        {[
                          address.addressLine1,
                          address.addressLine2,
                          address.landmark,
                          address.city,
                          address.state,
                          address.postalCode,
                          address.country,
                        ]
                          .filter(Boolean)
                          .join(', ')}
                      </p>
                      {address.phone ? <p>{address.phone}</p> : null}
                    </li>
                  ))}
                </ul>
              )}
            </DetailItem>
          </DetailList>
        </div>
      )}
    </div>
  );
}

/** The drawer's own reason form, so the row's form and this one never share what was typed. */
function MakeOrganizer({
  user,
  busy,
  onConfirm,
}: {
  user: { id: string; email: string };
  busy: boolean;
  onConfirm: (reason: string) => void;
}) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');

  if (!asking) {
    return (
      <Button type="button" className="rounded-lg" onClick={() => setAsking(true)}>
        Make organizer
      </Button>
    );
  }
  return (
    <>
      <OrganizerReasonField
        id={`drawer-reason-${user.id}`}
        email={user.email}
        value={reason}
        onChange={setReason}
        autoFocus
      />
      <Button
        type="button"
        className="rounded-lg"
        disabled={!isValidReason(reason) || busy}
        onClick={() => onConfirm(reason.trim())}
      >
        Confirm
      </Button>
      <Button
        type="button"
        variant="outline"
        className="rounded-lg"
        disabled={busy}
        onClick={() => {
          setAsking(false);
          setReason('');
        }}
      >
        Cancel
      </Button>
    </>
  );
}
