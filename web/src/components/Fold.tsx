import type { ReactNode } from "react";
import { IconChevron } from "./Icons";

/** A long part of a page, closed until it is wanted. */
export function Fold({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <details className="group/fold panel px-4">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
        <h2 className="flex-1 text-lg font-extrabold">{title}</h2>
        {note && <span className="tabular text-xs text-white/65">{note}</span>}
        <IconChevron className="h-5 w-5 shrink-0 text-white/50 transition group-open/fold:rotate-90" />
      </summary>
      <div className="flex flex-col gap-3 pb-4">{children}</div>
    </details>
  );
}
