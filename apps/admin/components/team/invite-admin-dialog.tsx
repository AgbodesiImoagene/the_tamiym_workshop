'use client';

import { createAdminInvitation } from '@/lib/dashboard';
import {
  INVITATION_REASON_MAX,
  INVITATION_REASON_MIN,
  invitationFormSchema,
  type InvitationFormInput,
} from '@/lib/admin-invitation-form';
import { canGiveRole, useAdminRoles, useMyAdminPermissions } from '@/lib/admin-permissions';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Input,
  Label,
  Textarea,
} from '@tamiym/ui';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

const EMPTY: InvitationFormInput = {
  email: '',
  firstName: '',
  lastName: '',
  reason: '',
  adminRoleId: '',
};

interface InviteAdminDialogProps {
  /** Called once the API has accepted the invitation, with the address it was sent to. */
  onInvited: (email: string) => void;
}

/**
 * TTW-318: "Invite an admin" as a button and a modal dialog (it used to be an always-visible form).
 * Same fields and rules as before: the API remains the authority and its refusals (existing
 * account, hourly limit, cooldown, cap) are shown as received. Radix provides the focus trap,
 * Escape, the overlay click and the return of focus to the button.
 */
export function InviteAdminDialog({ onInvited }: InviteAdminDialogProps) {
  const [open, setOpen] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const form = useForm<InvitationFormInput>({
    resolver: zodResolver(invitationFormSchema),
    defaultValues: EMPTY,
  });
  const { errors } = form.formState;
  const permissions = useMyAdminPermissions();
  const rolesQuery = useAdminRoles();
  // Only offer roles the signed-in admin could actually grant (the API checks it again).
  const grantableRoles = (rolesQuery.data ?? []).filter((r) =>
    canGiveRole(permissions.held, r.permissions)
  );
  const reasonLength = (useWatch({ control: form.control, name: 'reason' }) ?? '').length;

  const mutation = useMutation({
    mutationFn: createAdminInvitation,
    onSuccess: (_data, input) => {
      setOpen(false);
      form.reset(EMPTY);
      setApiError(null);
      onInvited(input.email);
    },
    onError: (err: Error) => setApiError(err.message || 'Invitation failed'),
  });

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      // A closed dialog never reopens with a half-typed form or an old refusal.
      form.reset(EMPTY);
      setApiError(null);
      mutation.reset();
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" className="rounded-xl">
          Invite an admin
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Invite an admin</DialogTitle>
          <DialogDescription>
            Send a single-use link to a new email address. The person sets a password, then signs in
            and enrols two-factor authentication. Use an address that has no account yet.
          </DialogDescription>
        </DialogHeader>
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          An invitation gives admin access, with the role you choose, once it is accepted. The link
          works once and expires in 3 days. Your reason is kept in the audit log.
        </p>
        <form
          className="space-y-4"
          noValidate
          onSubmit={form.handleSubmit((values) => {
            setApiError(null);
            mutation.mutate(values);
          })}
        >
          <div className="space-y-2">
            <Label htmlFor="invite-email">Email</Label>
            <Input
              id="invite-email"
              type="email"
              autoComplete="off"
              aria-invalid={errors.email ? true : undefined}
              aria-describedby={errors.email ? 'invite-email-error' : undefined}
              className="rounded-xl"
              {...form.register('email')}
            />
            {errors.email ? (
              <p id="invite-email-error" role="alert" className="text-sm text-red-700">
                {errors.email.message}
              </p>
            ) : null}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="invite-first-name">First name</Label>
              <Input
                id="invite-first-name"
                autoComplete="off"
                aria-invalid={errors.firstName ? true : undefined}
                aria-describedby={errors.firstName ? 'invite-first-name-error' : undefined}
                className="rounded-xl"
                {...form.register('firstName')}
              />
              {errors.firstName ? (
                <p id="invite-first-name-error" role="alert" className="text-sm text-red-700">
                  {errors.firstName.message}
                </p>
              ) : null}
            </div>
            <div className="space-y-2">
              <Label htmlFor="invite-last-name">Last name</Label>
              <Input
                id="invite-last-name"
                autoComplete="off"
                aria-invalid={errors.lastName ? true : undefined}
                aria-describedby={errors.lastName ? 'invite-last-name-error' : undefined}
                className="rounded-xl"
                {...form.register('lastName')}
              />
              {errors.lastName ? (
                <p id="invite-last-name-error" role="alert" className="text-sm text-red-700">
                  {errors.lastName.message}
                </p>
              ) : null}
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="invite-role">Role</Label>
            <select
              id="invite-role"
              aria-invalid={errors.adminRoleId ? true : undefined}
              aria-describedby={errors.adminRoleId ? 'invite-role-error' : 'invite-role-hint'}
              className="h-11 w-full rounded-xl border border-black/10 bg-white px-3 text-sm"
              disabled={rolesQuery.isLoading}
              {...form.register('adminRoleId')}
            >
              <option value="">{rolesQuery.isLoading ? 'Loading roles…' : 'Choose a role'}</option>
              {grantableRoles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <p id="invite-role-hint" className="text-xs text-black/55">
              You can only choose a role whose permissions you all hold.
            </p>
            {rolesQuery.isError ? (
              <div className="flex items-center gap-2">
                <p role="alert" className="text-sm text-red-700">
                  Could not load roles.
                </p>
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
            ) : null}
            {errors.adminRoleId ? (
              <p id="invite-role-error" role="alert" className="text-sm text-red-700">
                {errors.adminRoleId.message}
              </p>
            ) : null}
          </div>
          <div className="space-y-2">
            <Label htmlFor="invite-reason">Reason for inviting this person</Label>
            <Textarea
              id="invite-reason"
              rows={3}
              maxLength={INVITATION_REASON_MAX}
              aria-invalid={errors.reason ? true : undefined}
              aria-describedby={errors.reason ? 'invite-reason-error' : 'invite-reason-hint'}
              className="rounded-xl"
              {...form.register('reason')}
            />
            <p id="invite-reason-hint" className="text-xs text-black/55">
              {INVITATION_REASON_MIN}–{INVITATION_REASON_MAX} characters. {reasonLength} /{' '}
              {INVITATION_REASON_MAX}
            </p>
            {errors.reason ? (
              <p id="invite-reason-error" role="alert" className="text-sm text-red-700">
                {errors.reason.message}
              </p>
            ) : null}
          </div>
          {apiError ? (
            <p role="alert" className="text-sm text-red-700">
              {apiError}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="rounded-xl"
              onClick={() => handleOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" className="rounded-xl" disabled={mutation.isPending}>
              {mutation.isPending ? 'Sending…' : 'Send invitation'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
