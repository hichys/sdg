import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components replaces `export const revalidate` and errors if that
  // export is present. This app uses the route-segment revalidate = 60 the
  // rates API is built around, so Cache Components stays off.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
