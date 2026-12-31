// Minimal static server for the Next.js export in out/ (trailingSlash: true → dir/index.html).
// Applies out/_redirects and out/_headers like Cloudflare Pages / Netlify, so the tests run under the real CSP.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const root = join(import.meta.dirname, "..", "out");
const port = Number(process.argv[2] ?? 4173);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json", ".webmanifest": "application/manifest+json", ".ico": "image/x-icon", ".woff2": "font/woff2", ".txt": "text/plain", ".xml": "application/xml" };

/** [pattern, headers] from _headers: a URL line, then indented "Name: value" lines. Patterns: exact or "prefix/*". */
async function loadHeaders() {
  const rules = [];
  const text = await readFile(join(root, "_headers"), "utf8").catch(() => "");
  for (const line of text.split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    if (!/^\s/.test(line)) rules.push([line.trim(), {}]);
    else if (rules.length) {
      const i = line.indexOf(":");
      rules.at(-1)[1][line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
    }
  }
  return rules;
}
const redirects = new Map(
  (await readFile(join(root, "_redirects"), "utf8").catch(() => ""))
    .split("\n")
    .filter((line) => line.trim() && !line.startsWith("#"))
    .map((line) => line.trim().split(/\s+/))
    .map(([from, to, code]) => [from, { to, code: Number(code ?? 302) }]),
);
const rules = await loadHeaders();
const headersFor = (path) =>
  Object.assign({}, ...rules.filter(([p]) => (p.endsWith("/*") ? path.startsWith(p.slice(0, -1)) : path === p)).map(([, h]) => h));

createServer(async (req, res) => {
  let path;
  try {
    path = normalize(decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
  } catch {
    return res.writeHead(400).end();
  }
  const moved = redirects.get(path);
  if (moved) return res.writeHead(moved.code, { location: moved.to + new URL(req.url ?? "/", "http://x").search }).end();
  let file = join(root, path);
  if (!file.startsWith(root)) return res.writeHead(403).end();
  const extra = headersFor(path);
  try {
    if ((await stat(file)).isDirectory()) file = join(file, "index.html");
    const body = await readFile(file);
    res.writeHead(200, { ...extra, "content-type": types[extname(file)] ?? "application/octet-stream" }).end(req.method === "HEAD" ? undefined : body);
  } catch {
    res.writeHead(404, { ...extra, "content-type": "text/html" }).end(await readFile(join(root, "404.html")).catch(() => "not found"));
  }
}).listen(port, "127.0.0.1");
