import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pasting a big table sends all of it in one request, and the default is 1 MB.
  // Vercel itself stops at 4.5 MB.
  experimental: { serverActions: { bodySizeLimit: '4mb' } },
};

export default nextConfig;
