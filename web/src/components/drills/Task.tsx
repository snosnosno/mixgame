"use client";

import type { ReactNode } from "react";

/**
 * What to do now, always in the same place: the question, and under it the one action that answers it.
 * Sticks below the header so it stays in view on long tables; `still`: not on phones, where the form is
 * so long that the table itself is needed more.
 */
export function Task({ ask, how, note, still }: { ask: ReactNode; how?: ReactNode; note?: ReactNode; still?: boolean }) {
  return (
    <div data-task className={`${still ? "md:sticky" : "sticky"} top-[4.25rem] z-[25] mb-3 [@media(orientation:landscape)_and_(max-height:500px)]:static rounded-2xl border border-gold-400/35 bg-felt-950/95 px-3 py-2 text-center shadow-lift`}>
      {note && <p className="eyebrow">{note}</p>}
      <p className="flex items-center justify-center gap-2 text-lg font-extrabold leading-snug text-gold-200">{ask}</p>
      {how && <p className="text-balance break-keep text-[13px] font-semibold leading-snug text-white/85">{how}</p>}
    </div>
  );
}

/**
 * The table and what answers the question. Wide screens: side by side, both in view. Phones: the table
 * shrinks to the room left above the pinned pad (`fit`), so no seat hides behind it.
 */
export function Split({ table, children, fit = "max-sm:[&_section]:max-h-[max(29dvh,calc(100dvh-35rem))]" }: { table: ReactNode; children: ReactNode; fit?: string }) {
  return (
    <div className="md:grid md:grid-cols-2 md:items-start md:gap-5">
      <div className={`md:sticky md:top-40 md:[&_section]:aspect-[5/4] ${fit}`}>{table}</div>
      <div className="max-md:contents">{children}</div>
    </div>
  );
}
