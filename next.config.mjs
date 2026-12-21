import { readFileSync } from "fs";
import bundleAnalyzer from "@next/bundle-analyzer";

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

const pkg = JSON.parse(readFileSync("./package.json", "utf8"));

/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: process.env.ALLOWED_DEV_ORIGINS
    ? process.env.ALLOWED_DEV_ORIGINS.split(",")
    : [],
  output: "standalone",
  // Dependabot and the release process handle upgrades, so `next dev` writes
  // no upgrade reminders into AGENTS.md.
  // Minifying each module before chunking compresses worse: pages download more.
  experimental: { agentUpgrade: false, turbopackMinifyBeforeChunking: false },
  serverExternalPackages: [
    "better-sqlite3",
    "pg",
    "pgpass",
    "pg-pool",
    "pg-types",
    "postgres-array",
    "postgres-bytea",
    "postgres-date",
    "postgres-interval",
  ],
  outputFileTracingIncludes: {
    "/**": [
      // Entire drizzle-orm — internal imports cross subpath boundaries
      // unpredictably; enumerating individual subpaths is whack-a-mole.
      "./node_modules/drizzle-orm/**",
    ],
  },
  env: {
    APP_VERSION: process.env.APP_VERSION ?? pkg.version ?? "dev",
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-XSS-Protection", value: "0" },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin",
          },
          {
            key: "Cross-Origin-Resource-Policy",
            value: "same-origin",
          },
          {
            key: "Cross-Origin-Embedder-Policy",
            value: "require-corp",
          },
        ],
      },
      // Pages get their policy, with a nonce, from src/proxy.ts. The API's
      // responses (and the pages NextAuth serves there) run no script.
      {
        source: "/api/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'none'",
              "style-src 'self' 'unsafe-inline'",
              "img-src 'self' data:",
              "font-src 'self'",
              "frame-ancestors 'none'",
              "base-uri 'none'",
            ].join("; "),
          },
        ],
      },
    ];
  },
};

export default withBundleAnalyzer(nextConfig);
