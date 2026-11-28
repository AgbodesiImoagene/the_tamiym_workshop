/**
 * TTW-276: the development catalogue is written only to a database on this machine whose
 * name ends in `_dev`. There is deliberately no variable that overrides this.
 */

/** Not `[::1]`: `pg` keeps its brackets and cannot connect to it. */
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);
/**
 * Plain characters only: `pg` decodes `%xx`, and PostgreSQL stops a name at `%00`. At most
 * 63 of them: PostgreSQL cuts a longer name, which could then lose its `_dev`.
 */
const DEV_DATABASE_PATH = /^\/[A-Za-z0-9_-]{0,59}_dev$/;

function isLocalDevDatabase(databaseUrl: string): boolean {
  // Printable ASCII, no space: `pg` re-encodes other text and may read another host.
  if (/[^!-~]/.test(databaseUrl)) return false;
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    return false;
  }
  return (
    (url.protocol === 'postgresql:' || url.protocol === 'postgres:') &&
    LOCAL_HOSTS.has(url.hostname) &&
    DEV_DATABASE_PATH.test(url.pathname) &&
    // `pg` takes the host, among other settings, from query parameters.
    [...url.searchParams.keys()].every((key) => key === 'schema')
  );
}

export function assertDevDatabase(databaseUrl: string): void {
  if (isLocalDevDatabase(databaseUrl)) return;
  // The URL holds the password: it is never printed.
  throw new Error(
    'Refusing to seed the development catalogue: DATABASE_URL must be a local PostgreSQL database whose name ends in "_dev", with no query parameter other than "schema".',
  );
}
