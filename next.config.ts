import type { NextConfig } from "next";

const isTauriBuild = process.env.TAURI === "1";

const nextConfig: NextConfig = {
  // Desktop (Tauri) packages a Node standalone server. Vercel builds leave
  // this unset so the web deploy path is unchanged.
  ...(isTauriBuild ? { output: "standalone" as const } : {}),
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
