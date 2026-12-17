import type { components } from '@tamiym/types';
import { apiClient } from './api';

/** TTW-111: suspending, reinstating and what a suspension froze. */
export type SuspensionOverview = components['schemas']['SuspensionOverviewDto'];
export type SuspendInput = components['schemas']['SuspendUserDto'];
export type ReinstateInput = components['schemas']['ReinstateUserDto'];
export type ReleaseInput = components['schemas']['ReleaseFrozenDto'];
export type ReleaseResult = components['schemas']['ReleaseResultDto'];
export type OrderPolicy = SuspendInput['orderPolicy'];

const route = (userId: string, action: string) =>
  `/admin/users/${encodeURIComponent(userId)}/${action}`;

export function getSuspensionOverview(userId: string) {
  return apiClient.get<SuspensionOverview>(route(userId, 'suspension'));
}

export function suspendAccount(userId: string, input: SuspendInput) {
  return apiClient.post<SuspensionOverview>(route(userId, 'suspend'), input);
}

export function reinstateAccount(userId: string, input: ReinstateInput) {
  return apiClient.post<ReleaseResult>(route(userId, 'reinstate'), input);
}

export function releaseFrozen(userId: string, input: ReleaseInput) {
  return apiClient.post<ReleaseResult>(route(userId, 'release'), input);
}

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/** What the admin is told before confirming. Empty when nothing is in progress. */
export function openBusinessLines(overview: SuspensionOverview): string[] {
  const lines: string[] = [];
  const active = overview.campaigns.filter((c) => c.status === 'ACTIVE').length;
  if (active) lines.push(`${plural(active, 'active campaign')} will be paused.`);

  const inState = (state: SuspensionOverview['payouts'][number]['state']) =>
    overview.payouts.filter((p) => p.state === state).length;
  const unsent = inState('NOT_SENT');
  if (unsent) {
    lines.push(
      `${plural(unsent, 'payout')} not sent yet will be cancelled. The money stays in the campaign balance.`
    );
  }
  const awaiting = inState('AWAITING_APPROVAL');
  if (awaiting) {
    lines.push(
      `${plural(awaiting, 'manual adjustment')} awaiting approval cannot be approved while suspended.`
    );
  }
  const sent = inState('SENT');
  if (sent) {
    lines.push(
      `${plural(sent, 'payout')} ${sent === 1 ? 'is' : 'are'} already with Paystack and cannot be recalled.`
    );
  }
  const orders = overview.orders.length;
  if (orders) {
    lines.push(
      `${plural(orders, 'paid order')} not yet shipped: choose below what happens to ${orders === 1 ? 'it' : 'them'}.`
    );
  }
  if (overview.unpaidOrderCount) {
    lines.push(
      `${plural(overview.unpaidOrderCount, 'unpaid order')}: campaign orders can no longer be paid.`
    );
  }
  return lines;
}

export function restartFailureText(
  failed: ReleaseResult['failed'],
  titles: Record<string, string>
) {
  return failed.map((item) => `${titles[item.id] ?? item.id}: ${item.message}`).join(' ');
}
