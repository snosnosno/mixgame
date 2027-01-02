"use client";

import { showdownType } from "@/drills/questionTypes";
import { useAutoExplain } from "@/lib/drillPause";
import { useMemo, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { Dock, DockRoom } from "../Dock";
import { showdownCards } from "@/dealing/quiz/showdownCards";
import type { LowRule } from "@/poker/variants/spec";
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
import { missedWinners, wrongPicks, type WrongPick } from "@/drills/showdown/wrongPick";
import { Badge, Feedback, type TileState } from "../Table";
import { QuizTable } from "../quiz/QuizTable";
import { InPlace } from "../quiz/InPlace";
import { seatLabel } from "../PotBreakdown";
import { PlayingCard } from "../PlayingCard";
import { ExplainSheet } from "../ExplainSheet";
import { IconInfo } from "../Icons";
import { Task } from "./Task";
import { useNumberKeys } from "./useNumberKeys";
import type { DrillUI } from "./types";
import { useRuleText } from "../useRuleText";
import { RANK_LABELS } from "@/poker/core/cards";
import { APT_HOUSE_RULES } from "@/poker/rules/houseRules";
import type { EvalRule } from "@/poker/showdown";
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

/** Above this many halves a hand names only those it won, and marks those it was wrongly picked for, so its cards stay in sight. */
const FEW_SIDES = 2;

/** The 3D table: seats are picked on it, and once answered it shows who won with which cards. */
function Table({ q, a, reveal, onPick, className }: { q: ShowdownQuestion; a: ShowdownAttempt; reveal: boolean; onPick?: (seat: number) => void; className: string }) {
  const { lang, t } = useI18n();
  const cards = useMemo(() => showdownCards(q), [q]);
  // Answered: the winners' cards are lit, or those of the hand that is tapped.
  const [asked, setAsked] = useState<number | null>(null);
  const explain = reveal ? explainShowdown(q, lang) : null;
  const lit = explain && [...new Set(explain.flatMap((s) => (asked === null ? s.winners : [asked]).flatMap((seat) => s.perPlayerCards[seat] ?? [])))];
  const picks = !reveal && a.stage < a.answers.length ? a.answers[a.stage].picks : asked === null ? [] : [asked];
  const several = q.result.sides.length > 1;
  const brief = (mark: HalfMark) => mark === "wrong" && q.result.sides.length > FEW_SIDES;
  // "Two pair"; its five cards too, once the hand is tapped.
  const named = (hand: string | null, seat: number) => (hand === null ? "-" : seat === asked ? hand : hand.split(" · ")[0]);
  const seats = q.hands.map((_, seat) => {
    const lines = explain?.map((s, half) => ({ s, mark: halfMark(q, a, seat, half) })).filter(({ mark }) => mark || seat === asked || explain.length <= FEW_SIDES);
    return {
      state: tileState(q, a, seat, reveal),
      badge: q.draws && <DrawChips draws={q.draws[seat]} />,
      caption: lines?.length ? lines.map(({ s, mark }) => (
        <span key={`${s.board}${s.half}`} className={brief(mark) ? "mr-1.5 inline-block" : "block"}>
          {several && <b className={`mr-1 ${s.half === "high" ? "text-gold-300" : "text-low"}`}>{halfTag(s, explain!)}</b>}
          {/* The long BADUGI tag: wrap before the hand, not inside "5-4-2-A". */}
          {!brief(mark) && <span className={s.half === "badugi" ? "inline-block" : undefined}>{named(s.perPlayer[seat], seat)}</span>}
          {several && <Mark mark={mark} />}
        </span>
      )) : undefined,
    };
  });
  return (
    <QuizTable
      cards={cards}
      seats={seats}
      lifted={picks}
      lit={lit && lit.length > 0 ? lit : null}
      titles={q.board2 ? [1, 2].map((n) => t("boardNo").replace("{n}", String(n))) : [t("communityCards")]}
      note={cards.stud ? t("studHandOrder") : q.draws ? t("drawRounds").replace("{n}", String(q.draws[0]?.length ?? 0)) : undefined}
      asking={!!onPick}
      onSeat={onPick ?? ((seat) => setAsked(asked === seat ? null : seat))}
      className={className}
    />
  );
}

/** Draw table (S6): how many cards a player drew on each draw, "pat" when they kept all. */
function DrawChips({ draws }: { draws: number[] }) {
  const { t } = useI18n();
  return (
    <span className="flex justify-center gap-1">
      {draws.map((n, k) => {
        const label = (n === 0 ? t("drawStepPat") : t("drawStep").replace("{n}", String(n))).replace("{k}", String(k + 1));
        return (
          <span
            key={k}
            title={label}
            className={`min-w-6 rounded-md px-1.5 py-px text-center text-[11px] font-extrabold tabular ${n === 0 ? "bg-[#5b4413] text-gold-200" : "bg-black/70 text-white/90"}`}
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

function Result({ q, a }: { q: ShowdownQuestion; a: ShowdownAttempt }) {
  const { lang, t } = useI18n();
  const names = useNames();
  const all = explainShowdown(q, lang);
  const many = all.length > FEW_SIDES;
  const split = (s: (typeof all)[number]) => (s.winners.length > 1 ? ` (${t("split")})` : "");
  if (all.length === 1) {
    const ok = a.answers[0].status === "correct";
    return (
      <Feedback tone={ok ? "win" : "lose"} title={t(ok ? "correctTitle" : "wrongTitle")}>
        {t("answer")}: {all[0].best ? <><b>{names(all[0].winners)}</b>{split(all[0])} · {all[0].best}</> : <b>{t("noLow")}</b>}
      </Feedback>
    );
  }
  // What is written is the right answer: only the mark before it says how the player did.
  return (
    <div data-verdict className={`panel animate-fade-up content-center px-3 py-1.5 text-center leading-snug text-white/90 ${many ? "grid grid-cols-2 gap-x-3 text-sm" : "text-[15px] font-semibold"}`}>
      {all.map((s, i) => {
        const ok = a.answers[i].status === "correct";
        return (
          <p key={i}>
            <b className={`mr-1 ${ok ? "text-win" : "text-lose"}`}>
              {halfTag(s, all)} {ok ? "✓" : "✗"}
            </b>
            {s.best ? `${names(s.winners)}${split(s)} · ${many ? s.best.split(" · ")[0] : s.best}` : t("noLow")}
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
      how={t(noWinner ? "howShowdownLow" : "howShowdown")}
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
    <Dock aside className="text-center text-sm">
      <div className="flex items-center justify-center gap-2 flat:flex-col flat:items-stretch">
        {/* Beside the buttons: a line of its own would make the table jump. */}
        {prev && <p className={`shrink-0 font-semibold ${prev.status === "correct" ? "text-win" : "text-lose"}`}>{halfTag(sides[a.stage - 1], sides)} {prev.status === "correct" ? "✓" : "✗"}</p>}
        {canHaveNoWinner(side.rule) && (
          <button type="button" className="btn-ghost min-h-12 border-low/40 text-low" data-key="0" onClick={onNoWinner}>
            {t("noLow")}
          </button>
        )}
        <button type="button" className="btn-primary min-h-12 min-w-32 flex-1 flat:flex-none sm:max-w-64" disabled={ans.picks.length === 0} data-enter onClick={onConfirm}>
          {t("confirm")}
          {ans.picks.length > 1 && <span className="tabular rounded-md bg-felt-950/20 px-1.5 text-sm">{t("split")} {ans.picks.length}</span>}
        </button>
      </div>
    </Dock>
  );
}

/** Explanation of one finished question: per half, the winners, their hand, the cards and the rule. */
export function ShowdownExplain({ q, a }: { q: ShowdownQuestion; a: ShowdownAttempt }) {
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
          {wrongPicks(q, a, k, lang).map((p) => (
            <MyPick key={p.seat} p={p} rule={s.rule} winner={s.winners[0]} told={s.decider?.loser === p.seat} />
          ))}
          {missedWinners(q, a, k).length > 0 && <p className="mt-3 border-t border-felt-950/10 pt-2.5 text-sm font-semibold text-red-800">{fill(t("pickMissed"), { players: names(missedWinners(q, a, k)) })}</p>}
        </section>
      ))}
      <Payout q={q} />
    </div>
  );
}

/** The hand the player gave the pot to, and why it does not win. */
function MyPick({ p, rule, winner, told }: { p: WrongPick; rule: EvalRule; winner: number; /** The lines above say why already. */ told: boolean }) {
  const { t } = useI18n();
  const name = (seat: number) => seatLabel(t, seat);
  const { why } = p;
  const line =
    why.kind === "notTwoHole" ? fill(t("pickNotTwoHole"), { hand: why.hand, n: why.hole, m: why.board })
    : why.kind === "noLow" ? t("pickNoLow")
    : why.kind === "category" ? `${why.winner} > ${why.loser}`
    : why.kind === "rank" ? fill(t("pickRank"), { hand: why.name, w: why.winner, l: why.loser })
    : null;
  return (
    <div className="mt-3 border-t border-felt-950/10 pt-2.5">
      <p className="text-sm font-bold text-red-800">
        {t("pickMine")} · {name(p.seat)}
      </p>
      {p.hand && <p className="text-sm font-semibold">{p.hand}</p>}
      {p.cards.length > 0 && (
        <div className="mt-1.5 flex gap-1">
          {p.cards.map((c) => (
            <PlayingCard key={c} code={c} width={32} />
          ))}
        </div>
      )}
      {line && <p className="mt-1.5 text-sm">{line}</p>}
      {why.kind === "low" && !told && <LowWhy rule={rule as LowRule} why={why.why} winner={winner} loser={p.seat} notes={p.notes.map((note) => ({ seat: p.seat, note }))} name={name} />}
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
              <li key={`${o.k}-${o.seat}`}>{fillKey(!stud ? "payoutOddSeat" : p.sides[o.k].half === "low" ? "payoutOddStudLow" : "payoutOddStud", { half: halfName(t, p.sides[o.k], p.sides), player: names([o.seat]) })}</li>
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

function Play({ q, a, onChange }: { q: ShowdownQuestion; a: ShowdownAttempt; onChange: (a: ShowdownAttempt) => void }) {
  const done = isDone(q, a);
  useNumberKeys();
  // The buttons leave their room, so the table stays as it is.
  return (
    <>
      <InPlace done={done} ask={<Ask q={q} a={a} />} verdict={<Result q={q} a={a} />} />
      <Table q={q} a={a} reveal={done} onPick={done ? undefined : (seat) => onChange(pickSeat(q, a, seat))} className="min-h-56 flex-[1000] flat:min-h-44" />
      {done ? <DockRoom aside /> : <Prompt q={q} a={a} onNoWinner={() => onChange(declareNoWinner(q, a))} onConfirm={() => onChange(confirmPicks(q, a))} />}
    </>
  );
}

function Review({ q, a }: { q: ShowdownQuestion; a: ShowdownAttempt }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(useAutoExplain());
  return (
    <>
      <Table q={q} a={a} reveal className="min-h-[min(54dvh,32rem)] flex-[1000] flat:min-h-40" />
      <div className="mt-3 flex flex-col gap-2 flat:mt-1 flat:flex-row flat:items-center flat:justify-center">
        <Result q={q} a={a} />
        <button type="button" className="btn-gold mx-auto flex min-h-11 shrink-0 flat:mx-0" onClick={() => setOpen(true)}>
          <IconInfo className="h-4 w-4" /> {t("explanation")}
        </button>
      </div>
      <ExplainSheet open={open} title={t("explanation")} onClose={() => setOpen(false)}>
        <ShowdownExplain q={q} a={a} />
      </ExplainSheet>
    </>
  );
}

export const showdownUI: DrillUI<ShowdownQuestion, ShowdownAttempt> = {
  table3D: true,
  pointRule: "showdownPointRule",
  begin: startAttempt,
  isDone,
  points: (_q, a) => points(a),
  possible: possiblePoints,
  tag: showdownType,
  Play,
  Review,
};
