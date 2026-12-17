import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@shifoai/ui", "@shifoai/schemas", "@shifoai/api-client"],
  poweredByHeader: false,
  reactStrictMode: true,
};

export default nextConfig;
