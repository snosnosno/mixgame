"use client";

import type { Slip } from "@/drills/amountSlip";
import { useI18n } from "@/i18n/useI18n";
import { formatAmount } from "../NumPad";

/** First in the explanation of a wrong amount: how the amount entered came about, when it can be told. */
export function SlipNote({ slip, value }: { slip: Slip | null; value: number | null }) {
  const { t } = useI18n();
  if (!slip || value === null) return null;
  return (
    <p className="break-keep rounded-xl bg-red-800/[0.07] p-2.5 text-sm">
      <b className="tabular text-red-800">
        {t("myAnswer")} {formatAmount(value)}
      </b>
      <span className="block">{t(`slip_${slip}`)}</span>
    </p>
  );
}
