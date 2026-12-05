import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  devIndicators: false,
  // Prisma's query engine must stay external to the server bundle.
  serverExternalPackages: ["@prisma/client", "prisma"],
  experimental: {
    serverActions: {
      bodySizeLimit: "5mb", // CSV / JSON backup imports
      // Port-forwarding proxies (GitHub Codespaces, Gitpod, VS Code tunnels) serve the app on a
      // different host than the server sees; trust them so saves aren't rejected as cross-origin.
      allowedOrigins: ["localhost:3000", "127.0.0.1:3000", "*.app.github.dev", "*.githubpreview.dev", "*.gitpod.io", "*.devtunnels.ms"],
    },
  },
};

export default nextConfig;
