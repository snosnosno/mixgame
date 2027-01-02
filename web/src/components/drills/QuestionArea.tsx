"use client";

import { useEffect, useRef } from "react";
import { useI18n } from "@/i18n/useI18n";
import { AutoExplain, ExplainExtra, ExplainNext } from "@/lib/drillPause";
import type { NoteQuestion } from "@/drills/notes/notes";
import type { VariantSpec } from "@/poker/variants/spec";
import { PLAY_AREA } from "../Dock";
import { IconChevron } from "../Icons";
import { QuestionLinks } from "../RuleButton";
import type { DRILL_UI } from "./index";

type UI = NonNullable<(typeof DRILL_UI)[keyof typeof DRILL_UI]>;

/** A question on the table. A missed one (without the clock: every one) waits: its explanation is one tap away, and "next" moves on. */
export function QuestionArea({ id, ui, spec, q, a, first, onAnswer, waiting, explain, onExplain, onNext, nextLabel, report }: {
  /** One for each question dealt. */
  id: string | number;
  ui: UI;
  spec: VariantSpec;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each drill has its own question/answer types
  q: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  a: any;
  first?: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onAnswer: (a: any) => void;
  waiting: boolean;
  explain: boolean;
  onExplain: (on: boolean) => void;
  onNext: () => void;
  /** "Next question", unless there is none. */
  nextLabel?: string;
  /** For a ruling report from the explanation. */
  report?: NoteQuestion;
}) {
  const { t } = useI18n();
  const area = useRef<HTMLDivElement>(null);
  const next = { go: onNext, label: nextLabel ?? t("nextQuestion") };

  // Keyboard and screen reader users stay in the question: when the focused control goes away (a new
  // question, the next half of a split pot), focus moves to the question instead of the page top.
  useEffect(() => {
    const el = document.activeElement;
    if (!el || el === document.body) area.current?.focus({ preventScroll: true });
  }, [id, a, explain]);

  // While it waits the verdict is the last thing in the question: bring it up above the bottom bar.
  useEffect(() => {
    if (!waiting) return;
    const frame = requestAnimationFrame(() => area.current?.scrollIntoView({ block: "end", behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
    return () => cancelAnimationFrame(frame);
  }, [waiting]);

  return (
    <>
      <div ref={area} tabIndex={-1} data-first={first || undefined} className={`peer ${PLAY_AREA} scroll-mb-28 outline-none ${waiting ? "[&_[data-dock]]:static [&_[data-dock-room]]:hidden" : ""}`}>
        {explain ? (
          <AutoExplain.Provider value>
            <ExplainNext.Provider value={next}>
              <ExplainExtra.Provider value={report ? <QuestionLinks q={report} tone="light" /> : null}>
                <ui.Review key={`r${id}`} spec={spec} q={q} a={a} />
              </ExplainExtra.Provider>
            </ExplainNext.Provider>
          </AutoExplain.Provider>
        ) : (
          <ui.Play key={id} spec={spec} q={q} a={a} onChange={onAnswer} />
        )}
      </div>
      {waiting && (
        // While it shows, the answered Dock above lets go of the bottom (static, on the wrapper).
        <div data-dock className="flat:peer-has-[>[data-aside]]:absolute flat:peer-has-[>[data-aside]]:bottom-4 flat:peer-has-[>[data-aside]]:right-5 flat:peer-has-[>[data-aside]]:mt-0 flat:peer-has-[>[data-aside]]:w-[10.5rem] flat:peer-has-[>[data-aside]]:flex-col flat:peer-has-[>[data-aside]]:p-2! sticky bottom-0 z-30 -mx-3 mt-3 flex gap-2 border-t border-white/10 bg-felt-950/85 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl sm:bottom-4 sm:mx-0 sm:rounded-2xl sm:border">
          <button type="button" className="btn-ghost flex-1" onClick={() => onExplain(!explain)}>
            {t(explain ? "backToTable" : "showExplain")}
          </button>
          <button type="button" className="btn-primary flex-[1.4]" onClick={onNext} autoFocus>
            {next.label} <IconChevron className="h-4 w-4" />
          </button>
        </div>
      )}
    </>
  );
}
