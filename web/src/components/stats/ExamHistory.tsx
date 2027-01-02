"use client";

import Link from "next/link";
import { examsTaken, isPass } from "@/drills/exam/exam";
import { fill } from "@/i18n/fill";
import { useI18n } from "@/i18n/useI18n";
import { useSettings } from "@/stores/settings";

const SHOWN = 5;

/** The latest mock exams; each can be taken again by its number. */
export function ExamHistory() {
  const { lang, t } = useI18n();
  const exams = useSettings((s) => s.exams) ?? [];
  if (exams.length === 0) return null;
  return (
    <section aria-labelledby="exams-title" className="panel overflow-hidden px-4 pt-4">
      <h2 id="exams-title" className="text-base font-extrabold">
        {t("examTitle")}
      </h2>
      <p className="tabular mt-0.5 break-keep text-[13px] text-white/70">{fill(t("examPast"), examsTaken(exams))}</p>
      <ul className="-mx-4 mt-2 divide-y divide-white/[0.07] text-sm">
        {exams
          .slice(-SHOWN)
          .reverse()
          .map((e) => (
            <li key={e.seed}>
              <Link href={`/exam/?seed=${e.seed}`} className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 transition hover:bg-white/[0.05]">
                <span className="tabular min-w-0 text-white/75">
                  {new Date(e.at).toLocaleDateString(lang === "ko" ? "ko-KR" : "en-US", { month: "short", day: "numeric" })} · {e.seed}
                </span>
                <span className="tabular shrink-0">
                  {e.right}/{e.questions} <b className={isPass(e) ? "text-gold-300" : "text-white/70"}>{t(isPass(e) ? "examPassed" : "examFailed")}</b>
                </span>
              </Link>
            </li>
          ))}
      </ul>
    </section>
  );
}
