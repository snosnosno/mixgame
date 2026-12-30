"use client";

import { MIN_CHIP, type ChipDenomination } from "@/poker/core/chips";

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

const colorOf = (d: number) => CHIP_COLORS[d as ChipDenomination] ?? CHIP_COLORS[MIN_CHIP];
export const chipLabel = (d: number) => (d >= 1000 ? `${d / 1000}K` : String(d));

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
export function ChipColumn({ d, count, size }: { d: number; count: number; size: number }) {
  const n = Math.max(1, count);
  const h = n * THICK + RY * 2 + 1;
  return (
    <svg viewBox={`-0.5 0 ${W + 1} ${h}`} width={size} height={(size * h) / (W + 1)} aria-hidden className="block shrink-0 overflow-visible drop-shadow-[0_2px_2px_rgb(0_0_0/0.45)]">
      {Array.from({ length: n }, (_, i) => {
        const top = i === n - 1;
        return (
          <g key={i} transform={`translate(0 ${h - RY - THICK * (i + 1) - 0.5})`}>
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
        );
      })}
    </svg>
  );
}
