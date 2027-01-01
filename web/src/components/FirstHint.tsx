"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { useI18n } from "@/i18n/useI18n";

/** How a practice works, over its table, the first time it is opened. The table waits until it is read. */
export function FirstHint({ open, title, steps, note, extra, onClose, children }: { open: boolean; title: string; steps: readonly string[]; note: string; /** What can be picked before it begins. */ extra?: ReactNode; onClose: () => void; children: ReactNode }) {
  const { t } = useI18n();
  const id = useId();
  const under = useRef<HTMLDivElement>(null);
  const was = useRef(open);
  // Read: the keyboard goes on at the table.
  useEffect(() => {
    if (was.current && !open) under.current?.querySelector<HTMLElement>("canvas[tabindex='0'], [tabindex='-1']")?.focus({ preventScroll: true });
    was.current = open;
  }, [open]);
  return (
    <>
      <div ref={under} inert={open} className="contents">
        {children}
      </div>
      {open && (
        <div role="dialog" aria-labelledby={id} className="fixed inset-x-0 bottom-0 z-40 mx-auto flex max-h-[80dvh] w-full max-w-lg animate-fade-up flex-col gap-3 overflow-y-auto rounded-t-3xl border border-gold-400/35 bg-felt-950 px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 shadow-2xl sm:bottom-4 sm:rounded-3xl">
          <h2 id={id} className="text-lg font-extrabold text-gold-200">
            {title}
          </h2>
          <Steps steps={steps} />
          <p className="break-keep text-[13px] leading-relaxed text-white/75">{note}</p>
          {extra}
          <button type="button" autoFocus className="btn-primary w-full" onClick={onClose}>
            {t("hintGotIt")}
          </button>
        </div>
      )}
    </>
  );
}

export function Steps({ steps }: { steps: readonly string[] }) {
  return (
    <ol className="flex flex-col gap-1.5 text-left">
      {steps.map((s, i) => (
        <li key={s} className="flex items-baseline gap-2.5">
          <b className="tabular text-sm font-black text-gold-300">{i + 1}</b>
          <span className="break-keep text-[15px] font-semibold leading-snug text-white/90">{s}</span>
        </li>
      ))}
    </ol>
  );
}
