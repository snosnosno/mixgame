"use client";

import { useEffect, useState } from "react";
import { localDateString } from "@/drills/daily/daily";

/**
 * Today's date in the player's time zone ("2026-12-06"), read after hydration so the static HTML
 * (built on another day) and the first client render match. null until then. `read` picks another
 * day (useCreditToday: Korea's in remote mode).
 */
export function useToday(read: (now: Date) => string = localDateString): string | null {
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the clock after hydration
    setToday(read(new Date()));
  }, [read]);
  return today;
}

/** "1:05" from milliseconds. */
export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** "1월 3일" / "Jan 3" for a calendar day "2027-01-03". */
export const shortDay = (day: string, lang: "ko" | "en") =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString(lang === "ko" ? "ko-KR" : "en-US", { month: lang === "ko" ? "long" : "short", day: "numeric", timeZone: "UTC" });
