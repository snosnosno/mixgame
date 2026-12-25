"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Lets a question stop the drill clock while it is busy (replaying the betting, waiting between
 * streets). Each caller holds its own pause: the clock runs only when nobody holds one.
 */
export const DrillPause = createContext<(holder: object, busy: boolean) => void>(() => {});

export function usePauseWhile(busy: boolean) {
  const pause = useContext(DrillPause);
  const [holder] = useState(() => ({}));
  useEffect(() => {
    pause(holder, busy);
    return () => pause(holder, false);
  }, [busy, pause, holder]);
}

/** Pause holders → "is the clock paused?", for the runner that owns the clock. */
export function usePauseHolders(): [paused: boolean, pause: (holder: object, busy: boolean) => void] {
  const holders = useRef(new Set<object>());
  const [paused, setPaused] = useState(false);
  const pause = useCallback((holder: object, busy: boolean) => {
    if (busy) holders.current.add(holder);
    else holders.current.delete(holder);
    setPaused(holders.current.size > 0);
  }, []);
  return [paused, pause];
}

/** True while the runner shows a missed question's review on request: its explanation opens at once. */
export const AutoExplain = createContext(false);
export const useAutoExplain = () => useContext(AutoExplain);

/** While a missed question waits, "next question" from inside the explanation sheet too (`last`: on to the result). */
export const ExplainNext = createContext<{ onNext: () => void; last: boolean } | null>(null);
export const useExplainNext = () => useContext(ExplainNext);

/** Extra content at the foot of the explanation sheet (the ruling report link). */
export const ExplainExtra = createContext<ReactNode>(null);
export const useExplainExtra = () => useContext(ExplainExtra);
