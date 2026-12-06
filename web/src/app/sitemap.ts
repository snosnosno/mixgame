import type { MetadataRoute } from "next";
import { SITE_URL, sitemapPaths } from "@/lib/seo";

// Static export: built once into out/sitemap.xml.
export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return sitemapPaths().map((path) => ({
    url: `${SITE_URL}${path}`,
    changeFrequency: path === "/daily/" ? "daily" : "monthly",
    priority: path === "/" ? 1 : path.split("/").length > 4 ? 0.6 : 0.8,
  }));
}
