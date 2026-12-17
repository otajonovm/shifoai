import type { NextConfig } from "next";

const apiOrigin =
  process.env["API_INTERNAL_URL"] ??
  process.env["NEXT_PUBLIC_API_URL"] ??
  "http://localhost:4000";

const nextConfig: NextConfig = {
  transpilePackages: ["@shifoai/ui", "@shifoai/schemas", "@shifoai/api-client"],
  poweredByHeader: false,
  reactStrictMode: true,
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${apiOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
