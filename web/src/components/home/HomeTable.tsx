"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { homeCards } from "@/dealing/quiz/homeCards";
import { getVariant } from "@/poker/variants/registry";
import { useActiveCard, useActiveTheme } from "@/stores/credits";
import { leaveTable, tableNow, takeTable } from "../quiz/keeper";
import type { QuizScene } from "../quiz/quizScene";

/** The page is there to be used first: the 3D table is built this long after it (ms). */
const LATER = 900;
/** The player asked the browser to load less: the picture stays. */
const saving = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/** The table of the picked game, only to look at. A picture of it at first, and where 3D cannot be shown. */
export function HomeTable({ game, className = "" }: { game: string; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const table = useRef<QuizScene | null>(null);
  const [up, setUp] = useState(false);
  const theme = useActiveTheme();
  const back = useActiveCard();
  const cards = useMemo(() => homeCards(getVariant(game)), [game]);

  const enter = useEffectEvent((scene: QuizScene) => {
    table.current = scene;
    scene.enter(box.current!, () => setUp(true));
    scene.show(cards);
    scene.mark([], null);
  });
  useEffect(() => {
    let gone = false;
    const now = tableNow(cards.stud);
    const timer = now ? undefined : setTimeout(() => {
      if (saving()) return;
      takeTable(cards.stud).then(
        (scene) => {
          if (!gone) return enter(scene);
          // Left while it was being built, and no question has taken it.
          if (!scene.canvas.isConnected) leaveTable(scene);
        },
        (e: unknown) => console.warn("No 3D table on the home page:", e),
      );
    }, LATER);
    if (now) enter(now);
    return () => {
      gone = true;
      clearTimeout(timer);
      if (table.current) leaveTable(table.current);
      table.current = null;
      setUp(false);
    };
  }, [cards.stud]);
  const show = useEffectEvent(() => table.current?.show(cards));
  useEffect(() => {
    // After the page has been painted in the theme.
    const frame = requestAnimationFrame(() => show());
    return () => cancelAnimationFrame(frame);
  }, [cards, theme, back]);

  return (
    <div ref={box} aria-hidden data-home-table={up ? "3d" : "picture"} className={`pointer-events-none relative isolate overflow-hidden bg-[radial-gradient(ellipse_at_center,var(--color-felt-600),var(--color-felt-900)_75%)] ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- static export: no image server */}
      {!up && !theme && !back && <img src="/home-table.webp" alt="" width={1280} height={576} fetchPriority="high" className="absolute inset-0 h-full w-full object-cover" />}
    </div>
  );
}
