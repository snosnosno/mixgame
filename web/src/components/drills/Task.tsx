"use client";

import type { ReactNode } from "react";

/**
 * What to do now, always in the same place: the question, and under it the one action that answers it.
 * Sticks below the header so it stays in view on long tables; `still`: not on phones, where the form is
 * so long that the table itself is needed more.
 */
export function Task({ ask, how, note, still }: { ask: ReactNode; how?: ReactNode; note?: ReactNode; still?: boolean }) {
  return (
    <div data-task className={`${still ? "md:sticky" : "sticky"} top-[4.25rem] z-[25] mb-3 [@media(max-height:760px)]:mb-2 [@media(orientation:landscape)_and_(max-height:500px)]:static rounded-2xl border-[1.5px] border-gold-400/70 bg-felt-950/95 px-3 py-2 [@media(max-height:760px)]:py-1.5 text-center shadow-lift`}>
      {note && <p className="eyebrow">{note}</p>}
      <p data-ask className="flex items-center justify-center gap-2 text-balance break-keep text-[22px] font-black leading-tight text-gold-200 sm:text-[28px]">{ask}</p>
      {how && <p className="text-balance break-keep mt-0.5 text-sm font-semibold leading-snug text-white/90 sm:text-base">{how}</p>}
    </div>
  );
}

/**
 * The table and what answers the question. Wide screens: side by side, both in view. Phones: the table
 * shrinks to the room left above the pinned pad (`fit`), so no seat hides behind it.
 */
export function Split({ table, children, fit = "max-sm:[&_section]:max-h-[max(min(29dvh,calc(100dvh-27.1rem)),calc(100dvh-35rem))]" }: { table: ReactNode; children: ReactNode; fit?: string }) {
  return (
    <div className="max-md:flex max-md:flex-1 max-md:flex-col md:grid md:grid-cols-2 md:items-start md:gap-5">
      <div className={`md:sticky md:top-40 md:[&_section]:aspect-[5/4] ${fit}`}>{table}</div>
      <div className="max-md:contents">{children}</div>
    </div>
  );
}
