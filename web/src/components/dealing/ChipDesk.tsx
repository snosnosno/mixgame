"use client";

import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent } from "react";
import { fill } from "@/i18n/fill";
import { useI18n } from "@/i18n/useI18n";
import { shares, type Row } from "@/dealing/chipWork";
import type { DeskScene } from "./deskScene";

/** Stacks of chips up close, to be cut by hand. `names`: the winners a pot is cut for. Other `start` rows are laid out afresh. */
export function ChipDesk({ start, names, onRows }: { start: readonly Row[]; names?: readonly string[]; onRows: (rows: readonly Row[]) => void }) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const scene = useRef<DeskScene | null>(null);
  const [hand, setHand] = useState("");
  const [failed, setFailed] = useState(false);
  /** The stack just cut, or what each winner has now. */
  const changed = useEffectEvent((rows: readonly Row[], row: number) => {
    const { value, left, piles } = rows[row];
    const cut = names ? shares(rows).map((n, k) => `${names[k]} ${n.toLocaleString("en-US")}`) : piles;
    setHand(fill(t("chipCutNow"), { value: value.toLocaleString("en-US"), left, piles: cut.join(", ") || "0" }));
    onRows(rows);
  });
  const inHand = useEffectEvent((value: number, n: number) => setHand(fill(t("chipHand"), { value: value.toLocaleString("en-US"), n })));
  const split = names !== undefined;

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
        scene.current = new DeskScene({ canvas: canvas.current, labels: labels.current, rows: start, split, reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches, onRows: (r, i) => changed(r, i), onHand: (v, n) => inHand(v, n) });
      })
      .catch((e: unknown) => {
        console.error("Chip desk failed to start:", e);
        if (!gone) setFailed(true);
      });
    return () => {
      gone = true;
    };
  }, [start, split]);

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
  const name = "absolute left-0 top-0 whitespace-nowrap rounded-md bg-black/60 px-1.5 text-xs font-bold leading-5 text-white tabular";
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      <canvas ref={canvas} tabIndex={0} role="application" aria-label={t("chipDeskSr")} data-desk onKeyDown={onKey} className="absolute inset-0 h-full w-full cursor-grab touch-none select-none outline-none -outline-offset-2 focus-visible:outline-2 focus-visible:outline-gold-300 active:cursor-grabbing" />
      <div ref={labels} className="pointer-events-none absolute inset-0 overflow-hidden">
        {start.map((r, i) => (
          <span key={r.value} data-at={`row:${i}`} className={name}>
            {r.value.toLocaleString("en-US")}
          </span>
        ))}
        {names?.map((n, k) => (
          <span key={k} data-at={`pile:${k}`} className={name}>
            {n}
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
