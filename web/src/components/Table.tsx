"use client";

import type { ReactNode } from "react";

export type TileState = "idle" | "picked" | "correct" | "wrong" | "answer" | "low";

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
  const color = tone === "win" ? "border-win/40 text-win" : tone === "lose" ? "border-lose/40 text-lose" : "border-transparent bg-white/[0.07] text-white/85";
  return (
    <div data-verdict className={`panel animate-fade-up border px-4 py-3 text-center ${color}`}>
      {title && <p className="text-lg font-extrabold tracking-tight">{title}</p>}
      {children && <div className="mt-0.5 text-[13px] leading-relaxed text-white/85">{children}</div>}
    </div>
  );
}
