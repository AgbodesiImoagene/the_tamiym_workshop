'use client';

import { REASON_MAX, isValidReason } from '@/components/users/organizer-reason';
import { deleteAccount } from '@/lib/account-deletion';
import { Button, Label, Textarea } from '@tamiym/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

/** TTW-342: the confirmation, with its reason, before an account is deleted. */
export function DeleteAccount({
  user,
  startOpen,
  onDeleted,
}: {
  user: { id: string; email: string };
  /** Opened from the row's Delete action. */
  startOpen: boolean;
  onDeleted: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState(startOpen);
  const [reason, setReason] = useState('');
  const mutation = useMutation({
    mutationFn: () => deleteAccount(user.id, reason.trim()),
    onSuccess: (result) => {
      onDeleted(
        `${user.email} is deleted. It can be restored until ${new Date(result.purgeAfter).toLocaleDateString('en-NG', { dateStyle: 'medium' })}.`
      );
      // Only the lists: the account itself can no longer be read, so the drawer must not.
      void queryClient.invalidateQueries({ queryKey: ['admin-users', 'page'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-users', 'deleted'] });
    },
  });

  if (!asking) {
    return (
      <div className="border-t border-border pt-4">
        <Button
          type="button"
          variant="outline"
          className="rounded-lg text-destructive"
          onClick={() => setAsking(true)}
        >
          Delete account
        </Button>
      </div>
    );
  }
  const id = `delete-reason-${user.id}`;
  return (
    <section aria-label="Delete account" className="space-y-3 border-t border-border pt-4">
      <p className="text-sm">
        {user.email} is signed out everywhere and can no longer sign in. You can restore the account
        for 90 days. After that its personal data and unused files are erased for good.
      </p>
      <div className="space-y-2">
        <Label htmlFor={id}>Reason for deleting</Label>
        <Textarea
          id={id}
          value={reason}
          maxLength={REASON_MAX}
          onChange={(e) => setReason(e.target.value)}
          className="rounded-xl"
          rows={3}
          autoFocus
        />
        <p className="text-xs text-muted-foreground">At least 10 characters.</p>
      </div>
      {mutation.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {mutation.error.message || 'We could not delete this account.'}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button
          type="button"
          variant="destructive"
          className="rounded-lg"
          disabled={!isValidReason(reason) || mutation.isPending}
          onClick={() => mutation.mutate()}
        >
          Delete account
        </Button>
        <Button
          type="button"
          variant="outline"
          className="rounded-lg"
          disabled={mutation.isPending}
          onClick={() => {
            setAsking(false);
            setReason('');
            mutation.reset();
          }}
        >
          Cancel
        </Button>
      </div>
    </section>
  );
}
