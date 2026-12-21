import type { NextConfig } from 'next';
import type { RemotePattern } from 'next/dist/shared/lib/image-config';
import path from 'node:path';
import { fundraisingRedirects } from './lib/features';

/**
 * Next reads a pattern's hostname and path as globs, so a value holding a glob
 * character would allow more than the storage address itself.
 */
const PLAIN_HOSTNAME = /^[a-z0-9._-]+$/;
const PLAIN_PATHNAME = /^[a-z0-9._~%/-]*$/i;

const LOOPBACK_HOSTNAMES = ['localhost', '127.0.0.1'];

/**
 * The only remote addresses `next/image` may fetch (TTW-282): those under the public
 * storage URL the API builds photo URLs from. Other pictures are files of this app.
 * `images` is fixed at build time, so the variable must be set for the build.
 */
function storagePattern(): RemotePattern | null {
  const value = (process.env.NEXT_PUBLIC_S3_PUBLIC_URL || process.env.S3_PUBLIC_URL)?.trim();
  if (!value) return null;

  const url = URL.canParse(value) ? new URL(value) : null;
  const protocol = url?.protocol.slice(0, -1);
  if (
    !url ||
    (protocol !== 'http' && protocol !== 'https') ||
    !PLAIN_HOSTNAME.test(url.hostname) ||
    !PLAIN_PATHNAME.test(url.pathname)
  ) {
    console.warn(
      `Ignoring NEXT_PUBLIC_S3_PUBLIC_URL / S3_PUBLIC_URL "${value}": expected an http(s) address. Storage photos will be refused.`
    );
    return null;
  }

  return {
    protocol,
    hostname: url.hostname,
    // An empty port means the protocol's default port only, not any port.
    port: url.port,
    pathname: `${url.pathname.replace(/\/+$/, '')}/**`,
    search: '',
  };
}

const storage = storagePattern();
const localStorage = storage !== null && LOOPBACK_HOSTNAMES.includes(storage.hostname);

const nextConfig: NextConfig = {
  output: 'standalone',
  async redirects() {
    return fundraisingRedirects();
  },
  // Monorepo: trace files from the workspace root (TTW-063 images).
  outputFileTracingRoot: path.join(__dirname, '../..'),
  images: {
    remotePatterns: storage ? [storage] : [],
    // Next refuses to fetch private addresses. Lift that only for a storage on this
    // machine (local MinIO).
    dangerouslyAllowLocalIP: localStorage,
    // Next does not check a redirect target against the list above.
    maximumRedirects: 0,
  },
};

export default nextConfig;
