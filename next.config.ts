import type { NextConfig } from "next";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const isLocalSupabase = !!supabaseUrl && /\/\/(127\.0\.0\.1|localhost)/.test(supabaseUrl);

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    // Public media bucket only (receipts are private and never go through next/image).
    remotePatterns: supabaseUrl ? [new URL(`${supabaseUrl}/storage/v1/object/public/media/**`)] : [],
    // Local Supabase runs on 127.0.0.1, which the optimizer blocks by default.
    dangerouslyAllowLocalIP: isLocalSupabase,
  },
  experimental: {
    serverActions: {
      // Receipts up to 5 MB plus form fields.
      bodySizeLimit: "6mb",
    },
  },
};

export default nextConfig;
