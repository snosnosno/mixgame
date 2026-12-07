"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePauseWhile } from "@/lib/drillPause";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import type { NLStep } from "@/drills/noLimit/noLimit";
import { seatPositions, tableView, type BettingScene } from "@/drills/noLimit/table";
import { formatAmount } from "../NumPad";
import { BetTable, type BetTableSeat } from "../BetTable";
import { PlayingCard } from "../PlayingCard";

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

/** Raises are marked full or short; an opening bet is not a raise, so it gets no mark. */
const raiseBadge = (s: NLStep) => !!s.effect && s.effect !== "call" && !(s.kind === "bet" || s.increase === s.to);

/** Time between actions when the betting is replayed on the table. */
const REPLAY_MS = 700;

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Replays `all` actions one by one (at once with reduced motion); answering shows the rest. */
export function useReplay(all: number, done: boolean) {
  const [shown, setShown] = useState(() => (reducedMotion() ? all : 0));
  const replaying = shown < all && !done;
  usePauseWhile(replaying);
  useEffect(() => {
    if (!replaying) return;
    const id = setTimeout(() => setShown((k) => k + 1), REPLAY_MS);
    return () => clearTimeout(id);
  }, [replaying, shown]);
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
 * A betting scene on a dealer's-view table: chips in front of each seat after the first `shown` actions.
 * reveal: answered, so raises show whether they were full or short.
 * targetText: what the question's seat shows at the end ("?" by default, "POT!" in the pot-limit drill).
 * extra: more under a seat (e.g. chips behind).
 */
export function SceneTable({
  q,
  shown,
  reveal,
  center,
  targetText,
  extra,
}: {
  q: BettingScene;
  shown: number;
  reveal: boolean;
  center: ReactNode;
  targetText?: ReactNode;
  extra?: (seat: number) => ReactNode;
}) {
  const { t } = useI18n();
  const v = tableView(q, shown);
  const done = shown >= q.actions.length;
  const seats: BetTableSeat[] = v.seats.map((s, i) => {
    const last = s.actions[s.actions.length - 1];
    const isTarget = i === q.target && done;
    const badge =
      reveal && last && raiseBadge(last) ? (
        <span className={`block ${last.effect === "full" ? "text-win" : "text-orange-300"}`}>{last.effect === "full" ? t("nlFullShort") : t("nlShortShort")}</span>
      ) : null;
    return {
      position: s.position,
      bet: s.bet,
      folded: s.folded,
      allIn: s.allIn,
      mark: isTarget ? "target" : i === v.toAct && !done ? "turn" : undefined,
      status: (
        <>
          {isTarget ? (
            <>
              {last && <span className={`block ${toneOf(last)}`}>{actionText(t, last)}</span>}
              <span className="text-gold-300">{targetText ?? "?"}</span>
            </>
          ) : last ? (
            <span className={toneOf(last)}>
              {actionText(t, last)}
              {badge}
            </span>
          ) : null}
          {extra?.(i)}
        </>
      ),
    };
  });
  return <BetTable seats={seats} button={v.button} label={t("nlActions")} dealerLabel={t("dealer")} center={center} />;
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

/**
 * Middle of a betting table: the street (with its board cards when there is a board), the blinds
 * and anything else the drill adds (the pot).
 */
export function SceneCenter({ street, board, draw, children }: { street: "preflop" | "postflop"; board?: string[]; draw?: boolean; children?: ReactNode }) {
  const { t } = useI18n();
  const cards = board ?? [];
  const name: MessageKey =
    street === "preflop" ? (draw ? "roundPreDraw" : "preflop") : draw ? "roundPostDraw" : cards.length === 3 ? "roundFlop" : cards.length === 4 ? "roundTurn" : cards.length === 5 ? "roundRiver" : "postflop";
  return (
    <div className="flex flex-col items-center gap-0.5">
      <span className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-white/85">{t(name)}</span>
      <BoardCards cards={cards} />
      {children}
    </div>
  );
}

/** The board in the middle of a betting table (small cards, read out as community cards). */
export function BoardCards({ cards }: { cards?: readonly string[] }) {
  const { t } = useI18n();
  if (!cards?.length) return null;
  return (
    <span className="my-0.5 flex gap-0.5" role="group" aria-label={t("communityCards")}>
      {cards.map((c) => (
        <PlayingCard key={c} code={c} width={26} />
      ))}
    </span>
  );
}
