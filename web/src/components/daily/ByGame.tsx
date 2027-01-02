"use client";

import Link from "next/link";
import { useI18n } from "@/i18n/useI18n";
import { fill } from "@/i18n/fill";
import { getVariant } from "@/poker/variants/registry";
import { subtotals, weakestSegment } from "@/drills/daily/daily";
import { dueNotes } from "@/drills/notes/notes";
import { useToday } from "@/lib/useToday";
import { useNotes } from "@/stores/notes";
import { drillName, type SegmentPlan } from "./segments";

/** A result by game, the weakest one marked, and the way to the missed questions. */
export function ByGame({ plan, marks }: { plan: SegmentPlan; /** One for each question answered. */ marks: readonly { segment: number; score: number; possible: number }[] }) {
  const { lang, t } = useI18n();
  const notes = useNotes((s) => s.notes);
  const today = useToday();
  const missed = today ? dueNotes(notes, today).length : 0;
  const subs = subtotals(plan, marks);
  const weakest = weakestSegment(subs);
  return (
    <section className="w-full text-left" aria-label={t("dailyByGame")}>
      <h3 className="eyebrow mb-1.5">{t("dailyByGame")}</h3>
      <ol className="space-y-1">
        {subs.map((x) => {
          const s = plan.segments[x.segment];
          const spec = getVariant(s.variant);
          const full = x.possible > 0 && x.score === x.possible;
          return (
            <li key={`${s.variant}/${s.drill}`} className={`flex items-center gap-2 rounded-xl px-3 py-1.5 ${x.segment === weakest ? "bg-lose/12 ring-1 ring-lose/30" : "bg-felt-950/35"}`}>
              <span className="min-w-0 flex-1 truncate text-sm">
                <b>{spec.short}</b> <span className="text-white/60">· {drillName(t, s.drill)}</span>
              </span>
              <span className={`tabular text-sm font-extrabold ${full ? "text-win" : x.score === 0 ? "text-lose" : "text-white/90"}`}>
                {x.score}/{x.possible}
              </span>
            </li>
          );
        })}
      </ol>
      {weakest !== null && <p className="mt-2 text-sm font-semibold text-lose">{fill(t("dailyWeakest"), { game: getVariant(plan.segments[weakest].variant).name[lang] })}</p>}
      {missed > 0 && marks.some((x) => x.score < x.possible) && (
        <Link href="/notes/" className="btn-ghost mt-3 w-full">
          {fill(t("notesOpen"), { n: missed })}
        </Link>
      )}
    </section>
  );
}
