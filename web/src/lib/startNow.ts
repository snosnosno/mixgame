/**
 * A practice picked from a menu starts at once, without a start screen. The menu says so here and the page takes it.
 * It is kept in memory only: a reload, a shared link or the back button never starts (and pays for) a round.
 */
const LASTS_MS = 15_000;
let wanted: { path: string; at: number } | null = null;

const pathOf = (href: string) => href.split("?")[0];

export function askStart(href: string, now = Date.now()) {
  wanted = { path: pathOf(href), at: now };
}

/** Whether the page was asked to start, without taking the ask. */
export const startAsked = (path: string, now = Date.now()) => wanted !== null && wanted.path === path && now - wanted.at < LASTS_MS;

/** True once, for the page that was asked to start. */
export function takeStart(path: string, now = Date.now()): boolean {
  const asked = startAsked(path, now);
  wanted = null;
  return asked;
}
