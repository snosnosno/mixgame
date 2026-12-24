/**
 * Visit numbers for the operator page, read from GoatCounter (https://www.goatcounter.com/help/api),
 * the cookieless counter the app already reports to (src/lib/analytics.ts). Totals only, never a person.
 */
const API = "https://mixgame.goatcounter.com/api/v0/stats/";
/** GoatCounter hands out 100 paths at a time. shortcut: 300 paths, raise when the page says it left some out. */
const PATH_CALLS = 3;

interface Hit {
  path_id: number;
  path: string;
  event: boolean;
  count: number;
  stats: { day: string; daily: number }[];
}
interface Stat {
  id?: string;
  name: string;
  count: number;
}
export interface Row {
  name: string;
  count: number;
}
export interface Visits {
  /** Page views; GoatCounter counts one visitor's repeat views of a page within a visit once. */
  total: number;
  days: Row[];
  pages: Row[];
  /** Button and drill events by their first word, e.g. "drill-start" for every game together. */
  events: Record<string, number>;
  refs: Row[];
  countries: Row[];
  sizes: Row[];
  browsers: Row[];
  /** Some rarely seen paths were left out. */
  more: boolean;
}

export class VisitsError extends Error {}

async function get(fetcher: typeof fetch, token: string, path: string, query: Record<string, string>): Promise<Record<string, unknown>> {
  for (let tries = 0; ; tries++) {
    const res = await fetcher(`${API}${path}?${new URLSearchParams(query)}`, {
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    // Four calls a second are allowed.
    if (res?.status === 429 && tries < 2) {
      await new Promise((done) => setTimeout(done, 1000));
      continue;
    }
    if (res?.status === 401 || res?.status === 403) throw new VisitsError("visitsKey");
    const json: unknown = res?.ok ? await res.json().catch(() => null) : null;
    if (typeof json !== "object" || json === null) throw new VisitsError("visitsFailed");
    return json as Record<string, unknown>;
  }
}

/** Adds up rows of the same name. */
function summed(rows: readonly Row[]): Row[] {
  const sums = new Map<string, number>();
  for (const r of rows) sums.set(r.name, (sums.get(r.name) ?? 0) + r.count);
  return [...sums].map(([name, count]) => ({ name, count }));
}
/** The same, largest first and without the zeros. */
const ranked = (rows: readonly Row[]) => summed(rows).filter((r) => r.count > 0).sort((a, b) => b.count - a.count);

/** "/games/plo/?ref=share" and "/games/plo" are one page. */
const pageName = (path: string) => path.split("?")[0].replace(/\/+$/, "") || "/";

/** Visits from `start` until `end` (ISO times). `ownHosts`: the app's own addresses, which are not where a visitor came from. */
export async function readVisits(fetcher: typeof fetch, token: string, start: string, end: string, ownHosts: readonly string[]): Promise<Visits> {
  const range = { start, end, limit: "100" };
  const hits: Hit[] = [];
  let more = true;
  for (let i = 0; more && i < PATH_CALLS; i++) {
    const r = await get(fetcher, token, "hits", { ...range, ...(hits.length ? { exclude_paths: hits.map((h) => h.path_id).join(",") } : {}) });
    const next = (r.hits ?? []) as Hit[];
    hits.push(...next);
    more = r.more === true && next.length > 0;
  }
  const views = hits.filter((h) => !h.event);
  // Events carry a referrer, country and screen too: ask about the pages only, or every tap would count as a visit.
  const only = { ...range, include_paths: views.map((h) => h.path_id).join(",") };
  const stat = async (page: string) => (views.length ? (((await get(fetcher, token, page, only)).stats ?? []) as Stat[]) : []);
  // One after another, to stay under four calls a second.
  const refs = await stat("toprefs");
  const countries = await stat("locations");
  const sizes = await stat("sizes");
  const browsers = await stat("browsers");
  const byId = (rows: Stat[]) => ranked(rows.map((s) => ({ name: s.id || s.name, count: s.count })));
  const byName = (rows: Stat[]) => ranked(rows.map((s) => ({ name: s.name, count: s.count })));
  return {
    total: views.reduce((n, h) => n + h.count, 0),
    days: summed(views.flatMap((h) => h.stats.map((s) => ({ name: s.day, count: s.daily })))).sort((a, b) => a.name.localeCompare(b.name)),
    pages: ranked(views.map((h) => ({ name: pageName(h.path), count: h.count }))).slice(0, 10),
    events: Object.fromEntries(ranked(hits.filter((h) => h.event).map((h) => ({ name: h.path.replace(/^\//, "").split("/")[0], count: h.count }))).map((r) => [r.name, r.count])),
    refs: byName(refs).filter((r) => !ownHosts.includes(r.name.split("/")[0])).slice(0, 10),
    countries: byId(countries).slice(0, 5),
    sizes: byId(sizes),
    browsers: byName(browsers).slice(0, 5),
    more,
  };
}
