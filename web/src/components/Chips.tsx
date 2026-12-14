"use client";

import { chipBreakdown, isChipAmount, MIN_CHIP, type ChipDenomination } from "@/poker/core/chips";
import { formatAmount } from "./NumPad";

/** Chip colours by denomination (poker/core/chips.ts), so a stack shows what it is made of. */
const CHIP_COLORS: Record<ChipDenomination, string> = {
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

const colorOf = (d: number) => CHIP_COLORS[d as ChipDenomination] ?? CHIP_COLORS[MIN_CHIP];
const inkOf = (d: number) => (LIGHT_CHIPS.has(d) ? "#04170c" : "#fff");
export const chipLabel = (d: number) => (d >= 1000 ? `${d / 1000}K` : String(d));

/** One chip from above with its value printed on it. */
export function Chip({ value, size = 34, pulled }: { value: number; size?: number; pulled?: boolean }) {
  return (
    <svg viewBox="0 0 44 44" width={size} height={size} aria-hidden className={`shrink-0 drop-shadow-md ${pulled ? "opacity-35 grayscale" : ""}`}>
      <circle cx="22" cy="22" r="21" fill={colorOf(value)} stroke="rgb(0 0 0 / 0.45)" />
      {/* edge spots, then the inlay ring */}
      <circle cx="22" cy="22" r="17.8" fill="none" stroke="#fffdf7" strokeWidth="6" strokeDasharray="8 10.64" />
      <circle cx="22" cy="22" r="13.5" fill={colorOf(value)} stroke="rgb(255 255 255 / 0.75)" strokeWidth="1" />
      <text x="22" y="22.5" textAnchor="middle" dominantBaseline="central" fontSize={value >= 100000 ? 10 : 12} fontWeight="900" fill={inkOf(value)}>
        {chipLabel(value)}
      </text>
    </svg>
  );
}

/** A chip seen from the side, in units of a 44-wide drawing. */
const W = 44;
const RY = 8;
const THICK = 6.5;
/** White edge spots: the front of the rim between two x positions, following the curve. */
const rim = (x: number) => RY * Math.sqrt(1 - ((x - W / 2) / (W / 2)) ** 2);
const SPOTS = [
  [3, 9],
  [18, 26],
  [35, 41],
].map(([a, b]) => `M${a} ${rim(a).toFixed(2)}L${b} ${rim(b).toFixed(2)}v${THICK}L${a} ${(rim(a) + THICK).toFixed(2)}z`).join("");

/** A column of chips of one colour, counted from its edges. */
export function ChipColumn({ d, count, size, ghost, pop }: { d: number; count: number; size: number; ghost?: boolean; pop?: boolean }) {
  const n = Math.max(1, count);
  const h = n * THICK + RY * 2 + 1;
  return (
    <svg viewBox={`-0.5 0 ${W + 1} ${h}`} width={size} height={(size * h) / (W + 1)} aria-hidden className={`block shrink-0 overflow-visible ${ghost ? "opacity-30" : "drop-shadow-[0_2px_2px_rgb(0_0_0/0.45)]"}`}>
      {Array.from({ length: n }, (_, i) => {
        const top = i === n - 1;
        return (
          <g key={i} transform={`translate(0 ${h - RY - THICK * (i + 1) - 0.5})`}>
            <g className={top && pop ? "animate-chip-land" : undefined}>
              <path d={`M0 0v${THICK}a${W / 2} ${RY} 0 0 0 ${W} 0v-${THICK}a${W / 2} ${RY} 0 0 1 -${W} 0z`} fill={colorOf(d)} stroke="rgb(0 0 0 / 0.5)" strokeWidth="0.8" />
              <path d={SPOTS} fill="#fffdf7" opacity="0.92" />
              {top && (
                <>
                  <ellipse cx={W / 2} cy="0" rx={W / 2} ry={RY} fill={colorOf(d)} stroke="rgb(0 0 0 / 0.4)" strokeWidth="0.8" />
                  <ellipse cx={W / 2} cy="0" rx="18.5" ry="6.4" fill="none" stroke="#fffdf7" strokeWidth="3" strokeDasharray="7 8" opacity="0.92" />
                  <ellipse cx={W / 2} cy="0" rx="14" ry="4.8" fill="rgb(255 255 255 / 0.14)" />
                </>
              )}
            </g>
          </g>
        );
      })}
    </svg>
  );
}

export interface Stack {
  denomination: number;
  count: number;
}

/** Tens, as a dealer cuts them: 23 chips stand as 10, 10 and 3. */
const PER_COLUMN = 10;
const columnsOf = (stacks: readonly Stack[]) =>
  stacks.flatMap((s) =>
    Array.from({ length: Math.ceil(s.count / PER_COLUMN) }, (_, k) => ({ d: s.denomination, n: Math.min(PER_COLUMN, s.count - k * PER_COLUMN), last: (k + 1) * PER_COLUMN >= s.count })),
  );

/**
 * A pile of mixed chips, one column per colour, largest first. `fresh`: the colour that just landed.
 * `data-chip` on each column lets a drill pick chips up from the pile.
 */
export function ChipPile({ stacks, size = 18, fresh, tight }: { stacks: readonly Stack[]; size?: number; fresh?: number; tight?: boolean }) {
  return (
    <span className="flex min-h-[1px] items-end justify-center" aria-hidden>
      {columnsOf(stacks).map((c, k) => (
        <span key={k} data-chip={c.d} style={{ marginLeft: k === 0 ? 0 : tight ? -size * 0.22 : size * 0.1 }}>
          <ChipColumn d={c.d} count={c.n} size={size} pop={c.last && fresh === c.d} />
        </span>
      ))}
    </span>
  );
}

/** The bet in front of a seat: the chips it is made of, with the amount under them (`row`: beside them). All-ins get an orange ring. */
export function BetChips({ amount, allIn, row }: { amount: number; allIn?: boolean; row?: boolean }) {
  const stacks = isChipAmount(amount) ? chipBreakdown(amount) : [{ denomination: MIN_CHIP, count: 1 }];
  return (
    <span className={`flex items-center ${row ? "gap-0.5" : "flex-col"}`}>
      <ChipPile stacks={stacks} size={row ? 13 : 17} tight />
      <span className={`tabular ${row ? "" : "-mt-0.5"} whitespace-nowrap rounded-full bg-felt-950/85 px-1.5 text-[11px] font-extrabold leading-4 shadow-md ring-1 ${allIn ? "ring-orange-400" : "ring-white/10"}`}>{formatAmount(amount)}</span>
    </span>
  );
}
