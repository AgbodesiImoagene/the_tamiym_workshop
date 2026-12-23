'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Button } from '@tamiym/ui';
import type { ModerationStatus } from '@/lib/designs';

/**
 * TTW-391: the decision buttons of the design and media queues, on a list row and on a detail
 * page. The caller passes only its own API call (`onModerate`) and the word for what is judged.
 */

export type ModerationDecision = 'APPROVED' | 'REJECTED' | 'FLAGGED';

/** The API accepts at most this many characters in `notes`. */
export const MODERATION_NOTES_MAX = 1000;

/** `notes`: text to store, `null` to clear the stored notes, `undefined` to leave them as they are. */
type OnModerate = (status: ModerationDecision, notes?: string | null) => Promise<unknown>;

function messageOf(err: unknown, noun: string) {
  const message = (err as { message?: unknown } | null)?.message;
  return typeof message === 'string' && message.trim()
    ? message
    : `Could not update this ${noun}. Please try again.`;
}

/** State shared by the row and the panel: which call is running, the error, the reject form. */
function useDecision(noun: string, onModerate: OnModerate, onDone?: () => void) {
  const [loading, setLoading] = useState<ModerationDecision | null>(null);
  const [error, setError] = useState<string | null>(null);

  /** Returns true when the API accepted the decision. */
  const decide = async (status: ModerationDecision, notes?: string | null) => {
    if (loading) return false;
    setLoading(status);
    setError(null);
    try {
      await onModerate(status, notes);
      onDone?.();
      return true;
    } catch (err) {
      setError(messageOf(err, noun));
      return false;
    } finally {
      setLoading(null);
    }
  };
  return { loading, error, decide, clearError: () => setError(null) };
}

function ErrorMessage({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-sm text-red-600">
      {error}
    </p>
  );
}

/** Asks why the item is rejected. The reason is required, and is stored as the notes. */
function RejectForm({
  busy,
  onConfirm,
  onCancel,
}: {
  busy: boolean;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
  // One id per form: a list shows many rows, and two open forms must not share a label target.
  const id = `${useId()}-reject-reason`;
  const field = useRef<HTMLTextAreaElement>(null);
  // The form opens under the Reject button: move the keyboard there so it is not lost.
  useEffect(() => field.current?.focus(), []);
  return (
    <div className="w-full space-y-2 rounded-xl border border-red-200 bg-red-50/50 p-3">
      <label htmlFor={id} className="text-xs font-medium text-foreground">
        Rejection reason
      </label>
      <textarea
        id={id}
        ref={field}
        rows={2}
        value={reason}
        maxLength={MODERATION_NOTES_MAX}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Why is this being rejected? (kept for the team, not shown to the user)"
        className="w-full resize-none rounded-lg border border-border bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
      />
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="destructive"
          disabled={busy || !reason.trim()}
          onClick={() => onConfirm(reason.trim())}
        >
          {busy ? 'Rejecting…' : 'Confirm rejection'}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

// ─── List row ─────────────────────────────────────────────────────────────────

export function ModerationRowActions({
  status,
  noun,
  onModerate,
  onDone,
}: {
  status: ModerationStatus;
  noun: string;
  onModerate: OnModerate;
  onDone?: () => void;
}) {
  const { loading, error, decide, clearError } = useDecision(noun, onModerate, onDone);
  const [rejecting, setRejecting] = useState(false);
  const rejectButton = useRef<HTMLButtonElement>(null);
  const busy = loading !== null;

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex gap-2">
        {status !== 'FLAGGED' && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => decide('FLAGGED')}>
            {loading === 'FLAGGED' ? '…' : 'Flag'}
          </Button>
        )}
        {status !== 'APPROVED' && (
          <Button size="sm" variant="default" disabled={busy} onClick={() => decide('APPROVED')}>
            {loading === 'APPROVED' ? '…' : 'Approve'}
          </Button>
        )}
        {status !== 'REJECTED' && (
          <Button
            size="sm"
            variant="destructive"
            ref={rejectButton}
            disabled={busy}
            onClick={() => {
              clearError();
              setRejecting(true);
            }}
          >
            Reject
          </Button>
        )}
      </div>
      {rejecting && (
        <RejectForm
          busy={loading === 'REJECTED'}
          onCancel={() => {
            clearError();
            setRejecting(false);
            rejectButton.current?.focus();
          }}
          onConfirm={async (reason) => {
            if (await decide('REJECTED', reason)) setRejecting(false);
          }}
        />
      )}
      <ErrorMessage error={error} />
    </div>
  );
}

// ─── Detail page ──────────────────────────────────────────────────────────────

export function ModerationDecisionPanel({
  status,
  noun,
  initialNotes,
  notesLabel = 'Notes and rejection reason (visible to ops, not the user)',
  notesPlaceholder = 'Context for the team…',
  onModerate,
  onDone,
}: {
  status: ModerationStatus;
  noun: string;
  initialNotes: string;
  notesLabel?: string;
  notesPlaceholder?: string;
  onModerate: OnModerate;
  onDone?: () => void;
}) {
  const [notes, setNotes] = useState(initialNotes);
  const [rejecting, setRejecting] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const { loading, error, decide, clearError } = useDecision(noun, onModerate, onDone);
  const rejectButton = useRef<HTMLButtonElement>(null);
  const statusLine = useRef<HTMLParagraphElement>(null);
  const notesField = useRef<HTMLTextAreaElement>(null);
  // Focus the confirmation button when it opens ready to use (the notes already hold a reason).
  const focusWhenMounted = useCallback((el: HTMLButtonElement | null) => el?.focus(), []);
  const reason = notes.trim();
  // Approve and Flag: the text of the box, or null when the admin emptied notes that existed
  // (clears them), or nothing when there were none and none were typed (leaves them alone).
  const notesToSend = reason || (initialNotes.trim() ? null : undefined);
  const busy = loading !== null;
  const label = noun.charAt(0).toUpperCase() + noun.slice(1);

  // A decision removes the button that had the focus (the reject form closes, or the button
  // disappears with the new status): put the keyboard on the confirmation instead of the page top.
  useEffect(() => {
    if (success) statusLine.current?.focus();
  }, [success]);

  const run = async (decision: ModerationDecision, text: string | null | undefined) => {
    setSuccess(null);
    const done = await decide(decision, text);
    if (done) {
      setRejecting(false);
      const past =
        decision === 'APPROVED' ? 'approved' : decision === 'REJECTED' ? 'rejected' : 'flagged';
      setSuccess(`${label} ${past} successfully.`);
    }
    return done;
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="moderation-notes" className="text-xs font-medium text-muted-foreground">
          {notesLabel}
        </label>
        <textarea
          id="moderation-notes"
          ref={notesField}
          rows={3}
          value={notes}
          maxLength={MODERATION_NOTES_MAX}
          onChange={(e) => setNotes(e.target.value)}
          placeholder={notesPlaceholder}
          className="w-full resize-none rounded-xl border border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
        />
      </div>

      {success && (
        <p
          ref={statusLine}
          tabIndex={-1}
          role="status"
          className="text-sm font-medium text-green-600 outline-none"
        >
          {success}
        </p>
      )}

      <div className="flex flex-wrap gap-2 pt-1">
        {status !== 'APPROVED' && (
          <Button onClick={() => run('APPROVED', notesToSend)} disabled={busy} variant="default">
            {loading === 'APPROVED' ? 'Approving…' : 'Approve'}
          </Button>
        )}
        {status !== 'FLAGGED' && (
          <Button onClick={() => run('FLAGGED', notesToSend)} disabled={busy} variant="secondary">
            {loading === 'FLAGGED' ? 'Flagging…' : 'Flag for review'}
          </Button>
        )}
        {status !== 'REJECTED' && (
          <Button
            ref={rejectButton}
            onClick={() => {
              clearError();
              setSuccess(null);
              setRejecting(true);
              // No reason yet: the notes box is where it is written.
              if (!reason) notesField.current?.focus();
            }}
            disabled={busy}
            variant="destructive"
          >
            Reject
          </Button>
        )}
      </div>

      {rejecting && (
        <div
          role="group"
          aria-label="Confirm rejection"
          className="space-y-2 rounded-xl border border-red-200 bg-red-50/50 p-3"
        >
          <p className="text-xs text-foreground">
            Reject this {noun}? The notes above are kept as the reason, for the team and not shown
            to the user.
          </p>
          {!reason && (
            <p className="text-xs font-medium text-red-700">
              A reason is required: write the reason in the notes above.
            </p>
          )}
          <div className="flex gap-2">
            <Button
              ref={focusWhenMounted}
              size="sm"
              variant="destructive"
              disabled={busy || !reason}
              onClick={async () => {
                if (await run('REJECTED', reason)) setRejecting(false);
              }}
            >
              {loading === 'REJECTED' ? 'Rejecting…' : 'Confirm rejection'}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                clearError();
                setRejecting(false);
                rejectButton.current?.focus();
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      <ErrorMessage error={error} />
    </div>
  );
}
