'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminShell } from '@/components/admin-shell';
import { ModerationAccessGate } from '@/components/moderation-access-gate';
import { ModerationQueueNav } from '@/components/moderation-queue-nav';
import { MODERATION_STATUS_BADGE } from '@/lib/designs';
import {
  ACTOR_LABELS,
  APPEAL_NOTES_MAX_CHARS,
  APPEAL_OWNER_MESSAGE_MAX_CHARS,
  APPEAL_STATUS_BADGE,
  OUTCOME_LABELS,
  SUBJECT_TYPE_LABELS,
  appealErrorMessage,
  buildResolveInput,
  getAdminAppeal,
  isStaleAppealError,
  ownerName,
  reasonCodeLabel,
  resolveAdminAppeal,
  subjectReviewHref,
  type AdminAppealDetail,
  type AppealDecisionDetail,
  type AppealOutcome,
  type AppealResolution,
} from '@/lib/moderation-appeals';
import type { ApiError } from '@/lib/api';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ConfirmDialog,
  EmptyState,
  Label,
  Skeleton,
  Textarea,
} from '@tamiym/ui';

function formatDate(iso: string) {
  return new Intl.DateTimeFormat('en-NG', { dateStyle: 'long', timeStyle: 'short' }).format(
    new Date(iso)
  );
}

/** Reviewer notes saved with a decision (admin-only), when there are any. */
function internalNotes(decision: AppealDecisionDetail): string | null {
  const evidence = decision.internalEvidence;
  if (evidence && typeof evidence === 'object' && 'notes' in evidence) {
    const notes = (evidence as { notes?: unknown }).notes;
    if (typeof notes === 'string' && notes.trim()) return notes;
  }
  return null;
}

function OutcomeBadge({ outcome }: { outcome: AppealDecisionDetail['outcome'] }) {
  const badge = MODERATION_STATUS_BADGE[outcome];
  return <Badge variant={badge.variant}>{OUTCOME_LABELS[outcome]}</Badge>;
}

function DecisionLine({ decision }: { decision: AppealDecisionDetail }) {
  return (
    <div className="space-y-1 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <OutcomeBadge outcome={decision.outcome} />
        <span className="text-muted-foreground">
          {ACTOR_LABELS[decision.actorKind]} · {formatDate(decision.createdAt)}
        </span>
      </div>
      {decision.reasonCodes.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Reason: {decision.reasonCodes.map(reasonCodeLabel).join(', ')}
        </p>
      )}
    </div>
  );
}

// ─── Resolve form ─────────────────────────────────────────────────────────────

const OVERTURN_OUTCOMES: { value: AppealOutcome; label: string }[] = [
  { value: 'APPROVED', label: 'Approved' },
  { value: 'FLAGGED', label: 'Flagged for review' },
  { value: 'REJECTED', label: 'Rejected' },
];

function ResolvePanel({
  appeal,
  onResolved,
  onStale,
}: {
  appeal: AdminAppealDetail;
  onResolved: () => void;
  /** The appeal was resolved or withdrawn meanwhile: reload it and keep the explanation on screen. */
  onStale: (message: string) => void;
}) {
  const [resolution, setResolution] = useState<AppealResolution>('UPHELD');
  const [newStatus, setNewStatus] = useState<AppealOutcome>('APPROVED');
  const [reason, setReason] = useState('');
  const [ownerMessage, setOwnerMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const built = buildResolveInput({ resolution, reason, newStatus, ownerMessage });

  const resolve = useMutation({
    mutationFn: () => {
      if (!built.ok) throw new Error(built.error);
      return resolveAdminAppeal(appeal.id, built.body);
    },
    onSuccess: onResolved,
    onError: (err) => {
      const message = appealErrorMessage(err as ApiError);
      if (isStaleAppealError(err as ApiError)) onStale(message);
      else setError(message);
    },
  });

  const overturning = resolution === 'OVERTURNED';
  const subjectName = appeal.subject.label ?? 'this item';

  return (
    <Card>
      <CardHeader>
        <CardTitle>Resolve this appeal</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-muted-foreground">Decision</legend>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name="resolution"
              checked={resolution === 'UPHELD'}
              onChange={() => setResolution('UPHELD')}
              className="mt-1"
            />
            <span>
              Uphold the decision
              <span className="block text-xs text-muted-foreground">
                The {OUTCOME_LABELS[appeal.decision.outcome].toLowerCase()} decision stays.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name="resolution"
              checked={overturning}
              onChange={() => setResolution('OVERTURNED')}
              className="mt-1"
            />
            <span>
              Overturn the decision
              <span className="block text-xs text-muted-foreground">
                A new decision replaces it. The old one stays in the history.
              </span>
            </span>
          </label>
        </fieldset>

        {overturning && (
          <div className="space-y-1.5">
            <Label htmlFor="appeal-new-status">New outcome</Label>
            <select
              id="appeal-new-status"
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as AppealOutcome)}
              className="h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
            >
              {OVERTURN_OUTCOMES.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="appeal-reason">Reason (internal, required)</Label>
          <Textarea
            id="appeal-reason"
            rows={3}
            maxLength={APPEAL_NOTES_MAX_CHARS}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why you uphold or overturn the decision. The owner does not see this."
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="appeal-owner-message">Message to the owner (optional)</Label>
          <Textarea
            id="appeal-owner-message"
            rows={2}
            maxLength={APPEAL_OWNER_MESSAGE_MAX_CHARS}
            value={ownerMessage}
            onChange={(e) => setOwnerMessage(e.target.value)}
            placeholder="Shown to the owner. Leave empty to use the standard wording."
          />
        </div>

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <Button
          disabled={resolve.isPending}
          onClick={() => {
            setError(null);
            if (!built.ok) {
              setError(built.error);
              return;
            }
            setConfirmOpen(true);
          }}
        >
          Resolve appeal
        </Button>
      </CardContent>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={overturning ? 'Overturn this decision?' : 'Uphold this decision?'}
        description={
          overturning
            ? `${subjectName} will be marked ${OUTCOME_LABELS[newStatus].toLowerCase()} and the owner is told. This cannot be undone.`
            : `${subjectName} keeps its ${OUTCOME_LABELS[appeal.decision.outcome].toLowerCase()} status and the owner is told. This cannot be undone.`
        }
        confirmLabel="Confirm"
        destructive={!overturning}
        onConfirm={() => resolve.mutate()}
      />
    </Card>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

function AppealDetail({
  appeal,
  onResolved,
}: {
  appeal: AdminAppealDetail;
  onResolved: () => void;
}) {
  const statusBadge = APPEAL_STATUS_BADGE[appeal.status];
  const subject = appeal.subject;
  const notes = internalNotes(appeal.decision);
  const [justResolved, setJustResolved] = useState(false);
  const [staleMessage, setStaleMessage] = useState<string | null>(null);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Appeal</CardTitle>
              <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="text-xs text-muted-foreground">
              {ownerName(appeal.owner)}
              {appeal.owner ? ` · ${appeal.owner.email}` : ''}
              {' · sent '}
              {formatDate(appeal.createdAt)}
            </p>
            <p className="whitespace-pre-wrap rounded-xl bg-muted px-4 py-3">{appeal.statement}</p>
            {appeal.reviewedAt && (
              <p className="text-xs text-muted-foreground">
                Reviewed {formatDate(appeal.reviewedAt)}
              </p>
            )}
            {appeal.withdrawnAt && (
              <p className="text-xs text-muted-foreground">
                Withdrawn {formatDate(appeal.withdrawnAt)}
              </p>
            )}
            {staleMessage && (
              <p role="alert" className="text-sm text-destructive">
                {staleMessage}
              </p>
            )}
            {justResolved && (
              <p role="status" className="text-sm font-medium text-primary">
                Appeal resolved
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Contested {SUBJECT_TYPE_LABELS[subject.type].toLowerCase()}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {subject.label === null ? (
              <p className="text-muted-foreground">
                This {SUBJECT_TYPE_LABELS[subject.type].toLowerCase()} no longer exists.
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{subject.label}</span>
                  {subject.currentStatus && <OutcomeBadge outcome={subject.currentStatus} />}
                </div>
                <Link
                  href={subjectReviewHref(subject)}
                  className="inline-block text-sm font-medium text-primary hover:underline"
                >
                  Open {SUBJECT_TYPE_LABELS[subject.type].toLowerCase()}
                </Link>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Decision under appeal</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <DecisionLine decision={appeal.decision} />
            {appeal.decision.customerExplanation && (
              <p className="text-sm">
                <span className="text-xs font-medium text-muted-foreground">
                  Told to the owner:{' '}
                </span>
                {appeal.decision.customerExplanation}
              </p>
            )}
            {notes && (
              <p className="rounded-xl bg-muted px-4 py-3 text-sm">
                <span className="block text-xs font-medium text-muted-foreground">
                  Reviewer notes (internal)
                </span>
                {notes}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>History</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="space-y-4">
              {appeal.history.map((decision) => (
                <li key={decision.id} className="border-l-2 border-border pl-4">
                  <DecisionLine decision={decision} />
                  {decision.id === appeal.decisionId && (
                    <p className="mt-1 text-xs font-medium text-muted-foreground">Under appeal</p>
                  )}
                  {decision.id === appeal.resolutionDecisionId && (
                    <p className="mt-1 text-xs font-medium text-muted-foreground">
                      Result of this appeal
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </div>

      <div>
        {appeal.status === 'PENDING' ? (
          <ResolvePanel
            appeal={appeal}
            onResolved={() => {
              setStaleMessage(null);
              setJustResolved(true);
              onResolved();
            }}
            onStale={(message) => {
              setJustResolved(false);
              setStaleMessage(message);
              onResolved();
            }}
          />
        ) : (
          <Card>
            <CardContent className="py-6 text-sm text-muted-foreground">
              This appeal is {statusBadge.label.toLowerCase()}. Nothing is left to resolve.
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

function AdminModerationAppealDetailContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['admin-appeal', id],
    queryFn: () => getAdminAppeal(id),
  });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['admin-appeal', id] });
    void queryClient.invalidateQueries({ queryKey: ['admin-appeals'] });
  };

  return (
    <AdminShell
      activeNav="moderation"
      title="Appeal review"
      description="Check the item, the decision and the owner's message, then resolve the appeal."
    >
      <ModerationQueueNav />
      <Link
        href="/admin/moderation/appeals"
        className="mb-4 inline-block text-sm text-muted-foreground hover:text-foreground"
      >
        ← Back to queue
      </Link>

      {query.isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-32 w-full rounded-2xl" />
          <Skeleton className="h-48 w-full rounded-2xl" />
        </div>
      ) : query.isError ? (
        (query.error as ApiError | null)?.statusCode === 404 ? (
          <EmptyState
            title="Appeal not found"
            description="It may have been removed. Go back to the queue."
          />
        ) : (
          <Card>
            <CardContent className="space-y-3 py-12 text-center">
              <p role="alert" className="text-sm text-destructive">
                Failed to load this appeal. Check your connection.
              </p>
              <Button variant="secondary" onClick={() => void query.refetch()}>
                Try again
              </Button>
            </CardContent>
          </Card>
        )
      ) : query.data ? (
        <AppealDetail appeal={query.data} onResolved={refresh} />
      ) : null}
    </AdminShell>
  );
}

/** TTW-392: the screen and its requests exist only for an admin holding `moderation.manage`. */
export default function AdminModerationAppealDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <ModerationAccessGate>
      <AdminModerationAppealDetailContent params={params} />
    </ModerationAccessGate>
  );
}
