"use client";

import { PlayingCard } from "./PlayingCard";

/** idle: can be tapped · picked: chosen · best: part of the best hand · wrong: chosen but not in it · unused: not in it. */
export type PickMark = "idle" | "picked" | "best" | "wrong" | "unused";

/**
 * CardPicker (plan/03-design.md §4): a row of tappable cards. Tap to pick, tap again to put back;
 * cards that would break the limit are disabled. After judging, marks show the best cards.
 */
export function CardPicker({
  label,
  cards,
  width,
  mark,
  canPick,
  onToggle,
  dealOffset = 0,
  deal,
}: {
  label: string;
  cards: string[];
  width: number;
  mark: (card: string) => PickMark;
  /** Whether an unpicked card may be added now; picked cards can always be put back. */
  canPick: (card: string) => boolean;
  /** Omit once the question is answered. */
  onToggle?: (card: string) => void;
  dealOffset?: number;
  deal?: boolean;
}) {
  return (
    <section aria-label={label} className="flex flex-col items-center gap-2">
      <h2 className="eyebrow">{label}</h2>
      <div className="flex justify-center gap-1.5 rounded-2xl border border-white/[0.07] bg-felt-950/35 p-2 shadow-[inset_0_2px_12px_rgb(0_0_0/0.35)] sm:gap-2">
        {cards.map((c, i) => {
          const m = mark(c);
          const picked = m === "picked";
          const enabled = !!onToggle && (picked || canPick(c));
          // Read-only (answered, or the hand-name drill): plain cards, not disabled buttons.
          if (!onToggle)
            return (
              <div key={c} className="relative">
                <PlayingCard code={c} width={width} highlight={m === "best"} dim={m === "unused"} dealIndex={deal ? dealOffset + i : undefined} />
                {m === "wrong" && (
                  <span aria-hidden className="absolute inset-0 flex items-center justify-center rounded-[6px] bg-lose/35 text-2xl font-black text-white drop-shadow">
                    ✗
                  </span>
                )}
              </div>
            );
          return (
            <button
              key={c}
              type="button"
              aria-pressed={picked}
              disabled={!enabled}
              onClick={() => onToggle(c)}
              className={`relative rounded-[6px] transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold-300 ${
                picked ? "-translate-y-2" : ""
              } ${enabled ? "active:scale-95" : "cursor-not-allowed"}`}
            >
              <PlayingCard
                code={c}
                width={width}
                highlight={picked || m === "best"}
                dim={!enabled || m === "unused"}
                dealIndex={deal ? dealOffset + i : undefined}
              />
              {m === "wrong" && (
                <span aria-hidden className="absolute inset-0 flex items-center justify-center rounded-[6px] bg-lose/35 text-2xl font-black text-white drop-shadow">
                  ✗
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
