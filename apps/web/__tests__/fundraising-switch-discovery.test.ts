/**
 * @jest-environment node
 *
 * TTW-360: with the switch off, the descriptions given to search engines and crawlers no longer
 * mention fundraising.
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
  const { DEFAULT_DESCRIPTION } = await import('@/lib/metadata');
  const { GET } = await import('@/app/llms.txt/route');
  return { description: DEFAULT_DESCRIPTION, llms: await GET().text() };
}

describe('fundraising switch on search and crawler descriptions (TTW-360)', () => {
  it('mentions fundraising by default', async () => {
    const { description, llms } = await load(undefined);
    expect(description).toContain('fundraising');
    expect(llms).toContain('fundraising platform');
  });

  it('does not mention fundraising when off', async () => {
    const { description, llms } = await load('false');
    expect(description).not.toMatch(/fundrais/i);
    expect(llms).not.toMatch(/fundrais/i);
  });
});
