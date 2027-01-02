"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useI18n } from "@/i18n/useI18n";
import { IconChevron, IconClose } from "./Icons";
import { useExplainExtra, useExplainNext } from "@/lib/drillPause";

/** Bottom sheet for explanations (S10). A native <dialog>, so focus and Esc work out of the box. */
export function ExplainSheet({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const next = useExplainNext();
  const extra = useExplainExtra();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      // Not when a window opened from inside it closes (the rule guide): React passes that on.
      onClose={(e) => e.target === ref.current && onClose()}
      onClick={(e) => e.target === ref.current && onClose()}
      className="mx-auto mb-0 mt-auto max-h-[85dvh] w-full max-w-2xl overflow-hidden rounded-t-3xl border border-black/5 bg-ivory p-0 text-felt-950 shadow-2xl backdrop:bg-felt-950/60 backdrop:backdrop-blur-[2px] open:animate-fade-up"
    >
      <div className="mx-auto mt-2 h-1.5 w-10 rounded-full bg-felt-950/15" aria-hidden />
      <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-2">
        <h2 className="text-lg font-extrabold tracking-tight">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("close")}
          className="inline-flex h-11 w-11 items-center justify-center rounded-full text-felt-950/60 hover:bg-felt-950/5 hover:text-felt-950"
        >
          <IconClose />
        </button>
      </div>
      <div className="max-h-[calc(85dvh-4.5rem)] overflow-y-auto px-5 pb-6 text-[15px] leading-relaxed text-felt-950/85">
        {children}
        {extra && <div className="mt-3 flex justify-center">{extra}</div>}
        {next && (
          <button type="button" className="btn-primary mt-4 w-full" onClick={next.go}>
            {next.label} <IconChevron className="h-4 w-4" />
          </button>
        )}
      </div>
    </dialog>
  );
}
