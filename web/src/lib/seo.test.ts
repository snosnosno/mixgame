import { describe, expect, it } from "vitest";
import { drillRoutes } from "@/drills/registry";
import { getVariant, VARIANTS } from "@/poker/variants/registry";
import { DEFAULT_GOATCOUNTER, eventPath, goatCounterCode, resolveGoatCounter } from "./analytics";
import { LEARN_ARTICLES } from "@/i18n/learn";
import { clip, DEFAULT_SITE_URL, drillMeta, siteOrigin, sitemapPaths, variantMeta } from "./seo";

describe("site URL", () => {
  it("one origin, from the env or the default", () => {
    expect(siteOrigin(undefined)).toBe(DEFAULT_SITE_URL);
    expect(siteOrigin("")).toBe(DEFAULT_SITE_URL);
    expect(siteOrigin("https://example.com/")).toBe("https://example.com");
    expect(siteOrigin("https://example.com/sub/path?x=1")).toBe("https://example.com");
    expect(siteOrigin("not a url")).toBe(DEFAULT_SITE_URL);
    expect(siteOrigin("javascript:alert(1)")).toBe(DEFAULT_SITE_URL);
  });
});

describe("page metadata", () => {
  it("every game page has a title, a rules-based description and its canonical path", () => {
    for (const spec of VARIANTS) {
      const m = variantMeta(spec);
      expect(m.path).toBe(`/games/${spec.id}/`);
      expect(m.title).toContain(spec.name.ko);
      expect(m.title).toContain(spec.name.en);
      expect(m.description.length).toBeGreaterThan(40);
      expect(m.description.length).toBeLessThanOrEqual(160);
    }
    expect(variantMeta(getVariant("plo")).description).toContain("반드시 홀카드 2장 + 보드 3장");
  });

  it("every drill page has its own title and description", () => {
    const titles = new Set<string>();
    for (const { variant, drill } of drillRoutes()) {
      const m = drillMeta(getVariant(variant), drill);
      expect(m.path).toBe(`/games/${variant}/${drill}/`);
      expect(m.description).not.toContain("undefined");
      expect(m.description.length).toBeLessThanOrEqual(160);
      titles.add(m.title);
    }
    expect(titles.size).toBe(drillRoutes().length);
  });

  it("clip keeps short text and cuts long text on a word", () => {
    expect(clip("짧은 설명")).toBe("짧은 설명");
    const long = "단어 ".repeat(100);
    expect(clip(long).length).toBeLessThanOrEqual(160);
    expect(clip(long).endsWith("…")).toBe(true);
  });

  it("the sitemap lists home, tools, rule guides, every game and drill once, and not the records page", () => {
    const paths = sitemapPaths();
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths).toContain("/");
    expect(paths).toContain("/games/razz/");
    expect(paths).toContain("/games/nlhe/sidePot/");
    expect(paths).toContain("/dealing/");
    expect(paths).not.toContain("/stats/");
    // Rule guides: the index and one page each.
    expect(paths).toContain("/learn/");
    expect(paths).toContain("/challenge/");
    expect(paths).toContain("/learn/side-pot/");
    expect(paths.length).toBe(8 + 1 + LEARN_ARTICLES.length + VARIANTS.length + drillRoutes().length);
  });
});

describe("analytics", () => {
  it("is off unless a valid GoatCounter code is configured", () => {
    expect(goatCounterCode(undefined)).toBeNull();
    // Build setting: unset keeps the counter the app always used; "off" or empty disables it.
    expect(resolveGoatCounter(undefined)).toBe(DEFAULT_GOATCOUNTER);
    expect(resolveGoatCounter("off")).toBeNull();
    expect(resolveGoatCounter("")).toBeNull();
    expect(resolveGoatCounter("Other-Site")).toBe("other-site");
    expect(goatCounterCode("")).toBeNull();
    expect(goatCounterCode("mixgame")).toBe("mixgame");
    expect(goatCounterCode(" MixGame ")).toBe("mixgame");
    expect(goatCounterCode("evil.com/x")).toBeNull();
    expect(goatCounterCode("-bad")).toBeNull();
  });

  it("event paths name the drill and keep only safe characters", () => {
    expect(eventPath("drill-start", "plo", "showdown")).toBe("drill-start/plo/showdown");
    expect(eventPath("daily-finish", "horse")).toBe("daily-finish/horse");
    expect(eventPath("drill-finish", "../x", "a b")).toBe("drill-finish/x/ab");
  });
});
