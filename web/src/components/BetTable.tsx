"use client";

import type { ReactNode } from "react";
import { chipBreakdown, isChipAmount, MIN_CHIP, type ChipDenomination } from "@/poker/core/chips";
import { formatAmount } from "./NumPad";
import { useI18n } from "@/i18n/useI18n";

/** Chip colours by denomination (poker/core/chips.ts), so a stack shows what it is made of. */
export const CHIP_COLORS: Record<ChipDenomination, string> = {
  100: "#26303b",
  500: "#7c3aed",
  1000: "#eab308",
  5000: "#dc2626",
  25000: "#16a34a",
  100000: "#0ea5e9",
  500000: "#db2777",
};

/**
 * A small stack of casino chips with the amount next to it (the bet in front of a seat). The stack
 * holds one chip per denomination the amount needs (largest at the bottom); an all-in gets an orange ring.
 */
export function ChipStack({
  amount,
  tone = "red",
}: {
  amount: number;
  tone?: "red" | "orange";
}) {
  const chips = isChipAmount(amount) ? chipBreakdown(amount).map((c) => c.denomination) : [MIN_CHIP];
  return (
    <span
      className={`inline-flex animate-pop items-center gap-1 whitespace-nowrap rounded-full bg-felt-950/75 py-0.5 pl-1 pr-2 shadow-md ring-1 ${tone === "orange" ? "ring-orange-400" : "ring-white/10"}`}
    >
      <span className="relative h-4 w-4" style={{ marginTop: (chips.length - 1) * 2.5 }} aria-hidden>
        {chips.map((d, k) => (
          <span
            key={d}
            className="absolute left-0 h-4 w-4 rounded-full border-2 border-dashed border-white/80 shadow-[0_1px_0_rgb(0_0_0/0.4)]"
            style={{ top: -k * 2.5, backgroundColor: CHIP_COLORS[d] }}
          />
        ))}
      </span>
      <span className="tabular text-[11px] font-extrabold">
        {formatAmount(amount)}
      </span>
    </span>
  );
}

export interface BetTableSeat {
  position: string;
  /** Chips in front of the seat. */
  bet: number;
  folded?: boolean;
  allIn?: boolean;
  /** Short text under the position, e.g. the seat's last action. */
  status?: ReactNode;
  /** "turn": acts next; "target": the seat the question is about; correct / wrong / answer: a picked seat after answering. */
  mark?: "turn" | "target" | "correct" | "wrong" | "answer";
}

/**
 * Where seat i of n sits: the dealer is at the top, seat 0 on the dealer's left (screen right),
 * then clockwise round the table. r scales toward the centre (chips sit inside the seats).
 */
function seatPoint(i: number, n: number, r = 1): React.CSSProperties {
  const angle = ((-90 + (360 / (n + 1)) * (i + 1)) * Math.PI) / 180;
  return {
    left: `${50 + 41 * r * Math.cos(angle)}%`,
    top: `${50 + 40 * r * Math.sin(angle)}%`,
  };
}

/** S3 table (dealer's view): seats round an oval felt, each seat's bet in chips in front of it, the button on its seat. */
export function BetTable({
  seats,
  button,
  label,
  dealerLabel,
  center,
  onSeatClick,
}: {
  seats: BetTableSeat[];
  /** Seat with the dealer button; none in stud. */
  button?: number;
  label: string;
  dealerLabel: string;
  center?: ReactNode;
  /** Makes the seats still in tappable (a seat-picking question). */
  onSeatClick?: (seat: number) => void;
}) {
  const n = seats.length;
  const { t } = useI18n();
  const chipsLabel = t("seatChipsSr");
  return (
    <section
      aria-label={label}
      className="relative mx-auto aspect-[20/19] max-h-[41dvh] w-full [@media(max-height:760px)]:max-h-[36dvh] max-w-lg sm:aspect-[16/11] sm:max-h-[56dvh]"
    >
      {/* rail + felt */}
      <div className="absolute inset-[11%_7%] rounded-[50%] bg-gradient-to-b from-[#6b3f1f] via-[#4a2a13] to-[#2e190a] p-[2.5%] shadow-[0_20px_50px_-10px_rgb(0_0_0/0.7),inset_0_2px_0_rgb(255_255_255/0.15)]">
        <div className="h-full w-full rounded-[50%] ring-2 ring-gold-500/50">
          <div className="flex h-full w-full items-center justify-center rounded-[50%] bg-[radial-gradient(ellipse_at_center,var(--color-felt-500),var(--color-felt-700)_70%)] px-[18%] text-center shadow-[inset_0_0_40px_rgb(0_0_0/0.5)]">
            {center}
          </div>
        </div>
      </div>

      {/* the dealer's place */}
      <div className="absolute left-1/2 top-[3%] z-20 -translate-x-1/2 rounded-full border border-white/15 bg-ivory px-2.5 py-0.5 text-[10px] font-black tracking-wider text-felt-950 shadow-md">
        {dealerLabel}
      </div>

      {seats.map((s, i) =>
        s.bet > 0 ? (
          <div
            key={`bet-${i}`}
            aria-hidden
            className="absolute z-[21] -translate-x-1/2 -translate-y-1/2"
            style={seatPoint(i, n, 0.52)}
          >
            <ChipStack amount={s.bet} tone={s.allIn ? "orange" : "red"} />
          </div>
        ) : null,
      )}

      {button !== undefined && (
        <div
          aria-hidden
          className="absolute z-10 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-ivory text-[10px] font-black text-felt-950 shadow-md ring-2 ring-black/10 transition-all"
          style={seatPoint(button + 0.42, n, 0.74)}
        >
          D
        </div>
      )}

      {seats.map((s, i) => {
        const Seat = onSeatClick ? "button" : "div";
        return (
          <Seat
            key={s.position}
            style={seatPoint(i, n)}
            aria-current={s.mark === "target" ? "true" : undefined}
            {...(onSeatClick ? { type: "button" as const, disabled: s.folded, onClick: () => onSeatClick(i) } : {})}
            className={`absolute z-20 w-[24%] max-w-28 -translate-x-1/2 -translate-y-1/2 rounded-xl border-[1.5px] bg-felt-950/90 px-1 py-1 text-center shadow-lift backdrop-blur transition ${
              s.mark === "target" || s.mark === "answer"
                ? "border-gold-400 ring-2 ring-gold-400/40"
                : s.mark === "correct"
                  ? "border-win bg-win/20 ring-2 ring-win/40"
                  : s.mark === "wrong"
                    ? "animate-shake border-lose bg-lose/20 ring-2 ring-lose/40"
                    : s.mark === "turn"
                      ? "border-white/70"
                      : "border-white/10"
            } ${s.folded ? "opacity-40" : ""} ${onSeatClick && !s.folded ? "cursor-pointer hover:border-gold-400/70 active:scale-95 disabled:cursor-default" : ""}`}
          >
            <div className="flex items-center justify-center gap-1">
              <span
                className={`text-[11px] font-black tracking-wide ${s.mark === "target" ? "text-gold-300" : "text-gold-400/90"}`}
              >
                {s.position}
              </span>
              {s.mark === "turn" && (
                <span
                  className="h-1.5 w-1.5 animate-pulse rounded-full bg-white"
                  aria-hidden
                />
              )}
            </div>
            {s.status && (
              <div className="tabular text-[10.5px] font-bold leading-tight">
                {s.status}
              </div>
            )}
            {s.bet > 0 && <span className="sr-only">{chipsLabel.replace("{n}", formatAmount(s.bet))}</span>}
          </Seat>
        );
      })}
    </section>
  );
}
