import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  serverExternalPackages: ["csv-parse"],
  outputFileTracingRoot: path.join(__dirname, ".."),
};

export default nextConfig;
