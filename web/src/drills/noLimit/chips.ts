import { chipRuling, sumChips, type ChipMove, type ChipRuling } from "@/poker/betting/chipRuling";
import { minRaiseTo, toCall } from "@/poker/betting/noLimit";
import { chipBreakdown, CHIP_DENOMINATIONS } from "@/poker/core/chips";
import { randomInt, type Rng } from "@/poker/core/rng";
import { actionOrder, Builder, finish, pick, type Blinds, type NLQuestion } from "./noLimit";

/**
 * "chips" questions (TDA 2026 Rules 45-48): a player with chips already out faces a raise and adds
 * chips without a word. Call, or raise to how much?
 */
export interface ChipQuestion extends ChipMove {
  ruling: ChipRuling;
  /** Answers to choose from, as round totals: the call first, then two raises from small to large. */
  options: number[];
}

/** More levels than the other questions, so the chips on the table change with the blinds. */
export const CHIP_LEVELS: readonly Blinds[] = [
  { small: 100, big: 200 },
  { small: 200, big: 400 },
  { small: 300, big: 600 },
  { small: 400, big: 800 },
  { small: 500, big: 1000 },
  { small: 1000, big: 1500 },
  { small: 1000, big: 2000 },
  { small: 1500, big: 3000 },
  { small: 2500, big: 5000 },
  { small: 5000, big: 10000 },
];

const MAX_STACK = 6;
/** Nobody throws out far more than a big raise by accident: at most this many minimum raises, except one overchip. */
const MAX_OVER = 2;

/** The smallest chip still in play at a level: the largest one that pays both blinds. */
export const smallestChip = ({ small, big }: Blinds): number => Math.max(...CHIP_DENOMINATIONS.filter((d) => small % d === 0 && big % d === 0));

/** Chips a player may hold here: up to four denominations from the smallest in play, none absurdly large for the bet. */
export const chipsInPlay = (blinds: Blinds, bet: number): number[] =>
  CHIP_DENOMINATIONS.filter((d) => d >= smallestChip(blinds) && d <= 5 * bet).slice(0, 4);

type Role = "blind" | "bettor" | "caller";

/** Betting up to the moment the target, who has chips out, faces a raise. */
function buildScene(rng: Rng, players: number) {
  const street: NLQuestion["street"] = rng() < 0.6 ? "preflop" : "postflop";
  const blinds = pick(rng, CHIP_LEVELS);
  const unit = smallestChip(blinds);
  const order = actionOrder(players, street);
  const roles: Role[] = ["bettor", ...(street === "preflop" ? (["blind"] as const) : []), ...(players > 2 ? (["caller"] as const) : [])];
  const role = pick(rng, roles);
  const b = new Builder(players, blinds, street);

  const raise = (seat: number) => {
    const { currentBet } = b.t.round;
    const min = minRaiseTo(b.t.round);
    // Opening bets run from one to five big blinds, raises from the minimum to about 3.5 times the bet.
    const want = currentBet === 0 ? blinds.big * (1 + 4 * rng()) : currentBet * (2 + 1.5 * rng());
    b.do({ seat, kind: currentBet === 0 ? "bet" : "raise", to: Math.max(min, Math.round(want / unit) * unit) });
  };

  if (role === "blind") {
    const target = players === 2 ? 1 : randomInt(rng, 2);
    const before = order.slice(0, order.indexOf(target));
    const raiser = randomInt(rng, before.length);
    before.forEach((seat, i) => {
      if (i < raiser) b.do({ seat, kind: "fold" });
      else if (i === raiser || rng() < 0.2) raise(seat);
      else b.passive(seat, rng, 0.75);
    });
    // Someone who raised and was raised again still has to act, but only after the blinds.
    return { b, street, target, role };
  }

  const first = role === "caller" ? randomInt(rng, players - 2) : -1; // the bettor the target called
  const at = first + 1 + randomInt(rng, players - first - 2);
  const raiser = at + 1 + randomInt(rng, players - at - 1);
  const target = order[at];
  order.forEach((seat, i) => {
    if (i === first || (role === "bettor" && i === at) || i === raiser) return raise(seat);
    if (i === at) return b.do({ seat, kind: "call" });
    if (toCall(b.t, seat) === 0) return b.do({ seat, kind: "check" });
    if (i < raiser && i < at && first < 0) return b.do({ seat, kind: "fold" });
    return b.passive(seat, rng, 0.75);
  });
  // Back round to the target: the seats before it answer the raise first.
  order.slice(0, at).forEach((seat) => {
    if (!b.t.seats[seat].folded) b.passive(seat, rng, 0.75);
  });
  return { b, street, target, role };
}

/** `amount` in chips, with some chips at random changed for smaller ones (1000 → 500 + 500). */
function payIn(rng: Rng, amount: number, smallest: number): number[] {
  let chips: number[] = chipBreakdown(amount).flatMap((c) => Array<number>(c.count).fill(c.denomination));
  for (let k = randomInt(rng, 3); k > 0; k--) {
    const i = randomInt(rng, chips.length);
    const down = CHIP_DENOMINATIONS.filter((d) => d >= smallest && d < chips[i]).pop();
    if (down === undefined || chips.length - 1 + chips[i] / down > MAX_STACK) continue;
    chips = [...chips.slice(0, i), ...Array<number>(chips[i] / down).fill(down), ...chips.slice(i + 1)];
  }
  return chips.sort((x, y) => y - x);
}

type Handling = "left" | "all" | "part" | "covers";

function randomMove(rng: Rng, handling: Handling, committed: number, call: number, chips: number[]): ChipMove | null {
  let prior: number[];
  let pulled: number[] = [];
  if (handling === "covers") {
    const big = chips.filter((d) => d > committed && d >= call);
    if (big.length === 0) return null;
    prior = [pick(rng, big)];
  } else {
    prior = payIn(rng, committed, chips[0]);
    if (prior.length > MAX_STACK) return null;
    if (handling === "all") pulled = prior;
    if (handling === "part") {
      if (prior.length < 2) return null;
      const from = 1 + randomInt(rng, prior.length - 1);
      pulled = rng() < 0.5 ? prior.slice(from) : prior.slice(0, from);
    }
  }
  const count = rng() < 0.3 ? 1 : 2 + randomInt(rng, MAX_STACK - 1);
  // One or two kinds of chip, as a player grabs them.
  // Putting back what was just pulled back would look like leaving it out.
  const fresh = chips.filter((d) => !pulled.includes(d));
  if (fresh.length === 0) return null;
  const kinds = [pick(rng, fresh), pick(rng, fresh)];
  const added = Array.from({ length: count }, () => pick(rng, kinds)).sort((x, y) => y - x);
  return { prior, pulled, added };
}

/**
 * The call and two raises. `raise` is what the chips would make if they were a raise (the answer when
 * they are); half the time the other raise is smaller, half the time larger, for calls too, so neither
 * the place nor the size of an option gives the answer away.
 */
function optionsFor(rng: Rng, call: number, min: number, full: number, smallest: number, { prior, added }: ChipMove, total: number): number[] {
  const raise = Math.max(total, min);
  // Traps: the chips as they lie or the bare minimum, the new chips alone; every chip seen, one raise too many.
  const smaller = [total, min, sumChips(added), raise - smallest].filter((to) => to > call && to < raise);
  const larger = [sumChips(prior) + sumChips(added), raise + full].filter((to) => to > raise);
  const other = smaller.length > 0 && rng() < 0.5 ? smaller[0] : larger[0];
  return [call, ...[raise, other].sort((x, y) => x - y)];
}

type Wanted = "overchip" | "needed" | "short" | "minimum" | "full";

/** Calls and raises come up equally often, and so does each reason behind them. */
const pickWanted = (rng: Rng): Wanted => pick(rng, rng() < 0.5 ? ["overchip", "needed", "short"] : ["minimum", "full"]);

const reasonOf = (r: ChipRuling): Wanted => (r.action === "raise" ? (r.to > r.total ? "minimum" : "full") : r.reason === "half" ? "short" : r.reason);

export function generateChips(rng: Rng, players: number): NLQuestion {
  const wanted = pickWanted(rng);
  const handling = pick<Handling>(rng, wanted === "overchip" || wanted === "needed" ? ["left", "all"] : ["left", "all", "part", "covers"]);
  // Not every table can show every case (a blind paid with one chip cannot be partly pulled back), so deal until one does.
  for (let scene = 0; scene < 500; scene++) {
    const { b, street, target, role } = buildScene(rng, players);
    const { currentBet: call, lastRaiseSize: full } = b.t.round;
    // A bet made with one big chip would have been a bet of the whole chip, so only a blind or a call can leave change.
    if (handling === "covers" && role === "bettor") continue;
    const chips = chipsInPlay(b.blinds, call);
    for (let k = 0; k < 40; k++) {
      const move = randomMove(rng, handling, b.t.seats[target].committed, call, chips);
      const ruling = move && chipRuling({ call, full }, move);
      if (!move || !ruling || reasonOf(ruling) !== wanted || (wanted !== "overchip" && ruling.total > MAX_OVER * (call + full))) continue;
      const q = finish(b, "chips", street, players, target);
      return { ...q, chips: { ...move, ruling, options: optionsFor(rng, call, q.minRaiseTo, full, chips[0], move, ruling.total) } };
    }
  }
  throw new Error(`No ${wanted}/${handling} chip question for ${players} players`);
}
