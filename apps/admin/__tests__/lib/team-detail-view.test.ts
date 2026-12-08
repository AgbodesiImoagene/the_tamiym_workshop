/** TTW-319: the open details drawer of the Admin team page is `?detail=<id>` in the URL. */
import { buildTeamSearch, parseTeamDetail, parseTeamView, type TeamView } from '@/lib/team-view';

const params = (qs: string) => new URLSearchParams(qs);

describe('parseTeamDetail', () => {
  it('is empty when there is no detail', () => {
    expect(parseTeamDetail(params(''))).toBe('');
    expect(parseTeamDetail(params('q=ada&page=2'))).toBe('');
  });

  it('reads a UUID or a cuid-like id', () => {
    expect(parseTeamDetail(params('detail=0b6f2c1e-9a1c-4d6e-8c7a-1f2e3d4c5b6a'))).toBe(
      '0b6f2c1e-9a1c-4d6e-8c7a-1f2e3d4c5b6a'
    );
    expect(parseTeamDetail(params('detail=clx9abc123'))).toBe('clx9abc123');
  });

  it('refuses anything that is not a plain id (it ends up in a CSS selector)', () => {
    for (const bad of ['a b', '"><x', "a'b", 'a]b', '../x', 'x'.repeat(65)]) {
      expect(parseTeamDetail(params(`detail=${encodeURIComponent(bad)}`))).toBe('');
    }
  });
});

describe('buildTeamSearch with a detail', () => {
  const base: TeamView = { tab: 'admins', q: '', status: 'ALL', page: 1 };

  it('writes nothing more when there is no detail (default unchanged)', () => {
    expect(buildTeamSearch(base)).toBe('');
    expect(buildTeamSearch(base, '')).toBe('');
  });

  it('adds the detail last, keeping the rest of the view', () => {
    expect(buildTeamSearch(base, 'abc')).toBe('detail=abc');
    expect(buildTeamSearch({ ...base, q: 'ada', page: 2 }, 'abc')).toBe('q=ada&page=2&detail=abc');
    expect(buildTeamSearch({ ...base, tab: 'invitations', status: 'PENDING' }, 'abc')).toBe(
      'tab=invitations&detail=abc'
    );
  });

  it('round-trips with parseTeamView and parseTeamDetail, and the view ignores the detail', () => {
    const view: TeamView = { tab: 'invitations', q: 'nia', status: 'EXPIRED', page: 3 };
    const sp = params(buildTeamSearch(view, 'inv_1'));
    expect(parseTeamView(sp)).toEqual(view);
    expect(parseTeamDetail(sp)).toBe('inv_1');
  });
});
