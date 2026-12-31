/**
 * Site URL and page metadata (titles, descriptions, canonical paths) for the static pages.
 * Pure: page.tsx files turn these into Next metadata, and sitemap.ts lists the same paths.
 */
import { ko, type MessageKey } from "@/i18n/messages";
import { drillRoutes, playableDrills } from "@/drills/registry";
import { VARIANTS } from "@/poker/variants/registry";
import type { DrillId, VariantSpec } from "@/poker/variants/spec";
import { ruleLines } from "./ruleLines";
import { LEARN_ARTICLES, type LearnArticle } from "@/i18n/learn";

/** Used when NEXT_PUBLIC_SITE_URL is not set at build time: the custom domain on the dealer-master Pages project. */
export const DEFAULT_SITE_URL = "https://dealermaster.site";

/** Origin of an http(s) URL, or the default for anything missing or malformed. */
export function siteOrigin(value: string | undefined): string {
  try {
    const url = new URL(value ?? "");
    if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
  } catch {
    // fall through
  }
  return DEFAULT_SITE_URL;
}

/** The one base URL for canonical links, Open Graph, the sitemap and robots.txt. */
export const SITE_URL = siteOrigin(process.env.NEXT_PUBLIC_SITE_URL);

export const SITE_NAME = "딜러 마스터 · Dealer Master";

const t = (key: MessageKey) => ko[key];
/** Search snippets are cut around 160 characters; end on a whole word. */
export function clip(text: string, max = 160): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max / 2))}…`;
}

export interface PageMeta {
  title: string;
  description: string;
  /** Canonical path with the trailing slash the export uses, e.g. "/games/plo/". */
  path: string;
}

export function variantMeta(spec: VariantSpec): PageMeta {
  const drills = playableDrills(spec).map((d) => t(`drill_${d}` as MessageKey));
  return {
    title: `${spec.name.ko}${spec.short === spec.name.en ? "" : ` (${spec.short})`} 규칙·딜러 연습 · ${spec.name.en}`,
    description: clip(`${spec.name.ko} 규칙: ${ruleLines(t, spec).join(" · ")}. 연습: ${drills.join(", ")}.`),
    path: `/games/${spec.id}/`,
  };
}

export function drillMeta(spec: VariantSpec, drill: DrillId): PageMeta {
  const name = t(`drill_${drill}` as MessageKey);
  return {
    title: `${spec.name.ko} ${name} 연습 · ${spec.name.en}`,
    description: clip(`${spec.name.ko} ${name}: ${t(`${drill}DrillDescription` as MessageKey)}`),
    path: `/games/${spec.id}/${drill}/`,
  };
}

export function learnIndexMeta(): PageMeta {
  return {
    title: "딜러 규칙 가이드: 쇼다운·팟 계산·베팅 규칙 · Dealer rule guides",
    description: clip(`포커 딜러가 알아야 할 판정·계산 규칙 ${LEARN_ARTICLES.length}가지: ${LEARN_ARTICLES.map((a) => a.title.ko.split(":")[0]).join(", ")}.`),
    path: "/learn/",
  };
}

export function learnMeta(a: LearnArticle): PageMeta {
  return { title: a.title.ko, description: clip(a.summary.ko), path: `/learn/${a.slug}/` };
}

/** Every page worth indexing (the old-URL forwarding pages are left out). */
export function sitemapPaths(): string[] {
  return ["/", "/about/", "/challenge/", "/daily/", "/dealing/", "/exam/", "/learn/", ...LEARN_ARTICLES.map((a) => `/learn/${a.slug}/`), "/tools/pot-calculator/", "/tools/side-pot-calculator/", ...VARIANTS.map((v) => `/games/${v.id}/`), ...drillRoutes().map((r) => `/games/${r.variant}/${r.drill}/`)];
}
