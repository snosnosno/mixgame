import { useRef, type MouseEvent, type PointerEvent } from "react";

/** A press that moved this far is not a tap (px). */
const STILL = 8;
/** A click this soon after a tap was let go is the same tap (ms). */
const SAME = 700;

/**
 * A tap counts when it is let go: right after chips were held or dragged, a touch screen sends no click.
 * Clicks without a press come from the keyboard and screen readers.
 */
export function usePress(onTap: (i: number) => void) {
  const down = useRef<{ i: number; x: number; y: number } | null>(null);
  const tapped = useRef(-Infinity);
  return (i: number, on: boolean) => ({
    onPointerDown: (e: PointerEvent) => {
      down.current = e.button === 0 ? { i, x: e.clientX, y: e.clientY } : null;
    },
    onPointerLeave: () => {
      down.current = null;
    },
    onPointerUp: (e: PointerEvent) => {
      const p = down.current;
      down.current = null;
      if (!on || p?.i !== i || Math.hypot(e.clientX - p.x, e.clientY - p.y) >= STILL) return;
      tapped.current = e.timeStamp;
      onTap(i);
    },
    onClick: (e: MouseEvent) => {
      if (on && e.timeStamp - tapped.current > SAME) onTap(i);
    },
  });
}
