import type { MessageKey } from "@/i18n/messages";
import { live } from "./betting";
import { cardsOut } from "./boards";
import { muckCards } from "./draw";
import { doing, expectedAction, mayShow, owing, takesAll, undone, type DealAction, type DealState } from "./deal";
import { lowPile, secondPile, sideOf, type PotPile } from "./showdown";
import { PREP } from "./shuffle";
import { isStud } from "./stud";

/** Something the dealer could do now, named by a message ({n}: a seat, {pot}: a side pot). */
export interface Choice {
  action: DealAction;
  key: MessageKey;
  n?: number;
  pot?: number;
}

const BOARD: readonly Choice[] = [
  { action: { type: "tap" }, key: "dealKey_tap" },
  { action: { type: "card", to: "burn" }, key: "dealKey_burn" },
  { action: { type: "card", to: "board" }, key: "dealKey_board" },
];
const LAY: Choice = { action: { type: "lay" }, key: "dealKey_lay" };
/** A card to any seat, folded ones too: who is still in is for the dealer to see. */
const toSeats = (s: DealState) => bySeat(s.hands.map((_, i) => i), "dealKey_seat", (to) => ({ type: "card", to }));
/** Whether the stub is too short is for the dealer to count: the burns and the muck are always on offer. */
function scoops(s: DealState): Choice[] {
  if (!s.draw || s.step !== "burn") return [];
  return [...(s.burns.length > 0 ? [{ action: { type: "scoop", from: "burns" }, key: "dealKey_scoopBurns" } as const] : []), ...(muckCards(s).length > 0 ? [{ action: { type: "scoop", from: "muck" }, key: "dealKey_scoopMuck" } as const] : [])];
}
/** Both boards are always on offer: which one is next is not given away. */
const middle = (s: DealState): readonly Choice[] =>
  s.spec.family !== "board" ? [BOARD[0], BOARD[1], ...scoops(s), ...toSeats(s)] : s.spec.boards === 2 ? [BOARD[0], BOARD[1], { ...BOARD[2], key: "dealKey_boardTop" }, { action: { type: "card", to: "board2" }, key: "dealKey_boardBottom" }] : BOARD;
const SHUFFLES = ["riffle", "strip", "cut"] as const;

const bySeat = (seats: readonly number[], key: MessageKey, action: (seat: number) => DealAction): Choice[] => seats.map((seat) => ({ action: action(seat), key, n: seat + 1 }));

const showing = (s: DealState) => bySeat(live(s.table).filter((i) => !s.shown[i]), "dealKey_show", (seat) => ({ type: "show", seat }));

/** What a part of a pot is called. */
const PART = { high: "dealKey_pushHigh", low: "dealKey_pushLow", 1: "dealKey_pushTop", 2: "dealKey_pushBottom" } as const;
const DRAW_PART = { ...PART, high: "dealKey_pushHighDraw", low: "dealKey_pushLowDraw" } as const;
/** Every pot to every player left; the one being pushed as the piles it is cut in. */
function pushes(s: DealState): Choice[] {
  const now = s.payouts.at(-1);
  const [low, second] = [lowPile(s), secondPile(s)];
  return s.pots.flatMap((amount, pot) => {
    if (amount === 0) return [];
    const side = sideOf(s, pot, "pot");
    if (pot !== now?.pot || (!side.half && !side.board)) return bySeat(live(s.table), pot === 0 ? "dealKey_push" : "dealKey_pushSide", (seat) => ({ type: "push", pot, seat })).map((c) => ({ ...c, pot }));
    const piles: PotPile[] = [...(amount > low + second ? (["pot"] as const) : []), ...(low > 0 ? (["low"] as const) : []), ...(second > 0 ? (["second"] as const) : [])];
    return piles.flatMap((pile) => {
      const part = sideOf(s, pot, pile);
      return bySeat(live(s.table), (s.draw ? DRAW_PART : PART)[part.half ?? part.board!], (seat) => ({ type: "push", pot, seat, ...part }));
    });
  });
}

/** One player gets everything: the pots, and the bets of the others as they lie. */
function giving(s: DealState): Choice[] {
  if (takesAll(s) === null) return [];
  const seats = s.front.flatMap((f, i) => (f > 0 && !live(s.table).includes(i) ? [i] : []));
  const bets = s.sole === null ? seats : owing(s);
  return [...pushes(s), ...(bets.length === 0 ? [] : bySeat(live(s.table), "dealKey_award", (seat) => ({ type: "award", seats: bets, seat })))];
}

/** Betting: whether it is over, and whose bet was not called, is not given away. */
function betting(s: DealState): Choice[] {
  const now = expectedAction(s)!;
  const out = s.front.flatMap((f, i) => (f > 0 ? [i] : []));
  const { seat: last } = s.street[s.street.length - 1] ?? { seat: -1 };
  const take: Choice = { action: { type: "collect", seats: [last] }, key: "dealKey_take", n: last + 1 };
  const point = bySeat(live(s.table), "dealKey_point", (seat) => ({ type: "point", seat }));
  // Folded cards and chips may be left lying: the next player can be pointed at all the same.
  if (now.type === "muck") return [...point, { action: now, key: "dealKey_muck", n: now.seat + 1 }, ...(s.front[now.seat] > 0 ? [take] : []), ...(out.some((i) => i !== now.seat) ? [{ action: { type: "collect", seats: out }, key: "dealKey_collect" } as const] : []), BOARD[1]];
  if (s.step === "take")
    return [
      ...point,
      take,
      ...giving(s),
      { action: { type: "collect", seats: out }, key: "dealKey_collect" },
      BOARD[1],
    ];
  const most = s.front.indexOf(Math.max(...s.front));
  return [
    ...point,
    ...giving(s),
    // On the river from the start, so that it does not say the betting is over.
    ...(cardsOut(s) && live(s.table).length > 1 && (s.step !== "collect" || mayShow(s)) ? showing(s) : []),
    { action: { type: "collect", seats: out }, key: "dealKey_collect" },
    { action: { type: "return", seat: most }, key: "dealKey_return", n: most + 1 },
    BOARD[1],
  ];
}

/** Side pots: whose all-in the bets are cut to, then pulling the cut part in. */
function making(s: DealState): Choice[] {
  const out = s.front.flatMap((f, i) => (f > 0 ? [i] : []));
  return [
    ...(s.cut ? [] : bySeat(out, "dealKey_match", (seat) => ({ type: "match", seat }))),
    ...(mayShow(s) ? showing(s) : []),
    { action: { type: "collect", seats: s.cut ? out.filter((i) => s.cut![i] > 0) : out }, key: "dealKey_collect" },
    BOARD[1],
  ];
}

/** What a dealer at the keyboard can pick from: the right move and the likely wrong ones, always in the same order. */
export function choices(s: DealState): Choice[] {
  const here = atStep(s);
  const has = here.map(({ action }) => JSON.stringify(action));
  return [...here, ...late(s).filter(({ action }) => !has.includes(JSON.stringify(action)))];
}

const LATE = { muck: "dealKey_muck", kill: "dealKey_muck", take: "dealKey_take", return: "dealKey_return", place: "dealKey_place", discard: "dealKey_apart", merge: "dealKey_merge" } as const;
/** What was put off can be done at any time; change is cut with keys of its own. */
function late(s: DealState): Choice[] {
  if (["count", "announce", "potSize", "change", "read", "rule", "early"].includes(s.step)) return [];
  return undone(s).flatMap((u) => (u.chore in LATE ? [{ action: doing(u, s), key: LATE[u.chore as keyof typeof LATE], ...(u.seat !== undefined && { n: u.seat + 1 }) }] : []));
}

function atStep(s: DealState): Choice[] {
  if (s.prep < PREP.length) {
    const now = PREP[s.prep];
    const all = SHUFFLES.some((m) => m === now) ? SHUFFLES : [now];
    return all.map((move) => ({ action: { type: "prep", move }, key: `dealKey_${move}` }));
  }
  const seats = s.hands.map((_, i) => i);
  switch (s.step) {
    // Chips are counted and cut with keys of their own.
    case "count":
    case "announce":
    case "read":
    case "rule":
    case "early":
    case "flash":
    case "potSize":
    case "change":
    case "halve":
    case "split":
    case "done":
      return [];
    case "ante":
      return [{ action: expectedAction(s)!, key: "dealKey_ante" }, ...toSeats(s), BOARD[1]];
    case "deal":
      return [...toSeats(s), BOARD[1], ...(s.spec.family === "board" ? [BOARD[2]] : [])];
    case "swap":
      return [{ action: { type: "tuck" }, key: "dealKey_tuck" }, ...toSeats(s), BOARD[1]];
    case "redo":
      return [{ action: expectedAction(s)!, key: "dealKey_sweep" }, ...toSeats(s), BOARD[1]];
    case "draw":
      return [...bySeat(live(s.table), "dealKey_draw", (seat) => ({ type: "point", seat })), BOARD[1]];
    case "discard": {
      const seat = s.turn!;
      const waiting = s.draw!.loose.flatMap((l, i) => (l.length > 0 ? [i] : []));
      return [...bySeat(waiting, "dealKey_apart", (i) => ({ type: "apart", seat: i })), { action: { type: "apart", seat, muck: true }, key: "dealKey_discard", n: seat + 1 }, LAY];
    }
    case "merge":
      return [{ action: { type: "merge" }, key: "dealKey_merge" }, ...bySeat(live(s.table), "dealKey_point", (seat) => ({ type: "point", seat })), LAY, BOARD[1]];
    case "bet":
    case "muck":
    case "take":
    case "return":
    case "collect":
      return betting(s);
    case "pots":
      return making(s);
    case "show":
      return showing(s);
    // Every open hand, the winners' too, and the pots.
    case "kill":
      return [...bySeat(live(s.table).filter((i) => !s.killed.includes(i)), "dealKey_muck", (seat) => ({ type: "muck", seat })), ...(s.sole === null ? pushes({ ...s, payouts: [] }) : [])];
    case "push":
      return s.sole === null ? pushes(s) : giving(s);
    case "sweep":
      return [{ action: expectedAction(s)!, key: "dealKey_sweep" }, ...bySeat(isStud(s.spec) ? [] : seats, "dealKey_button", (seat) => ({ type: "button", seat }))];
    case "button":
      return bySeat(seats, "dealKey_button", (seat) => ({ type: "button", seat }));
    case "flip":
    case "spread":
      return [...middle(s), { action: { type: "flip" }, key: "dealKey_flip" }, { action: { type: "spread" }, key: "dealKey_spread" }];
    case "place":
      return [...middle(s), { action: { type: "place" }, key: "dealKey_place" }, ...bySeat(live(s.table), "dealKey_point", (seat) => ({ type: "point", seat }))];
    case "cards":
      return s.draw ? [LAY, ...bySeat(seats, "dealKey_give", (seat) => ({ type: "give", seat })), BOARD[1]] : [...middle(s)];
    case "tap":
      return [...middle(s), ...(s.draw ? bySeat(live(s.table), "dealKey_draw", (seat) => ({ type: "point", seat })) : [])];
    default:
      return [...middle(s)];
  }
}
