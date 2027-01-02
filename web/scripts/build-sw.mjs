// Runs after `next build`: writes the offline precache list (every page, RSC payload, script,
// style, card and font in out/) and a build-hash cache version into out/sw.js.
// Usage: node --experimental-strip-types scripts/build-sw.mjs [outDir]
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { buildPrecache, injectPrecache } from "../src/lib/pwa/precache.ts";
import { addCspSource, addCspSources, GPT_CSP, originOf, PORTONE_CSP } from "../src/lib/csp.ts";

const out = process.argv[2] ?? join(import.meta.dirname, "..", "out");
const sha = (data) => createHash("sha256").update(data).digest("hex");

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (entry.isFile()) yield path;
  }
}

// The credits server's and Supabase Auth's origins join connect-src (their addresses are only known at build time).
for (const origin of [originOf(process.env.NEXT_PUBLIC_CREDITS_API ?? ""), originOf(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "")]) {
  if (!origin) continue;
  const headersPath = join(out, "_headers");
  await writeFile(headersPath, addCspSource(await readFile(headersPath, "utf8"), "connect-src", [origin]));
  console.log(`_headers: connect-src allows ${origin}`);
}
// Rewarded ads (Google Publisher Tag) only when an ad unit is set.
if (process.env.NEXT_PUBLIC_REWARDED_AD_UNIT) {
  const headersPath = join(out, "_headers");
  await writeFile(headersPath, addCspSources(await readFile(headersPath, "utf8"), GPT_CSP));
  console.log("_headers: Google Publisher Tag hosts allowed for rewarded ads");
}
// The payment window only when this build sells through PortOne.
if (process.env.NEXT_PUBLIC_PAYMENT_PROVIDER === "portone") {
  const headersPath = join(out, "_headers");
  await writeFile(headersPath, addCspSources(await readFile(headersPath, "utf8"), PORTONE_CSP));
  console.log("_headers: PortOne and KICC hosts allowed");
}

// Google Play's billing inside the Android app.
if (process.env.NEXT_PUBLIC_PLAY_BILLING === "1") {
  const headersPath = join(out, "_headers");
  await writeFile(headersPath, addCspSource(await readFile(headersPath, "utf8"), "connect-src", ["https://play.google.com"]));
  console.log("_headers: Google Play billing allowed");
}

const files = [];
for await (const path of walk(out)) {
  const data = await readFile(path);
  files.push({ path: relative(out, path).split(sep).join("/"), hash: sha(data) });
}

const precache = buildPrecache(files, sha);
const swPath = join(out, "sw.js");
await writeFile(swPath, injectPrecache(await readFile(swPath, "utf8"), precache));
console.log(`sw.js: cache dm-${precache.version}, ${precache.core.length} core + ${precache.extra.length} extra files`);
