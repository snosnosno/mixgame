"use client";

/** A setting that is on or off, with what it does. */
export function Switch({ on, onChange, title, hint }: { on: boolean; onChange: (on: boolean) => void; title: string; hint: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex min-h-11 w-full items-center gap-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-gold-300">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-white/90">{title}</span>
        <span className="block break-keep mt-0.5 text-[13px] leading-snug text-white/70">{hint}</span>
      </span>
      <span aria-hidden className={`flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition ${on ? "justify-end bg-gold-400" : "justify-start bg-white/20"}`}>
        <span className="size-5 rounded-full bg-white shadow" />
      </span>
    </button>
  );
}
