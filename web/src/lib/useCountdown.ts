"use client";

import { useEffect, useRef, useState } from "react";

export const GAME_SECONDS = 60;

/**
 * Counts down once per second while `running`. Calls onEnd once at zero.
 * `start()` resets to the full time.
 */
export function useCountdown(running: boolean, onEnd: () => void, seconds = GAME_SECONDS) {
  const [remaining, setRemaining] = useState(seconds);
  const endRef = useRef(onEnd);
  useEffect(() => {
    endRef.current = onEnd;
  });

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      setRemaining((r) => {
        if (r <= 1) {
          clearInterval(id);
          // Run after this state update finishes.
          setTimeout(() => endRef.current(), 0);
          return 0;
        }
        return r - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running]);

  return { remaining, reset: () => setRemaining(seconds) };
}
