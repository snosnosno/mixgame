"use client";

import type { ReactNode } from "react";
import { useI18n } from "@/i18n/useI18n";
import { PlayingCard, CardRow } from "./PlayingCard";
import { seatLabel } from "./PotBreakdown";

export function Board({
  cards,
  width,
  highlightCards,
  deal,
  title,
}: {
  cards: string[];
  width: number;
  highlightCards?: string[];
  deal?: boolean;
  /** Heading in place of "커뮤니티 카드" (double board: 보드 1 / 보드 2). */
  title?: string;
}) {
  const { t } = useI18n();
  const heading = title ?? t("communityCards");
  return (
    <section aria-label={heading} className="relative mb-4 flex flex-col items-center gap-2">
      <h2 className="eyebrow">{heading}</h2>
      <div className="flex gap-1.5 rounded-2xl border border-white/[0.07] bg-felt-950/35 p-2 shadow-[inset_0_2px_12px_rgb(0_0_0/0.35)] sm:gap-2">
        {cards.map((c, i) => (
          <PlayingCard
            key={c}
            code={c}
            width={width}
            highlight={highlightCards?.includes(c)}
            dim={highlightCards !== undefined && !highlightCards.includes(c)}
            dealIndex={deal ? i : undefined}
          />
        ))}
      </div>
    </section>
  );
}

export type TileState = "idle" | "picked" | "correct" | "wrong" | "answer" | "low";

const tileStyles: Record<TileState, string> = {
  idle: "border-white/[0.08] bg-felt-950/30 enabled:border-gold-400/45 enabled:hover:border-gold-400/50 enabled:hover:bg-felt-950/45",
  picked: "border-gold-300 bg-gold-400/15",
  correct: "border-win bg-win/15 shadow-[0_0_0_4px_rgb(52_211_153/0.15)]",
  wrong: "border-lose bg-lose/15 animate-shake",
  answer: "border-gold-400 bg-gold-400/12 shadow-[0_0_0_4px_rgb(233_185_73/0.15)]",
  low: "border-low bg-low/15 shadow-[0_0_0_4px_rgb(124_199_255/0.15)]",
};

/** Pixels for the seat name in a one-hand-per-line tile. */
export const ROW_NAME_WIDTH = 46;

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
  deal,
  overlap = 0.3,
  breaks,
  hand,
  row,
  out,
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
  deal?: boolean;
  overlap?: number;
  breaks?: readonly number[];
  /** Replaces the face-up card row (e.g. a stud hand with cards face down). */
  hand?: ReactNode;
  /** Name beside the cards instead of above them: one hand per line. */
  row?: boolean;
  /** Not part of this pot: the tile stands back. */
  out?: boolean;
}) {
  const { t } = useI18n();
  const cardRow = hand ?? <CardRow cards={cards} width={width} overlap={overlap} breaks={breaks} highlightCards={highlightCards} dimOthers={!!highlightCards} deal={deal} />;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || !onClick}
      aria-pressed={onClick ? state === "picked" : undefined}
      data-tap={(onClick && !disabled && state === "idle") || undefined}
      className={`group relative flex flex-col items-center gap-2 rounded-2xl border-[1.5px] px-2 pb-2.5 pt-2 transition duration-200
        enabled:active:scale-[0.97] disabled:cursor-default ${out ? "opacity-45" : ""} ${tileStyles[state]}`}
    >
      {row ? (
        <span className="flex items-center justify-center">
          <span className="flex shrink-0 flex-col items-center gap-1 pr-1 text-base font-extrabold text-white/90" style={{ width: ROW_NAME_WIDTH }}>
            {seatLabel(t, index)}
            {badge}
          </span>
          {cardRow}
        </span>
      ) : (
        <>
          <span className="flex h-5 items-center gap-1.5 text-[13px] font-bold text-white/85">
            {seatLabel(t, index)}
            {badge}
          </span>
          {cardRow}
        </>
      )}
      {caption && <span className="w-full text-[11.5px] font-medium leading-snug text-white/80">{caption}</span>}
    </button>
  );
}

export function Badge({ children, tone }: { children: ReactNode; tone: "gold" | "sky" }) {
  return (
    <span
      className={`inline-flex items-center gap-0.5 whitespace-nowrap rounded-md px-1.5 py-px text-[10px] font-extrabold tracking-wide ${
        tone === "gold" ? "bg-gold-400 text-felt-950" : "bg-low text-felt-950"
      }`}
    >
      {children}
    </span>
  );
}

/** Result / prompt strip under the table. */
export function Feedback({ tone, title, children }: { tone: "win" | "lose" | "info"; title?: ReactNode; children?: ReactNode }) {
  const color = tone === "win" ? "border-win/40 text-win" : tone === "lose" ? "border-lose/40 text-lose" : "border-white/10 text-white/85";
  return (
    <div data-verdict className={`panel animate-fade-up border px-4 py-3 text-center ${color}`}>
      {title && <p className="text-lg font-extrabold tracking-tight">{title}</p>}
      {children && <div className="mt-0.5 text-[13px] leading-relaxed text-white/85">{children}</div>}
    </div>
  );
}
