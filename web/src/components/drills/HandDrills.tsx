"use client";

import { useState, type ReactNode } from "react";
import { useI18n } from "@/i18n/useI18n";
import { useCardWidths } from "@/lib/useCardWidth";
import { describeRuleHand, formatTitle, handTitle } from "@/poker/eval/describe";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import type { VariantSpec } from "@/poker/variants/spec";
import {
  canPick,
  evaluatePicks,
  holeCardsNeeded,
  pickLimits,
  startBestHand,
  togglePick,
  type BestHandAttempt,
  type HandQuestion,
} from "@/drills/bestHand/bestHand";
import { handNamePoints, startHandName, type HandNameAnswer, type HandNameQuestion } from "@/drills/handName/handName";
import { CardPicker, type PickMark } from "../CardPicker";
import { PlayingCard } from "../PlayingCard";
import { ExplainSheet } from "../ExplainSheet";
import { Badge, Feedback } from "../Table";
import { IconInfo } from "../Icons";
import { useRuleText } from "../useRuleText";
import type { DrillUI } from "./types";

const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k]));

/** Card widths: the board row as on the table; long hands (PLO5/6) shrink to fit one row. */
function useWidths(holeCards: number) {
  const { board } = useCardWidths(4);
  return { board, hole: holeCards <= 5 ? board : Math.floor((board * 5) / holeCards) };
}

function HalfBadge({ q }: { q: HandQuestion }) {
  const { t } = useI18n();
  return q.half === "high" ? <Badge tone="gold">{t("highHand")}</Badge> : <Badge tone="sky">{t("lowHand")}</Badge>;
}

/** Why these five cards: the name, the cards, how many hole cards play, the rule. Shared by both drills. */
export function HandExplain({ spec, q, picks, misread }: { spec: VariantSpec; q: HandQuestion; picks?: string[]; misread?: string | null }) {
  const { lang, t } = useI18n();
  const ruleText = useRuleText();
  const n = holeCardsNeeded(spec, q);
  const mine = picks && picks.length === 5 ? evaluatePicks(spec, q, picks) : null;
  // A null hand is either a broken 2 + 3 split (Omaha) or five cards with no qualifying low.
  const holePicked = picks ? picks.filter((c) => q.hole.includes(c)).length : 0;
  const brokeOmaha = spec.use === "omaha" && holePicked !== 2;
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
      {picks && picks.length === 5 && (
        <section className="rounded-2xl bg-felt-950/[0.05] p-3">
          <h3 className="mb-1 font-bold text-felt-800">{t("yourPick")}</h3>
          <p className="text-sm">{mine ? describeRuleHand(q.rule, mine, lang) : brokeOmaha ? t("notOmahaHand") : t("noQualifyingHand")}</p>
        </section>
      )}
      <p className="text-sm text-felt-950/70">{ruleText(q.rule, q.rules ?? APT_HOUSE_RULES)}</p>
    </div>
  );
}

function ExplainButton({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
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

// ── Best hand ──

function pickMark(q: HandQuestion, a: BestHandAttempt, card: string): PickMark {
  if (a.status === "open") return a.picks.includes(card) ? "picked" : "idle";
  if (q.best.cards.includes(card)) return "best";
  if (a.picks.includes(card)) return a.status === "correct" ? "best" : "wrong";
  return "unused";
}

function BestHandTable({ spec, q, a, onChange }: { spec: VariantSpec; q: HandQuestion; a: BestHandAttempt; onChange?: (a: BestHandAttempt) => void }) {
  const { t } = useI18n();
  const widths = useWidths(q.hole.length);
  const [dealIn] = useState(!!onChange);
  // A correct pick that differs from the engine's cards (a tie) shows the player's own cards.
  const shown: HandQuestion = a.status === "correct" ? { ...q, best: { ...q.best, cards: a.picks } } : q;
  const props = {
    mark: (c: string) => pickMark(shown, a, c),
    canPick: (c: string) => canPick(spec, q, a, c),
    onToggle: onChange && a.status === "open" ? (c: string) => onChange(togglePick(spec, q, a, c)) : undefined,
    deal: dealIn && a.status === "open",
  };
  return (
    <div className="flex flex-col gap-4">
      <CardPicker label={t("communityCards")} cards={q.board} width={widths.board} {...props} />
      <CardPicker label={t("yourCards")} cards={q.hole} width={widths.hole} dealOffset={q.board.length} {...props} />
    </div>
  );
}

function PickCounter({ spec, q, a }: { spec: VariantSpec; q: HandQuestion; a: BestHandAttempt }) {
  const { t } = useI18n();
  const limits = pickLimits(spec, q);
  const hole = a.picks.filter((c) => q.hole.includes(c)).length;
  const text =
    spec.use === "omaha"
      ? fill(t("pickOmahaCount"), { h: hole, b: a.picks.length - hole })
      : fill(t("pickCount"), { n: a.picks.length, total: limits.total });
  return (
    <p className="tabular text-center text-sm font-semibold text-white/75" aria-live="polite">
      {text}
    </p>
  );
}

function BestHandResult({ q, a }: { q: HandQuestion; a: BestHandAttempt }) {
  const { lang, t } = useI18n();
  const ok = a.status === "correct";
  return (
    <Feedback tone={ok ? "win" : "lose"} title={ok ? t("correctTitle") : t("wrongTitle")}>
      {t("bestFive")}: <b>{handTitle(q.rule, q.best, lang)}</b>
    </Feedback>
  );
}

function BestHandPlay({ spec, q, a, onChange }: { spec: VariantSpec; q: HandQuestion; a: BestHandAttempt; onChange: (a: BestHandAttempt) => void }) {
  const { t } = useI18n();
  return (
    <>
      <p className="mb-3 flex items-center justify-center gap-2 text-center text-[17px] font-bold text-gold-200">
        {spec.low && <HalfBadge q={q} />} {t(spec.use === "omaha" ? "pickFiveOmaha" : "pickFive")}
      </p>
      <BestHandTable spec={spec} q={q} a={a} onChange={onChange} />
      <div className="mt-4">{a.status === "open" ? <PickCounter spec={spec} q={q} a={a} /> : <BestHandResult q={q} a={a} />}</div>
    </>
  );
}

function BestHandReview({ spec, q, a }: { spec: VariantSpec; q: HandQuestion; a: BestHandAttempt }) {
  return (
    <>
      <BestHandTable spec={spec} q={q} a={a} />
      <div className="mt-4 space-y-2">
        <BestHandResult q={q} a={a} />
        <ExplainButton>
          <HandExplain spec={spec} q={q} picks={a.picks} />
        </ExplainButton>
      </div>
    </>
  );
}

export const bestHandUI: DrillUI<HandQuestion, BestHandAttempt> = {
  description: "bestHandDrillDescription",
  pointRule: "onePointEach",
  begin: startBestHand,
  isDone: (_q, a) => a.status !== "open",
  points: (_q, a) => (a.status === "correct" ? 1 : 0),
  possible: () => 1,
  Play: BestHandPlay,
  Review: BestHandReview,
};

// ── Hand name ──

function HandCards({ q, reveal }: { q: HandQuestion; reveal: boolean }) {
  const { t } = useI18n();
  const widths = useWidths(q.hole.length);
  const [dealIn] = useState(!reveal);
  const mark = (c: string): PickMark => (!reveal ? "idle" : q.best.cards.includes(c) ? "best" : "unused");
  const props = { mark, canPick: () => false, deal: dealIn && !reveal };
  return (
    <div className="flex flex-col gap-4">
      <CardPicker label={t("communityCards")} cards={q.board} width={widths.board} {...props} />
      <CardPicker label={t("yourCards")} cards={q.hole} width={widths.hole} dealOffset={q.board.length} {...props} />
    </div>
  );
}

function Options({ q, a, onChoose }: { q: HandNameQuestion; a: HandNameAnswer; onChoose?: (i: number) => void }) {
  const { lang, t } = useI18n();
  const done = a.choice !== null;
  return (
    <div className="mt-4 grid grid-cols-2 gap-2.5" role="group" aria-label={t("askHandName")}>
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
      <p className="mb-3 flex items-center justify-center gap-2 text-center text-[17px] font-bold text-gold-200">
        {spec.low && <HalfBadge q={q} />} {t("askHandName")}
      </p>
      <HandCards q={q} reveal={done} />
      <Options q={q} a={a} onChoose={done ? undefined : (choice) => onChange({ choice })} />
    </>
  );
}

function HandNameReview({ spec, q, a }: { spec: VariantSpec; q: HandNameQuestion; a: HandNameAnswer }) {
  const { lang } = useI18n();
  return (
    <>
      <HandCards q={q} reveal />
      <Options q={q} a={a} />
      <div className="mt-4">
        <ExplainButton>
          <HandExplain spec={spec} q={q} misread={q.misread ? formatTitle(q.misread, lang) : null} />
        </ExplainButton>
      </div>
    </>
  );
}

export const handNameUI: DrillUI<HandNameQuestion, HandNameAnswer> = {
  description: "handNameDrillDescription",
  pointRule: "onePointEach",
  begin: startHandName,
  isDone: (_q, a) => a.choice !== null,
  points: handNamePoints,
  possible: () => 1,
  Play: HandNamePlay,
  Review: HandNameReview,
};

