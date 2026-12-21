/**
 * TTW-360: one switch for the campaign and fundraiser section, which the client put on hold.
 * Only an explicit `false` (or `0`, `off`) turns it off; unset keeps the current behaviour, so
 * tests and existing deployments are unchanged until the value is set. The value is read at each
 * call, so a test can flip it without restarting the app.
 */
export function isFundraisingEnabled(
  raw: string | undefined = process.env.FUNDRAISING_ENABLED,
): boolean {
  const value = (raw ?? '').trim().toLowerCase();
  return !(value === 'false' || value === '0' || value === 'off');
}
