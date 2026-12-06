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
