import { useEffect, useState, type ReactNode } from "react";

/** The chips are seen arriving on the table first. */
const WAIT_MS = 900;

/** Chip work laid over the middle of the table, between the instruction and the buttons. `now`: the dealer asked for it. `pad`: only a number pad, as small as it can be, so that the bets on the table stay in sight. `strip`: the same in the middle, and low and wide on a phone on its side, under the open hands. */
export function DeskPanel({ title, now = false, pad = false, strip = false, wait = WAIT_MS, children }: { title: string; now?: boolean; pad?: boolean; strip?: boolean; wait?: number; children: ReactNode }) {
  const [open, setOpen] = useState(now);
  useEffect(() => {
    const id = setTimeout(() => setOpen(true), wait);
    return () => clearTimeout(id);
  }, [wait]);
  if (!open) return null;
  return (
    <section aria-label={title} className={`absolute bottom-[4.25rem] flex animate-fade-up flex-col overflow-hidden rounded-2xl border border-white/15 bg-felt-950 shadow-2xl flat:bottom-1 ${strip ? "inset-x-2 mx-auto max-w-sm p-2.5 flat:max-w-2xl flat:p-1.5" : pad ? "inset-x-2 mx-auto max-w-sm p-2.5 [@media(min-aspect-ratio:7/8)]:left-[calc(50%-3.75rem)] [@media(min-aspect-ratio:7/8)]:right-auto [@media(min-aspect-ratio:7/8)]:mx-0 [@media(min-aspect-ratio:7/8)]:w-70" : "inset-x-2 top-[4.25rem] mx-auto max-w-4xl flat:top-13"}`}>
      {children}
    </section>
  );
}
