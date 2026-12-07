import path from 'node:path';
import type { NextConfig } from 'next';
const root = path.resolve(process.cwd(), '../..');
const config: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: root,
  turbopack: { root },
  poweredByHeader: false,
};
export default config;
