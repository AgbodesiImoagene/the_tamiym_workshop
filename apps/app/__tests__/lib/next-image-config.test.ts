/**
 * @jest-environment node
 */
import type { NextConfig } from 'next';
import { hasRemoteMatch } from 'next/dist/shared/lib/match-remote-pattern';

type Images = NonNullable<NextConfig['images']>;
type StorageEnv = { NEXT_PUBLIC_S3_PUBLIC_URL?: string; S3_PUBLIC_URL?: string };

const initialEnv = { ...process.env };
let warn: jest.SpyInstance;

beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  process.env = { ...initialEnv };
  warn.mockRestore();
});

/** The `images` block of next.config.ts, as built with these storage variables. */
function imagesWith(env: StorageEnv): Images {
  delete process.env.NEXT_PUBLIC_S3_PUBLIC_URL;
  delete process.env.S3_PUBLIC_URL;
  Object.assign(process.env, env);
  let images: Images | undefined;
  jest.isolateModules(() => {
    images = jest.requireActual<{ default: NextConfig }>('../../next.config').default.images;
  });
  return images as Images;
}

/** Next's own check, the one behind "hostname is not configured". */
function allows(images: Images, url: string) {
  return hasRemoteMatch(images.domains ?? [], images.remotePatterns ?? [], new URL(url));
}

const STORAGE = 'https://media.example.com/tamiym-assets';
const PHOTO = `${STORAGE}/products/p1/display.webp`;

describe('product photos from the file storage (TTW-281)', () => {
  it('allows a photo under the configured storage address', () => {
    expect(allows(imagesWith({ S3_PUBLIC_URL: STORAGE }), PHOTO)).toBe(true);
  });

  it('allows a photo from a local storage with its port', () => {
    const images = imagesWith({ S3_PUBLIC_URL: 'http://localhost:9000/tamiym-assets' });

    expect(allows(images, 'http://localhost:9000/tamiym-assets/products/p1.webp')).toBe(true);
  });

  it.each([
    ['another host', 'https://evil.example.org/tamiym-assets/p.webp'],
    ['a subdomain', 'https://a.media.example.com/tamiym-assets/p.webp'],
    ['a host that only starts the same', 'https://media.example.com.evil.org/tamiym-assets/p.webp'],
    ['another protocol', 'http://media.example.com/tamiym-assets/p.webp'],
    ['another port', 'https://media.example.com:8443/tamiym-assets/p.webp'],
    ['another folder', 'https://media.example.com/private/p.webp'],
    ['a folder that only starts the same', 'https://media.example.com/tamiym-assets-2/p.webp'],
    ['a way out of the folder', 'https://media.example.com/tamiym-assets/../private/p.webp'],
    ['a query string', `${PHOTO}?v=1`],
  ])('refuses %s', (_label, url) => {
    expect(allows(imagesWith({ S3_PUBLIC_URL: STORAGE }), url)).toBe(false);
  });

  it.each([
    'http://localhost:3001/v1/health',
    'http://localhost:9001/tamiym-assets/p.webp',
    'http://127.0.0.1:9000/tamiym-assets/p.webp',
  ])('refuses the local address %s when storage is elsewhere on this machine', (url) => {
    const images = imagesWith({ S3_PUBLIC_URL: 'http://localhost:9000/tamiym-assets' });

    expect(allows(images, url)).toBe(false);
  });

  it('reads NEXT_PUBLIC_S3_PUBLIC_URL before S3_PUBLIC_URL', () => {
    const images = imagesWith({
      NEXT_PUBLIC_S3_PUBLIC_URL: STORAGE,
      S3_PUBLIC_URL: 'https://other.example.com/bucket',
    });

    expect(allows(images, PHOTO)).toBe(true);
    expect(allows(images, 'https://other.example.com/bucket/p.webp')).toBe(false);
  });

  it('falls back to S3_PUBLIC_URL when NEXT_PUBLIC_S3_PUBLIC_URL is empty', () => {
    const images = imagesWith({ NEXT_PUBLIC_S3_PUBLIC_URL: '', S3_PUBLIC_URL: STORAGE });

    expect(allows(images, PHOTO)).toBe(true);
  });

  it.each([`${STORAGE}/`, 'https://media.example.com:443/tamiym-assets', ` ${STORAGE} `])(
    'accepts the written form "%s"',
    (value) => {
      expect(allows(imagesWith({ S3_PUBLIC_URL: value }), PHOTO)).toBe(true);
    }
  );

  it('allows the whole host when the address has no folder', () => {
    const images = imagesWith({ S3_PUBLIC_URL: 'https://media.example.com' });

    expect(allows(images, 'https://media.example.com/products/p.webp')).toBe(true);
  });

  it('keeps the two hosts that were already allowed', () => {
    const images = imagesWith({ S3_PUBLIC_URL: STORAGE });

    expect(allows(images, 'https://www.figma.com/api/mcp/asset/abc')).toBe(true);
    expect(allows(images, 'https://placehold.co/600x400')).toBe(true);
  });

  it('opens no other way in: no domain list and no SVG', () => {
    const images = imagesWith({ S3_PUBLIC_URL: STORAGE });

    expect(images.domains).toBeUndefined();
    expect(images.dangerouslyAllowSVG).toBeUndefined();
  });

  it('adds nothing when no storage address is set', () => {
    const images = imagesWith({});

    expect(images.remotePatterns).toHaveLength(2);
    expect(allows(images, PHOTO)).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    'not an address',
    'ftp://media.example.com/tamiym-assets',
    'https://*.example.com/tamiym-assets',
    'https://**/tamiym-assets',
    'https://{a,b}.example.com/tamiym-assets',
    'https://media.example.com/*',
    'http://[::1]:9000/tamiym-assets',
  ])('adds nothing, and warns, for the unusable value "%s"', (value) => {
    const images = imagesWith({ S3_PUBLIC_URL: value });

    expect(images.remotePatterns).toHaveLength(2);
    expect(images.dangerouslyAllowLocalIP).toBeFalsy();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('S3_PUBLIC_URL'));
  });
});

describe('fetching from a local address (TTW-281)', () => {
  it.each(['http://localhost:9000/tamiym-assets', 'http://127.0.0.1:9000/tamiym-assets'])(
    'is allowed when the storage is %s',
    (value) => {
      expect(imagesWith({ S3_PUBLIC_URL: value }).dangerouslyAllowLocalIP).toBe(true);
    }
  );

  it.each([
    STORAGE,
    'https://localhost.example.com/tamiym-assets',
    'https://127.0.0.1.example.com/tamiym-assets',
    'http://192.168.1.10:9000/tamiym-assets',
    undefined,
  ])('stays refused when the storage is %s', (value) => {
    const images = imagesWith(value ? { S3_PUBLIC_URL: value } : {});

    expect(images.dangerouslyAllowLocalIP).toBeFalsy();
  });
});

describe('redirects of a fetched photo (TTW-281)', () => {
  // The local-address flag covers every remote photo, and Next checks a redirect target
  // against neither the allow-list nor, with the flag on, the private addresses.
  it('are not followed while local addresses can be fetched', () => {
    const images = imagesWith({ S3_PUBLIC_URL: 'http://localhost:9000/tamiym-assets' });

    expect(images.maximumRedirects).toBe(0);
  });

  it.each([STORAGE, undefined])('keep the Next default when the storage is %s', (value) => {
    const images = imagesWith(value ? { S3_PUBLIC_URL: value } : {});

    expect(images.maximumRedirects ?? 3).toBe(3);
  });
});
