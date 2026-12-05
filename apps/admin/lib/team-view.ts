/**
 * TTW-318: the view of the Admin team page (tab, search, status filter, page) lives in the URL,
 * so a view can be shared and survives a refresh. Pure functions, unit-tested; anything
 * hand-edited or invalid falls back to the defaults and never breaks the page.
 */
export const TEAM_PAGE_SIZE = 10;

export type TeamTab = 'admins' | 'invitations';
export type AdminStatusFilter = 'ALL' | 'ACTIVE' | 'SUSPENDED';
export type InvitationStatusFilter = 'ALL' | 'PENDING' | 'EXPIRED';

export interface TeamView {
  tab: TeamTab;
  q: string;
  /** Admins: ALL | ACTIVE | SUSPENDED. Invitations: ALL | PENDING | EXPIRED. */
  status: string;
  page: number;
}

const ADMIN_STATUSES = ['ALL', 'ACTIVE', 'SUSPENDED'];
const INVITATION_STATUSES = ['ALL', 'PENDING', 'EXPIRED'];
const SEARCH_MAX = 100;
const PAGE_MAX = 100_000;

export function defaultStatus(tab: TeamTab): string {
  return tab === 'invitations' ? 'PENDING' : 'ALL';
}

export function parseTeamView(params: URLSearchParams): TeamView {
  const tab: TeamTab = params.get('tab') === 'invitations' ? 'invitations' : 'admins';
  const allowed = tab === 'invitations' ? INVITATION_STATUSES : ADMIN_STATUSES;
  const rawStatus = params.get('status') ?? '';
  const status = allowed.includes(rawStatus) ? rawStatus : defaultStatus(tab);
  const rawPage = params.get('page') ?? '';
  const page = /^\d+$/.test(rawPage) ? Number(rawPage) : 1;
  return {
    tab,
    q: (params.get('q') ?? '').trim().slice(0, SEARCH_MAX),
    status,
    page: page >= 1 && page <= PAGE_MAX ? page : 1,
  };
}

/** Query string (without `?`) that reproduces `view`; defaults are left out. */
export function buildTeamSearch(view: TeamView): string {
  const sp = new URLSearchParams();
  if (view.tab !== 'admins') sp.set('tab', view.tab);
  if (view.q.trim()) sp.set('q', view.q.trim());
  if (view.status !== defaultStatus(view.tab)) sp.set('status', view.status);
  if (view.page > 1) sp.set('page', String(view.page));
  return sp.toString();
}
