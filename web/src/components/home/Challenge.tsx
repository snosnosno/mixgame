"use client";

import { EXAM_QUESTIONS, PASS_PERCENT } from "@/drills/exam/exam";
import { fill } from "@/i18n/fill";
import { useI18n } from "@/i18n/useI18n";
import { useNotes } from "@/stores/notes";
import { DailyCard } from "../daily/DailyCard";
import { IconCrown, IconHistory } from "../Icons";
import { LinkList, LinkRow } from "../LinkRow";
import { PageShell } from "../Shell";

/** The second page of the menu: what mixes the games, and the questions missed. */
export function Challenge() {
  const { t } = useI18n();
  const missed = useNotes((s) => s.notes.length);
  return (
    <PageShell title={t("tabChallenge")} icon={<IconCrown className="h-5 w-5" />} tab="challenge">
      <div className="grid gap-3 lg:grid-cols-[1.25fr_1fr] lg:items-start lg:gap-x-6">
        <DailyCard />
        <LinkList>
          <li>
            <LinkRow href="/exam/" title={t("examTitle")} hint={fill(t("homeHint_exam"), { n: EXAM_QUESTIONS, pass: PASS_PERCENT })} Icon={IconCrown} />
          </li>
          <li>
            <LinkRow href="/notes/" title={t("notesTitle")} hint={missed === 0 ? t("homeHint_notesEmpty") : fill(t("homeHint_notes"), { count: missed })} Icon={IconHistory} />
          </li>
        </LinkList>
      </div>
    </PageShell>
  );
}
