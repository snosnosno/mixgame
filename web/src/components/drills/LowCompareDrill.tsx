"use client";

import { useAutoExplain } from "@/lib/drillPause";
import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { Dock } from "../Dock";
import { useCardWidths } from "@/lib/useCardWidth";
import { describeRuleHand } from "@/poker/eval/describe";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import type { VariantSpec } from "@/poker/variants/spec";
import {
  choicesFor,
  explainLowCompare,
  lowComparePoints,
  startLowCompare,
  type LowChoice,
  type LowCompareAnswer,
  type LowCompareQuestion,
} from "@/drills/lowCompare/lowCompare";
import { Badge, PlayerTile, type TileState } from "../Table";
import { seatLabel } from "../PotBreakdown";
import { PlayingCard } from "../PlayingCard";
import { ExplainSheet } from "../ExplainSheet";
import { IconInfo } from "../Icons";
import { useRuleText } from "../useRuleText";
import { LowWhy } from "./LowWhy";
import { Task } from "./Task";
import type { DrillUI } from "./types";

/** Seat tile colour once answered: the right hand lights up, a wrong pick shakes. */
function tileState(q: LowCompareQuestion, a: LowCompareAnswer, hand: 0 | 1): TileState {
  if (a.choice === null) return "idle";
  if (a.choice === hand) return q.answer === hand ? "correct" : "wrong";
  return q.answer === hand ? "answer" : "idle";
}

function Hands({ q, a, onChoose }: { q: LowCompareQuestion; a: LowCompareAnswer; onChoose?: (c: LowChoice) => void }) {
  const { lang, t } = useI18n();
  const size = q.hands[0].length;
  const { hand: width } = useCardWidths(size, 2);
  const [dealIn] = useState(a.choice === null);
  const done = a.choice !== null;
  const ex = done ? explainLowCompare(q) : null;
  return (
    <div className="grid grid-cols-2 gap-3">
      {([0, 1] as const).map((i) => (
        <PlayerTile
          key={i}
          index={i}
          cards={q.hands[i]}
          width={width}
          deal={dealIn && !done}
          state={tileState(q, a, i)}
          // Badugi: light the cards that play (the others repeat a suit or rank).
          highlightCards={q.rule === "badugi" ? ex?.hands[i]?.cards : undefined}
          caption={ex && <span className="block text-center">{ex.hands[i] ? describeRuleHand(q.rule, ex.hands[i]!, lang) : t("noLow")}</span>}
          onClick={onChoose ? () => onChoose(i) : undefined}
        />
      ))}
    </div>
  );
}

function Choices({ q, a, onChoose }: { q: LowCompareQuestion; a: LowCompareAnswer; onChoose?: (c: LowChoice) => void }) {
  const { t } = useI18n();
  const done = a.choice !== null;
  const extra = choicesFor(q.rule).filter((c) => c === "tie" || c === "none");
  return (
    <div className="flex justify-center gap-2.5">
      {extra.map((c) => {
        const right = q.answer === c;
        const chosen = a.choice === c;
        const tone = !done ? "border-white/12 bg-white/[0.06] hover:border-gold-400/50" : right ? "border-win bg-win/15 text-win" : chosen ? "border-lose bg-lose/15 text-lose" : "border-white/[0.06] text-white/45";
        return (
          <button
            key={c}
            type="button"
            disabled={done || !onChoose}
            onClick={() => onChoose?.(c)}
            className={`min-h-12 flex-1 rounded-2xl border-[1.5px] px-3 py-2 text-[15px] font-bold transition enabled:active:scale-[0.98] sm:max-w-52 ${tone}`}
          >
            {t(c === "tie" ? "lowTie" : "lowNeither")}
            {done && right && <span className="ml-1">✓</span>}
            {done && chosen && !right && <span className="ml-1">✗</span>}
          </button>
        );
      })}
    </div>
  );
}

function Prompt({ spec, done }: { spec: VariantSpec; done: boolean }) {
  const { t } = useI18n();
  return (
    <Task
      ask={
        <>
          <Badge tone="sky">{spec.short}</Badge> {t("askLowCompare")}
        </>
      }
      how={done ? undefined : t("howLowCompare")}
    />
  );
}

function Play({ spec, q, a, onChange }: { spec: VariantSpec; q: LowCompareQuestion; a: LowCompareAnswer; onChange: (a: LowCompareAnswer) => void }) {
  const choose = a.choice === null ? (choice: LowChoice) => onChange({ choice }) : undefined;
  return (
    <>
      <Prompt spec={spec} done={a.choice !== null} />
      <Hands q={q} a={a} onChoose={choose} />
      <Dock>
        <Choices q={q} a={a} onChoose={choose} />
      </Dock>
    </>
  );
}

/** Each hand as it plays, why the better one wins, and the rule. */
export function LowCompareExplain({ q }: { q: LowCompareQuestion }) {
  const { lang, t } = useI18n();
  const ruleText = useRuleText();
  const ex = explainLowCompare(q);
  const name = (i: number) => seatLabel(t, i);
  const winner = q.answer === 1 ? 1 : 0;
  return (
    <div className="space-y-3">
      <section className="rounded-2xl bg-felt-950/[0.05] p-3">
        <ul className="space-y-2">
          {ex.hands.map((h, i) => (
            <li key={i}>
              <p className="font-semibold">
                {name(i)} · {h ? describeRuleHand(q.rule, h, lang) : t("noLow")}
              </p>
              <div className="mt-1 flex gap-1">
                {/* The cards that play are shown as dealt; the rest (badugi duplicates, no low) are dimmed. */}
                {q.hands[i].map((c) => (
                  <PlayingCard key={c} code={c} width={36} dim={!h?.cards.includes(c)} />
                ))}
              </div>
            </li>
          ))}
        </ul>
        <LowWhy rule={q.rule} why={ex.why} winner={winner} loser={1 - winner} notes={ex.notes.map(({ hand, note }) => ({ seat: hand, note }))} name={name} />
      </section>
      <p className="text-sm text-felt-950/70">{ruleText(q.rule, APT_HOUSE_RULES)}</p>
    </div>
  );
}

function Review({ spec, q, a }: { spec: VariantSpec; q: LowCompareQuestion; a: LowCompareAnswer }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  return (
    <>
      <Prompt spec={spec} done />
      <Hands q={q} a={a} />
      <Choices q={q} a={a} />
      <button type="button" className="btn-gold mx-auto mt-4 flex min-h-11" onClick={() => setOpen(true)}>
        <IconInfo className="h-4 w-4" /> {t("explanation")}
      </button>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <LowCompareExplain q={q} />
      </ExplainSheet>
    </>
  );
}

export const lowCompareUI: DrillUI<LowCompareQuestion, LowCompareAnswer> = {
  pointRule: "onePointEach",
  begin: startLowCompare,
  isDone: (_q, a) => a.choice !== null,
  points: lowComparePoints,
  possible: () => 1,
  Play,
  Review,
};
