import { useEffect, useState, type ReactNode } from "react";

/** The chips are seen arriving on the table first. */
const WAIT_MS = 900;

/** Chip work laid over the middle of the table, between the instruction and the buttons. */
export function DeskPanel({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setOpen(true), WAIT_MS);
    return () => clearTimeout(id);
  }, []);
  if (!open) return null;
  return (
    <section aria-label={title} className="absolute inset-x-2 bottom-[4.25rem] top-[4.25rem] mx-auto flex max-w-4xl animate-fade-up flex-col overflow-hidden rounded-2xl border border-white/15 bg-felt-950 shadow-2xl flat:bottom-1 flat:top-13">
      {children}
    </section>
  );
}
