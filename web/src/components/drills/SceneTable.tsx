"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePauseWhile } from "@/lib/drillPause";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import type { NLStep } from "@/drills/noLimit/noLimit";
import { seatPositions, tableView, type BettingScene } from "@/drills/noLimit/table";
import { formatAmount } from "../NumPad";
import { BetTable, type BetTableSeat } from "../BetTable";
import { CardBack, PlayingCard } from "../PlayingCard";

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
 * A betting scene on a dealer's-view table: chips in front of each seat after the first `shown` actions.
 * reveal: answered, so raises show whether they were full or short.
 * targetText: what the question's seat shows at the end ("?" by default, "POT!" in the pot-limit drill).
 * extra: more under a seat (e.g. chips behind).
 * history: each seat lists all its actions in order (the blind first), not just the last one.
 */
export function SceneTable({
  q,
  shown,
  reveal,
  center,
  targetText,
  extra,
  history,
}: {
  q: BettingScene;
  shown: number;
  reveal: boolean;
  center: ReactNode;
  targetText?: ReactNode;
  extra?: (seat: number) => ReactNode;
  history?: boolean;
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
      status: history ? (
        <>
          {q.out?.includes(i) && <span className="block text-white/50">{t("nlFold")}</span>}
          {q.street === "preflop" && i < 2 && (
            <span className="block text-white/80">{fillAmounts(t("flPost"), { to: i === 0 ? q.blinds.small : q.blinds.big })}</span>
          )}
          {s.actions.map((a) => (
            <span key={a.order} className={`block ${toneOf(a)} ${a.order === shown ? "animate-pop" : ""}`}>
              {actionText(t, a)}
              {reveal && raiseBadge(a) && <span className={`ml-1 ${a.effect === "full" ? "text-win" : "text-orange-300"}`}>{a.effect === "full" ? t("nlFullShort") : t("nlShortShort")}</span>}
            </span>
          ))}
          {isTarget && <span className="block animate-pop text-[16px] font-black leading-tight text-gold-300 drop-shadow sm:text-lg">{targetText ?? "?"}</span>}
          {extra?.(i)}
        </>
      ) : (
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
    <div className="table-middle">
      <span className="text-[11px] font-extrabold tracking-[0.12em] text-white/85">{t(name)}</span>
      <BoardCards cards={cards} />
      {draw && <BurnCards count={street === "preflop" ? 0 : 1} />}
      {children}
    </div>
  );
}

/** The board in the middle of a betting table (small cards, read out as community cards), fanned on a narrow table. */
export function BoardCards({ cards }: { cards?: readonly string[] }) {
  const { t } = useI18n();
  if (!cards?.length) return null;
  return (
    <span
      className="my-0.5 flex justify-center gap-0.5 [@container(max-height:220px)]:order-last [@container(max-height:220px)]:basis-full [@container(max-width:420px)]:gap-0 [@container(max-width:420px)]:[&>*+*]:-ml-2"
      role="group"
      aria-label={t("communityCards")}
    >
      {cards.map((c) => (
        <PlayingCard key={c} code={c} width={26} />
      ))}
    </span>
  );
}

/** "1st", "2nd", "3rd": draw rounds are called this way at the table, in both languages. */
export const drawOrdinal = (n: number) => (n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`);

/** The betting round after draw n ("1st 드로우"). */
export const drawRoundName = (t: (key: MessageKey) => string, n: number) => t("roundAfterDraw").replace("{n}", drawOrdinal(n));

/**
 * Draw games have no board, so the burn pile tells the round: the dealer burns one card before each
 * draw, so after the 2nd draw there are two burns on the table.
 */
export function BurnCards({ count }: { count: number }) {
  const { t } = useI18n();
  if (count <= 0) return null;
  return (
    <span className="my-0.5 flex items-center gap-1.5" role="img" aria-label={t("burnCount").replace("{n}", String(count))}>
      <span className="flex" aria-hidden>
        {Array.from({ length: count }, (_, k) => (
          <CardBack key={k} width={20} style={{ marginLeft: k === 0 ? 0 : -12, transform: `rotate(${(k - (count - 1) / 2) * 8}deg)` }} />
        ))}
      </span>
      <span className="text-[10px] font-bold text-white/70" aria-hidden>
        {t("burnCount").replace("{n}", String(count))}
      </span>
    </span>
  );
}
