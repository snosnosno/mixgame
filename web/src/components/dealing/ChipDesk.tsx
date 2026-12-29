"use client";

import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent } from "react";
import { fill } from "@/i18n/fill";
import { useI18n } from "@/i18n/useI18n";
import type { Row } from "@/dealing/chipWork";
import type { DeskScene } from "./deskScene";

/** Stacks of chips up close, cut into even piles to be counted. Other `start` rows are laid out afresh. */
export function ChipDesk({ start, onRows }: { start: readonly Row[]; onRows?: (rows: readonly Row[]) => void }) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const scene = useRef<DeskScene | null>(null);
  const [hand, setHand] = useState("");
  const [failed, setFailed] = useState(false);
  const changed = useEffectEvent((rows: readonly Row[], row: number) => {
    const { value, left, piles } = rows[row];
    setHand(fill(t("chipCutNow"), { value: value.toLocaleString("en-US"), left, piles: piles.join(", ") || "0" }));
    onRows?.(rows);
  });
  const inHand = useEffectEvent((rows: readonly Row[], row: number, n: number) => setHand(fill(t("chipHand"), { value: rows[row].value.toLocaleString("en-US"), n })));

  useEffect(() => {
    if (scene.current) {
      scene.current.set(start);
      // The button that asked for them is gone: the keyboard goes on at the stacks.
      canvas.current?.focus({ preventScroll: true });
      return;
    }
    let gone = false;
    import("./deskScene")
      .then(({ DeskScene }) => {
        if (gone || !canvas.current || !labels.current) return;
        scene.current = new DeskScene({ canvas: canvas.current, labels: labels.current, rows: start, reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches, onRows: (r, i) => changed(r, i), onHand: (r, i, n) => inHand(r, i, n) });
      })
      .catch((e: unknown) => {
        console.error("Chip desk failed to start:", e);
        if (!gone) setFailed(true);
      });
    return () => {
      gone = true;
    };
  }, [start]);

  useEffect(
    () => () => {
      scene.current?.dispose();
      scene.current = null;
    },
    [],
  );

  const onKey = (e: KeyboardEvent) => {
    if (scene.current?.key(e.key)) e.preventDefault();
  };
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      <canvas ref={canvas} tabIndex={0} role="application" aria-label={t("chipDeskSr")} data-desk onKeyDown={onKey} className="absolute inset-0 h-full w-full cursor-grab touch-none select-none outline-none -outline-offset-2 focus-visible:outline-2 focus-visible:outline-gold-300 active:cursor-grabbing" />
      <div ref={labels} className="pointer-events-none absolute inset-0 overflow-hidden">
        {start.map((r, i) => (
          <span key={r.value} data-at={`row:${i}`} className={CHIP_NAME}>
            {r.value.toLocaleString("en-US")}
          </span>
        ))}
      </div>
      <p aria-live="polite" className="sr-only">
        {hand}
      </p>
      {failed && <p role="alert" className="absolute inset-x-3 top-1/2 text-center text-sm font-bold text-white">{t("dealNo3d")}</p>}
    </div>
  );
}

/** A name kept beside some chips by their scene. */
export const CHIP_NAME = "absolute left-0 top-0 whitespace-nowrap rounded-md bg-black/60 px-1.5 text-xs font-bold leading-5 text-white tabular";
