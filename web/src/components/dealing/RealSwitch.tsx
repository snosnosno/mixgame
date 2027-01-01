"use client";

import { useI18n } from "@/i18n/useI18n";
import { useSettings } from "@/stores/settings";
import { Switch } from "../Switch";

/** Dealing with or without being told what comes next. It counts from the next hand on. */
export function RealSwitch() {
  const { t } = useI18n();
  const real = useSettings((s) => s.real);
  const setReal = useSettings((s) => s.setReal);
  return <Switch on={real} onChange={setReal} title={t("dealReal")} hint={t("dealRealHint")} />;
}
