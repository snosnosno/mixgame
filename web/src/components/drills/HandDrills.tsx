"use client";

import { useAutoExplain } from "@/lib/drillPause";
import { useState, type ReactNode } from "react";
import { useI18n } from "@/i18n/useI18n";
import { Dock } from "../Dock";
import { useCardWidths } from "@/lib/useCardWidth";
import { describeRuleHand, formatTitle } from "@/poker/eval/describe";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import type { VariantSpec } from "@/poker/variants/spec";
import { holeCardsNeeded, type HandQuestion } from "@/drills/handName/oneHand";
import { handNamePoints, startHandName, type HandNameAnswer, type HandNameQuestion } from "@/drills/handName/handName";
import { CardRow, type CardMark } from "../CardRow";
import { PlayingCard } from "../PlayingCard";
import { ExplainSheet } from "../ExplainSheet";
import { Badge } from "../Table";
import { IconInfo } from "../Icons";
import { useRuleText } from "../useRuleText";
import { Task } from "./Task";
import type { DrillUI } from "./types";
import { fill } from "@/i18n/fill";


/** Card widths: the board row as on the table; long hands (PLO5/6) shrink to fit one row. */
function useWidths(holeCards: number) {
  const { board } = useCardWidths(4);
  return { board, hole: holeCards <= 5 ? board : Math.floor((board * 5) / holeCards) };
}

function HalfBadge({ q }: { q: HandQuestion }) {
  const { t } = useI18n();
  return q.half === "high" ? <Badge tone="gold">{t("highHand")}</Badge> : <Badge tone="sky">{t("lowHand")}</Badge>;
}

/** Why these five cards: the name, the cards, how many hole cards play, the rule. */
export function HandExplain({ spec, q, misread }: { spec: VariantSpec; q: HandQuestion; misread?: string | null }) {
  const { lang, t } = useI18n();
  const ruleText = useRuleText();
  const n = holeCardsNeeded(spec, q);
  return (
    <div className="space-y-3">
      <section className="rounded-2xl bg-felt-950/[0.05] p-3">
        <h3 className="mb-1 flex items-center gap-2 font-bold text-felt-800">
          {t("bestFive")} <HalfBadge q={q} />
        </h3>
        <p className="font-semibold">{describeRuleHand(q.rule, q.best, lang)}</p>
        <div className="mt-2 flex gap-1">
          {q.best.cards.map((c) => (
            <PlayingCard key={c} code={c} width={40} />
          ))}
        </div>
        <ul className="mt-2 space-y-1 text-sm">
          <li>{spec.use === "omaha" ? t("useOmaha") : n === 0 ? t("boardPlaysSelf") : fill(t("holeUsedSelf"), { n, m: 5 - n })}</li>
          {misread && <li className="font-semibold text-lose">{fill(t("misreadNote"), { name: misread })}</li>}
        </ul>
      </section>
      <p className="text-sm text-felt-950/70">{ruleText(q.rule, q.rules ?? APT_HOUSE_RULES)}</p>
    </div>
  );
}

function ExplainButton({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  return (
    <>
      <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
        <IconInfo className="h-4 w-4" /> {t("explanation")}
      </button>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        {children}
      </ExplainSheet>
    </>
  );
}

// ── Hand name ──

function HandCards({ q, reveal }: { q: HandQuestion; reveal: boolean }) {
  const { t } = useI18n();
  const widths = useWidths(q.hole.length);
  const [dealIn] = useState(!reveal);
  const mark = (c: string): CardMark => (!reveal ? "idle" : q.best.cards.includes(c) ? "best" : "unused");
  const props = { mark, deal: dealIn && !reveal };
  return (
    <div className="flex flex-col gap-4 flat:flex-row flat:flex-wrap flat:justify-center flat:[zoom:0.72]">
      <CardRow label={t("communityCards")} cards={q.board} width={widths.board} {...props} />
      <CardRow label={t("yourCards")} cards={q.hole} width={widths.hole} dealOffset={q.board.length} {...props} />
    </div>
  );
}

function Options({ q, a, onChoose }: { q: HandNameQuestion; a: HandNameAnswer; onChoose?: (i: number) => void }) {
  const { lang, t } = useI18n();
  const done = a.choice !== null;
  return (
    <div className="grid grid-cols-2 gap-2.5 flat:grid-cols-4" role="group" aria-label={t("askHandName")}>
      {q.options.map((p, i) => {
        const right = i === q.answer;
        const chosen = i === a.choice;
        const tone = !done
          ? "border-white/12 bg-white/[0.06] hover:border-gold-400/50 hover:bg-white/[0.1]"
          : right
            ? "border-win bg-win/15 text-win"
            : chosen
              ? "border-lose bg-lose/15 text-lose"
              : "border-white/[0.06] bg-white/[0.03] text-white/45";
        return (
          <button
            key={i}
            type="button"
            disabled={done || !onChoose}
            onClick={() => onChoose?.(i)}
            className={`min-h-14 rounded-2xl border-[1.5px] px-3 py-2 text-[15px] font-bold leading-snug transition enabled:active:scale-[0.98] ${tone}`}
          >
            {formatTitle(p, lang)}
            {done && right && <span className="ml-1">✓</span>}
            {done && chosen && !right && <span className="ml-1">✗</span>}
          </button>
        );
      })}
    </div>
  );
}

function HandNamePlay({ spec, q, a, onChange }: { spec: VariantSpec; q: HandNameQuestion; a: HandNameAnswer; onChange: (a: HandNameAnswer) => void }) {
  const { t } = useI18n();
  const done = a.choice !== null;
  return (
    <>
      <Task
        ask={
          <>
            {spec.low && <HalfBadge q={q} />} {t("askHandName")}
          </>
        }
        how={done ? undefined : t("howOption")}
      />
      <HandCards q={q} reveal={done} />
      <Dock tall>
        <Options q={q} a={a} onChoose={done ? undefined : (choice) => onChange({ choice })} />
      </Dock>
    </>
  );
}

function HandNameReview({ spec, q, a }: { spec: VariantSpec; q: HandNameQuestion; a: HandNameAnswer }) {
  const { lang } = useI18n();
  return (
    <>
      <HandCards q={q} reveal />
      <div className="mt-4">
        <Options q={q} a={a} />
      </div>
      <div className="mt-4">
        <ExplainButton>
          <HandExplain spec={spec} q={q} misread={q.misread ? formatTitle(q.misread, lang) : null} />
        </ExplainButton>
      </div>
    </>
  );
}

export const handNameUI: DrillUI<HandNameQuestion, HandNameAnswer> = {
  pointRule: "onePointEach",
  begin: startHandName,
  isDone: (_q, a) => a.choice !== null,
  points: handNamePoints,
  possible: () => 1,
  Play: HandNamePlay,
  Review: HandNameReview,
};
