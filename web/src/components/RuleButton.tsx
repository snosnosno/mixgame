"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { LearnArticle } from "@/i18n/learn";
import { useI18n } from "@/i18n/useI18n";
import { track } from "@/lib/analytics";
import type { NoteQuestion } from "@/drills/notes/notes";
import { questionGuide, ruleGuide } from "@/drills/ruleGuide";
import { getVariant } from "@/poker/variants/registry";
import { Point } from "./Article";
import { ReportLink } from "./ReportLink";
import { Modal } from "./Shell";

/** Opens the rule guide of a practice (or of one question of it, with its seed), over the question: nothing of the round is left. The text is loaded when asked for. */
export function RuleButton({ q, tone = "dark" }: { q: NoteQuestion | Pick<NoteQuestion, "variant" | "drill">; tone?: "dark" | "light" }) {
  const { lang, t } = useI18n();
  const router = useRouter();
  const [guide, setGuide] = useState<LearnArticle | null>(null);
  const open = async () => {
    const slug = "seed" in q ? questionGuide(q) : ruleGuide(getVariant(q.variant), q.drill);
    track("rule-guide", q.variant, q.drill);
    const learn = await import("@/i18n/learn").catch(() => null);
    // Not there any more (a new version is out, the page is old): its own page has it, and the round waits.
    if (!learn) return router.push(`/learn/${slug}/`);
    setGuide(learn.learnArticle(slug) ?? null);
  };
  return (
    <>
      <button type="button" onClick={() => void open()} className={`inline-flex min-h-11 items-center px-2 text-sm font-bold underline underline-offset-4 ${tone === "light" ? "text-felt-800 hover:text-felt-950" : "text-gold-300 hover:text-gold-200"}`}>
        {t("ruleGuide")}
      </button>
      {guide && (
        <Modal open title={guide.title[lang]} onClose={() => setGuide(null)}>
          <div className="space-y-4 break-keep text-left">
            <p>{guide.summary[lang]}</p>
            {guide.sections[lang].map((s) => (
              <section key={s.title}>
                <h3 className="mb-1 font-extrabold text-felt-950">{s.title}</h3>
                <ul className="space-y-1.5">
                  {s.points.map((p) => (
                    <Point key={p} text={p} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}

/** Under an explanation: the rule behind it, and where to say that the ruling is wrong. */
export function QuestionLinks({ q, tone = "dark" }: { q: NoteQuestion; tone?: "dark" | "light" }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3">
      <RuleButton key={`${q.variant}/${q.drill}/${q.seed}`} q={q} tone={tone} />
      <ReportLink q={q} tone={tone} />
    </div>
  );
}
