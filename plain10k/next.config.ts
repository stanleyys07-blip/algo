import path from "node:path";
import type { NextConfig } from "next";

const config: NextConfig = {
  turbopack: { root: path.resolve(".") },
  outputFileTracingIncludes: { "/c/[ticker]": ["./data/examples/*.json"], "/api/analyze": ["./data/examples/*.json"] },
};
export default config;
