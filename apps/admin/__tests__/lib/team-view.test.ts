/** TTW-318: the Admin team page keeps its view (tab, search, filter, page) in the URL. */
import { TEAM_PAGE_SIZE, buildTeamSearch, parseTeamView, type TeamView } from '@/lib/team-view';

const parse = (qs: string) => parseTeamView(new URLSearchParams(qs));

describe('parseTeamView', () => {
  it('defaults to the Admins tab, no search, all statuses, page 1', () => {
    expect(parse('')).toEqual({ tab: 'admins', q: '', status: 'ALL', page: 1 });
  });

  it('defaults the Invitations tab to the pending filter', () => {
    expect(parse('tab=invitations')).toEqual({
      tab: 'invitations',
      q: '',
      status: 'PENDING',
      page: 1,
    });
  });

  it('reads a full view for each tab', () => {
    expect(parse('tab=admins&q=ada&status=SUSPENDED&page=3')).toEqual({
      tab: 'admins',
      q: 'ada',
      status: 'SUSPENDED',
      page: 3,
    });
    expect(parse('tab=invitations&q=nia&status=EXPIRED&page=2')).toEqual({
      tab: 'invitations',
      q: 'nia',
      status: 'EXPIRED',
      page: 2,
    });
    expect(parse('tab=invitations&status=ALL').status).toBe('ALL');
  });

  it('falls back to defaults for anything hand-edited or invalid', () => {
    expect(parse('tab=roles').tab).toBe('admins');
    // A status of the other tab is not valid here.
    expect(parse('tab=admins&status=PENDING').status).toBe('ALL');
    expect(parse('tab=invitations&status=ACTIVE').status).toBe('PENDING');
    expect(parse('status=DELETED').status).toBe('ALL');
    for (const bad of ['0', '-2', 'x', '1.5', '', '999999999999']) {
      expect(parse(`page=${bad}`).page).toBe(1);
    }
  });

  it('trims the search and keeps it short', () => {
    expect(parse('q=%20%20ada%20').q).toBe('ada');
    expect(parse(`q=${'x'.repeat(500)}`).q).toHaveLength(100);
  });
});

describe('buildTeamSearch', () => {
  const base: TeamView = { tab: 'admins', q: '', status: 'ALL', page: 1 };

  it('writes nothing for the default view', () => {
    expect(buildTeamSearch(base)).toBe('');
  });

  it('writes the tab only when it is not the default', () => {
    expect(buildTeamSearch({ ...base, tab: 'invitations', status: 'PENDING' })).toBe(
      'tab=invitations'
    );
  });

  it('writes only the parts that differ from the defaults', () => {
    expect(buildTeamSearch({ ...base, q: 'ada', status: 'ACTIVE', page: 2 })).toBe(
      'q=ada&status=ACTIVE&page=2'
    );
    expect(buildTeamSearch({ ...base, tab: 'invitations', status: 'ALL' })).toBe(
      'tab=invitations&status=ALL'
    );
  });

  it('round-trips through parseTeamView', () => {
    const views: TeamView[] = [
      base,
      { tab: 'admins', q: 'a b&c', status: 'SUSPENDED', page: 4 },
      { tab: 'invitations', q: 'nia', status: 'EXPIRED', page: 2 },
      { tab: 'invitations', q: '', status: 'ALL', page: 1 },
    ];
    for (const view of views) {
      expect(parseTeamView(new URLSearchParams(buildTeamSearch(view)))).toEqual(view);
    }
  });
});

describe('page size', () => {
  it('is 10, like the Users and Shipping pages', () => {
    expect(TEAM_PAGE_SIZE).toBe(10);
  });
});
