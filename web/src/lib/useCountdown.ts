"use client";

import { useEffect, useRef, useState } from "react";

export const GAME_SECONDS = 60;

/**
 * Counts down once per second while `running`. Calls onEnd once when it reaches zero.
 * `reset()` restores the full time.
 */
export function useCountdown(running: boolean, onEnd: () => void, seconds = GAME_SECONDS) {
  const [remaining, setRemaining] = useState(seconds);
  const endRef = useRef(onEnd);
  useEffect(() => {
    endRef.current = onEnd;
  });

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setRemaining((r) => Math.max(0, r - 1)), 1000);
    return () => clearInterval(id);
  }, [running]);

  // Side effects stay out of the state updater (React may call updaters twice).
  useEffect(() => {
    if (running && remaining === 0) endRef.current();
  }, [running, remaining]);

  return { remaining, reset: () => setRemaining(seconds) };
}
