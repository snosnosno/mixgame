"use client";

import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent } from "react";
import { fill } from "@/i18n/fill";
import { useI18n } from "@/i18n/useI18n";
import { shares, type Row } from "@/dealing/chipWork";
import type { DeskScene } from "./deskScene";

/** Stacks of chips up close, to be cut by hand. `names`: the winners a pot is cut for. Other `start` rows are laid out afresh. `count`: piles are cut at the right number by themselves. */
export function ChipDesk({ start, names, count = false, onRows }: { start: readonly Row[]; names?: readonly string[]; count?: boolean; onRows: (rows: readonly Row[]) => void }) {
  const { t } = useI18n();
  const canvas = useRef<HTMLCanvasElement>(null);
  const labels = useRef<HTMLDivElement>(null);
  const scene = useRef<DeskScene | null>(null);
  const [hand, setHand] = useState("");
  const [failed, setFailed] = useState(false);
  /** The stack just cut, or what each winner has now. */
  const say = (rows: readonly Row[], row: number) => {
    const { value, left, piles } = rows[row];
    const cut = names ? shares(rows).map((n, k) => `${names[k]} ${n.toLocaleString("en-US")}`) : piles;
    setHand(fill(t("chipCutNow"), { value: value.toLocaleString("en-US"), left, piles: cut.join(", ") || "0" }));
  };
  const changed = useEffectEvent((rows: readonly Row[], row: number) => {
    say(rows, row);
    onRows(rows);
  });
  const inHand = useEffectEvent((rows: readonly Row[], row: number, n: number) => (names ? say(rows, row) : setHand(fill(t("chipHand"), { value: rows[row].value.toLocaleString("en-US"), n }))));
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
        scene.current = new DeskScene({ canvas: canvas.current, labels: labels.current, rows: start, split, count, reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches, onRows: (r, i) => changed(r, i), onHand: (r, i, n) => inHand(r, i, n) });
        // A pot is cut on the desk alone; a count is typed.
        if (split) canvas.current.focus({ preventScroll: true });
      })
      .catch((e: unknown) => {
        console.error("Chip desk failed to start:", e);
        if (!gone) setFailed(true);
      });
    return () => {
      gone = true;
    };
  }, [start, split, count]);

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
      <canvas ref={canvas} tabIndex={0} role="application" aria-label={t(split ? "chipDeskSplitSr" : "chipDeskSr")} data-desk onKeyDown={onKey} className="absolute inset-0 h-full w-full cursor-grab touch-none select-none outline-none -outline-offset-2 focus-visible:outline-2 focus-visible:outline-gold-300 active:cursor-grabbing" />
      <div ref={labels} className="pointer-events-none absolute inset-0 overflow-hidden">
        {start.map((r, i) => (
          <span key={r.value} data-at={`row:${i}`} className={name}>
            {r.value.toLocaleString("en-US")}
          </span>
        ))}
        {names?.map((n, k) => (
          <span key={k} data-at={`pile:${k}`} className={`${name} data-on:bg-gold-400 data-on:text-felt-950`}>
            {n}
          </span>
        ))}
        {/* Filled in by the scene, as the hand moves. */}
        {split && <span data-at="held:0" hidden aria-hidden className={`${name} !bg-gold-400 !text-base !text-felt-950`} />}
      </div>
      <p aria-live="polite" className="sr-only">
        {hand}
      </p>
      {failed && <p role="alert" className="absolute inset-x-3 top-1/2 text-center text-sm font-bold text-white">{t("dealNo3d")}</p>}
    </div>
  );
}
