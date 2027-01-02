"use client";

import { useI18n } from "@/i18n/useI18n";
import { ko, type MessageKey } from "@/i18n/messages";
import { sessionMisses } from "@/stats/stats";
import type { TaggedAnswer } from "@/stores/records";

/** Label of a question type (DrillUI.tag): the message tag_<drill>_<tag> (for a dealt hand the name of its stage), or the raw tag if it has none. */
export function useTagLabel() {
  const { t } = useI18n();
  return (drill: string, tag: string) => {
    const key = drill !== "dealing" ? `tag_${drill}_${tag}` : tag.startsWith("street") ? tag : `dealStage_${tag}`;
    return key in ko ? t(key as MessageKey) : tag;
  };
}

/** The type of question picked to be practised more, or null when the drill has no such type. */
export const focusOf = (drill: string, tag: string | null | undefined) => (tag && `tag_${drill}_${tag}` in ko ? tag : null);

/** S9: the question types missed in this game, most missed first (nothing when none were missed). Each can be practised more. */
export function MissedTags({ drill, answers, onFocus, disabled }: { drill: string; answers: readonly TaggedAnswer[]; onFocus: (tag: string) => void; disabled?: boolean }) {
  const { t } = useI18n();
  const label = useTagLabel();
  const misses = sessionMisses(answers);
  if (misses.length === 0) return null;
  return (
    <div className="w-full rounded-2xl border border-lose/25 bg-lose/[0.08] px-3 py-2.5 text-left">
      <p className="eyebrow mb-1 text-lose/90">{t("resultMissed")}</p>
      <ul className="space-y-0.5 text-sm">
        {misses.map((m) => (
          <li key={m.tag} className="flex items-center justify-between gap-3">
            <span className="font-semibold">
              {label(drill, m.tag)}{" "}
              <span className="tabular font-normal text-white/70">
                {m.wrong}/{m.seen}
              </span>
            </span>
            <button type="button" className="min-h-11 shrink-0 font-bold text-gold-300 underline underline-offset-4" disabled={disabled} aria-label={`${t("focusMore")}: ${label(drill, m.tag)}`} onClick={() => onFocus(m.tag)}>
              {t("focusMore")}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
