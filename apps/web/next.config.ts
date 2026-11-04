import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@hiravo/contracts', '@hiravo/permissions'],
};

export default nextConfig;
