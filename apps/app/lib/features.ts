/**
 * TTW-360: the client put campaigns and fundraising on hold. Only an explicit `false` (or `0`,
 * `off`) turns the section off; the value is read at build time.
 */
export const fundraisingEnabled = !['false', '0', 'off'].includes(
  (process.env.NEXT_PUBLIC_FUNDRAISING_ENABLED ?? '').trim().toLowerCase()
);

/** Temporary redirects, so the pages come back as soon as the switch is on again. */
export function fundraisingRedirects() {
  if (fundraisingEnabled) return [];
  return [{ source: '/dashboard/fundraiser/:path*', destination: '/dashboard', permanent: false }];
}
