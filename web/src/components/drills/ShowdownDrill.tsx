"use client";

import { useAutoExplain } from "@/lib/drillPause";
import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { Dock } from "../Dock";
import { useCardWidths } from "@/lib/useCardWidth";
import type { LowRule, VariantSpec } from "@/poker/variants/spec";
import { LowWhy } from "./LowWhy";
import {
  canHaveNoWinner,
  declareNoWinner,
  EXAMPLE_POT,
  EXAMPLE_UNIT,
  explainShowdown,
  halfMark,
  isDone,
  pickSeat,
  confirmPicks,
  points,
  possiblePoints,
  showdownPayout,
  startAttempt,
  type HalfMark,
  type ShowdownAttempt,
  type ShowdownQuestion,
} from "@/drills/showdown/showdown";
import { Badge, Board, PlayerTile, ROW_NAME_WIDTH, type TileState } from "../Table";
import { seatLabel } from "../PotBreakdown";
import { PlayingCard, rowUnits } from "../PlayingCard";
import { ExplainSheet } from "../ExplainSheet";
import { IconInfo } from "../Icons";
import { Task } from "./Task";
import type { DrillUI } from "./types";
import { useRuleText } from "../useRuleText";
import { RANK_LABELS } from "@/poker/core/cards";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import { getVariant } from "@/poker/variants/registry";
import type { HighNotes } from "@/poker/showdownNotes";
import { oddChipSideFor, type Fraction } from "@/poker/betting/payout";
import { formatAmount } from "../NumPad";
import { halfName, halfTag, type HalfLike } from "./halves";
import { fill } from "@/i18n/fill";

const halfBadge = (s: HalfLike, sides: readonly HalfLike[]) => <Badge tone={s.half === "high" ? "gold" : "sky"}>{halfTag(s, sides)}</Badge>;

function useNames() {
  const { t } = useI18n();
  return (seats: number[]) => seats.map((s) => seatLabel(t, s)).join(", ");
}

function tileState(q: ShowdownQuestion, a: ShowdownAttempt, seat: number, reveal: boolean): TileState {
  const sides = q.result.sides;
  // The half being answered shows the current picks.
  if (!reveal && a.stage < sides.length && a.answers[a.stage].picks.includes(seat)) return sides[a.stage].half === "high" ? "picked" : "low";
  let state: TileState = "idle";
  sides.forEach((side, i) => {
    const ans = a.answers[i];
    if (ans.status === "open") return;
    if (ans.picks.includes(seat)) state = side.winners.includes(seat) ? (state === "wrong" ? "wrong" : "correct") : "wrong";
    else if (reveal && side.winners.includes(seat) && state === "idle") state = "answer";
  });
  return state;
}

/** Two-card hands fit three across, so a nine-handed hold'em table stays on one phone screen. */
export const tableColumns = (holeCards: number, players: number) => (holeCards <= 2 && players >= 5 ? 3 : 2);

/** Stud hands: cards 3–6 are face up, 1–2 and 7 face down. */
const STUD_BREAKS = [2, 6] as const;
const STUD_OVERLAP = 0.2;

/** One pot of several: the seats that can win it, and the seats whose cards are gone. */
export interface PotSeats {
  eligible: readonly number[];
  folded: readonly number[];
}

export function ShowdownTable({ spec, q, a, reveal, onPick, only }: { spec: VariantSpec; q: ShowdownQuestion; a: ShowdownAttempt; reveal: boolean; onPick?: (seat: number) => void; only?: PotSeats }) {
  const { lang, t } = useI18n();
  // Stud: down 2 · up 4 · down 1, set apart, one hand per line so the seven cards stay large.
  const stud = spec.family === "stud";
  const columns = stud ? 1 : tableColumns(spec.holeCards, q.hands.length);
  const breaks = stud ? STUD_BREAKS : undefined;
  const overlap = stud ? STUD_OVERLAP : 0.3;
  const widths = useCardWidths(spec.holeCards, columns, stud ? rowUnits(spec.holeCards, overlap, STUD_BREAKS.length) : undefined, stud ? ROW_NAME_WIDTH : 0);
  // Deal-in only when the question first appears (not again after a pick is taken back).
  const [dealIn] = useState(!reveal);
  const explain = reveal ? explainShowdown(q, lang) : null;
  return (
    // Wide play screens: the two boards side by side and one more hand across, so the table needs no scrolling.
    <div className="@container">
      <div className="@min-[60rem]:flex @min-[60rem]:justify-center @min-[60rem]:gap-6">
        {q.board.length > 0 && <Board cards={q.board} width={widths.board} deal={dealIn && !reveal} title={q.board2 && t("boardNo").replace("{n}", "1")} />}
        {q.board2 && <Board cards={q.board2} width={widths.board} deal={dealIn && !reveal} title={t("boardNo").replace("{n}", "2")} />}
      </div>
      {stud && <p className="eyebrow mb-2 text-center">{t("studHandOrder")}</p>}
      {q.draws && <p className="eyebrow mb-2 text-center">{t("drawRounds").replace("{n}", String(q.draws[0]?.length ?? 0))}</p>}
      <div className={`grid ${stud ? "grid-cols-1 gap-2 @min-[60rem]:grid-cols-2" : columns === 3 ? "grid-cols-3 gap-3" : "grid-cols-2 gap-3 @min-[60rem]:grid-cols-3"}`}>
        {q.hands.map((hand, seat) => {
          const out = !!only && !only.eligible.includes(seat);
          const folded = !!only?.folded.includes(seat);
          return (
          <PlayerTile
            out={out}
            hand={folded ? <span className="flex flex-1 items-center text-sm font-bold text-white/70">{t("spRoleFold")}</span> : undefined}
            key={hand.join()}
            index={seat}
            row={stud}
            cards={hand}
            width={widths.hand}
            overlap={overlap}
            breaks={breaks}
            state={tileState(q, a, seat, reveal)}
            badge={explain && explain.map((s, k) => s.winners.includes(seat) && <span key={k}>{halfBadge(s, explain)}</span>)}
            caption={
              out ? !folded && t("ahNotEligible") : (q.draws || explain) && (
                <>
                  {q.draws && <DrawChips draws={q.draws[seat]} />}
                  {explain?.map((s, half) => (
                    <span key={half} className="block">
                      {explain.length > 1 && <b className={`mr-1 ${s.half === "high" ? "text-gold-300" : "text-low"}`}>{halfTag(s, explain)}</b>}
                      {/* The long BADUGI tag: wrap before the hand, not inside "5-4-2-A". */}
                      <span className={s.half === "badugi" ? "inline-block" : undefined}>{s.perPlayer[seat] ?? "-"}</span>
                      {explain.length > 1 && <Mark mark={halfMark(q, a, seat, half)} />}
                    </span>
                  ))}
                </>
              )
            }
            onClick={onPick && !out ? () => onPick(seat) : undefined}
          />
          );
        })}
      </div>
    </div>
  );
}

/** Draw table (S6): how many cards a player drew on each draw, "pat" when they kept all. */
function DrawChips({ draws }: { draws: number[] }) {
  const { t } = useI18n();
  return (
    <span className="mb-1 flex justify-center gap-1">
      {draws.map((n, k) => {
        const label = (n === 0 ? t("drawStepPat") : t("drawStep").replace("{n}", String(n))).replace("{k}", String(k + 1));
        return (
          <span
            key={k}
            title={label}
            className={`min-w-6 rounded-md px-1.5 py-px text-center text-[11px] font-extrabold tabular ${n === 0 ? "bg-gold-400/20 text-gold-200" : "bg-white/10 text-white/85"}`}
          >
            <span aria-hidden>{n === 0 ? t("drawPat") : n}</span>
            <span className="sr-only">{label}</span>
          </span>
        );
      })}
    </span>
  );
}

/** In hi-lo games the tile colour sums up both halves, so each half line gets its own mark. */
function Mark({ mark }: { mark: HalfMark }) {
  const { t } = useI18n();
  if (!mark) return null;
  const [sign, tone, label]: [string, string, MessageKey] =
    mark === "hit" ? ["✓", "text-win", "markHit"] : mark === "wrong" ? ["✗", "text-lose", "markWrong"] : ["●", "text-gold-300", "markMissed"];
  return (
    <b className={`ml-1 ${tone}`} title={t(label)}>
      <span aria-hidden>{sign}</span>
      <span className="sr-only">{t(label)}</span>
    </b>
  );
}

export function ShowdownMarks({ q, a }: { q: ShowdownQuestion; a: ShowdownAttempt }) {
  const { lang, t } = useI18n();
  const names = useNames();
  return (
    <div data-verdict className="panel animate-fade-up space-y-1 px-4 py-3 text-center text-sm">
      {explainShowdown(q, lang).map((s, i, all) => {
        const ok = a.answers[i].status === "correct";
        return (
          <p key={i} className={ok ? "text-win" : "text-lose"}>
            <b className="mr-1">
              {all.length > 1 || s.half === "low" ? `${halfTag(s, all)} ` : ""}
              {ok ? "✓" : "✗"}
            </b>
            {s.best ? `${names(s.winners)}${s.winners.length > 1 ? ` (${t("split")})` : ""} · ${s.best}` : t("noLow")}
          </p>
        );
      })}
    </div>
  );
}

/** The half being answered (the last one once everything is). */
const sideAt = (q: ShowdownQuestion, a: ShowdownAttempt) => q.result.sides[Math.min(a.stage, q.result.sides.length - 1)];

function Ask({ q, a }: { q: ShowdownQuestion; a: ShowdownAttempt }) {
  const { t } = useI18n();
  const sides = q.result.sides;
  const side = sideAt(q, a);
  const noWinner = canHaveNoWinner(side.rule);
  // Double board: "보드 1 승자는?" (one side a board) or "보드 1 하이 승자는?" (HI/LO).
  const ownBoard = side.board ? sides.filter((s) => s.board === side.board).length : 0;
  const key: MessageKey = sides.length === 1 || ownBoard === 1 ? (ownBoard ? "selectHalfAll" : "selectWinner") : side.half === "high" ? "selectHighAll" : noWinner ? "selectLowAll" : "selectHalfAll";
  // The question large, its "(all on a split)" smaller: the two fit one line on a phone.
  const [question, hint] = t(key).replace("{half}", halfName(t, side, sides)).split(" (");
  const board = ownBoard > 1 ? `${t("boardNo").replace("{n}", String(side.board))} ` : "";
  return (
    <Task
      ask={
        <>
          {sides.length > 1 && halfBadge(side, sides)} <span className={side.half === "high" ? undefined : "text-low"}>{board}{question} {hint && <span className="text-[0.68em] font-bold">({hint}</span>}</span>
        </>
      }
      how={a.stage >= sides.length ? undefined : t(noWinner ? "howShowdownLow" : "howShowdown")}
    />
  );
}

function Prompt({ q, a, onNoWinner, onConfirm }: { q: ShowdownQuestion; a: ShowdownAttempt; onNoWinner: () => void; onConfirm: () => void }) {
  const { t } = useI18n();
  const sides = q.result.sides;
  const side = sideAt(q, a);
  const ans = a.answers[a.stage];
  const prev = a.stage > 0 ? a.answers[a.stage - 1] : null;
  return (
    <Dock className="space-y-2 text-center text-sm">
      {prev && <p className={`font-semibold ${prev.status === "correct" ? "text-win" : "text-lose"}`}>{halfTag(sides[a.stage - 1], sides)} {prev.status === "correct" ? "✓" : "✗"}</p>}
      <div className="flex items-center justify-center gap-2">
        {canHaveNoWinner(side.rule) && (
          <button type="button" className="btn-ghost min-h-12 border-low/40 text-low" onClick={onNoWinner}>
            {t("noLow")}
          </button>
        )}
        <button type="button" className="btn-primary min-h-12 min-w-40 flex-1 disabled:opacity-40 sm:max-w-64" disabled={ans.picks.length === 0} onClick={onConfirm}>
          {t("confirm")}
          {ans.picks.length > 1 && <span className="tabular rounded-md bg-felt-950/20 px-1.5 text-sm">{t("split")} {ans.picks.length}</span>}
        </button>
      </div>
    </Dock>
  );
}

/**
 * Explanation of one finished question: per half, the winners, their hand, the cards and the rule.
 * `payout` false: without the example of cutting a pot (the all-in hand has real ones).
 */
export function ShowdownExplain({ q, payout = true }: { q: ShowdownQuestion; payout?: boolean }) {
  const { lang, t } = useI18n();
  const names = useNames();
  const ruleText = useRuleText();
  const sides = explainShowdown(q, lang);
  const rules = q.rules ?? APT_HOUSE_RULES;
  return (
    <div className="space-y-4">
      {sides.map((s, k) => (
        <section key={k} className="rounded-2xl bg-felt-950/[0.05] p-3">
          <h3 className="mb-1 flex items-center gap-2 font-bold text-felt-800">
            {halfName(t, s, sides)} · {s.best ? names(s.winners) : t("noLow")}
            {s.winners.length > 1 && <span className="rounded-md bg-felt-800 px-1.5 text-xs text-ivory">{t("split")}</span>}
          </h3>
          {s.best && <p className="font-semibold">{s.best}</p>}
          {s.bestCards.length > 0 && (
            <div className="mt-2 flex gap-1">
              {s.bestCards.map((c) => (
                <PlayingCard key={c} code={c} width={40} />
              ))}
            </div>
          )}
          {s.notes && <HoldemNotes notes={s.notes} board={q.board.length} />}
          {(s.decider || s.lowNotes.length > 0) && (
            <LowWhy
              rule={s.rule as LowRule}
              why={s.decider?.why ?? { kind: "tie" }}
              winner={s.winners[0]}
              loser={s.decider?.loser ?? s.winners[0]}
              notes={s.lowNotes}
              name={(seat) => names([seat])}
            />
          )}
          <p className="mt-2 text-sm text-felt-950/70">{ruleText(s.rule, rules)}</p>
          {!s.best && <p className="text-sm text-felt-950/70">{t("noLowScoops")}</p>}
        </section>
      ))}
      {payout && <Payout q={q} />}
    </div>
  );
}

const fractionText = (f: Fraction, whole: string) => (f.num === f.den ? whole : `${f.num}/${f.den}`);

/** Who gets what: each winner's part of the pot, an example in chips, and where odd chips go. */
function Payout({ q }: { q: ShowdownQuestion }) {
  const { t } = useI18n();
  const stud = getVariant(q.variant).family === "stud";
  const names = useNames();
  const p = showdownPayout(q);
  const winners = p.amounts.map((_, seat) => seat).filter((seat) => p.amounts[seat] > 0);
  const fillKey = (key: MessageKey, vars: Record<string, string | number>) => fill(t(key), vars);
  const odd = p.sides.flatMap((s, k) => s.oddChips.map((seat) => ({ seat, k })));
  // A board (or the one-board pot) cut into two halves; double board also cuts the pot between boards.
  const twoHalves = p.sides.some((s, k) => p.sides.some((x, j) => j !== k && x.board === s.board));
  const twoBoards = p.sides.some((s) => s.board);
  // Split draw games name the half that takes the odd chip; hi-lo games give it to the high.
  const oddHalf = p.sides.find((s) => s.rule === oddChipSideFor(p.sides));
  return (
    <section className="rounded-2xl bg-felt-950/[0.05] p-3" aria-label={t("payoutTitle")}>
      <h3 className="mb-1.5 flex items-center gap-2 font-bold text-felt-800">
        {t("payoutTitle")}
        {p.quartered && twoHalves && <span className="rounded-md bg-felt-800 px-1.5 text-xs text-ivory">{t("quartered")}</span>}
      </h3>
      <ul className="tabular space-y-1 text-[15px]">
        {winners.map((seat) => (
          <li key={seat} className="flex justify-between gap-3">
            <span>{names([seat])}</span>
            <span className="font-semibold">
              {fractionText(p.shares[seat], t("payoutWhole"))} <span className="text-felt-950/55">· {formatAmount(p.amounts[seat])}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm text-felt-950/70">{fillKey("payoutExample", { pot: formatAmount(EXAMPLE_POT), unit: EXAMPLE_UNIT })}</p>
      {winners.length > 1 && (
        <ul className="mt-1 space-y-0.5 text-sm text-felt-950/70">
          {twoBoards && <li>{t("payoutOddBoard")}</li>}
          {twoHalves && <li>{oddHalf ? fillKey("payoutOddSplit", { half: halfName(t, oddHalf, p.sides) }) : t("payoutOddHigh")}</li>}
          {odd
            .filter((o) => p.sides[o.k].winners.length > 1)
            .map((o) => (
              <li key={`${o.k}-${o.seat}`}>{fillKey(stud ? "payoutOddStud" : "payoutOddSeat", { half: halfName(t, p.sides[o.k], p.sides), player: names([o.seat]) })}</li>
            ))}
          {!stud && <li>{fillKey("payoutButton", { player: names([q.hands.length - 1]) })}</li>}
        </ul>
      )}
    </section>
  );
}

/** Board plays, kicker and split, worded for the dealer (hold'em-style games only). */
function HoldemNotes({ notes, board }: { notes: HighNotes; board: number }) {
  const { t } = useI18n();
  const name = (seat: number) => seatLabel(t, seat);
  const fillKey = (key: MessageKey, vars: Record<string, string | number>) => fill(t(key), vars);
  const lines: string[] = [];
  if (notes.boardPlays) lines.push(t("noteBoardPlays"));
  else {
    if (notes.kicker) lines.push(fillKey("noteKicker", { winner: name(notes.kicker.winner), loser: name(notes.kicker.loser), w: RANK_LABELS[notes.kicker.winnerRank], l: RANK_LABELS[notes.kicker.loserRank] }));
    if (notes.split) lines.push(t("noteSplit"));
    for (const [seat, n] of Object.entries(notes.holeCardsUsed)) lines.push(fillKey("noteHoleUsed", { player: name(Number(seat)), n, m: Math.min(board, 5 - n) }));
  }
  return (
    <ul className="mt-2 space-y-1 text-sm">
      {lines.map((l) => (
        <li key={l} className="flex gap-2">
          <span aria-hidden className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-gold-500" />
          {l}
        </li>
      ))}
    </ul>
  );
}

export function ShowdownPlay({ spec, q, a, onChange, only }: { spec: VariantSpec; q: ShowdownQuestion; a: ShowdownAttempt; onChange: (a: ShowdownAttempt) => void; only?: PotSeats }) {
  const done = isDone(q, a);
  return (
    <>
      <Ask q={q} a={a} />
      <ShowdownTable spec={spec} q={q} a={a} only={only} reveal={done} onPick={done ? undefined : (seat) => onChange(pickSeat(q, a, seat))} />
      {done ? (
        <div className="mt-3">
          <ShowdownMarks q={q} a={a} />
        </div>
      ) : (
        <Prompt q={q} a={a} onNoWinner={() => onChange(declareNoWinner(q, a))} onConfirm={() => onChange(confirmPicks(q, a))} />
      )}
    </>
  );
}

function Review({ spec, q, a }: { spec: VariantSpec; q: ShowdownQuestion; a: ShowdownAttempt }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  return (
    <>
      <ShowdownTable spec={spec} q={q} a={a} reveal />
      <div className="mt-3 space-y-2">
        <ShowdownMarks q={q} a={a} />
        <button type="button" className="btn-gold mx-auto flex min-h-11" onClick={() => setOpen(true)}>
          <IconInfo className="h-4 w-4" /> {t("explanation")}
        </button>
      </div>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <ShowdownExplain q={q} />
      </ExplainSheet>
    </>
  );
}

export const showdownUI: DrillUI<ShowdownQuestion, ShowdownAttempt> = {
  pointRule: "showdownPointRule",
  begin: startAttempt,
  isDone,
  points: (_q, a) => points(a),
  possible: possiblePoints,
  Play: ShowdownPlay,
  Review,
};
