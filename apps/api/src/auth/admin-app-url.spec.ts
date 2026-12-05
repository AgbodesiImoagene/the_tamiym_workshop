import { resolveAdminAppUrl } from './admin-app-url';

function config(values: Record<string, string | undefined>) {
  return {
    get: (key: string, fallback?: string) => values[key] ?? fallback,
  } as never;
}

describe('resolveAdminAppUrl (TTW-315)', () => {
  it('prefers ADMIN_APP_URL and keeps only its origin', () => {
    expect(
      resolveAdminAppUrl(
        config({
          ADMIN_APP_URL: 'https://admin.example.com/some/path/',
          AUTH_ADMIN_ORIGINS: 'https://other.example.com',
        }),
      ),
    ).toBe('https://admin.example.com');
  });

  it('falls back to the first AUTH_ADMIN_ORIGINS entry', () => {
    expect(
      resolveAdminAppUrl(
        config({
          AUTH_ADMIN_ORIGINS: ' https://a.example.com , https://b.example.com',
        }),
      ),
    ).toBe('https://a.example.com');
  });

  it('falls back to the local admin app when nothing is configured', () => {
    expect(resolveAdminAppUrl(config({}))).toBe('http://localhost:3003');
  });

  it('ignores an unparsable ADMIN_APP_URL rather than building a link from it', () => {
    expect(
      resolveAdminAppUrl(
        config({
          ADMIN_APP_URL: 'javascript:alert(1)',
          AUTH_ADMIN_ORIGINS: 'https://a.example.com',
        }),
      ),
    ).toBe('https://a.example.com');
  });
});
