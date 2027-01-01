/**
 * Optional, privacy-friendly analytics (GoatCounter: no cookies, no personal data).
 * NEXT_PUBLIC_GOATCOUNTER picks the site code at build time; unset keeps the app's existing
 * "mixgame" counter, and an empty value or "off" turns analytics off (no script, helpers do nothing).
 */

/** A GoatCounter site code ("mixgame" → https://mixgame.goatcounter.com), or null if unset or malformed. */
export function goatCounterCode(value: string | undefined): string | null {
  const code = value?.trim().toLowerCase();
  return code && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(code) ? code : null;
}

/** The counter the app has always used (2.x hardcoded it), kept as the default. */
export const DEFAULT_GOATCOUNTER = "mixgame";

/** Build-time setting → site code: unset = default, "" or "off" = disabled. */
export function resolveGoatCounter(value: string | undefined): string | null {
  if (value === undefined) return DEFAULT_GOATCOUNTER;
  return value.trim().toLowerCase() === "off" ? null : goatCounterCode(value);
}

export const GOATCOUNTER_CODE = resolveGoatCounter(process.env.NEXT_PUBLIC_GOATCOUNTER);

export type DrillEvent =
  | "drill-start"
  | "drill-finish"
  | "daily-start"
  | "daily-finish"
  | "share"
  // Paying funnel (plan/08-business.md §6.1): counts only, never an account, email or amount paid.
  | "paywall" // the lock screen: today's free rounds are used and nothing is left
  | "store-view"
  | "buy-click" // /<product id>
  | "transfer-order" // /<product id>: ordered by bank transfer, not paid yet
  | "buy-login" // /<product id>: tapped buy without being a member, sent to log in first
  | "buy-done" // /credits | /item
  | "buy-fail"
  | "buy-cancel"
  | "theme-buy" // /<theme id>
  | "ad-watch"
  | "ad-result" // /<granted | skipped | unfilled | error …>
  | "signup"
  | "login"
  | "exam-start"
  | "exam-finish" // /pass | /fail
  | "dealing-start"
  | "dealing-finish"
  | "install-shown" // /prompt | /ios
  | "install-accept"
  | "install-later"
  | "installed"
  | "notes-start"
  | "notes-finish"
  | "report" // /<variant>/<drill>: opened a ruling report mail

/** Event path as GoatCounter lists it, e.g. "drill-finish/plo/showdown" or "daily-start/dealersChoice". */
export function eventPath(event: DrillEvent, ...parts: string[]): string {
  return [event, ...parts.map((p) => p.replace(/[^\w-]/g, "")).filter(Boolean)].join("/");
}

interface GoatCounter {
  count: (vars: { path: string; title?: string; event?: boolean }) => void;
}

const counter = (): GoatCounter | undefined =>
  typeof window === "undefined" ? undefined : (window as unknown as { goatcounter?: GoatCounter }).goatcounter;

/** Events from before count.js loaded: a screen opened directly counts itself first. Capped, as a blocked script never loads. */
let waiting: string[] = [];

/** Counts an event (no-op when analytics is off or blocked). */
export function track(event: DrillEvent, ...parts: string[]) {
  try {
    const path = eventPath(event, ...parts);
    const c = counter();
    if (c?.count) c.count({ path, event: true });
    else if (GOATCOUNTER_CODE && waiting.length < 20) waiting = [...waiting, path];
  } catch {
    // Analytics must never break a drill.
  }
}

/** Sends the events that were waiting for count.js. */
export function flushEvents() {
  const paths = waiting;
  waiting = [];
  try {
    for (const path of paths) counter()?.count({ path, event: true });
  } catch {
    // ignore
  }
}

/** Counts a client-side page change (count.js only counts the first page load by itself). */
export function trackPageView(path: string) {
  try {
    counter()?.count({ path });
  } catch {
    // ignore
  }
}
