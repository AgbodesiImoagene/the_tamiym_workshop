'use client';

import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Button,
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Textarea,
} from '@tamiym/ui';
import type { DesignModeration } from '@/lib/designs';
import {
  APPEAL_STATEMENT_MAX_CHARS,
  appealErrorMessage,
  appealSchema,
  createAppeal,
  withdrawAppeal,
  type AppealValues,
} from '@/lib/moderation-appeals';

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function appealStatusText(appeal: NonNullable<DesignModeration['appeal']>): string {
  switch (appeal.status) {
    case 'PENDING':
      return `Appeal sent on ${formatDate(appeal.createdAt)}. It is waiting for review.`;
    case 'UPHELD':
      return 'Your appeal was reviewed: we kept our decision.';
    case 'OVERTURNED':
      return 'Your appeal was accepted: the decision was changed.';
    case 'WITHDRAWN':
      return 'You withdrew your appeal.';
  }
}

/**
 * TTW-393: under a design card. Why it was rejected or flagged, then appeal, follow and
 * withdraw. Everything shown comes from the API (`design.moderation`); no rule lives here.
 */
export function DesignModerationPanel({
  designName,
  moderation,
}: {
  designName: string;
  moderation: DesignModeration | null | undefined;
}) {
  const queryClient = useQueryClient();
  const [appealOpen, setAppealOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [withdrawError, setWithdrawError] = useState<string | null>(null);

  const form = useForm<AppealValues>({
    resolver: zodResolver(appealSchema),
    defaultValues: { statement: '' },
  });

  const typed = useWatch({ control: form.control, name: 'statement' }) ?? '';

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['my-designs'] });

  const appealMutation = useMutation({
    mutationFn: (values: AppealValues) => createAppeal(moderation!.decisionId, values.statement),
    onSuccess: async () => {
      setAppealOpen(false);
      form.reset();
      await refresh();
    },
    onError: (error) => setSubmitError(appealErrorMessage(error)),
  });

  const withdrawMutation = useMutation({
    mutationFn: (appealId: string) => withdrawAppeal(appealId),
    onSuccess: () => refresh(),
    onError: async (error) => {
      setWithdrawError(appealErrorMessage(error, 'withdraw'));
      await refresh(); // it may have been resolved meanwhile
    },
  });

  if (!moderation) return null;

  const { appeal } = moderation;
  const adverse = moderation.outcome === 'REJECTED' || moderation.outcome === 'FLAGGED';
  const pending = appeal?.status === 'PENDING';
  const final = appeal?.status === 'UPHELD';
  const windowClosed = adverse && !moderation.canAppeal && !pending && !final;

  return (
    <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-3 text-xs">
      {moderation.customerExplanation ? (
        <p className="break-words text-foreground">{moderation.customerExplanation}</p>
      ) : null}
      {appeal ? <p className="text-muted-foreground">{appealStatusText(appeal)}</p> : null}
      {moderation.canAppeal ? (
        <p className="text-muted-foreground">
          You can appeal until {formatDate(moderation.appealableUntil)}.
        </p>
      ) : null}
      {final ? (
        <p className="text-muted-foreground">
          This decision is final: it cannot be appealed again.
        </p>
      ) : null}
      {windowClosed ? (
        <p className="text-muted-foreground">
          Appeal window closed on {formatDate(moderation.appealableUntil)}.
        </p>
      ) : null}
      {withdrawError ? (
        <p role="alert" className="text-destructive">
          {withdrawError}
        </p>
      ) : null}

      {moderation.canAppeal ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            setSubmitError(null);
            setAppealOpen(true);
          }}
        >
          Appeal
        </Button>
      ) : null}
      {pending && appeal ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={withdrawMutation.isPending}
          onClick={() => {
            setWithdrawError(null);
            setWithdrawOpen(true);
          }}
        >
          Withdraw appeal
        </Button>
      ) : null}

      <Dialog open={appealOpen} onOpenChange={setAppealOpen}>
        <DialogContent>
          <form
            noValidate
            onSubmit={form.handleSubmit((values) => {
              setSubmitError(null);
              appealMutation.mutate(values);
            })}
            className="space-y-4"
          >
            <DialogHeader>
              <DialogTitle>Appeal the decision on “{designName}”</DialogTitle>
              <DialogDescription>
                Tell us why you think this decision is wrong. A person will review your message.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-2">
              <Label htmlFor={`appeal-statement-${moderation.decisionId}`}>Your message</Label>
              <Textarea
                id={`appeal-statement-${moderation.decisionId}`}
                rows={5}
                aria-invalid={!!form.formState.errors.statement}
                {...form.register('statement')}
              />
              <div className="flex justify-between text-xs text-muted-foreground">
                <span
                  role={form.formState.errors.statement ? 'alert' : undefined}
                  className="text-destructive"
                >
                  {form.formState.errors.statement?.message}
                </span>
                <span>
                  {typed.length}/{APPEAL_STATEMENT_MAX_CHARS}
                </span>
              </div>
            </div>
            {submitError ? (
              <p role="alert" className="text-sm text-destructive">
                {submitError}
              </p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAppealOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={appealMutation.isPending}>
                {appealMutation.isPending ? 'Sending…' : 'Send appeal'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={withdrawOpen}
        onOpenChange={setWithdrawOpen}
        title="Withdraw this appeal?"
        description="Nobody will review it. You can appeal again while the window is open."
        confirmLabel="Withdraw"
        cancelLabel="Keep appeal"
        onConfirm={() => appeal && withdrawMutation.mutate(appeal.id)}
      />
    </div>
  );
}
