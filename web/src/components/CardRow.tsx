"use client";

import { PlayingCard } from "./PlayingCard";

/** idle: plain · best: part of the best hand · unused: not in it. */
export type CardMark = "idle" | "best" | "unused";

/** A row of cards on a felt strip (board or hand); after the answer, the best five are lit. */
export function CardRow({
  label,
  cards,
  width,
  mark,
  dealOffset = 0,
  deal,
}: {
  label: string;
  cards: string[];
  width: number;
  mark: (card: string) => CardMark;
  dealOffset?: number;
  deal?: boolean;
}) {
  return (
    <section aria-label={label} className="flex flex-col items-center gap-2">
      <h2 className="eyebrow">{label}</h2>
      <div className="flex justify-center gap-1.5 rounded-2xl border border-white/[0.07] bg-felt-950/35 p-2 shadow-[inset_0_2px_12px_rgb(0_0_0/0.35)] sm:gap-2">
        {cards.map((c, i) => {
          const m = mark(c);
          return <PlayingCard key={c} code={c} width={width} highlight={m === "best"} dim={m === "unused"} dealIndex={deal ? dealOffset + i : undefined} />;
        })}
      </div>
    </section>
  );
}
