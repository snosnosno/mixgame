"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { playSound } from "@/lib/sound";
import type { ChipPlace } from "@/drills/payout/payout";
import { ChipColumn } from "../Chips";

/** Chips between thumb and finger: n chips of one colour, picked up at `from`. */
export interface Hand {
  d: number;
  n: number;
  from: ChipPlace;
  x: number;
  y: number;
  /** The drop target under the pointer (its data-drop), once the chips have moved. */
  over: string | null;
  moved: boolean;
}

interface Flight {
  id: number;
  d: number;
  n: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

/** A press becomes a drag after this many pixels. */
const DRAG_PX = 8;
/** Holding still picks up one more chip: the first after HOLD_MS, then every GROW_MS. */
const HOLD_MS = 380;
const GROW_MS = 110;
const HAND_SIZE = 44;

/** A short tap in the hand when chips land (phones that can). */
export const buzz = () => navigator.vibrate?.(10);
const centre = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};
const targetAt = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-drop]")?.dataset.drop ?? null;

/**
 * Moving chips like a dealer: press to pick one up, hold for more, drag and let go over a `data-drop`
 * target, or let go without moving (`onTap`, which says where the
 * chips slide to). Both are settled on pointerup:
 * after a long press a touch screen sends no click. `click` is for the keyboard and screen readers.
 * `carry`: the chips lie on a 3D table, which moves them itself; here only how many are in the hand is shown.
 */
export function useChipDrag(onDrop: (from: ChipPlace, to: ChipPlace, d: number, n: number) => void, onTap: (from: ChipPlace, d: number, n: number) => Element | null, carry?: (hand: Hand | null) => void) {
  const [hand, setHand] = useState<Hand | null>(null);
  const [flights, setFlights] = useState<Flight[]>([]);
  const on = useRef({ onDrop, onTap });
  useEffect(() => {
    on.current = { onDrop, onTap };
  });
  const settled = useRef(false);
  const release = useRef<() => void>(() => {});
  const nextId = useRef(0);
  useEffect(() => () => release.current(), []);

  /** Chips sliding from one element to another, for moves made without dragging. */
  const fly = useCallback((d: number, n: number, from: Element | null, to: Element | null) => {
    if (!from || !to) return;
    const a = centre(from);
    const b = centre(to);
    nextId.current += 1;
    const id = nextId.current;
    setFlights((f) => [...f, { id, d, n, ...a, dx: b.x - a.x, dy: b.y - a.y }]);
  }, []);

  /** `whole`: pick up that many chips at once (the dealer's stack), without growing the hand. */
  const grab = useCallback((e: ReactPointerEvent, from: ChipPlace, d: number, held: number, whole?: number) => {
    if (e.button !== 0 || held < d) return;
    release.current();
    const pointer = e.pointerId;
    const el = e.currentTarget;
    const max = whole ?? Math.floor(held / d);
    const start = { x: e.clientX, y: e.clientY };
    let cur: Hand = { d, n: whole ?? 1, from, ...start, over: null, moved: false };
    let timer: ReturnType<typeof setTimeout>;
    const set = (next: Partial<Hand>) => {
      cur = { ...cur, ...next };
      setHand(cur);
    };
    const grow = () => {
      if (cur.moved || cur.n >= max) return;
      playSound("chip");
      set({ n: cur.n + 1 });
      timer = setTimeout(grow, GROW_MS);
    };
    const onMove = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      // The release was missed (the window lost focus): the chips go back.
      if (ev.buttons === 0) return stop();
      const moved = cur.moved || Math.hypot(ev.clientX - start.x, ev.clientY - start.y) > DRAG_PX;
      if (moved) set({ x: ev.clientX, y: ev.clientY, moved, over: targetAt(ev.clientX, ev.clientY) });
    };
    const stop = () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      release.current = () => {};
      setHand(null);
    };
    const onUp = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      stop();
      settled.current = true;
      if (!cur.moved) return fly(d, cur.n, el, on.current.onTap(from, d, cur.n));
      const to = targetAt(ev.clientX, ev.clientY);
      if (to !== null) on.current.onDrop(from, to === "pot" || to.startsWith("s") ? (to as ChipPlace) : Number(to), d, cur.n);
    };
    const onCancel = (ev: PointerEvent) => ev.pointerId === pointer && stop();
    settled.current = false;
    release.current = stop;
    timer = setTimeout(grow, HOLD_MS);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
  }, [fly]);

  /** The click handler: only for a click made without a pointer; a press was settled when it was let go. */
  const click = useCallback(
    (e: ReactMouseEvent, from: ChipPlace, d: number) => {
      const after = settled.current;
      settled.current = false;
      if (e.detail === 0 || !after) fly(d, 1, e.currentTarget, on.current.onTap(from, d, 1));
    },
    [fly],
  );

  const inHand = hand && (hand.moved || hand.n > 1) ? hand : null;
  const carried = useEffectEvent((h: Hand | null) => carry?.(h));
  useEffect(() => carried(inHand), [inHand]);
  const layer =
    (inHand || flights.length > 0) &&
    createPortal(
      <div aria-hidden className="pointer-events-none fixed inset-0 z-[60]">
        {flights.map((f) => (
          <span
            key={f.id}
            className="absolute animate-chip-fly"
            style={{ left: f.x, top: f.y, "--dx": `${f.dx}px`, "--dy": `${f.dy}px` } as React.CSSProperties}
            onAnimationEnd={() => setFlights((all) => all.filter((x) => x.id !== f.id))}
          >
            <ChipColumn d={f.d} count={Math.min(f.n, 10)} size={34} />
          </span>
        ))}
        {inHand && (
          // Above the fingertip, so the chips stay visible on a phone.
          <span data-hand className="absolute flex -translate-x-1/2 -translate-y-[85%] flex-col items-center" style={{ left: inHand.x, top: inHand.y }}>
            {inHand.n > 1 && <b className="tabular mb-1 rounded-full bg-gold-300 px-2 text-sm font-black text-felt-950">×{inHand.n}</b>}
            {carry ? <span style={{ height: HAND_SIZE }} /> : <ChipColumn d={inHand.d} count={Math.min(inHand.n, 10)} size={HAND_SIZE} />}
          </span>
        )}
      </div>,
      document.body,
    );

  return { grab, click, fly, layer, over: inHand?.over ?? null };
}
