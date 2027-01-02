"use client";

import Link from "next/link";
import { DEALT } from "@/dealing/games";
import { fill } from "@/i18n/fill";
import { useI18n } from "@/i18n/useI18n";
import { getVariant } from "@/poker/variants/registry";
import { weakStages } from "@/stats/stats";
import { useSettings } from "@/stores/settings";
import { useTagLabel } from "../Weakness";

/** Where hands dealt on the 3D table go wrong most; each leads to the game it happened in. */
export function DealingStages() {
  const { t } = useI18n();
  const records = useSettings((s) => s.records);
  const label = useTagLabel();
  const stages = weakStages(records, DEALT);
  if (stages.length === 0) return null;
  return (
    <section aria-labelledby="stages-title" className="panel overflow-hidden px-4 pt-4">
      <h2 id="stages-title" className="break-keep text-base font-extrabold">
        {t("statsStageTitle")}
      </h2>
      <p className="mt-0.5 break-keep text-[13px] text-white/70">{t("statsStageHint")}</p>
      <ul className="-mx-4 mt-2 divide-y divide-white/[0.07] text-sm">
        {stages.map((s) => (
          <li key={s.tag}>
            <Link href={`/dealing/?game=${s.variant}`} className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 transition hover:bg-white/[0.05]">
              <span className="min-w-0">
                <span className="text-white/60">{getVariant(s.variant).short} · </span>
                <b>{label("dealing", s.tag)}</b>
              </span>
              <span className="tabular shrink-0 text-white/75">{fill(t("statsStageLine"), { wrong: s.wrong, seen: s.seen })}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
