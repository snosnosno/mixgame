"use client";

import { useI18n } from "@/i18n/useI18n";
import type { Lay } from "@/dealing/betLay";

/** Spreads or cuts the chips that are read: the same as with a finger on them. */
export function LayButtons({ lay, onLay }: { lay: Lay; onLay: (what: "cut" | "spread") => void }) {
  const { t } = useI18n();
  return ([["spread", lay.far > 0], ["cut", lay.cut]] as const).map(([what, on]) => (
    <button key={what} type="button" aria-pressed={on} className={`min-h-11 rounded-xl px-1 text-sm font-semibold ${on ? "bg-gold-400/20 text-gold-300" : "text-white/85 hover:text-white"}`} onClick={() => onLay(what)}>
      {t(what === "spread" ? "announceSpread" : "announceCut")}
    </button>
  ));
}
