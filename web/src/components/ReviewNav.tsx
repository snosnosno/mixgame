"use client";

import type { ReactNode } from "react";
import { useI18n } from "@/i18n/useI18n";

/** Prev / next navigation for reviewing played rounds. */
export function ReviewNav({
  index,
  total,
  onChange,
  onExit,
  children,
}: {
  index: number;
  total: number;
  onChange: (i: number) => void;
  onExit: () => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-3">
      <div className="panel flex items-center justify-between gap-2 px-3 py-2">
        <button type="button" className="btn-ghost px-3 py-2" disabled={index <= 0} onClick={() => onChange(index - 1)}>
          ← {t("previous")}
        </button>
        <span className="font-bold">
          {t("round")} {index + 1} / {total}
        </span>
        <button type="button" className="btn-ghost px-3 py-2" disabled={index >= total - 1} onClick={() => onChange(index + 1)}>
          {t("next")} →
        </button>
      </div>
      {children}
      <button type="button" className="btn-primary self-center" onClick={onExit}>
        {t("close")}
      </button>
    </div>
  );
}
