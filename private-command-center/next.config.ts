import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  // Prisma's query engine must stay external to the server bundle.
  serverExternalPackages: ["@prisma/client", "prisma"],
  experimental: {
    serverActions: { bodySizeLimit: "5mb" }, // CSV / JSON backup imports
  },
};

export default nextConfig;
