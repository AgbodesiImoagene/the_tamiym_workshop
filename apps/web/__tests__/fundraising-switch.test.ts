/**
 * TTW-360: with NEXT_PUBLIC_FUNDRAISING_ENABLED=false the public site offers no fundraiser link and
 * sends its pages back home.
 */
const original = process.env.NEXT_PUBLIC_FUNDRAISING_ENABLED;

afterEach(() => {
  if (original === undefined) delete process.env.NEXT_PUBLIC_FUNDRAISING_ENABLED;
  else process.env.NEXT_PUBLIC_FUNDRAISING_ENABLED = original;
  jest.resetModules();
});

async function load(value: string | undefined) {
  if (value === undefined) delete process.env.NEXT_PUBLIC_FUNDRAISING_ENABLED;
  else process.env.NEXT_PUBLIC_FUNDRAISING_ENABLED = value;
  jest.resetModules();
  return {
    features: await import('@/lib/features'),
    ia: await import('@/lib/public-ia'),
  };
}

const hrefs = (ia: typeof import('@/lib/public-ia')) =>
  [...ia.PRIMARY_NAV, ...ia.FOOTER_LINK_GROUPS.company].map((link) => link.href);

describe('fundraising switch on the public site (TTW-360)', () => {
  it('keeps the fundraiser links and no redirect by default', async () => {
    const { features, ia } = await load(undefined);
    expect(features.fundraisingEnabled).toBe(true);
    expect(hrefs(ia)).toContain('/fundraiser');
    expect(features.fundraisingRedirects()).toEqual([]);
  });

  it('drops the fundraiser links and redirects the pages when off', async () => {
    const { features, ia } = await load('false');
    expect(features.fundraisingEnabled).toBe(false);
    expect(hrefs(ia)).not.toContain('/fundraiser');
    expect(features.fundraisingRedirects()).toEqual(
      expect.arrayContaining([
        { source: '/fundraiser/:path*', destination: '/', permanent: false },
        { source: '/guides/how-fundraising-works', destination: '/', permanent: false },
      ])
    );
  });
});
