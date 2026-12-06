import type { Metadata } from "next";
import { SITE_NAME, type PageMeta } from "./seo";

const OG_IMAGE = { url: "/og.jpg", width: 1200, height: 630, alt: SITE_NAME };

/** Next metadata for a page: title, description, canonical URL and share previews (absolute via metadataBase). */
export function pageMetadata({ title, description, path }: PageMeta): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    // A page's openGraph replaces the layout's, so the shared fields are repeated here.
    openGraph: { type: "website", siteName: SITE_NAME, locale: "ko_KR", title, description, url: path, images: [OG_IMAGE] },
    twitter: { card: "summary_large_image", title, description, images: [OG_IMAGE.url] },
  };
}

/** Old addresses that forward to a new page: not indexed, canonical points at the new page. */
export function movedMetadata(title: string, to: string): Metadata {
  return { title, robots: { index: false, follow: true }, alternates: { canonical: to } };
}
