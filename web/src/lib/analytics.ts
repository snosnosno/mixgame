/**
 * Optional, privacy-friendly analytics (GoatCounter: no cookies, no personal data).
 * Off unless NEXT_PUBLIC_GOATCOUNTER names a site code at build time; then layout.tsx loads
 * count.js and these helpers send page views and drill events. Without it they do nothing.
 */

/** A GoatCounter site code ("mixgame" → https://mixgame.goatcounter.com), or null if unset or malformed. */
export function goatCounterCode(value: string | undefined): string | null {
  const code = value?.trim().toLowerCase();
  return code && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(code) ? code : null;
}

export const GOATCOUNTER_CODE = goatCounterCode(process.env.NEXT_PUBLIC_GOATCOUNTER);

export type DrillEvent = "drill-start" | "drill-finish" | "daily-start" | "daily-finish";

/** Event path as GoatCounter lists it, e.g. "drill-finish/plo/showdown" or "daily-start/horse". */
export function eventPath(event: DrillEvent, ...parts: string[]): string {
  return [event, ...parts.map((p) => p.replace(/[^\w-]/g, ""))].join("/");
}

interface GoatCounter {
  count: (vars: { path: string; title?: string; event?: boolean }) => void;
}

const counter = (): GoatCounter | undefined =>
  typeof window === "undefined" ? undefined : (window as unknown as { goatcounter?: GoatCounter }).goatcounter;

/** Counts an event (no-op when analytics is off, blocked or not loaded yet). */
export function track(event: DrillEvent, ...parts: string[]) {
  try {
    counter()?.count({ path: eventPath(event, ...parts), event: true });
  } catch {
    // Analytics must never break a drill.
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
