"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { useCardWidths } from "@/lib/useCardWidth";
import type { VariantSpec } from "@/poker/variants/spec";
import {
  bestCardsAnyWay,
  canPick,
  explainBestHand,
  HAND_SIZE,
  isDone,
  pickCounts,
  points,
  possiblePoints,
  startAttempt,
  submitBestHand,
  togglePick,
  type BestHandAttempt,
  type BestHandQuestion,
} from "@/drills/bestHand/bestHand";
import { CardPicker, type PickState } from "../CardPicker";
import { PlayingCard } from "../PlayingCard";
import { ExplainSheet } from "../ExplainSheet";
import { IconInfo } from "../Icons";
import { ruleKey } from "@/lib/ruleText";
import type { DrillUI } from "./types";

const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? `{${k}}`));

/** Ring per card: picks are right when some best-valued hand uses them; missed best cards show gold. */
function stateOf(q: BestHandQuestion, a: BestHandAttempt, good: Set<string>, card: string): PickState {
  const picked = a.picks.includes(card);
  if (a.status === "open") return picked ? "picked" : "idle";
  if (picked) return a.status === "correct" || good.has(card) ? "correct" : "wrong";
  return a.status === "wrong" && q.best.cards.includes(card) ? "answer" : "idle";
}

function Cards({ spec, q, a, onChange }: { spec: VariantSpec; q: BestHandQuestion; a: BestHandAttempt; onChange?: (a: BestHandAttempt) => void }) {
  const { t } = useI18n();
  const widths = useCardWidths(spec.holeCards);
  // Tappable cards sit apart (no overlap), so they are a little narrower than the board row.
  const boardWidth = widths.board - 3;
  const holeWidth = Math.min(boardWidth, Math.floor((boardWidth * 5) / Math.max(5, spec.holeCards)));
  const toggle = onChange && ((c: string) => onChange(togglePick(spec, q, a, c)));
  const allowed = (c: string) => canPick(spec, q, a.picks, c);
  const good = a.status === "wrong" ? bestCardsAnyWay(spec, q) : new Set<string>();
  const state = (c: string) => stateOf(q, a, good, c);
  return (
    <div className="space-y-4">
      <CardPicker label={t("communityCards")} cards={q.board} width={boardWidth} stateOf={state} canPick={allowed} onToggle={toggle} />
      <CardPicker label={t("yourHoleCards")} cards={q.hole} width={holeWidth} stateOf={state} canPick={allowed} onToggle={toggle} />
    </div>
  );
}

function Prompt({ spec, q, a, onChange }: { spec: VariantSpec; q: BestHandQuestion; a: BestHandAttempt; onChange: (a: BestHandAttempt) => void }) {
  const { t } = useI18n();
  const { hole, board } = pickCounts(q, a.picks);
  return (
    <div className="mx-auto w-full max-w-sm space-y-2 text-center">
      <p className="font-bold text-gold-300">{fill(t("pickFive"), { n: a.picks.length })}</p>
      {spec.use === "omaha" && <p className="tabular text-sm text-white/70">{fill(t("omahaCount"), { h: hole, b: board })}</p>}
      {spec.low && <p className="text-xs text-white/55">{t("bestHandHighOnly")}</p>}
      <button type="button" className="btn-primary min-h-12 w-full" disabled={a.picks.length !== HAND_SIZE} onClick={() => onChange(submitBestHand(spec, q, a))}>
        {t("submit")}
      </button>
    </div>
  );
}

function Result({ spec, q, a }: { spec: VariantSpec; q: BestHandQuestion; a: BestHandAttempt }) {
  const { lang, t } = useI18n();
  const e = explainBestHand(spec, q, a, lang);
  const ok = a.status === "correct";
  return (
    <div role="status" className={`panel mx-auto w-full max-w-sm animate-fade-up px-4 py-3 text-center ${ok ? "text-win" : "text-lose"}`}>
      <p className="text-lg font-extrabold">{ok ? t("correctTitle") : t("wrongTitle")}</p>
      <p className="text-white/90">{e.best}</p>
      {!ok && (
        <p className="text-sm text-white/60">
          {t("yourPick")}: {e.picked ?? t("notLegalHand")}
        </p>
      )}
    </div>
  );
}

function Play({ spec, q, a, onChange }: { spec: VariantSpec; q: BestHandQuestion; a: BestHandAttempt; onChange: (a: BestHandAttempt) => void }) {
  const done = isDone(q, a);
  return (
    <div className="space-y-4">
      <Cards spec={spec} q={q} a={a} onChange={done ? undefined : onChange} />
      {done ? <Result spec={spec} q={q} a={a} /> : <Prompt spec={spec} q={q} a={a} onChange={onChange} />}
    </div>
  );
}

function Review({ spec, q, a }: { spec: VariantSpec; q: BestHandQuestion; a: BestHandAttempt }) {
  const { lang, t } = useI18n();
  const [open, setOpen] = useState(false);
  const e = explainBestHand(spec, q, a, lang);
  return (
    <div className="space-y-4">
      <Cards spec={spec} q={q} a={a} />
      <Result spec={spec} q={q} a={a} />
      <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
        <IconInfo className="h-4 w-4" /> {t("explanation")}
      </button>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <p className="font-semibold">{e.best}</p>
        <div className="mt-2 flex gap-1">
          {e.bestCards.map((c) => (
            <PlayingCard key={c} code={c} width={40} />
          ))}
        </div>
        <p className="mt-3 text-sm text-felt-950/70">{t(spec.use === "omaha" ? "useOmaha" : "useAny")}</p>
        {spec.high === "shortDeck" && <p className="text-sm text-felt-950/70">{t(ruleKey("shortDeck", q.rules))}</p>}
      </ExplainSheet>
    </div>
  );
}

export const bestHandUI: DrillUI<BestHandQuestion, BestHandAttempt> = {
  description: "bestHandDrillDescription",
  pointRule: "pointPerQuestion",
  begin: startAttempt,
  isDone,
  points,
  possible: possiblePoints,
  Play,
  Review,
};
