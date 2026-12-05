"use client";

import { PlayingCard } from "./PlayingCard";

export type PickState = "idle" | "picked" | "correct" | "wrong" | "answer";

const ring: Record<PickState, string> = {
  idle: "",
  picked: "-translate-y-2 ring-[3px] ring-gold-300",
  correct: "-translate-y-2 ring-[3px] ring-win",
  wrong: "-translate-y-2 ring-[3px] ring-lose",
  answer: "ring-[3px] ring-gold-400 ring-offset-2 ring-offset-felt-900",
};

/**
 * A row of cards to tap on and off (CardPicker, plan/03-design.md §4). Selection limits live in the
 * drill's pure logic; this only shows state and reports taps. Cards that cannot be picked now are
 * dimmed but stay tappable when already picked, so a pick can always be taken back.
 */
export function CardPicker({
  label,
  cards,
  width,
  stateOf,
  canPick,
  onToggle,
}: {
  label: string;
  cards: string[];
  width: number;
  stateOf: (card: string) => PickState;
  canPick?: (card: string) => boolean;
  onToggle?: (card: string) => void;
}) {
  return (
    <section aria-label={label} className="flex flex-col items-center gap-2">
      <h2 className="eyebrow">{label}</h2>
      <div className="flex justify-center gap-1 rounded-2xl border border-white/[0.07] bg-felt-950/35 p-2 pt-3 sm:gap-2">
        {cards.map((c) => {
          const state = stateOf(c);
          const picked = state !== "idle" && state !== "answer";
          const enabled = !!onToggle && (picked || (canPick?.(c) ?? true));
          return (
            <button
              key={c}
              type="button"
              aria-pressed={picked}
              disabled={!enabled}
              onClick={() => onToggle?.(c)}
              className={`rounded-[0.3rem] transition duration-150 enabled:active:scale-95 disabled:cursor-default ${ring[state]} ${
                onToggle && !enabled ? "opacity-40" : ""
              }`}
            >
              <PlayingCard code={c} width={width} />
            </button>
          );
        })}
      </div>
    </section>
  );
}
