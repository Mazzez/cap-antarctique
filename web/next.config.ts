import type { NextConfig } from "next";

const config: NextConfig = {
  serverExternalPackages: ["neo4j-driver"],
  turbopack: { root: __dirname },
};

export default config;
