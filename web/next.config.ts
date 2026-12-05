import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Plain static files in out/ — host anywhere (Cloudflare Pages, GitHub Pages, ...).
  output: "export",
  // /hi-low/ -> out/hi-low/index.html, which every static host can serve.
  trailingSlash: true,
  images: { unoptimized: true },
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
