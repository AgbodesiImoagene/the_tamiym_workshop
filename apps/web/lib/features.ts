/**
 * TTW-360: the client put campaigns and fundraising on hold. Only an explicit `false` (or `0`,
 * `off`) turns the section off; the value is read at build time.
 */
export const fundraisingEnabled = !['false', '0', 'off'].includes(
  (process.env.NEXT_PUBLIC_FUNDRAISING_ENABLED ?? '').trim().toLowerCase()
);

const HIDDEN_PATHS = ['/fundraiser', '/guides/how-fundraising-works'];

export function isHiddenFundraisingPath(path: string): boolean {
  return !fundraisingEnabled && HIDDEN_PATHS.some((p) => path === p || path.startsWith(`${p}/`));
}

/** Temporary redirects, so the pages come back as soon as the switch is on again. */
export function fundraisingRedirects() {
  if (fundraisingEnabled) return [];
  return ['/fundraiser/:path*', '/guides/how-fundraising-works'].map((source) => ({
    source,
    destination: '/',
    permanent: false,
  }));
}
