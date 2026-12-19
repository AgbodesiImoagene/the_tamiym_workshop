import { buildFundraiserMetadata, buildPageMetadata, truncateDescription } from '@/lib/metadata';
import { absoluteWebUrl, webPublicOrigin } from '@/lib/site';

describe('web metadata helpers', () => {
  const originalWebUrl = process.env.NEXT_PUBLIC_WEB_URL;

  beforeEach(() => {
    process.env.NEXT_PUBLIC_WEB_URL = 'https://www.example.test';
  });

  afterEach(() => {
    process.env.NEXT_PUBLIC_WEB_URL = originalWebUrl;
  });

  it('resolves canonical origin from env', () => {
    expect(webPublicOrigin()).toBe('https://www.example.test');
    expect(absoluteWebUrl('/fundraiser')).toBe('https://www.example.test/fundraiser');
  });

  it('builds indexable page metadata with canonical and open graph', () => {
    const metadata = buildPageMetadata({
      title: 'About',
      description: 'About Tamiym Workshop',
      path: '/about',
    });

    expect(metadata.alternates?.canonical).toBe('https://www.example.test/about');
    expect(metadata.robots).toEqual({ index: true, follow: true });
    expect(metadata.openGraph?.url).toBe('https://www.example.test/about');
    expect(metadata.openGraph?.images?.[0]?.url).toBe(
      'https://www.example.test/assets/marketing/og-default.jpg'
    );
    expect(metadata.twitter?.images?.[0]).toBe(
      'https://www.example.test/assets/marketing/og-default.jpg'
    );
  });

  it('truncates long fundraiser descriptions', () => {
    const long = 'a'.repeat(200);
    expect(truncateDescription(long).length).toBeLessThanOrEqual(160);
  });

  it('builds fundraiser metadata from campaign fields', () => {
    const metadata = buildFundraiserMetadata({
      title: 'School Drive',
      description: 'Help our school',
      story: null,
      slug: 'school-drive',
    });

    expect(metadata.alternates?.canonical).toBe('https://www.example.test/fundraiser/school-drive');
    expect(metadata.robots).toEqual({ index: true, follow: true });
    expect(metadata.openGraph?.images?.[0]?.url).toBe(
      'https://www.example.test/assets/marketing/og-default.jpg'
    );
  });

  it('keeps an ended fundraiser out of search results (TTW-141)', () => {
    const metadata = buildFundraiserMetadata({
      title: 'School Drive',
      description: 'Help our school',
      story: null,
      slug: 'school-drive',
      ended: true,
    });

    expect(metadata.robots).toMatchObject({ index: false, follow: false });
  });

  it('uses campaign preview images in fundraiser metadata when provided', () => {
    const metadata = buildFundraiserMetadata({
      title: 'School Drive',
      description: 'Help our school',
      story: null,
      slug: 'school-drive',
      previewImageUrl: 'https://cdn.example.test/campaign.jpg',
    });

    expect(metadata.openGraph?.images?.[0]?.url).toBe('https://cdn.example.test/campaign.jpg');
  });
});
