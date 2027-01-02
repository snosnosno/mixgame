"use client";

import type { ReactNode } from "react";
import type { Slip } from "@/drills/amountSlip";
import { useI18n } from "@/i18n/useI18n";
import { formatAmount } from "../NumPad";

/** Beside the seat that was picked, in a list of the explanation. */
export function MyTag() {
  const { t } = useI18n();
  return <span className="ml-1.5 whitespace-nowrap rounded-md bg-red-800/10 px-1.5 text-xs font-bold text-red-800">{t("myAnswer")}</span>;
}

/** First in the explanation of a wrong answer: what went wrong in the answer given. */
export function MyAnswer({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="break-keep rounded-xl bg-red-800/[0.07] p-2.5 text-sm">
      <p className="tabular font-bold text-red-800">{title}</p>
      {children}
    </div>
  );
}

/** How the amount entered came about, when it can be told. */
export function SlipNote({ slip, value }: { slip: Slip | null; value: number | "cap" | null }) {
  const { t } = useI18n();
  if (!slip || value === null) return null;
  return (
    <MyAnswer title={`${t("myAnswer")} ${value === "cap" ? t("flCap") : formatAmount(value)}`}>
      <p>{t(`slip_${slip}`)}</p>
    </MyAnswer>
  );
}
