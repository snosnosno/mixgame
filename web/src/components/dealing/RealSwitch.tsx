"use client";

import { useI18n } from "@/i18n/useI18n";
import { useSettings } from "@/stores/settings";

/** Dealing with or without being told what comes next. It counts from the next hand on. */
export function RealSwitch() {
  const { t } = useI18n();
  const real = useSettings((s) => s.real);
  const setReal = useSettings((s) => s.setReal);
  return (
    <button type="button" role="switch" aria-checked={real} onClick={() => setReal(!real)} className={`flex w-full max-w-md items-center gap-3 rounded-2xl border px-4 py-3 text-left transition focus-visible:outline-2 focus-visible:outline-gold-300 ${real ? "border-gold-400/60 bg-gold-400/10" : "border-white/15 bg-felt-950/60 hover:border-gold-400/50"}`}>
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{t("dealReal")}</span>
        <span className="block break-keep text-[13px] leading-snug text-white/75">{t("dealRealHint")}</span>
      </span>
      <span aria-hidden className={`flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition ${real ? "justify-end bg-gold-400" : "justify-start bg-white/20"}`}>
        <span className="size-5 rounded-full bg-white shadow" />
      </span>
    </button>
  );
}
