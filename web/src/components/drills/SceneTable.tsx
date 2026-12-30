"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { usePauseWhile } from "@/lib/drillPause";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import type { NLStep } from "@/drills/noLimit/noLimit";
import { seatPositions, tableView, type BettingScene } from "@/drills/noLimit/table";
import { formatAmount } from "../NumPad";
import type { VariantSpec } from "@/poker/variants/spec";
import { betCards } from "@/dealing/quiz/drillCards";
import type { QuizCards } from "@/dealing/quiz/spread";
import { QuizTable, type QuizSeat } from "../quiz/QuizTable";

type T = (key: MessageKey) => string;

export const fillAmounts = (s: string, vars: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (_, k) => String(typeof vars[k] === "number" ? formatAmount(vars[k] as number) : vars[k]));

/** Seats are named by position (SB, BB, UTG … BTN), as a dealer calls them. */
export const seatName = (q: Pick<BettingScene, "players">, seat: number) => seatPositions(q.players)[seat];

export function actionText(t: T, s: NLStep) {
  switch (s.kind) {
    case "fold":
      return t("nlFold");
    case "check":
      return t("nlCheck");
    case "call":
      return t("nlCall");
    case "bet":
      return fillAmounts(t("nlBet"), { to: s.to! });
    case "raise":
      return fillAmounts(t("nlRaise"), { to: s.to! });
    case "allIn":
      return fillAmounts(t("nlAllIn"), { to: s.to! });
  }
}

const ACTION: Record<NLStep["kind"], MessageKey> = { complete: "actComplete", bringIn: "actBringIn", fold: "nlFold", check: "nlCheck", call: "nlCall", bet: "actBet", raise: "actRaise", allIn: "actAllIn" };
/** Without the amount, which is written at the chips. */
export const actionName = (t: T, s: Pick<NLStep, "kind">) => t(ACTION[s.kind]);

/** Raises are marked full or short; an opening bet is not a raise, so it gets no mark. */
const raiseBadge = (s: NLStep) => !!s.effect && s.effect !== "call" && !(s.kind === "bet" || s.increase === s.to);

/** Time between actions when the betting is replayed on the table. */
export const REPLAY_MS = 700;

/**
 * Replays `all` actions one by one, `ms` apart; answering or "skip" shows the rest. The order of the
 * actions is the question itself, so this runs with reduced motion too (only the chip animations stop):
 * phones with "remove animations" on used to get the question straight away. `ready`: the table is there to show it.
 */
export function useReplay(all: number, done: boolean, ms = REPLAY_MS, from = 0, ready = true) {
  const [shown, setShown] = useState(from);
  const replaying = shown < all && !done;
  usePauseWhile(replaying);
  useEffect(() => {
    if (!replaying || !ready) return;
    const id = setTimeout(() => setShown((k) => k + 1), ms);
    return () => clearTimeout(id);
  }, [replaying, shown, ms, ready]);
  return { shown: done ? all : shown, replaying, skip: () => setShown(all) };
}

export function SkipReplay({ replaying, onSkip }: { replaying: boolean; onSkip: () => void }) {
  const { t } = useI18n();
  return (
    <div className="mb-1 flex h-7 items-center justify-center">
      {replaying && (
        <button type="button" className="-my-2 min-h-11 px-2 text-sm font-bold text-white/70 underline underline-offset-4 hover:text-white" onClick={onSkip}>
          {t("nlSkipReplay")}
        </button>
      )}
    </div>
  );
}

const toneOf = (s: NLStep) =>
  s.kind === "fold" ? "text-white/50" : s.kind === "allIn" ? "text-orange-300" : s.kind === "call" || s.kind === "check" ? "text-win" : "text-lose";

/**
 * A betting scene on the 3D table: what each seat did last, its chips, and what earlier rounds put in the pot, after the first `shown` actions.
 * reveal: answered, so raises show whether they were full or short.
 * targetText: what the question's seat shows at the end ("?" by default, "POT!" in the pot-limit drill).
 * extra: more under a seat (e.g. chips behind).
 */
export function SceneTable({ q, spec, shown, reveal, targetText = "?", extra, onReady }: { q: BettingScene & { board?: string[]; deadPot?: number }; spec: VariantSpec; shown: number; reveal: boolean; targetText?: string; extra?: (seat: number) => ReactNode; onReady?: () => void }) {
  const { t } = useI18n();
  const cards = useMemo(() => betCards(q, spec, shown), [q, spec, shown]);
  const v = tableView(q, shown);
  const over = shown >= q.actions.length;
  const seats: QuizSeat[] = v.seats.map((s, i) => {
    const last = s.actions.at(-1);
    const asked = over && i === q.target;
    return {
      name: s.position,
      state: asked ? "picked" : "idle",
      target: asked,
      badge: asked && <Asked>{targetText}</Asked>,
      caption:
        asked && extra ? (
          extra(i)
        ) : last ? (
          <>
            {(last.kind !== "raise" || !reveal) && <span className={toneOf(last)}>{actionName(t, last)} </span>}
            {reveal && raiseBadge(last) && <span className={last.effect === "full" ? "text-win" : "text-orange-300"}>{t(last.effect === "full" ? "nlFullShort" : "nlShortShort")}</span>}
          </>
        ) : (
          s.folded && <span className="text-white/70">{t("nlFold")}</span>
        ),
    };
  });
  const note = (
    <>
      <span className="block">{t(sceneRound(q.street, q.board?.length ?? 0, spec.family === "draw"))}</span>
      <span className="tabular block text-gold-200">
        {formatAmount(q.blinds.small)}/{formatAmount(q.blinds.big)}
      </span>
    </>
  );
  return <TableOf cards={cards} seats={seats} note={note} pot={q.deadPot} onReady={onReady} />;
}

/** What is asked of a seat, beside its name. */
export const Asked = ({ children }: { children: ReactNode }) => <span className="rounded-md bg-black/80 px-1.5 text-sm font-black leading-[1.25] text-gold-300">{children}</span>;

/** The table of a betting question, with its board, its burn cards and its pot named. */
export function TableOf({ cards, seats, note, pot, onReady }: { cards: QuizCards; seats: readonly QuizSeat[]; note: ReactNode; pot?: number; onReady?: () => void }) {
  const { t } = useI18n();
  const burns = cards.round!.burns;
  return (
    <section aria-label={t("nlActions")} className="flex flex-1 flex-col">
      <QuizTable
        cards={cards}
        seats={seats}
        lifted={NONE}
        lit={null}
        titles={[t("communityCards")]}
        note={note}
        piles={{
          // Draw games have no board: the burn cards tell the round.
          burns: cards.boards.length === 0 && burns > 0 && <span role="img" aria-label={t("burnCount").replace("{n}", String(burns))}>{t("burnCount").replace("{n}", String(burns))}</span>,
          pot: !!pot && <span className="tabular">{t("plPot")} {formatAmount(pot)}</span>,
        }}
        asking={false}
        onReady={onReady}
        className="flex-1"
      />
    </section>
  );
}
const NONE: readonly number[] = [];

/** The betting so far in one compact line ("UTG 레이즈 3,000 › HJ 폴드 …"), the newest action last. */
export function ActionTicker({ q, shown = q.actions.length, className = "" }: { q: BettingScene; shown?: number; className?: string }) {
  const { t } = useI18n();
  const steps = q.actions.slice(0, shown);
  if (!steps.length) return null;
  return (
    <ol aria-label={t("nlActionOrder")} className={`flex flex-wrap justify-center gap-x-1 gap-y-0.5 text-[12px] leading-snug ${className}`}>
      {steps.map((s, i) => (
        <li key={i} className={`flex items-center gap-1 whitespace-nowrap ${i === steps.length - 1 ? "animate-pop" : ""}`}>
          {i > 0 && (
            <span className="text-white/30" aria-hidden>
              ›
            </span>
          )}
          <span className="font-bold text-white/75">{seatName(q, s.seat)}</span>
          <span className={`font-semibold ${toneOf(s)}`}>{actionText(t, s)}</span>
        </li>
      ))}
    </ol>
  );
}

/** The betting in order, one line per action; raises show whether they were full or short. */
export function ActionLog({ q }: { q: BettingScene }) {
  const { t } = useI18n();
  const name = seatName;
  return (
    <section className="rounded-2xl bg-felt-950/[0.05] p-3" aria-label={t("nlActionOrder")}>
      <h3 className="mb-1.5 font-bold text-felt-800">{t("nlActionOrder")}</h3>
      <ol className="space-y-1">
        {q.actions.map((s, i) => {
          return (
            <li key={i} className="flex items-baseline justify-between gap-3 text-[15px]">
              <span className="text-felt-950/70">
                <span className="tabular mr-1.5 text-xs text-felt-950/45">{i + 1}</span>
                {name(q, s.seat)}
              </span>
              <span className="tabular text-right font-semibold">
                {actionText(t, s)}
                {raiseBadge(s) && (
                  <span className={`ml-2 rounded-md px-1.5 py-px text-[11px] font-bold ${s.effect === "full" ? "bg-felt-700/15 text-felt-700" : "bg-lose/15 text-lose"}`}>
                    {s.effect === "full" ? t("nlFullRaise") : t("nlShortRaise")} +{formatAmount(s.increase)}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** The name of the betting round. */
export const sceneRound = (street: "preflop" | "postflop", cards: number, draw: boolean): MessageKey =>
  street === "preflop" ? (draw ? "roundPreDraw" : "preflop") : draw ? "roundPostDraw" : cards === 3 ? "roundFlop" : cards === 4 ? "roundTurn" : cards === 5 ? "roundRiver" : "postflop";

/** "1st", "2nd", "3rd": draw rounds are called this way at the table, in both languages. */
export const drawOrdinal = (n: number) => (n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`);

/** The betting round after draw n ("1st 드로우"). */
export const drawRoundName = (t: (key: MessageKey) => string, n: number) => t("roundAfterDraw").replace("{n}", drawOrdinal(n));
