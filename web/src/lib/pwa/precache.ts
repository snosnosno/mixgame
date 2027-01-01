/**
 * Offline precache list for the service worker (public/sw.js), built from the static export in out/
 * by scripts/build-sw.mjs after `next build`. Pure functions so the selection is unit-tested.
 *
 * No imports and no TypeScript-only syntax beyond types: Node runs this file directly
 * (type stripping) from the build script.
 */

export interface OutFile {
  /** Path inside out/, with forward slashes, e.g. "games/plo/index.html". */
  path: string;
  /** Content digest (any stable hash), used for the cache version. */
  hash: string;
}

export interface Precache {
  /** Changes whenever any precached file changes; names the cache ("dm-<version>"). */
  version: string;
  /** Must all be cached for the app to work offline: pages, RSC payloads, scripts, styles, cards. */
  core: string[];
  /** Cached when possible, without failing the install: fonts and larger images. */
  extra: string[];
}

/** Files the service worker never precaches: itself, host config, crawler files, share images, licences, and skins (kept once one is shown). */
const SKIP = [/^sw\.js$/, /^_headers$/, /^_redirects$/, /^robots\.txt$/, /^sitemap\.xml$/, /\.map$/, /(^|\/)LICENSE\.txt$/i, /^og\.(jpg|png)$/, /^skins\//, /^\./, /(^|\/)\./];

/** Big or optional files: cached best-effort (Pretendard subsets alone are ~3 MB). */
const EXTRA = [/^fonts\//, /^icons\/icon-(512|maskable-512)\.png$/];

/** "index.html" → "/", "games/plo/index.html" → "/games/plo/" (trailingSlash export), else "/" + path. */
export function fileUrl(path: string): string {
  const url = path === "index.html" ? "/" : path.endsWith("/index.html") ? `/${path.slice(0, -"index.html".length)}` : `/${path}`;
  return encodeURI(url);
}

export function classify(path: string): "core" | "extra" | null {
  if (SKIP.some((re) => re.test(path))) return null;
  return EXTRA.some((re) => re.test(path)) ? "extra" : "core";
}

/** The precache manifest for a list of exported files; `digest` hashes the version string. */
export function buildPrecache(files: readonly OutFile[], digest: (s: string) => string): Precache {
  const core: string[] = [];
  const extra: string[] = [];
  const parts: string[] = [];
  for (const f of [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) {
    const kind = classify(f.path);
    if (!kind) continue;
    (kind === "core" ? core : extra).push(fileUrl(f.path));
    parts.push(`${f.path}:${f.hash}`);
  }
  return { version: digest(parts.join("\n")).slice(0, 12), core, extra };
}

/** Line in public/sw.js that the build replaces with the real manifest. */
export const PRECACHE_LINE = /^const PRECACHE = .*$/m;

/** sw.js with the manifest written into its PRECACHE line; throws if the line is missing. */
export function injectPrecache(sw: string, precache: Precache): string {
  if (!PRECACHE_LINE.test(sw)) throw new Error("sw.js has no `const PRECACHE = …` line to replace");
  return sw.replace(PRECACHE_LINE, () => `const PRECACHE = ${JSON.stringify(precache)};`);
}
