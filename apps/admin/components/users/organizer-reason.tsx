'use client';

import { Label, Textarea } from '@tamiym/ui';

export const REASON_MIN = 10;
export const REASON_MAX = 500;

export function isValidReason(reason: string) {
  const length = reason.trim().length;
  return length >= REASON_MIN && length <= REASON_MAX;
}

/** TTW-313: why this account is made an organizer. Used in the Users table and its drawer. */
export function OrganizerReasonField({
  id,
  email,
  value,
  onChange,
  autoFocus,
}: {
  id: string;
  email: string;
  value: string;
  onChange: (next: string) => void;
  autoFocus?: boolean;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Reason for making {email} an organizer</Label>
      <Textarea
        id={id}
        value={value}
        autoFocus={autoFocus}
        maxLength={REASON_MAX}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-xl"
        rows={3}
      />
      <p className="text-xs text-muted-foreground">
        {REASON_MIN}–{REASON_MAX} characters. It is kept with the approved organizer application.
      </p>
    </div>
  );
}
