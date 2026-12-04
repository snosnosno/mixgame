"use client";

import type { ReactNode } from "react";
import { useI18n } from "@/i18n/useI18n";
import { PlayingCard, CardRow } from "./PlayingCard";

export function Board({ cards, width, highlightCards }: { cards: string[]; width: number; highlightCards?: string[] }) {
  const { t } = useI18n();
  return (
    <section aria-label={t("communityCards")} className="mb-3 flex flex-col items-center gap-1.5">
      <h2 className="text-sm font-bold uppercase tracking-wide text-gold-400">{t("communityCards")}</h2>
      <div className="flex gap-2">
        {cards.map((c) => (
          <PlayingCard key={c} code={c} width={width} highlight={highlightCards?.includes(c)} />
        ))}
      </div>
    </section>
  );
}

export type TileState = "idle" | "picked" | "correct" | "wrong" | "answer" | "low";

const tileStyles: Record<TileState, string> = {
  idle: "border-white/15 bg-white/10 hover:bg-white/20",
  picked: "border-violet-400 bg-violet-500/30",
  correct: "border-emerald-400 bg-emerald-500/30",
  wrong: "border-red-400 bg-red-500/30",
  answer: "border-gold-400 bg-gold-400/20",
  low: "border-sky-400 bg-sky-500/30",
};

export function PlayerTile({
  index,
  cards,
  width,
  state = "idle",
  badge,
  caption,
  highlightCards,
  onClick,
  disabled,
}: {
  index: number;
  cards: string[];
  width: number;
  state?: TileState;
  badge?: ReactNode;
  caption?: ReactNode;
  highlightCards?: string[];
  onClick?: () => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || !onClick}
      className={`relative flex flex-col items-center gap-1.5 rounded-2xl border-2 px-2 py-2 transition enabled:active:scale-[0.97] disabled:cursor-default ${tileStyles[state]}`}
    >
      <span className="flex items-center gap-1 text-sm font-bold">
        {t("player")} {index + 1}
        {badge}
      </span>
      <CardRow cards={cards} width={width} overlap={0.3} highlightCards={highlightCards} />
      {caption && <span className="text-xs leading-tight text-white/85">{caption}</span>}
    </button>
  );
}
