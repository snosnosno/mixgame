"use client";

import { useI18n } from "@/i18n/useI18n";
import { ko, type MessageKey } from "@/i18n/messages";
import { sessionMisses } from "@/stats/stats";
import type { TaggedAnswer } from "@/stores/records";

/** Label of a question type (DrillUI.tag): the message tag_<drill>_<tag>, or the raw tag if it has none. */
export function useTagLabel() {
  const { t } = useI18n();
  return (drill: string, tag: string) => {
    const key = `tag_${drill}_${tag}`;
    return key in ko ? t(key as MessageKey) : tag;
  };
}

/** S9: the question types missed in this game, most missed first (nothing when none were missed). */
export function MissedTags({ drill, answers }: { drill: string; answers: readonly TaggedAnswer[] }) {
  const { t } = useI18n();
  const label = useTagLabel();
  const misses = sessionMisses(answers);
  if (misses.length === 0) return null;
  return (
    <div className="w-full rounded-2xl border border-lose/25 bg-lose/[0.08] px-3 py-2.5 text-left">
      <p className="eyebrow mb-1 text-lose/90">{t("resultMissed")}</p>
      <ul className="space-y-0.5 text-sm">
        {misses.map((m) => (
          <li key={m.tag} className="flex justify-between gap-3">
            <span className="font-semibold">{label(drill, m.tag)}</span>
            <span className="tabular text-white/70">
              {m.wrong}/{m.seen}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
