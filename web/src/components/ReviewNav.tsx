"use client";

import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { useI18n } from "@/i18n/useI18n";
import { fill } from "@/i18n/fill";
import { IconBack, IconChevron, IconClose } from "./Icons";
import { Dock } from "./Dock";
import { QuestionLinks } from "./RuleButton";
import type { NoteQuestion } from "@/drills/notes/notes";
import { ExplainExtra } from "@/lib/drillPause";

/** The questions played, one at a time: previous and next in the thumb zone, and only the missed ones when wanted. */
export function ReviewNav({
  index,
  total,
  right,
  onChange,
  onExit,
  report,
  children,
}: {
  index: number;
  total: number;
  /** Which questions were right, in order. */
  right: readonly boolean[];
  onChange: (i: number) => void;
  onExit: () => void;
  /** The question on screen, for a ruling report. */
  report?: NoteQuestion;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const [missedOnly, setMissedOnly] = useState(false);
  const missed = right.flatMap((ok, i) => (ok ? [] : [i]));
  const shown = missedOnly ? missed : right.map((_, i) => i);
  const previous = shown.findLast((i) => i < index);
  const next = shown.find((i) => i > index);

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || document.querySelector("dialog[open]")) return;
    const to = e.key === "ArrowLeft" ? previous : e.key === "ArrowRight" ? next : undefined;
    if (to !== undefined) onChange(to);
  });
  useEffect(() => {
    const listen = (e: KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  return (
    <div className="flex flex-1 flex-col">
      <div className="flex flex-col gap-3">
        <div className="flex min-h-11 items-center gap-2">
          <p className="tabular flex-1 text-[15px] font-extrabold">
            {t("question")} {index + 1} <span className="font-bold text-white/60">/ {total}</span>
          </p>
          {missed.length > 0 && missed.length < total && (
            <button
              type="button"
              aria-pressed={missedOnly}
              onClick={() => {
                setMissedOnly(!missedOnly);
                if (!missedOnly && right[index]) onChange(missed.find((i) => i > index) ?? missed[0]);
              }}
              className={`tabular h-11 rounded-xl border px-3.5 text-sm font-bold transition ${missedOnly ? "border-transparent bg-gold-400/25 text-gold-200" : "border-transparent bg-white/[0.07] text-white/80 hover:bg-white/10"}`}
            >
              {fill(t("reviewMissed"), { n: missed.length })}
            </button>
          )}
          <button type="button" className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-white/75 transition hover:bg-white/10 hover:text-white" aria-label={t("close")} onClick={onExit}>
            <IconClose />
          </button>
        </div>
        <ExplainExtra.Provider value={report ? <QuestionLinks q={report} tone="light" /> : null}>{children}</ExplainExtra.Provider>
        {report && <QuestionLinks q={report} />}
      </div>
      {total > 1 && (
        <Dock className="flex gap-2">
          <button type="button" className="btn-ghost flex-1" disabled={previous === undefined} onClick={() => previous !== undefined && onChange(previous)}>
            <IconBack className="h-4 w-4" /> {t("previous")}
          </button>
          <button type="button" className="btn-ghost flex-1" disabled={next === undefined} onClick={() => next !== undefined && onChange(next)}>
            {t("next")} <IconChevron className="h-4 w-4" />
          </button>
        </Dock>
      )}
    </div>
  );
}
