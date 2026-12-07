"use client";

import { createContext, useContext, useEffect } from "react";

/** Lets a question stop the drill clock while it is busy (replaying the betting). */
export const DrillPause = createContext<(busy: boolean) => void>(() => {});

export function usePauseWhile(busy: boolean) {
  const pause = useContext(DrillPause);
  useEffect(() => {
    pause(busy);
    return () => pause(false);
  }, [busy, pause]);
}

/** True while the runner shows a missed question's review on request: its explanation opens at once. */
export const AutoExplain = createContext(false);
export const useAutoExplain = () => useContext(AutoExplain);

/** While a missed question waits, "next question" from inside the explanation sheet too. */
export const ExplainNext = createContext<(() => void) | null>(null);
export const useExplainNext = () => useContext(ExplainNext);
