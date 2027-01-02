"use client";

import { hostedDrills } from "@/drills/registry";
import { EXAM_QUESTIONS, PASS_PERCENT } from "@/drills/exam/exam";
import { dueNotes, nextDue } from "@/drills/notes/notes";
import { fill } from "@/i18n/fill";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { GROUPS, groupVariants } from "@/lib/groups";
import { shortDay, useToday } from "@/lib/useToday";
import { getVariant } from "@/poker/variants/registry";
import { playableRecords, weakTags } from "@/stats/stats";
import { useNotes } from "@/stores/notes";
import { useSettings } from "@/stores/settings";
import { DailyCard } from "../daily/DailyCard";
import { IconCrown, IconHistory, IconStats } from "../Icons";
import { LinkRow } from "../LinkRow";
import { PageShell } from "../Shell";
import { focusOf, useTagLabel } from "../Weakness";

/** The second page of the menu: what mixes the games, and the questions missed. */
export function Challenge() {
  const { lang, t } = useI18n();
  const notes = useNotes((s) => s.notes);
  const today = useToday();
  const due = today ? dueNotes(notes, today).length : 0;
  const next = today && nextDue(notes, today);
  // The type missed most lately, one tap from a round of it.
  const records = useSettings((s) => s.records);
  const tagLabel = useTagLabel();
  const weak = weakTags(playableRecords(records, GROUPS.flatMap(groupVariants), hostedDrills), { limit: 99 }).find((x) => focusOf(x.drill, x.tag));
  return (
    <PageShell title={t("tabChallenge")} icon={<IconCrown className="h-5 w-5" />} tab="challenge">
      <div className="grid gap-3 lg:grid-cols-[1.25fr_1fr] lg:items-start lg:gap-x-6">
        <p className="break-keep px-1 text-sm leading-snug text-white/75 lg:col-span-2">{t("challengeIntro")}</p>
        <DailyCard />
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
          <li>
            <LinkRow href="/exam/" title={t("examTitle")} hint={fill(t("homeHint_exam"), { n: EXAM_QUESTIONS, pass: PASS_PERCENT })} Icon={IconCrown} />
          </li>
          <li>
            <LinkRow href="/notes/" title={t("notesTitle")} hint={due > 0 ? fill(t("homeHint_notes"), { count: due }) : next ? fill(t("homeHint_notesNext"), { day: shortDay(next, lang) }) : t("homeHint_notesEmpty")} Icon={IconHistory} />
          </li>
          {weak && (
            <li>
              <LinkRow
                href={`/games/${weak.variant}/${weak.drill}/?focus=${weak.tag}`}
                title={fill(t("weakRow"), { type: tagLabel(weak.drill, weak.tag) })}
                hint={`${getVariant(weak.variant).short} · ${t(`drill_${weak.drill}` as MessageKey)} · ${fill(t("statsTagLine"), { wrong: weak.wrong, seen: weak.seen })}`}
                Icon={IconStats}
              />
            </li>
          )}
        </ul>
      </div>
    </PageShell>
  );
}
