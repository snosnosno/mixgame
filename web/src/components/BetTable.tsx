"use client";

import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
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

/** Chips light enough to need dark print. */
const LIGHT_CHIPS = new Set<number>([1000, 25000, 100000]);

/** One real chip with its value printed on it (1K, 25K), for questions about the chips themselves. */
export function Chip({ value, pulled }: { value: number; pulled?: boolean }) {
  return (
    <span
      aria-hidden
      className={`tabular inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-[3px] border-dashed border-white/85 text-[10px] font-black shadow-md ${
        LIGHT_CHIPS.has(value) ? "text-felt-950" : "text-white"
      } ${pulled ? "opacity-35 grayscale" : ""}`}
      style={{ backgroundColor: CHIP_COLORS[value as ChipDenomination] }}
    >
      {value >= 1000 ? `${value / 1000}K` : value}
    </span>
  );
}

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
  /** Cards in front of the seat (stud: the face-up cards), between the position and the status. */
  cards?: ReactNode;
  /** "turn": acts next; "target": the seat the question is about; correct / wrong / answer: a picked seat after answering. */
  mark?: "turn" | "target" | "correct" | "wrong" | "answer";
}

/** Seat track: an oval round the felt, in % of the table box (centre 50/50). */
const RX = 41;
const RY = 40;
const SAMPLES = 720;

/**
 * Where the seats sit: the dealer's place at the top, seat 0 on the dealer's left (screen right),
 * then clockwise. Seats are wide and short, so they are spaced evenly in seat sizes rather than in
 * angle: along the bottom (seats side by side) they need a seat width apart, down the sides (one
 * above the other) only a seat height. Equal angles crowd the bottom of a 9-handed table.
 * w, h: a seat's size in % of the table box. Returns where slot k sits (k = 0 is the dealer,
 * seat i is slot i + 1; fractions in between) and r pulls it toward the centre.
 */
export function seatTrack(n: number, w: number, h: number) {
  const xs: number[] = [];
  const ys: number[] = [];
  const len: number[] = [0];
  for (let k = 0; k <= SAMPLES; k++) {
    const a = ((-90 + (360 * k) / SAMPLES) * Math.PI) / 180;
    xs.push(50 + RX * Math.cos(a));
    ys.push(50 + RY * Math.sin(a));
    if (k > 0) len.push(len[k - 1] + Math.hypot((xs[k] - xs[k - 1]) / w, (ys[k] - ys[k - 1]) / h));
  }
  const total = len[SAMPLES];
  return (slot: number, r = 1) => {
    const target = (((slot / (n + 1)) % 1) + 1) % 1 * total;
    let lo = 0;
    let hi = SAMPLES;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (len[mid] <= target) lo = mid;
      else hi = mid;
    }
    const f = (target - len[lo]) / (len[hi] - len[lo] || 1);
    const x = xs[lo] + (xs[hi] - xs[lo]) * f;
    const y = ys[lo] + (ys[hi] - ys[lo]) * f;
    return { left: `${50 + (x - 50) * r}%`, top: `${50 + (y - 50) * r}%` };
  };
}

/** A seat's size in % of the table box, measured (the table's width and the seats' text vary). */
function useSeatSize(box: React.RefObject<HTMLElement | null>, fallback: { w: number; h: number }) {
  const [size, setSize] = useState(fallback);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      const bw = el.clientWidth;
      const bh = el.clientHeight;
      if (!bw || !bh) return;
      let sw = 0;
      let sh = 0;
      el.querySelectorAll<HTMLElement>("[data-seat]").forEach((s) => {
        sw = Math.max(sw, s.offsetWidth);
        sh = Math.max(sh, s.offsetHeight);
      });
      if (!sw || !sh) return;
      const next = { w: (sw / bw) * 100, h: (sh / bh) * 100 };
      setSize((cur) => (Math.abs(cur.w - next.w) < 0.5 && Math.abs(cur.h - next.h) < 0.5 ? cur : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    el.querySelectorAll("[data-seat]").forEach((s) => ro.observe(s));
    return () => ro.disconnect();
  });
  return size;
}

/** S3 table (dealer's view): seats round an oval felt, each seat's bet in chips in front of it, the button on its seat. */
export function BetTable({
  seats,
  button,
  label,
  dealerLabel,
  center,
  onSeatClick,
  large,
}: {
  seats: BetTableSeat[];
  /** Seat with the dealer button; none in stud. */
  button?: number;
  label: string;
  dealerLabel: string;
  center?: ReactNode;
  /** Makes the seats still in tappable (a seat-picking question). */
  onSeatClick?: (seat: number) => void;
  /** A wider table on larger screens, for a drill with nothing pinned under it (e.g. cards to count). */
  large?: boolean;
}) {
  const n = seats.length;
  const { t } = useI18n();
  const withCards = seats.some((s) => s.cards);
  const box = useRef<HTMLElement>(null);
  const size = useSeatSize(box, { w: 24, h: withCards ? 15 : 11 });
  const at = useMemo(() => seatTrack(n, size.w, size.h), [n, size.w, size.h]);
  const chipsLabel = t("seatChipsSr");
  return (
    <section
      ref={box}
      aria-label={label}
      className={`relative mx-auto aspect-[20/19] max-h-[41dvh] w-full [@media(max-height:760px)]:max-h-[36dvh] sm:aspect-[16/11] sm:max-h-[56dvh] ${
        large ? "max-w-2xl" : "max-w-lg"
      }`}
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
            style={at(i + 1, 0.52)}
          >
            <ChipStack amount={s.bet} tone={s.allIn ? "orange" : "red"} />
          </div>
        ) : null,
      )}

      {button !== undefined && (
        <div
          aria-hidden
          className="absolute z-10 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-ivory text-[10px] font-black text-felt-950 shadow-md ring-2 ring-black/10 transition-all"
          style={at(button + 1.42, 0.74)}
        >
          D
        </div>
      )}

      {seats.map((s, i) => {
        const Seat = onSeatClick ? "button" : "div";
        return (
          <Seat
            key={s.position}
            data-seat
            style={at(i + 1)}
            aria-current={s.mark === "target" ? "true" : undefined}
            {...(onSeatClick ? { type: "button" as const, disabled: s.folded, onClick: () => onSeatClick(i) } : {})}
            className={`absolute z-20 w-[24%] -translate-x-1/2 ${withCards ? "max-w-36" : "max-w-28"} -translate-y-1/2 rounded-xl border-[1.5px] bg-felt-950/90 px-1 py-1 text-center shadow-lift backdrop-blur transition ${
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
            {s.cards}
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
