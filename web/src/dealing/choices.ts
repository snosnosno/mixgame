import type { MessageKey } from "@/i18n/messages";
import { live } from "./betting";
import { expectedAction, mayShow, owing, takesAll, type DealAction, type DealState } from "./deal";
import { lowPile } from "./showdown";
import { PREP } from "./shuffle";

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
const SHUFFLES = ["riffle", "strip", "cut"] as const;

const bySeat = (seats: readonly number[], key: MessageKey, action: (seat: number) => DealAction): Choice[] => seats.map((seat) => ({ action: action(seat), key, n: seat + 1 }));

const showing = (s: DealState) => bySeat(live(s.table).filter((i) => !s.shown[i]), "dealKey_show", (seat) => ({ type: "show", seat }));

/** Every pot to every player left; the one cut in two as a high and a low half. */
function pushes(s: DealState): Choice[] {
  const now = s.payouts.at(-1);
  const low = lowPile(s);
  return s.pots.flatMap((amount, pot) => {
    if (amount === 0) return [];
    if (pot !== now?.pot || !now.half) return bySeat(live(s.table), pot === 0 ? "dealKey_push" : "dealKey_pushSide", (seat) => ({ type: "push", pot, seat })).map((c) => ({ ...c, pot }));
    const left = [...(amount > low ? (["high"] as const) : []), ...(low > 0 ? (["low"] as const) : [])];
    return left.flatMap((h) => bySeat(live(s.table), h === "high" ? "dealKey_pushHigh" : "dealKey_pushLow", (seat) => ({ type: "push", pot, seat, half: h })));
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
  if (now.type === "muck") return [{ action: now, key: "dealKey_muck", n: now.seat + 1 }, ...(s.front[now.seat] > 0 ? [take] : []), BOARD[1]];
  if (s.step === "take")
    return [
      take,
      ...giving(s),
      { action: { type: "collect", seats: out }, key: "dealKey_collect" },
      BOARD[1],
    ];
  const most = s.front.indexOf(Math.max(...s.front));
  return [
    ...bySeat(live(s.table), "dealKey_point", (seat) => ({ type: "point", seat })),
    ...giving(s),
    // On the river from the start, so that it does not say the betting is over.
    ...(s.board.length === 5 && live(s.table).length > 1 && (s.step !== "collect" || mayShow(s)) ? showing(s) : []),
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
  if (s.prep < PREP.length) {
    const now = PREP[s.prep];
    const all = SHUFFLES.some((m) => m === now) ? SHUFFLES : [now];
    return all.map((move) => ({ action: { type: "prep", move }, key: `dealKey_${move}` }));
  }
  const seats = s.hands.map((_, i) => i);
  switch (s.step) {
    // Chips are counted and cut on the desk, which has keys of its own.
    case "count":
    case "potSize":
    case "change":
    case "halve":
    case "split":
    case "done":
      return [];
    case "deal":
      return [...bySeat(seats, "dealKey_seat", (to) => ({ type: "card", to })), BOARD[1], BOARD[2]];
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
    case "push":
      return s.sole === null ? pushes(s) : giving(s);
    case "sweep":
      return [{ action: expectedAction(s)!, key: "dealKey_sweep" }, ...bySeat(seats, "dealKey_button", (seat) => ({ type: "button", seat }))];
    case "button":
      return bySeat(seats, "dealKey_button", (seat) => ({ type: "button", seat }));
    case "flip":
    case "spread":
      return [...BOARD, { action: { type: "flip" }, key: "dealKey_flip" }, { action: { type: "spread" }, key: "dealKey_spread" }];
    case "place":
      return [...BOARD, { action: { type: "place" }, key: "dealKey_place" }];
    default:
      return [...BOARD];
  }
}
