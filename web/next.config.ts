import type { NextConfig } from "next";
import pkg from "./package.json";

const nextConfig: NextConfig = {
  // Plain static files in out/ — host anywhere (Cloudflare Pages, GitHub Pages, ...).
  output: "export",
  // /hi-low/ -> out/hi-low/index.html, which every static host can serve.
  trailingSlash: true,
  images: { unoptimized: true },
  // The app version in client code (ruling reports name it); inlined at build time.
  env: { APP_VERSION: pkg.version },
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
