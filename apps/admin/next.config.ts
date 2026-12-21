import type { NextConfig } from 'next';
import path from 'node:path';
import { fundraisingRedirects } from './lib/features';

const nextConfig: NextConfig = {
  output: 'standalone',
  async redirects() {
    return fundraisingRedirects();
  },
  outputFileTracingRoot: path.join(__dirname, '../..'),
};

export default nextConfig;
