"use client";

import type { ReactNode } from "react";
import { useI18n } from "@/i18n/useI18n";
import { IconBack, IconChevron } from "./Icons";
import { ReportLink } from "./ReportLink";
import type { NoteQuestion } from "@/drills/notes/notes";
import { ExplainExtra } from "@/lib/drillPause";

/** Prev / next navigation for reviewing played rounds. */
export function ReviewNav({
  index,
  total,
  onChange,
  onExit,
  report,
  children,
}: {
  index: number;
  total: number;
  onChange: (i: number) => void;
  onExit: () => void;
  /** The question on screen, for a ruling report. */
  report?: NoteQuestion;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const nav = "inline-flex h-11 items-center gap-1 rounded-xl px-3 text-sm font-bold text-white/85 transition hover:bg-white/10 disabled:opacity-30";
  return (
    <div className="flex flex-col gap-3">
      <div className="panel flex items-center justify-between gap-2 p-1.5">
        <button type="button" className={nav} disabled={index <= 0} onClick={() => onChange(index - 1)}>
          <IconBack className="h-4 w-4" /> {t("previous")}
        </button>
        <div className="flex flex-col items-center">
          <span className="eyebrow">{t("review")}</span>
          <span className="tabular text-sm font-bold">
            {t("question")} {index + 1} <span className="text-white/60">/ {total}</span>
          </span>
        </div>
        <button type="button" className={nav} disabled={index >= total - 1} onClick={() => onChange(index + 1)}>
          {t("next")} <IconChevron className="h-4 w-4" />
        </button>
      </div>
      <ExplainExtra.Provider value={report ? <ReportLink q={report} tone="light" /> : null}>{children}</ExplainExtra.Provider>
      {report && <ReportLink q={report} />}
      <button type="button" className="btn-ghost self-center" onClick={onExit}>
        {t("close")}
      </button>
    </div>
  );
}
