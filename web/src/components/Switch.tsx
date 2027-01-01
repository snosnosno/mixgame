"use client";

/** A setting that is on or off, with what it does. */
export function Switch({ on, onChange, title, hint }: { on: boolean; onChange: (on: boolean) => void; title: string; hint: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className={`flex w-full max-w-md items-center gap-3 rounded-2xl border px-4 py-3 text-left transition focus-visible:outline-2 focus-visible:outline-gold-300 ${on ? "border-gold-400/60 bg-gold-400/10" : "border-white/15 bg-felt-950/60 hover:border-gold-400/50"}`}>
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{title}</span>
        <span className="block break-keep text-[13px] leading-snug text-white/75">{hint}</span>
      </span>
      <span aria-hidden className={`flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition ${on ? "justify-end bg-gold-400" : "justify-start bg-white/20"}`}>
        <span className="size-5 rounded-full bg-white shadow" />
      </span>
    </button>
  );
}
