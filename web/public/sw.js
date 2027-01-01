/*
 * Dealer Master service worker: the whole app works offline after the first visit.
 *
 * - Install: precache every page, RSC payload, script, style and card (core, must succeed) and the
 *   fonts (extra, best effort). Content-hashed files already cached by an older version are copied
 *   instead of downloaded again.
 * - Pages: stale-while-revalidate (instant from the cache, refreshed in the background).
 * - RSC payloads, scripts, cards, fonts: cache first (the cache belongs to one build).
 * - Activate: delete the caches of older builds.
 *
 * scripts/build-sw.mjs replaces the PRECACHE line in out/sw.js after `next build`; this copy in
 * public/ is the template (and is never registered in development).
 */
const PRECACHE = {"version":"dev","core":[],"extra":[]};

const PREFIX = "dm-";
const CACHE = PREFIX + PRECACHE.version;
/** Never change for a given URL (a redrawn skin gets a new file name), so a copy from an older cache is as good as a download. */
const IMMUTABLE = /^\/(_next\/static|cards|fonts|skins)\//;

async function fromOlderCache(url) {
  if (!IMMUTABLE.test(url)) return undefined;
  for (const name of await caches.keys()) {
    if (name === CACHE || !name.startsWith(PREFIX)) continue;
    const hit = await (await caches.open(name)).match(url);
    if (hit) return hit;
  }
  return undefined;
}

async function precache(cache, url) {
  const old = await fromOlderCache(url);
  if (old) return cache.put(url, old);
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`precache ${url}: ${res.status}`);
  return cache.put(url, res);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all(PRECACHE.core.map((url) => precache(cache, url)));
      await Promise.allSettled(PRECACHE.extra.map((url) => precache(cache, url)));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

/** Page URL as precached: no query (?seed=…), and a trailing slash like the export's folders. */
function pageKey(url) {
  const path = /\/[^/]*\.[^/]*$/.test(url.pathname) || url.pathname.endsWith("/") ? url.pathname : url.pathname + "/";
  return url.origin + path;
}

async function page(event, url) {
  const cache = await caches.open(CACHE);
  const key = pageKey(url);
  const cached = await cache.match(key);
  const network = fetch(event.request).then((res) => {
    if (res.ok && res.type === "basic" && !res.redirected) void cache.put(key, res.clone());
    return res;
  });
  if (cached) {
    event.waitUntil(network.catch(() => undefined));
    return cached;
  }
  try {
    return await network;
  } catch {
    return (await cache.match(url.origin + "/404.html")) ?? (await cache.match(url.origin + "/")) ?? Response.error();
  }
}

async function cacheFirst(event, url) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(url.origin + url.pathname);
  if (cached) return cached;
  const res = await fetch(event.request);
  // Fonts and other static files not in the precache list are kept once fetched.
  if (res.ok && res.type === "basic" && IMMUTABLE.test(url.pathname)) void cache.put(url.origin + url.pathname, res.clone());
  return res;
}

async function head(event, url) {
  try {
    return await fetch(event.request);
  } catch {
    const cached = await caches.match(pageKey(url), { cacheName: CACHE, ignoreMethod: true });
    if (cached) return new Response(null, { status: cached.status, headers: cached.headers });
    throw new Error("offline");
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.method === "HEAD") return event.respondWith(head(event, url));
  if (request.method !== "GET" || url.pathname === "/sw.js") return;
  if (request.mode === "navigate") return event.respondWith(page(event, url));
  // RSC payloads (…/__next.*.txt?_rsc=…), scripts, styles, cards, fonts, icons.
  return event.respondWith(cacheFirst(event, url));
});
