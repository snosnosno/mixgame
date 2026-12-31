"use client";

import { useEffect, useEffectEvent, useState } from "react";
import type { usePaidStart } from "./usePaidStart";
import { startAsked, takeStart } from "@/lib/startNow";

/**
 * Starts the round by itself when the page was opened from a menu (StartLink), once the credits are known.
 * True until it has started or could not: the setup stays hidden meanwhile. `unless`: something else waits here.
 */
export function useStartNow(path: string, gate: ReturnType<typeof usePaidStart>["gate"], start: () => Promise<void>, unless?: () => boolean): boolean {
  const [auto, setAuto] = useState(() => startAsked(path));
  // `unless` is asked here, right before the start: a round is never paid over what waits.
  const go = useEffectEvent(() => void (gate === "open" && !unless?.() ? start() : Promise.resolve()).finally(() => setAuto(false)));
  // The ask is good for this visit only.
  useEffect(() => void takeStart(path), [path]);
  useEffect(() => {
    if (!auto || gate === "wait") return;
    const id = setTimeout(go);
    return () => clearTimeout(id);
  }, [auto, gate]);
  return auto;
}
