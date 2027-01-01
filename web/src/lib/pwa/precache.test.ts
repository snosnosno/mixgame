import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildPrecache, classify, fileUrl, injectPrecache } from "./precache";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const files = (paths: string[], hash = "h") => paths.map((path) => ({ path, hash }));

describe("fileUrl", () => {
  it("folders of the trailing-slash export become page URLs", () => {
    expect(fileUrl("index.html")).toBe("/");
    expect(fileUrl("games/plo/index.html")).toBe("/games/plo/");
    expect(fileUrl("games/plo/showdown/index.txt")).toBe("/games/plo/showdown/index.txt");
    expect(fileUrl("404.html")).toBe("/404.html");
  });

  it("keeps the $ of Next's segment payload names as the browser requests them", () => {
    expect(fileUrl("games/plo/__next.games.$d$variant.__PAGE__.txt")).toBe("/games/plo/__next.games.$d$variant.__PAGE__.txt");
  });
});

describe("classify", () => {
  it("pages, payloads, scripts, styles and cards must be cached", () => {
    for (const p of ["index.html", "games/nlhe/sidePot/index.html", "__next._tree.txt", "_next/static/chunks/a1.js", "_next/static/chunks/b.css", "cards/AS.svg", "manifest.webmanifest", "logo.svg", "favicon.png", "icons/icon-192.png", "404.html"])
      expect(classify(p), p).toBe("core");
  });

  it("fonts and big icons are best effort", () => {
    expect(classify("fonts/pretendard/PretendardVariable.subset.12.woff2")).toBe("extra");
    expect(classify("icons/icon-512.png")).toBe("extra");
    expect(classify("icons/icon-maskable-512.png")).toBe("extra");
  });

  it("the worker itself, host config, crawler files, share image, licences and skins are skipped", () => {
    for (const p of ["sw.js", "_headers", "robots.txt", "sitemap.xml", "og.jpg", "fonts/pretendard/LICENSE.txt", "_next/static/chunks/a.js.map", ".DS_Store", "cards/.keep", "skins/neon-cat.webp"]) expect(classify(p), p).toBeNull();
  });
});

describe("buildPrecache", () => {
  const out = files(["games/plo/index.html", "index.html", "sw.js", "fonts/a.woff2", "_next/static/chunks/x.js", "og.jpg"]);

  it("lists core and extra URLs in a stable order", () => {
    const p = buildPrecache(out, sha);
    expect(p.core).toEqual(["/_next/static/chunks/x.js", "/games/plo/", "/"]);
    expect(p.extra).toEqual(["/fonts/a.woff2"]);
    expect(p.version).toMatch(/^[0-9a-f]{12}$/);
    expect(buildPrecache([...out].reverse(), sha)).toEqual(p);
  });

  it("the version changes with any cached file and ignores skipped ones", () => {
    const base = buildPrecache(out, sha).version;
    const changed = out.map((f) => (f.path === "games/plo/index.html" ? { ...f, hash: "new" } : f));
    expect(buildPrecache(changed, sha).version).not.toBe(base);
    const skippedChanged = out.map((f) => (f.path === "og.jpg" || f.path === "sw.js" ? { ...f, hash: "new" } : f));
    expect(buildPrecache(skippedChanged, sha).version).toBe(base);
  });
});

describe("injectPrecache", () => {
  const template = readFileSync(join(__dirname, "../../../public/sw.js"), "utf8");

  it("writes the manifest into the PRECACHE line of public/sw.js", () => {
    const p = { version: "abc123def456", core: ["/", "/games/plo/"], extra: ["/fonts/a.woff2"] };
    const sw = injectPrecache(template, p);
    expect(sw).toContain(`const PRECACHE = ${JSON.stringify(p)};`);
    expect(sw).not.toContain('"version":"dev"');
    expect(sw.split("\n").length).toBe(template.split("\n").length);
  });

  it("a template without the line fails the build", () => {
    expect(() => injectPrecache("self.addEventListener('fetch', () => {});", { version: "v", core: [], extra: [] })).toThrow(/PRECACHE/);
  });
});
