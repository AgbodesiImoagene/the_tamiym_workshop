'use client';

import { formatAdminDate } from '@/components/admin-shell';
import { REASON_MAX, REASON_MIN, isValidReason } from '@/components/users/organizer-reason';
import {
  getSuspensionOverview,
  openBusinessLines,
  reinstateAccount,
  releaseFrozen,
  restartFailureText,
  suspendAccount,
  type OrderPolicy,
  type ReleaseResult,
  type SuspensionOverview,
} from '@/lib/account-suspension';
import { updateAdminUserRole, type AdminUserDetails } from '@/lib/dashboard';
import { UserRole } from '@tamiym/types';
import { Button, Label, Textarea } from '@tamiym/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

type Panel = 'suspend' | 'reinstate' | 'demote' | null;

const money = (amount: string) => `NGN ${amount}`;

/**
 * TTW-111: the account access part of the drawer: suspend, reinstate, restart what stayed
 * frozen, and turn an organizer back into a customer. Only for `users.manage`.
 */
export function AccountAccess({
  details,
  startWith,
}: {
  details: AdminUserDetails;
  /** The row action that opened the drawer. */
  startWith: 'suspend' | 'reinstate' | null;
}) {
  const queryClient = useQueryClient();
  const userId = details.id;
  const suspended = details.status === 'SUSPENDED';
  const [panel, setPanel] = useState<Panel>(startWith);
  const [notice, setNotice] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const overviewQuery = useQuery({
    queryKey: ['admin-users', 'suspension', userId],
    queryFn: () => getSuspensionOverview(userId),
    // What can be frozen or restarted must be current when the admin decides.
    staleTime: 0,
  });
  const overview = overviewQuery.data;

  function done(text: string) {
    setPanel(null);
    setProblem(null);
    setNotice(text);
    void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
  }

  function failed(error: Error) {
    setNotice(null);
    setProblem(error.message || 'We could not update this account.');
    void queryClient.invalidateQueries({ queryKey: ['admin-users'] });
  }

  function restarted(result: ReleaseResult, lead: string) {
    const titles = Object.fromEntries(
      (overview?.frozen.campaigns ?? []).map((c) => [c.id, c.title])
    );
    done(lead);
    if (result.failed.length > 0) {
      setProblem(`Not restarted. ${restartFailureText(result.failed, titles)}`);
    }
  }

  function open(next: Panel) {
    setNotice(null);
    setProblem(null);
    setPanel(next);
  }

  return (
    <section aria-label="Account access" className="space-y-3 border-t border-border pt-4">
      <h3 className="text-sm font-semibold">Account access</h3>
      {notice ? (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      ) : null}
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : null}

      {overviewQuery.isError ? (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-destructive">
            We could not load what is in progress on this account.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="rounded-lg"
            onClick={() => void overviewQuery.refetch()}
          >
            Retry
          </Button>
        </div>
      ) : !overview ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading…
        </p>
      ) : suspended ? (
        <>
          {overview.suspension ? (
            <p className="text-sm">
              Suspended on {formatAdminDate(overview.suspension.suspendedAt)}. Reason:{' '}
              {overview.suspension.reason}
            </p>
          ) : (
            <p className="text-sm">This account is suspended.</p>
          )}
          <FrozenList overview={overview} />
          {panel === 'reinstate' ? (
            <Reinstate
              userId={userId}
              overview={overview}
              onDone={(result) => restarted(result, 'The suspension is lifted.')}
              onError={failed}
              onCancel={() => open(null)}
            />
          ) : (
            <Button type="button" className="rounded-lg" onClick={() => open('reinstate')}>
              Reinstate account
            </Button>
          )}
        </>
      ) : (
        <>
          {overview.frozen.campaigns.length + overview.frozen.orders.length > 0 ? (
            <StillFrozen
              userId={userId}
              overview={overview}
              onDone={(result) => restarted(result, 'The selected items were restarted.')}
              onError={failed}
            />
          ) : null}
          {panel === 'suspend' ? (
            <Suspend
              userId={userId}
              overview={overview}
              onDone={() => done('The account is suspended.')}
              onError={failed}
              onCancel={() => open(null)}
            />
          ) : panel === 'demote' ? (
            <Demote
              userId={userId}
              blockers={overview.demotionBlockers}
              onDone={() => done('The account is a customer again.')}
              onError={failed}
              onCancel={() => open(null)}
            />
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                className="rounded-lg"
                onClick={() => open('suspend')}
              >
                Suspend account
              </Button>
              {details.role === UserRole.ORGANIZER ? (
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-lg"
                  onClick={() => open('demote')}
                >
                  Make customer
                </Button>
              ) : null}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function ReasonInput({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Textarea
        id={id}
        value={value}
        maxLength={REASON_MAX}
        onChange={(e) => onChange(e.target.value)}
        className="rounded-xl"
        rows={3}
      />
      <p className="text-xs text-muted-foreground">
        {REASON_MIN}–{REASON_MAX} characters. It is kept in the activity log.
      </p>
    </div>
  );
}

function FormButtons({
  confirmLabel,
  disabled,
  busy,
  onConfirm,
  onCancel,
}: {
  confirmLabel: string;
  disabled: boolean;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" className="rounded-lg" disabled={disabled || busy} onClick={onConfirm}>
        {confirmLabel}
      </Button>
      <Button
        type="button"
        variant="outline"
        className="rounded-lg"
        disabled={busy}
        onClick={onCancel}
      >
        Cancel
      </Button>
    </div>
  );
}

function Suspend({
  userId,
  overview,
  onDone,
  onError,
  onCancel,
}: {
  userId: string;
  overview: SuspensionOverview;
  onDone: () => void;
  onError: (error: Error) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
  const [policy, setPolicy] = useState<OrderPolicy | null>(null);
  const lines = openBusinessLines(overview);
  const mutation = useMutation({
    mutationFn: (orderPolicy: OrderPolicy) =>
      suspendAccount(userId, { reason: reason.trim(), orderPolicy }),
    onSuccess: onDone,
    onError,
  });

  return (
    <div className="space-y-3">
      <p className="text-sm">
        The person is signed out everywhere and cannot sign in again until reinstated. Nothing is
        deleted.
      </p>
      {lines.length > 0 ? (
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Nothing is in progress on this account.</p>
      )}
      {/* Asked every time: a payment already open can still arrive after the suspension. */}
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Paid orders not yet shipped</legend>
        {(
          [
            ['DELIVER', 'Deliver them as usual'],
            ['FREEZE', 'Freeze them: no preparation, no shipping'],
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name={`order-policy-${userId}`}
              value={value}
              checked={policy === value}
              onChange={() => setPolicy(value)}
            />
            {label}
          </label>
        ))}
      </fieldset>
      <ReasonInput
        id={`suspend-reason-${userId}`}
        label="Reason for suspending this account"
        value={reason}
        onChange={setReason}
      />
      <FormButtons
        confirmLabel="Confirm suspension"
        disabled={!isValidReason(reason) || policy === null}
        busy={mutation.isPending}
        onConfirm={() => policy && mutation.mutate(policy)}
        onCancel={onCancel}
      />
    </div>
  );
}

/** What was frozen and has no restart action: cancelled and held payouts. */
function FrozenList({ overview }: { overview: SuspensionOverview }) {
  const { campaigns, orders, payouts } = overview.frozen;
  if (campaigns.length + orders.length + payouts.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing was frozen.</p>;
  }
  return (
    <div className="space-y-2 text-sm">
      {payouts.length > 0 ? (
        <Group title="Payouts stopped">
          {payouts.map((p) => (
            <li key={p.id}>
              {money(p.amount)} · {p.campaignTitle} ·{' '}
              {p.status === 'CANCELLED'
                ? 'cancelled, paid again by a later run'
                : p.status.replaceAll('_', ' ').toLowerCase()}
            </li>
          ))}
        </Group>
      ) : null}
      {campaigns.length > 0 ? (
        <Group title="Campaigns paused">
          {campaigns.map((c) => (
            <li key={c.id}>{c.title}</li>
          ))}
        </Group>
      ) : null}
      {orders.length > 0 ? (
        <Group title="Orders frozen">
          {orders.map((o) => (
            <li key={o.id}>{orderText(o)}</li>
          ))}
        </Group>
      ) : null}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="font-medium">{title}</p>
      <ul className="list-disc space-y-1 pl-5">{children}</ul>
    </div>
  );
}

function orderText(order: SuspensionOverview['frozen']['orders'][number]) {
  const kind = order.relation === 'PURCHASE' ? 'Own purchase' : 'Campaign order';
  return `${kind} #${order.id.slice(-6)} · ${money(order.totalAmount)}`;
}

/** The boxes start empty: nothing restarts unless the admin picks it. */
function useSelection(overview: SuspensionOverview) {
  const [campaignIds, setCampaignIds] = useState<string[]>([]);
  const [orderIds, setOrderIds] = useState<string[]>([]);
  const toggle = (set: typeof setCampaignIds, id: string) =>
    set((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));
  const fields = (
    <div className="space-y-3">
      {overview.frozen.campaigns.length > 0 ? (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Campaigns to restart</legend>
          {overview.frozen.campaigns.map((c) => (
            <label key={c.id} className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                disabled={!c.resumable}
                checked={campaignIds.includes(c.id)}
                onChange={() => toggle(setCampaignIds, c.id)}
              />
              <span>
                {c.title}
                {c.resumable ? null : (
                  <span className="block text-xs text-muted-foreground">
                    Its end date has passed, so it cannot be restarted.
                  </span>
                )}
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}
      {overview.frozen.orders.length > 0 ? (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Orders to release</legend>
          {overview.frozen.orders.map((o) => (
            <label key={o.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={orderIds.includes(o.id)}
                onChange={() => toggle(setOrderIds, o.id)}
              />
              {orderText(o)}
            </label>
          ))}
        </fieldset>
      ) : null}
    </div>
  );
  return { campaignIds, orderIds, fields };
}

function Reinstate({
  userId,
  overview,
  onDone,
  onError,
  onCancel,
}: {
  userId: string;
  overview: SuspensionOverview;
  onDone: (result: ReleaseResult) => void;
  onError: (error: Error) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
  const { campaignIds, orderIds, fields } = useSelection(overview);
  const mutation = useMutation({
    mutationFn: () => reinstateAccount(userId, { reason: reason.trim(), campaignIds, orderIds }),
    onSuccess: onDone,
    onError,
  });

  return (
    <div className="space-y-3">
      <p className="text-sm">
        The person can sign in again. Only what you tick restarts; the rest stays frozen and can be
        restarted later.
      </p>
      {fields}
      <ReasonInput
        id={`reinstate-reason-${userId}`}
        label="Reason for reinstating this account"
        value={reason}
        onChange={setReason}
      />
      <FormButtons
        confirmLabel="Confirm reinstatement"
        disabled={!isValidReason(reason)}
        busy={mutation.isPending}
        onConfirm={() => mutation.mutate()}
        onCancel={onCancel}
      />
    </div>
  );
}

function StillFrozen({
  userId,
  overview,
  onDone,
  onError,
}: {
  userId: string;
  overview: SuspensionOverview;
  onDone: (result: ReleaseResult) => void;
  onError: (error: Error) => void;
}) {
  const { campaignIds, orderIds, fields } = useSelection(overview);
  const mutation = useMutation({
    mutationFn: () => releaseFrozen(userId, { campaignIds, orderIds }),
    onSuccess: onDone,
    onError,
  });

  return (
    <div className="space-y-3">
      <p className="text-sm">Still frozen since an earlier suspension.</p>
      {fields}
      <Button
        type="button"
        className="rounded-lg"
        disabled={campaignIds.length + orderIds.length === 0 || mutation.isPending}
        onClick={() => mutation.mutate()}
      >
        Restart selected
      </Button>
    </div>
  );
}

function Demote({
  userId,
  blockers,
  onDone,
  onError,
  onCancel,
}: {
  userId: string;
  blockers: string[];
  onDone: () => void;
  onError: (error: Error) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
  const mutation = useMutation({
    mutationFn: () => updateAdminUserRole(userId, UserRole.CUSTOMER, reason.trim()),
    onSuccess: onDone,
    onError,
  });

  if (blockers.length > 0) {
    return (
      <div className="space-y-3">
        <p className="text-sm">This organizer cannot become a customer yet:</p>
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {blockers.map((blocker) => (
            <li key={blocker}>{blocker}</li>
          ))}
        </ul>
        <Button type="button" variant="outline" className="rounded-lg" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-sm">
        The person is signed out, loses organizer access and has to apply again to get it back.
      </p>
      <ReasonInput
        id={`demote-reason-${userId}`}
        label="Reason for making this account a customer"
        value={reason}
        onChange={setReason}
      />
      <FormButtons
        confirmLabel="Confirm change"
        disabled={!isValidReason(reason)}
        busy={mutation.isPending}
        onConfirm={() => mutation.mutate()}
        onCancel={onCancel}
      />
    </div>
  );
}
