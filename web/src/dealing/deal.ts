import { deckFor, shuffle, type Rng } from "@/poker/core/cards";
import { randomSeed } from "@/poker/core/rng";
import type { VariantSpec } from "@/poker/variants/spec";
import type { NLAction, NLTable } from "@/poker/betting/noLimit";
import { BLINDS, canBet, live, nextToAct, openStreet, openTable, smallBlind } from "./betting";
import { decide, saysPot } from "./players";
import { PREP, type PrepMove } from "./shuffle";
import type { Landing } from "./pitch";
import { cardsForBoards, cardsOut, isBoard, nextBoard, streetDone, streetStep, type BoardNo, type BoardPlace } from "./boards";
import type { Spread } from "./ribbon";
import { beginDraw, DRAWING, drawMistake, fill, isDraw, missing, newDrawing, nextDrawSeat, nextToDraw, nextToFill, openDrawStreet, openDrawTable, scoop, standsPat, throwIn, type Drawing, type Scoop } from "./draw";
import { throws } from "./drawPlayers";
import { isStud, nextStudSeat, openStud, playAt, studRound, type LimitStakes } from "./stud";
import { holds, type Surprise } from "./surprise";
import { nameOf, readings } from "./reading";
import { cutShares, halveShares, nextParts, nextToShow, openBoard, openPot, payouts, potParts, potsOf, splitParts, uncalled, type Half, type Payout, type Side } from "./showdown";

/**
 * One hand of a board game as the dealer runs it: one card at a time from the left of the button; point at
 * each player to act, muck folded cards and pull in what lay before them, give back an uncalled bet, pull the bets in; tap, burn and open
 * before each later round; at the end have the hands shown in order and push each pot to its winner.
 * Hi/Lo: a pot with a low is cut in two first, and each half pushed to its own winner.
 * Double board: every street is dealt to the top board, then to the bottom one, and a pot is cut in a half for each board first.
 * Last, the cards are swept back to the deck and the button goes on.
 * All in with cards to come: every hand is shown first, then the board is only burned and opened.
 * Some things go in any order: a folded player's cards and chips, and, when one player wins it all, the pots and
 * the losers' bets, which need not be pulled in first. The winner's own bet may stay where it is (user decision 2026-12-28).
 * All-ins of different sizes: the pots are made on the table, one after the other. Every bet is cut to the shortest
 * all-in left, that much of each goes in, and what remains makes the next pot (user decision 2026-12-28).
 * Stud (stud.ts): the antes come in first, every player gets two cards down and one up, and before each later street a card is
 * burned and everybody still in gets one more. The cards showing decide who acts first. There is no board and no button.
 * All in: the hands are opened, the 7th card still comes face down, and is opened last (user decision 2026-12-29).
 * A fold that ends the betting: its chips come in with all the other bets (user decision 2026-12-29).
 * Big blind ante (`bigAnte`): the big blind pays an ante for the whole table. It comes in before the cards, and the blinds are shown once it is in.
 * Draw games (draw.ts): after each round of betting everybody says how many cards they change; one is burned, and player by player
 * the new cards are laid down and given and the old ones taken in. There is no board. Too few cards left: burns, then the muck, are shuffled in first.
 * At a real table (`real`) a bet or raise is read out before the next player acts. It can be put off like a chore, but not made up for.
 * At the showdown there the best hand is read out, and the hands that win nothing are mucked before the pot is pushed.
 * The winning hand stays open until then. Both can be put off too.
 * A card that turns over on the deal (surprise.ts, flop games): one of the first two, or a second one, is a misdeal, and the same hand is dealt
 * again. Any other one stays until everybody has their cards; then it becomes the burn for the flop, and the player gets the top card (`swap`).
 * A move out of order changes nothing and says why, so the hand goes on.
 * Chores (CHORES below) go in any order: most can be put off (`putOff`). The next move goes ahead, the cards and chips stay where they lie,
 * and it counts as a mistake. Before another card comes, all of them have to be done by hand (`undone`; user decision 2026-12-30).
 */
export type Place = number | "burn" | BoardPlace;
export type DealStep = PrepMove | "ante" | "deal" | "flash" | "redo" | "swap" | "cards" | "bet" | "potSize" | "muck" | "take" | "count" | "announce" | "rule" | "early" | "return" | "change" | "collect" | "pots" | "tap" | "draw" | "discard" | "merge" | "burn" | "flop" | "flip" | "spread" | "turn" | "river" | "place" | "show" | "read" | "kill" | "halve" | "split" | "push" | "sweep" | "button" | "done";
/** `front`: the turn or river is opened in front of the dealer first, then slid into line ("place"). Both ways are right. */
export type DealAction =
  | { type: "prep"; move: PrepMove | "skip"; spread?: Spread }
  | { type: "card"; to: Place; front?: boolean; landing?: Landing; /** Thrown where nobody sits. */ wild?: boolean }
  | { type: "tap" | "flip" | "spread" | "place" }
  | { type: "point" | "return" | "show"; seat: number }
  | { type: "muck"; seat: number }
  /** Draw games: a new card is laid down in front of the dealer; those laid down go to a player. */
  | { type: "lay" }
  | { type: "give"; seat: number }
  /** What a player threw in is put on a pile of its own; `muck`: with the dead cards, which is wrong. That pile goes into the muck. */
  | { type: "apart"; seat: number; muck?: boolean }
  | { type: "merge" }
  /** The bets are cut to the size of this all-in, the shortest one left. */
  | { type: "match"; seat: number }
  /** `uncalled`: chips nobody called, which do not belong in the pot. */
  | { type: "collect"; seats: readonly number[]; uncalled?: boolean }
  /** An all-in bet counted out; a bet or raise read from its chips; the change for one big chip; what a pot bet comes to. All are said as an amount. */
  | { type: "count" | "announce" | "change" | "potSize"; seat: number; amount: number }
  /** What chips put out without a word are; whether what was said before the player's turn holds (surprise.ts). */
  | { type: "rule"; seat: number; as: "call" | "raise"; to: number }
  | { type: "early"; seat: number; stands: boolean }
  /** A card turned over on the deal: everything is dealt again, or the deal goes on. */
  | { type: "flash"; misdeal: boolean }
  /** The card that turned over goes to the burn pile. */
  | { type: "tuck" }
  /** What the best hand is called (`nameOf`), empty when nobody has a low. */
  | { type: "read"; name: string }
  /** All at once instead: what the pot the bets belong to and each new side pot come to, in that order. */
  | { type: "pots"; amounts: readonly number[] }
  /** The pot in stacks, one for each winner in the order of the payouts. */
  | { type: "split"; pot: number; half?: Half; board?: BoardNo; shares: readonly number[] }
  /** The pot in two: the high half, then the low half; in a double board game first the top board's, then the bottom one's. */
  | { type: "halve"; pot: number; shares: readonly number[] }
  | { type: "push"; pot: number; seat: number; half?: Half; board?: BoardNo }
  /** Bets still out in front of the losers, straight to the winner of everything. */
  | { type: "award"; seats: readonly number[]; seat: number }
  /** Draw games, short of cards: the burns or the muck go onto the deck, to be shuffled in. */
  | { type: "scoop"; from: Scoop }
  | { type: "sweep"; cards: readonly string[] }
  /** The dealer goes on without the chore at hand. */
  | { type: "pass" }
  | { type: "button"; seat: number };
export type DealMistake =
  | "anteFirst" | "wrongBringIn" | "wrongFirst" | "foldedSeat"
  | "wrongDraw" | "wrongDrawSeat" | "drawFirst" | "discardFirst" | "shortFirst" | "enoughCards" | "burnsFirst"
  | "layFirst" | "tooFewLaid" | "enoughLaid" | "giveFirst" | "wrongDiscard" | "keepApart" | "mergeFirst" | "mergeLater"
  | "wrongSeat" | "wrongWay" | "dealFirst" | "tapFirst" | "burnFirst" | "alreadyBurned" | "dealtAlready" | "boardFull" | "flopFirst" | "flipFirst" | "placeFirst" | "wrongBoard"
  | "wrongTurn" | "roundOver" | "notClosed" | "muckFirst" | "takeFirst" | "onlyFolded" | "stillIn" | "returnFirst" | "collectFirst" | "showFirst" | "wrongShow" | "sideFirst" | "notWinner" | "pushFirst"
  | "shuffleFirst" | "riffleNow" | "stripNow" | "cutNow"
  | "potSizeFirst" | "wrongPotSize"
  | "announceFirst" | "wrongAnnounce"
  | "ruleFirst" | "wrongRule" | "earlyFirst" | "wrongEarly"
  | "flashFirst" | "wrongFlash" | "swapFirst" | "wrongSwap" | "redoFirst"
  | "readFirst" | "wrongRead" | "killFirst" | "killWinner"
  | "countFirst" | "potsFirst" | "wrongPots" | "matchFirst" | "notShortest" | "changeFirst" | "splitFirst" | "wrongCount" | "wrongChange" | "wrongSplit" | "wrongOdd"
  | "halveFirst" | "wrongOddHalf" | "notHalfWinner" | "wrongOddBoard" | "notBoardWinner" | "topFirst"
  | "handNotOver" | "sweepFirst" | "wrongButton" | "buttonFirst";

/** Steps that keep the table in order but settle nothing: whose turn it is, what is bet and who wins are the same whenever they are done. */
const CHORES = ["ante", "muck", "take", "count", "announce", "return", "change", "collect", "pots", "tap", "place", "discard", "merge", "read", "kill", "sweep"] as const satisfies readonly DealStep[];
export type Chore = (typeof CHORES)[number];

export interface DealState {
  /** The game: how many cards a player gets, and how hands and bets are judged. */
  readonly spec: VariantSpec;
  readonly players: number;
  /** Limit games (stud, and draws but for the single one): what is played for. Null in other games. */
  readonly stakes: LimitStakes | null;
  /** Draw games: how far the draw is. Null in other games. */
  readonly draw: Drawing | null;
  /** Stud has none: the last seat, so that the deal starts at the dealer's left. */
  readonly button: number;
  /** As at a real table: the app says neither what comes next nor how much is bet, and the dealer reads every bet and raise out. */
  readonly real: boolean;
  /** Decides what the players do. */
  readonly seed: string;
  /** Cards still in the stub, top first. */
  readonly stub: readonly string[];
  readonly hands: readonly (readonly string[])[];
  readonly burns: readonly string[];
  readonly board: readonly string[];
  /** Double board: the bottom one. Always empty in other games. */
  readonly board2: readonly string[];
  readonly step: DealStep;
  /** Steps of getting the deck ready already done. */
  readonly prep: number;
  /** Chips behind, by seat. */
  readonly stacks: readonly number[];
  /** This round's bets still in front of each seat. */
  readonly front: readonly number[];
  /** What each seat has in the pot. */
  readonly paid: readonly number[];
  /** The big blind's ante is still to come in. */
  readonly bigAnte: boolean;
  /** An ante that one player paid for all: in the main pot, but nobody's bet. */
  readonly dead: number;
  /** Chips in each pot in the middle, main pot first. */
  readonly pots: readonly number[];
  /** Making the pots: how much of each bet goes into the last one. Null until the bets are cut, and in every other step. */
  readonly cut: readonly number[] | null;
  readonly table: NLTable;
  /** The seat to act; null when the round is over. */
  readonly turn: number | null;
  /** What was done on this round, in order. */
  readonly street: readonly NLAction[];
  /** How many times a player has acted in the hand. */
  readonly turns: number;
  /** The all-in of this hand has been counted. */
  readonly counted: boolean;
  /** The turn (`turns`) at which a player calls with one big chip, chosen with the hand (scenario.ts); null in most hands. */
  readonly bigChip: number | null;
  /** The table was tapped before the bets were in: that counts for the next cards. */
  readonly tapped: boolean;
  /** Who called with one chip that is worth more than the bet. The bet in `front` is what was called. */
  readonly over: { readonly seat: number; readonly chip: number } | null;
  readonly shown: readonly boolean[];
  /** Stud, all in: the hands lie open but for the 7th card, which is still to be opened. */
  readonly laidOpen: boolean;
  /** Real table: what a player does that is not in order; null in most hands, and once it is settled. */
  readonly surprise: Surprise | null;
  /** Real table: cards that turned over on the deal. Such a card is the burn for the flop later. */
  readonly exposed: readonly string[];
  /** Real table: how many of the best hands have been read out (`readings`). */
  readonly reads: number;
  /** Real table: shown hands that win nothing and still lie open. */
  readonly beaten: readonly number[];
  /** Those already in the muck. */
  readonly killed: readonly number[];
  /** The seat that wins everything while bets are still out: pots and bets go to it in any order. Null in every other hand. */
  readonly sole: number | null;
  /** Pot parts still to be pushed, main pot first. */
  readonly payouts: readonly Payout[];
  /** The half whose shares are being cut; null when the pot has no halves or they are cut. */
  readonly half: Half | null;
  /** Double board: the board whose part is being cut; null when the pot is still to be cut in one part for each, or nothing is cut. */
  readonly boardOn: BoardNo | null;
  /** Pot parts already pushed. */
  readonly won: readonly Payout[];
  /** Cards back on the deck after the hand. */
  readonly swept: readonly string[];
  /** Put off: folded hands still lying in front of their players, in the order they were folded. */
  readonly lying: readonly number[];
  /** Put off: an uncalled bet still out. It is counted as given back already. */
  readonly back: { readonly seat: number; readonly amount: number } | null;
  /** Put off: the change for a big chip. `bet`: what was called with it. */
  readonly late: { readonly seat: number; readonly chip: number; readonly bet: number } | null;
  /** Put off: the open card in front of the dealer is not in line with the board. */
  readonly unplaced: boolean;
  /** The button was moved with cards still on the table. */
  readonly moved: boolean;
}

/** Nothing is put off. */
export const NOTHING_LEFT = { lying: [], back: null, late: null, unplaced: false, moved: false, reads: 0, beaten: [], killed: [], surprise: null, exposed: [], bigAnte: false, dead: 0 } as const satisfies Partial<DealState>;

export interface DealOutcome {
  state: DealState;
  mistake: DealMistake | null;
  /** The chores put off by this move: each counts as a mistake. Not set when there were none. */
  skipped?: readonly Chore[];
}

export interface DealSetup {
  button?: number;
  stacks?: readonly number[];
  deck?: readonly string[];
  /** Limit games only, where they have to be given. */
  stakes?: LimitStakes;
  /** The big blind pays an ante for the table. */
  bigAnte?: boolean;
}

export function startDeal(spec: VariantSpec, players: number, rng: Rng, setup: DealSetup = {}): DealState {
  const stud = isStud(spec);
  const { stakes = null } = setup;
  if ((spec.betting === "FL") !== (stakes !== null)) throw new Error("Stakes are for limit games, and those need them");
  // Seven stud players may run out of cards: scenario.ts deals no such hand.
  if (!Number.isInteger(players) || players < 2 || players > (spec.family === "board" ? 9 : spec.maxPlayers) || (!stud && players * spec.holeCards + cardsForBoards(spec) > deckFor(spec.deck).length)) throw new Error(`Bad player count ${players}`);
  const button = stud ? players - 1 : (setup.button ?? Math.floor(rng() * players));
  const table = stud ? openTable(players, button, null) : isDraw(spec) ? openDrawTable(spec, players, button, stakes) : openTable(players, button);
  // An ante is no part of a bet: it is only ever in front of the player and in the pot.
  const front = table.seats.map((s) => (stud ? stakes!.ante : s.committed));
  const none = front.map(() => 0);
  const bigAnte = !stud && setup.bigAnte === true;
  const big = (smallBlind(players, button) + 1) % players;
  // The blinds are put out once the ante is in. Which counts first (TDA RP-11) only matters to a player too short for both, and nobody here is.
  const out = bigAnte ? front.map((_, i) => (i === big ? BLINDS.big : 0)) : front;
  return {
    spec,
    players,
    stakes,
    draw: isDraw(spec) ? newDrawing(players) : null,
    button,
    real: false,
    seed: randomSeed(rng),
    stub: setup.deck ?? shuffle(deckFor(spec.deck), rng),
    hands: front.map(() => []),
    burns: [],
    board: [],
    board2: [],
    step: stud || bigAnte ? "ante" : "deal",
    prep: PREP.length,
    stacks: out.map((f, i) => (setup.stacks?.[i] ?? 100 * (stakes?.big ?? BLINDS.big)) - f),
    front: out,
    paid: none,
    pots: [],
    cut: null,
    table,
    turn: null,
    street: [],
    turns: 0,
    counted: false,
    bigChip: null,
    tapped: false,
    over: null,
    shown: front.map(() => false),
    laidOpen: false,
    sole: null,
    payouts: [],
    half: null,
    boardOn: null,
    won: [],
    swept: [],
    ...NOTHING_LEFT,
    bigAnte,
  };
}

/** What comes after the shuffle. */
const firstStep = (s: Pick<DealState, "spec" | "draw" | "bigAnte">): DealStep => (isStud(s.spec) || s.bigAnte ? "ante" : s.draw && s.draw.round > 0 ? "burn" : "deal");

/** The same hand with the deck still to be spread, washed and shuffled. What is dealt was settled before: the shuffle is for the hands. */
export const withPrep = (s: DealState): DealState => ({ ...s, prep: 0, step: PREP[0] });

const dealtOut = (s: DealState) => s.hands.reduce((n, h) => n + h.length, 0);
/** Whose card turned over, until they have another one for it. */
function swapping(s: DealState): number | null {
  const short = s.hands.findIndex((h) => h.length < s.spec.holeCards || (h.length === s.spec.holeCards && h.some((c) => s.exposed.includes(c))));
  return short < 0 ? null : short;
}
/** The card that turned over still lies at its player. */
export const flashedAt = (s: DealState) => s.hands.findIndex((h) => h.some((c) => s.exposed.includes(c)));
/** One of the first two cards off the deck, or two cards of one deal (TDA 37). */
export const isMisdeal = (s: DealState) => dealtOut(s) <= 2 || s.exposed.length > 1;

/** The seat that gets the next card, or null once everybody has a full hand; in stud, all their cards of this street; on a draw, all the new ones. */
export function nextSeat(s: DealState): number | null {
  if (isStud(s.spec)) return nextStudSeat(s);
  if (s.draw && s.draw.round > 0) return nextDrawSeat(s);
  if (s.step === "swap") return swapping(s);
  const dealt = dealtOut(s);
  return dealt < s.players * s.spec.holeCards ? (s.button + 1 + dealt) % s.players : null;
}

/** Every card dealt, burned or opened that is not back on the deck. */
export const onTable = (s: DealState) => [...s.hands.flat(), ...s.burns, ...s.board, ...s.board2, ...(s.draw ? [...s.draw.loose.flat(), ...s.draw.laid, ...s.draw.out, ...s.draw.dead] : [])].filter((c) => !s.swept.includes(c));
const nextButton = (s: DealState) => (s.button + 1) % s.players;

const lastSeat = (s: DealState) => s.street[s.street.length - 1].seat;
/** Nobody is left to act on this round. */
const closed = (s: DealState) => nextToAct(s.table, lastSeat(s)) === null;
/** The fold ended the betting: all the bets may come in before its cards are mucked. */
export const maySweep = (s: DealState) => s.step === "muck" && closed(s) && goOn(s).step === "collect";
/** Named in a move only when there is one, so that moves compare as they are. */
const named = ({ half, board }: { half?: Half | null; board?: BoardNo | null }): Side => ({ ...(half && { half }), ...(board && { board }) });

/** Seats whose bets still have to go to the winner of everything. */
export const owing = (s: DealState) => s.front.flatMap((f, i) => (f > 0 && i !== s.sole ? [i] : []));

/** Who may be given everything right now, bets in front included: the last player left once the folded cards are gone, or the one winner at the showdown. */
export function takesAll(s: DealState): number | null {
  if (s.sole !== null) return s.step === "push" ? s.sole : null;
  const left = live(s.table);
  return left.length === 1 && (s.step === "take" || s.step === "return" || s.step === "collect") ? left[0] : null;
}

/** Every bet counted as if it lay in the last pot. */
export const gathered = (s: DealState): DealState => ({
  ...s,
  paid: s.paid.map((p, i) => p + s.front[i]),
  front: s.front.map(() => 0),
  pots: [...s.pots.slice(0, -1), (s.pots.at(-1) ?? 0) + s.front.reduce((a, b) => a + b, 0)],
});
/** What the last pot and the side pots after it have to come to. */
export const rightPots = (s: DealState): number[] => potsOf(gathered(s)).slice(Math.max(s.pots.length - 1, 0)).map((p) => p.amount);
/** Of each bet, what belongs in the last pot. */
function due(s: DealState): number[] {
  const { level } = potsOf(gathered(s))[s.pots.length - 1];
  return s.front.map((f, i) => Math.min(Math.max(level - s.paid[i], 0), f));
}
/** The players whose whole bet is as small as the next pot allows. */
function shortest(s: DealState): number[] {
  const part = due(s);
  return s.front.flatMap((f, i) => (f > 0 && part[i] === f ? [i] : []));
}
/** What the dealer can pull in of a seat's bet now. */
export const reachable = (s: DealState, seat: number) => (s.step === "pots" && s.cut ? s.cut[seat] : s.front[seat]);
/** The amounts can be worked out instead: more than one pot is to be made, and none is yet. */
export const maySum = (s: DealState) => s.step === "pots" && rightPots(s).length > 1 && s.front.every((f, i) => f === s.table.seats[i].committed || s.table.seats[i].folded);

/** After the last bets the hands may be shown with the bets still out. */
export const mayShow = (s: DealState) => s.step === "show" || ((s.step === "collect" || s.step === "pots") && cardsOut(s) && live(s.table).length > 1 && nextToShow(s) !== null);

/** Something put off that still has to be done, and at which seat. */
export interface Undone {
  chore: Chore;
  seat?: number;
}
/** The player who just folded, while the cards or chips are to be cleared away. */
const lastFold = (s: DealState) => (s.step === "muck" || s.step === "take" ? lastSeat(s) : null);
const lateDiscards = (s: DealState) => (s.draw && s.prep === PREP.length && !DRAWING.includes(s.step) ? s.draw.loose.flatMap((l, i) => (l.length > 0 ? [i] : [])) : []);
/** Folded players whose chips were left out while the others go on: at the end of the round they come in with all the other bets. */
export const foldedChips = (s: DealState): number[] => (["bet", "count", "announce", "rule", "early", "potSize", "muck", "take"].includes(s.step) ? s.front.flatMap((f, i) => (f > 0 && s.table.seats[i].folded && i !== lastFold(s) ? [i] : [])) : []);
/** What was put off and is still to be done, in the order it is best done. After the last pot everything is swept up together. */
export function undone(s: DealState): Undone[] {
  if (s.prep < PREP.length || s.step === "sweep" || s.step === "button" || s.step === "done") return [];
  const discards = lateDiscards(s);
  return [
    ...s.lying.map((seat): Undone => ({ chore: "muck", seat })),
    ...foldedChips(s).map((seat): Undone => ({ chore: "take", seat })),
    ...(s.back ? [{ chore: "return", seat: s.back.seat } as const] : []),
    ...(s.late ? [{ chore: "change", seat: s.late.seat } as const] : []),
    ...(s.unplaced ? [{ chore: "place" } as const] : []),
    ...discards.map((seat): Undone => ({ chore: "discard", seat })),
    ...(POT_NEXT.includes(s.step) ? s.beaten.map((seat): Undone => ({ chore: "kill", seat })) : []),
    ...(s.draw && !DRAWING.includes(s.step) && s.draw.out.length + discards.length > 0 ? [{ chore: "merge" } as const] : []),
  ];
}
/** Another card comes next: everything has to be done. */
const CARD_NEXT: readonly DealStep[] = ["tap", "burn", "flop", "turn", "river"];
/** The pot is counted out: chips that belong elsewhere have to be gone. */
const POT_NEXT: readonly DealStep[] = ["halve", "split", "push"];
/** What has to be done before the hand goes on. */
export const heldUp = (s: DealState): Undone[] => (CARD_NEXT.includes(s.step) ? undone(s) : POT_NEXT.includes(s.step) || takesAll(s) !== null ? undone(s).filter(({ chore }) => chore === "return" || chore === "change") : []);
/** The move that does it. */
export function doing({ chore, seat }: Undone, s: DealState): DealAction {
  switch (chore) {
    case "muck":
    case "return":
      return { type: chore, seat: seat! };
    case "kill":
      return { type: "muck", seat: seat! };
    case "take":
      return { type: "collect", seats: [seat!] };
    case "change":
      return { type: "change", seat: seat!, amount: s.late!.chip - s.late!.bet };
    case "discard":
      return { type: "apart", seat: seat! };
    default:
      return { type: chore === "merge" ? "merge" : "place" };
  }
}
/** The hand as it was when the change was due: that is how it is cut later. */
export const changing = (s: DealState): DealState => (s.late ? { ...s, step: "change", over: s.late, front: s.front.map((f, i) => (i === s.late!.seat ? s.late!.bet : f)) } : s);

/** The right move now, or null when the last pot is pushed. */
export function expectedAction(s: DealState): DealAction | null {
  if (s.prep < PREP.length) return { type: "prep", move: PREP[s.prep] };
  const [first] = heldUp(s);
  if (first) return doing(first, s);
  switch (s.step) {
    case "done":
      return null;
    case "tap":
    case "flip":
    case "spread":
    case "place":
      return { type: s.step };
    case "deal":
    case "cards":
      return s.draw && s.step === "cards" ? nextToFill(s) : { type: "card", to: nextSeat(s)! };
    case "burn": {
      const from = s.draw && missing(s);
      return from ? { type: "scoop", from } : { type: "card", to: "burn" };
    }
    case "discard":
      return { type: "apart", seat: s.turn! };
    case "merge":
      return { type: "merge" };
    case "draw":
    case "bet":
      return { type: "point", seat: s.turn! };
    case "potSize":
      return { type: "potSize", seat: s.turn!, amount: decide(s, s.turn!).to! };
    case "muck":
      return { type: "muck", seat: lastSeat(s) };
    case "take":
      return { type: "collect", seats: [lastSeat(s)] };
    case "count":
      return { type: "count", seat: lastSeat(s), amount: s.front[lastSeat(s)] };
    case "announce":
      return { type: "announce", seat: lastSeat(s), amount: s.front[lastSeat(s)] };
    case "change":
      return { type: "change", seat: s.over!.seat, amount: s.over!.chip - s.front[s.over!.seat] };
    case "split":
      return { type: "split", pot: s.payouts[s.payouts.length - 1].pot, ...named({ half: s.half, board: s.boardOn }), shares: splitParts(s).map((p) => p.amount) };
    case "halve":
      return { type: "halve", pot: s.payouts[s.payouts.length - 1].pot, shares: halveShares(s) };
    case "return":
      return { type: "return", seat: uncalled(s)!.seat };
    case "ante":
    case "collect":
      return { type: "collect", seats: s.front.flatMap((f, i) => (f > 0 ? [i] : [])) };
    case "pots":
      return s.cut ? { type: "collect", seats: s.cut.flatMap((n, i) => (n > 0 ? [i] : [])) } : { type: "match", seat: shortest(s).find((i) => !s.table.seats[i].folded)! };
    case "show":
      return { type: "show", seat: nextToShow(s)! };
    case "rule": {
      const { to } = s.surprise as Surprise & { kind: "silent" };
      return { type: "rule", seat: s.turn!, as: to > s.table.round.currentBet ? "raise" : "call", to };
    }
    case "early":
      return { type: "early", seat: s.turn!, stands: holds(s) };
    case "flash":
      return { type: "flash", misdeal: isMisdeal(s) };
    case "swap":
      return flashedAt(s) < 0 ? { type: "card", to: nextSeat(s)! } : { type: "tuck" };
    case "read":
      return { type: "read", name: nameOf(readings(s)[s.reads].best) };
    case "kill":
      return { type: "muck", seat: s.beaten[0] };
    case "push": {
      if (s.sole !== null) {
        const out = owing(s);
        return out.length > 0 ? { type: "award", seats: out, seat: s.sole } : { type: "push", pot: s.pots.findLastIndex((p) => p > 0), seat: s.sole };
      }
      const part = nextParts(s.payouts).at(-1)!;
      return { type: "push", pot: part.pot, seat: part.seat, ...named(part) };
    }
    case "sweep":
    case "redo":
      return { type: "sweep", cards: onTable(s) };
    case "button":
      return { type: "button", seat: nextButton(s) };
    default:
      return { type: "card", to: nextBoard(s)! };
  }
}

/** The right move takes a card and there is none: the hand cannot be dealt. */
export const ranOut = (s: DealState, a: DealAction) => (a.type === "card" || a.type === "lay") && s.stub.length === 0;

/** What has to be finished before cards or bets may move on. */
const UNFINISHED: Partial<Record<DealStep, DealMistake>> = {
  ante: "anteFirst",
  deal: "dealFirst",
  flash: "flashFirst",
  redo: "redoFirst",
  swap: "swapFirst",
  cards: "dealFirst",
  draw: "drawFirst",
  discard: "discardFirst",
  merge: "mergeFirst",
  bet: "notClosed",
  potSize: "potSizeFirst",
  muck: "muckFirst",
  take: "takeFirst",
  count: "countFirst",
  announce: "announceFirst",
  rule: "ruleFirst",
  early: "earlyFirst",
  return: "returnFirst",
  change: "changeFirst",
  collect: "collectFirst",
  pots: "potsFirst",
  show: "showFirst",
  read: "readFirst",
  kill: "killFirst",
  halve: "halveFirst",
  split: "splitFirst",
  push: "pushFirst",
  sweep: "sweepFirst",
  button: "buttonFirst",
};
/** Why a move that has no place here has to wait. */
const notNow = (s: DealState): DealMistake => (s.step === "tap" ? "tapFirst" : s.step === "burn" ? "burnFirst" : (UNFINISHED[s.step] ?? "roundOver"));

function cardMistake(s: DealState, to: Place): DealMistake | null {
  if (s.draw && s.step === "cards" && typeof to === "number") return "layFirst";
  if ((s.step === "deal" || s.step === "cards") && typeof to === "number") return to === nextSeat(s) ? null : s.table.seats[to].folded ? "foldedSeat" : "wrongSeat";
  if (s.step === "swap" && typeof to === "number") return to === nextSeat(s) ? null : nextSeat(s) === null ? "swapFirst" : "wrongSwap";
  if (s.step === "cards" && to === "burn") return "alreadyBurned";
  const unfinished = UNFINISHED[s.step];
  if (unfinished) return unfinished;
  // In stud and on a draw another card is coming to the player.
  if (typeof to === "number" && s.spec.family === "board") return "dealtAlready";
  if (s.step === "tap") return "tapFirst";
  if (s.step === "place") return "placeFirst";
  if (to === "burn") return s.step !== "burn" ? "alreadyBurned" : s.draw && missing(s) ? "shortFirst" : null;
  if (s.step === "burn") return "burnFirst";
  if (s.step !== "flop" && s.step !== "turn" && s.step !== "river") return "boardFull";
  return to === nextBoard(s) ? null : "wrongBoard";
}

function pushMistake(s: DealState, { pot, seat, half, board }: DealAction & { type: "push" }): DealMistake | null {
  const all = takesAll(s);
  if (all !== null) return seat !== all ? "notWinner" : s.pots[pot] > 0 ? null : (UNFINISHED[s.step] ?? "roundOver");
  if (s.step !== "push") return UNFINISHED[s.step] ?? "roundOver";
  if (pot !== s.payouts[s.payouts.length - 1].pot) return "sideFirst";
  const parts = nextParts(s.payouts);
  if (parts.some((p) => p.seat === seat && p.half === half && p.board === board)) return null;
  // The bottom board's part waits until the top one, cut in halves, is pushed.
  if (board === 2 && !parts.some((p) => p.board === 2)) return "topFirst";
  return parts[0].half ? "notHalfWinner" : parts[0].board ? "notBoardWinner" : "notWinner";
}

function awardMistake(s: DealState, seat: number): DealMistake | null {
  const all = takesAll(s);
  if (all === null) return UNFINISHED[s.step] ?? "roundOver";
  return seat === all ? null : "notWinner";
}

function collectMistake(s: DealState, seats: readonly number[]): DealMistake | null {
  if (maySweep(s)) return null;
  const left = foldedChips(s);
  if (seats.length > 0 && seats.every((i) => left.includes(i) || (i === lastFold(s) && s.front[i] > 0))) return null;
  if (s.step === "return" && seats.every((i) => s.table.seats[i].folded)) return null;
  if (s.step === "take" || (s.step === "muck" && s.front[lastSeat(s)] > 0)) return "onlyFolded";
  // The shortest all-in pulled in first cuts the others by itself.
  if (s.step === "pots") return s.cut || seats.every((i) => shortest(s).includes(i)) ? null : "matchFirst";
  const out = s.front.some((f) => f > 0) && !needsPots(s);
  return s.step === "ante" || s.step === "collect" || (out && (s.step === "show" || s.sole !== null)) ? null : (UNFINISHED[s.step] ?? "roundOver");
}

function scoopMistake(s: DealState, from: Scoop): DealMistake | null {
  if (s.step !== "burn") return notNow(s);
  const now = missing(s);
  return now === from ? null : now ? "burnsFirst" : "enoughCards";
}

function prepMistake(s: DealState, move: PrepMove | "skip"): DealMistake | null {
  const now = PREP[s.prep];
  if (move === "skip" || move === now) return null;
  return now === "riffle" ? "riffleNow" : now === "strip" ? "stripNow" : now === "cut" ? "cutNow" : "shuffleFirst";
}

/** The pot is being cut in a part for each board, not in a high and a low half. */
export const byBoard = (s: DealState) => s.step === "halve" && s.boardOn === null && potParts(s.payouts)[0].board !== undefined;

const WRONG_AMOUNT = { count: "wrongCount", announce: "wrongAnnounce", change: "wrongChange", potSize: "wrongPotSize" } as const;

/** Counting, changing, naming a pot bet and splitting: whether the amounts are right. */
function chipMistake(s: DealState, a: DealAction & { type: "count" | "announce" | "change" | "potSize" | "halve" | "split" }): DealMistake | null {
  if (a.type === "change" && s.late) return a.seat === s.late.seat && a.amount === s.late.chip - s.late.bet ? null : "wrongChange";
  const now = expectedAction(s);
  if (s.step !== a.type) return UNFINISHED[s.step] ?? "roundOver";
  if (a.type !== "split" && a.type !== "halve") return now?.type === a.type && now.seat === a.seat && now.amount === a.amount ? null : WRONG_AMOUNT[a.type];
  const right = a.type === "halve" ? halveShares(s) : splitParts(s).map((p) => p.amount);
  if (a.shares.length === right.length && a.shares.every((n, i) => n === right[i])) return null;
  const sorted = (list: readonly number[]) => [...list].sort((x, y) => x - y).join();
  return sorted(a.shares) === sorted(right) ? (a.type === "split" ? "wrongOdd" : byBoard(s) ? "wrongOddBoard" : "wrongOddHalf") : "wrongSplit";
}

function potsMistake(s: DealState, amounts: readonly number[]): DealMistake | null {
  if (!maySum(s)) return UNFINISHED[s.step] ?? "roundOver";
  const right = rightPots(s);
  return amounts.length === right.length && amounts.every((n, i) => n === right[i]) ? null : "wrongPots";
}

function matchMistake(s: DealState, seat: number): DealMistake | null {
  if (s.step !== "pots" || s.cut) return UNFINISHED[s.step] ?? "roundOver";
  return shortest(s).includes(seat) && !s.table.seats[seat].folded ? null : "notShortest";
}

const FIRST = { muck: "muckFirst", take: "takeFirst", return: "returnFirst", change: "changeFirst", place: "placeFirst", discard: "discardFirst", merge: "mergeFirst" } as const satisfies Partial<Record<Chore, DealMistake>>;
/** Moves that wait for what was put off. */
const WAITS: readonly DealAction["type"][] = ["card", "lay", "scoop", "halve", "split", "push", "award"];

function mistakeFor(s: DealState, a: DealAction): DealMistake | null {
  if (a.type === "prep") return prepMistake(s, a.move);
  if (s.prep < PREP.length) return "shuffleFirst";
  const mistake = ownMistake(s, a);
  const [first] = WAITS.includes(a.type) && (!mistake || mistake === "tapFirst") ? heldUp(s) : [];
  return first ? FIRST[first.chore as keyof typeof FIRST] : mistake;
}

/** Whether the move is right, whatever was put off. */
function ownMistake(s: DealState, a: DealAction): DealMistake | null {
  switch (a.type) {
    case "prep":
    case "pass":
      return notNow(s);
    case "tap": // An extra tap harms nobody.
      return null;
    case "flip":
      return s.step === "flip" ? null : "flopFirst";
    case "spread":
      return s.step === "spread" ? null : "flipFirst";
    case "place":
      return s.step === "place" || s.unplaced ? null : "burnFirst";
    case "card":
      return cardMistake(s, a.to) ?? (a.wild ? "wrongWay" : null);
    case "scoop":
      return scoopMistake(s, a.from);
    case "point":
      if (s.step === "draw") return a.seat === s.turn ? null : s.table.seats[a.seat].folded ? "foldedSeat" : "wrongDraw";
      if (s.step === "bet") return a.seat === s.turn ? null : !isStud(s.spec) || s.street.length > 0 ? "wrongTurn" : studRound(s) === 0 ? "wrongBringIn" : "wrongFirst";
      return s.step === "ante" || s.step === "deal" || s.step === "flash" || s.step === "swap" || s.step === "redo" || s.step === "cards" || s.step === "discard" || s.step === "merge" || s.step === "potSize" || s.step === "muck" || s.step === "take" || s.step === "count" || s.step === "announce" || s.step === "rule" || s.step === "early" || s.step === "pots" || s.step === "read" || s.step === "kill" || s.step === "halve" || s.step === "split" || s.step === "push" ? UNFINISHED[s.step]! : "roundOver";
    case "muck":
      if (s.lying.includes(a.seat) && undone(s).length > 0) return null;
      if (s.step === "potSize") return "potSizeFirst";
      if (s.step === "read") return "readFirst";
      if (s.real && (s.step === "kill" || POT_NEXT.includes(s.step)) && s.shown[a.seat]) return s.beaten.includes(a.seat) ? null : "killWinner";
      return s.step === "muck" && a.seat === lastSeat(s) ? null : "stillIn";
    case "apart":
    case "merge":
      if (undone(s).some((u) => (a.type === "merge" ? u.chore === "merge" : u.chore === "discard" && u.seat === a.seat))) return a.type === "merge" && lateDiscards(s).length > 0 ? "discardFirst" : null;
      return drawMistake(s, a, notNow(s));
    case "lay":
    case "give":
      return drawMistake(s, a, notNow(s));
    case "return":
      if (s.back?.seat === a.seat) return null;
      return s.step === "return" && a.seat === uncalled(s)!.seat ? null : (UNFINISHED[s.step] ?? "roundOver");
    case "collect":
      return a.uncalled ? "returnFirst" : collectMistake(s, a.seats);
    case "show":
      if (!mayShow(s)) return UNFINISHED[s.step] ?? "roundOver";
      return s.shown[a.seat] || a.seat === nextToShow(s) || (allIn(s) && live(s.table).includes(a.seat)) ? null : "wrongShow";
    case "count":
    case "announce":
    case "change":
    case "potSize":
    case "halve":
    case "split":
      return chipMistake(s, a);
    case "rule":
    case "early": {
      const right = expectedAction(s)!;
      if (s.step !== a.type || a.seat !== s.turn) return notNow(s);
      if (a.type === "early") return a.stands === holds(s) ? null : "wrongEarly";
      return right.type === "rule" && right.as === a.as && right.to === a.to ? null : "wrongRule";
    }
    case "flash":
      return s.step !== "flash" ? notNow(s) : a.misdeal === isMisdeal(s) ? null : "wrongFlash";
    case "tuck":
      return s.step === "swap" && flashedAt(s) >= 0 ? null : notNow(s);
    case "read":
      return s.step !== "read" ? notNow(s) : a.name === nameOf(readings(s)[s.reads].best) ? null : "wrongRead";
    case "pots":
      return potsMistake(s, a.amounts);
    case "match":
      return matchMistake(s, a.seat);
    case "push":
      return pushMistake(s, a);
    case "award":
      return awardMistake(s, a.seat);
    case "sweep":
      return s.step === "sweep" || s.step === "redo" ? null : (UNFINISHED[s.step] ?? "handNotOver");
    case "button":
      if (s.step !== "button") return UNFINISHED[s.step] ?? "handNotOver";
      return a.seat === nextButton(s) ? null : "wrongButton";
  }
}

/** Somebody still in is all in: the hands are opened together, in any order. */
export const allIn = (s: DealState) => live(s.table).some((i) => s.table.seats[i].allIn);
/** All in with cards to come: no more betting, only the board. */
const runOut = (s: DealState) => s.shown.some(Boolean) || canBet(s.table).length < 2;

function afterOpen(s: DealState): DealState {
  if (runOut(s)) return !cardsOut(s) ? { ...s, step: "burn" } : isStud(s.spec) ? { ...s, step: "show" } : toPush(s);
  if (isStud(s.spec)) return { ...s, ...openStud(s), street: [], step: "bet" };
  const table = openStreet(s.table);
  return { ...s, table, street: [], turn: nextToAct(table, s.button), step: "bet" };
}

/** The next player says how many cards they change; when all have, the new ones are dealt. Nobody wants any: there is nothing to burn for. */
function goOnDrawing(s: DealState): DealState {
  const turn = nextToDraw(s);
  if (turn !== null) return { ...s, turn, step: "draw" };
  return standsPat(s) ? afterDraw({ ...s, turn }) : { ...s, turn, step: "burn" };
}
/** Everybody has their new cards. All in, the draws go on without betting, and the hands stay down: there are cards to choose. */
function afterDraw(s: DealState): DealState {
  if (runOut(s)) return cardsOut(s) ? { ...s, step: "show" } : beginDraw(s);
  const table = openDrawStreet(s);
  return { ...s, table, street: [], turn: nextToAct(table, s.button), step: "bet" };
}

/** The street goes on on the other board, or it is over. */
const opened = (s: DealState): DealState => (streetDone(s) ? afterOpen(s) : { ...s, step: streetStep(s) });

const toPush = (s: DealState): DealState => toRead({ ...s, payouts: payouts(s) });

/** The winners are settled: on to the pots. */
const toPots = (s: DealState): DealState => (s.sole !== null ? { ...s, step: "push" } : openPot(s));
/** A real table: the best hands are read out first, then those that win nothing go into the muck. */
function toRead(s: DealState): DealState {
  if (!s.real || !cardsOut(s) || live(s.table).length < 2) return toPots(s);
  const winners = new Set(everything(s).map((p) => p.seat));
  return { ...s, step: "read", reads: 0, beaten: live(s.table).filter((i) => !winners.has(i)) };
}
const toKill = (s: DealState): DealState => (s.beaten.length > 0 ? { ...s, step: "kill" } : toPots(s));

/** The bets are in: the hand is won, is shown down, or goes to the next cards. */
function afterBets(s: DealState): DealState {
  if (live(s.table).length === 1) return toPush(s);
  // The hands may have been shown before the bets came in.
  if (cardsOut(s) || (runOut(s) && !s.draw)) return nextToShow(s) === null ? toPush(s) : { ...s, step: "show" };
  return { ...s, step: "tap" };
}

/** The bets make a new side pot. */
const needsPots = (s: DealState) => live(s.table).length > 1 && potsOf(gathered(s)).length > Math.max(s.pots.length, 1);
/** The bets are pulled in, over one pot or more. */
const toCollect = (s: DealState): DealState => (needsPots(s) ? nextPot({ ...s, pots: s.pots.length > 0 ? s.pots : [0], step: "pots" }) : { ...s, step: "collect" });
/** All bets are called: change is given before they are pulled in. */
const gather = (s: DealState): DealState => (s.over ? { ...s, step: "change" } : toCollect(s));

/** On to the pot the bets left belong to. When all of them go in whole there is nothing to cut. */
function nextPot(s: DealState): DealState {
  const right = potsOf(gathered(s)).map((p) => p.amount);
  if (s.front.every((f) => f === 0)) return afterBets({ ...s, pots: right, cut: null });
  const part = due(s);
  const k = s.pots.length - 1;
  // Full: what a folded player had put in above this pot goes along to the next one.
  if (part.every((n) => n === 0)) return nextPot({ ...s, pots: [...s.pots.slice(0, k), right[k], s.pots[k] - right[k]] });
  // The shortest all-in may be in already, when the hands were shown before the other bets: nobody is left to cut them to.
  const whole = s.front.some((f, i) => f > 0 && part[i] === f && !s.table.seats[i].folded);
  return { ...s, cut: !whole || part.every((n, i) => n === s.front[i]) ? part : null };
}

/** The cut part of these bets goes into the pot being made. */
function collectCut(s: DealState, seats: readonly number[]): DealState {
  const cut = s.cut ?? due(s);
  const take = (i: number) => (seats.includes(i) ? cut[i] : 0);
  const taken = seats.reduce((n, i) => n + cut[i], 0);
  const next = { ...s, cut: cut.map((n, i) => n - take(i)), paid: s.paid.map((p, i) => p + take(i)), front: s.front.map((f, i) => f - take(i)), pots: s.pots.map((p, k) => (k === s.pots.length - 1 ? p + taken : p)) };
  // Folded chips alone say nothing about the shortest all-in.
  return next.cut.every((n) => n === 0) || (!s.cut && seats.every((i) => s.table.seats[i].folded)) ? nextPot(next) : next;
}

/** After a player acts (and any folded cards are gone): the next player, or the end of the round. */
function goOn(s: DealState): DealState {
  const turn = nextToAct(s.table, lastSeat(s));
  if (turn !== null) return { ...s, turn, step: "bet" };
  const over = { ...s, turn };
  if (over.front.every((f) => f === 0)) return afterBets(over);
  return uncalled(over) ? { ...over, step: "return" } : gather(over);
}

/** The one chip a player could call with instead of `put`. */
function oneChip(s: DealState, seat: number, action: NLAction, put: number): DealState["over"] {
  if (action.kind !== "call" || s.front[seat] > 0) return null;
  const chip = [1000, 5000].find((c) => c > put);
  return chip !== undefined && s.stacks[seat] >= chip ? { seat, chip } : null;
}

/** The turns of a hand dealt right at which the last player to call could do it with one big chip and say nothing: that is a call (TDA), with change to come. */
export function bigChipTurns(start: DealState): number[] {
  const turns: number[] = [];
  let s = start;
  for (let a = expectedAction(s); a && !ranOut(s, a); a = expectedAction(s)) {
    const next = perform(s, a).state;
    if (next.turns > s.turns && next.step !== "bet") {
      const action = next.street[next.street.length - 1];
      if (oneChip(s, action.seat, action, s.stacks[action.seat] - next.stacks[action.seat])) turns.push(s.turns);
    }
    s = next;
  }
  return turns;
}

/** A player who does not keep to the rules has to be answered first. */
function pointAt(s: DealState, seat: number): DealState {
  const x = s.real ? s.surprise : null;
  if (x?.kind === "silent" && x.turn === s.turns) return { ...s, step: "rule" };
  if (x?.kind === "early" && x.due === s.turns) return { ...s, step: "early" };
  return acted(s, seat);
}
/** A pot bet waits for the dealer to say how much it is; anything else is done at once. */
function acted(s: DealState, seat: number): DealState {
  const action = decide(s, seat);
  return saysPot(s, action) ? { ...s, step: "potSize" } : played(s, action);
}

/** `said`: the dealer has named the amount already. */
function played(s: DealState, action: NLAction, said = false): DealState {
  const { seat } = action;
  const table = playAt(s.table, action);
  const put = table.seats[seat].committed - s.table.seats[seat].committed;
  const add = (list: readonly number[], n: number) => list.map((v, i) => (i === seat ? v + n : v));
  const next = { ...s, table, stacks: add(s.stacks, -put), front: add(s.front, put), street: [...s.street, action], turns: s.turns + 1, over: s.turns === s.bigChip ? oneChip(s, seat, action, put) : null };
  if (action.kind === "fold") return { ...next, step: "muck" };
  // With more betting to come the chip could be raised or folded before the change: only the call that ends the round.
  const on = goOn(next).step === "bet" ? goOn({ ...next, over: null }) : goOn(next);
  // The next player wants to know how much the first all-in of the hand is.
  const asked = !s.counted && action.kind === "allIn" && table.seats[seat].committed > s.table.round.currentBet && on.step === "bet";
  if (asked) return { ...on, counted: true, step: "count" };
  // Limit bets have one size: there is nothing to read.
  const read = s.real && !said && s.spec.betting !== "FL" && on.step === "bet" && table.round.currentBet > s.table.round.currentBet;
  return read ? { ...on, step: "announce" } : on;
}

/** The chips nobody called, back behind the player who bet them. */
function takeBack(s: DealState): DealState {
  const { seat, amount } = uncalled(s)!;
  const front = s.front.map((f, i) => (i === seat ? f - amount : f));
  const table = { ...s.table, seats: s.table.seats.map((t, i) => (i === seat ? { ...t, committed: t.committed - amount } : t)) };
  return { ...s, table, front, stacks: s.stacks.map((v, i) => (i === seat ? v + amount : v)) };
}

function giveBack(s: DealState): DealState {
  const next = takeBack(s);
  // Nobody called any of it: there is nothing to pull in.
  return next.front.every((f) => f === 0) ? afterBets(next) : gather(next);
}

function collect(s: DealState, seats: readonly number[]): DealState {
  if (s.step === "pots") return collectCut(s, seats);
  const take = (i: number) => (seats.includes(i) ? s.front[i] : 0);
  if (s.bigAnte) {
    const blinds = s.table.seats.map((t) => t.committed);
    const ante = s.front.reduce((a, b) => a + b, 0);
    return { ...s, bigAnte: false, dead: ante, pots: [ante], front: blinds, stacks: s.stacks.map((v, i) => v - blinds[i]), step: "deal" };
  }
  const next = { ...s, paid: s.paid.map((p, i) => p + take(i)), front: s.front.map((f, i) => f - take(i)) };
  const taken = seats.reduce((n, i) => n + s.front[i], 0);
  const pots = s.pots.length > 0 ? s.pots : [0];
  const joined = { ...next, pots: pots.map((p, k) => (k === pots.length - 1 ? p + taken : p)) };
  if (s.step === "take") return seats.includes(lastSeat(s)) ? goOn(joined) : joined;
  if (foldedChips(s).length > 0 && s.step !== "muck") return joined;
  if (s.step === "ante") return next.front.some((f) => f > 0) ? joined : { ...joined, step: "deal" };
  // Everything goes to one player anyway, or the betting goes on once the cards are mucked.
  if (s.sole !== null || (s.step === "muck" && !closed(s)) || next.front.some((f) => f > 0)) return joined;
  const all = { ...next, pots: potsOf(next).map((p) => p.amount) };
  return s.step === "muck" ? all : afterBets(all);
}

function show(s: DealState, seat: number): DealState {
  const next: DealState = { ...s, cut: null, shown: s.shown.map((v, i) => v || i === seat) };
  if (nextToShow(next) !== null) return { ...next, step: "show" };
  if (!cardsOut(next)) return toCards(next);
  return next.front.some((f) => f > 0) ? toAward(next) : toPush(next);
}

/** On to the next street. The card that turned over on the deal is the burn for the first one. */
const toCards = (s: DealState): DealState => ({ ...s, step: s.exposed.length > 0 && s.board.length === 0 ? streetStep(s) : "burn" });

/** Every bet counted as if it lay in the pots. */
const everything = (s: DealState) => payouts({ ...s, paid: s.paid.map((p, i) => p + s.front[i]) });

/** Shown with the bets still out: one winner gets them as they lie, for several they have to be in the pots first. */
function toAward(s: DealState): DealState {
  const winners = new Set(everything(s).map((p) => p.seat));
  return winners.size === 1 ? toRead({ ...s, sole: [...winners][0] }) : toCollect(s);
}

/** Pots and bets on their way to the one winner; the last of them ends the hand, as if all bets had gone through the pots. */
function awarded(s: DealState): DealState {
  if (s.pots.some((p) => p > 0) || owing(s).length > 0) return s;
  const own = uncalled(s) ? takeBack(s) : s;
  const paid = own.paid.map((p, i) => p + own.front[i]);
  return { ...own, sole: null, won: everything(own).reverse(), pots: potsOf({ ...own, paid }).map(() => 0), paid, stacks: own.stacks.map((v, i) => v + own.front[i]), front: own.front.map(() => 0), step: "sweep" };
}

function award(s: DealState, seats: readonly number[], seat: number): DealState {
  // The winner's own chips are theirs already.
  const given = (i: number) => (i !== seat && seats.includes(i) ? s.front[i] : 0);
  const total = s.front.reduce((n, _, i) => n + given(i), 0);
  return awarded({ ...s, sole: seat, step: "push", front: s.front.map((f, i) => f - given(i)), paid: s.paid.map((p, i) => p + given(i)), stacks: s.stacks.map((v, i) => (i === seat ? v + total : v)) });
}

function push(s: DealState, { pot, seat, half, board }: DealAction & { type: "push" }): DealState {
  if (takesAll(s) !== null) return awarded({ ...s, sole: seat, step: "push", pots: s.pots.map((p, k) => (k === pot ? 0 : p)), stacks: s.stacks.map((v, i) => (i === seat ? v + s.pots[pot] : v)) });
  const part = s.payouts.find((p) => p.pot === pot && p.seat === seat && p.half === half && p.board === board)!;
  const left = s.payouts.filter((p) => p !== part);
  const next: DealState = { ...s, payouts: left, won: [...s.won, part], pots: s.pots.map((p, k) => (k === pot ? p - part.amount : p)), stacks: s.stacks.map((v, i) => (i === seat ? v + part.amount : v)) };
  if (left.length === 0) return { ...next, step: "sweep" };
  return nextParts(s.payouts).length > 1 ? next : openPot(next);
}

function dealCard(s: DealState, to: Place, front?: boolean): DealState {
  const [card, ...stub] = s.stub;
  if (to === "burn") {
    const burned = { ...s, stub, burns: [...s.burns, card] };
    if (s.spec.family === "board") return { ...burned, step: streetStep(s) };
    if (s.draw) return { ...burned, step: "cards" };
    // The last card comes face down to open hands too.
    const last = s.shown.some(Boolean) && live(s.table).every((i) => s.hands[i].length === s.spec.holeCards - 1);
    return { ...burned, step: "cards", ...(last && { laidOpen: true, shown: s.shown.map(() => false) }) };
  }
  if (isBoard(to)) {
    const cards = [...s[to], card];
    const next = { ...s, stub, [to]: cards };
    if (cards.length <= 3) return { ...next, step: cards.length < 3 ? "flop" : "flip" };
    return front ? { ...next, step: "place" } : opened(next);
  }
  const dealt = { ...s, stub, hands: s.hands.map((h, i) => (i === to ? [...h, card] : h)) };
  const x = s.real && s.step === "deal" ? s.surprise : null;
  if (x?.kind === "flash" && x.cards.includes(dealtOut(s))) return { ...dealt, exposed: [...s.exposed, card], step: "flash" };
  return afterCard(dealt);
}

function afterCard(dealt: DealState): DealState {
  if (nextSeat(dealt) !== null) return dealt;
  if (dealt.exposed.length > 0 && (dealt.step !== "swap" || flashedAt(dealt) >= 0)) return { ...dealt, step: "swap" };
  if (isStud(dealt.spec)) return afterOpen(dealt);
  // The big blind has the last word before the flop.
  return { ...dealt, turn: nextToAct(dealt.table, (smallBlind(dealt.players, dealt.button) + 1) % dealt.players), surprise: dealt.surprise?.kind === "flash" ? null : dealt.surprise, step: "bet" };
}

/** A misdeal: the blinds and the button stay, the deck is shuffled, and the hand is dealt from the start (TDA 37-C). */
function dealtAgain(s: DealState): DealState {
  const prep = PREP.indexOf("riffle");
  return { ...s, stub: (s.surprise as Surprise & { kind: "flash" }).again!, hands: s.hands.map(() => []), swept: [], exposed: [], surprise: null, prep, step: PREP[prep] };
}

function applied(s: DealState, a: DealAction): DealState {
  switch (a.type) {
    case "prep": {
      const prep = a.move === "skip" ? PREP.length : s.prep + 1;
      return { ...s, prep, step: PREP[prep] ?? firstStep(s) };
    }
    case "tap":
      return s.step === "tap" || tapCounts(s) ? { ...s, tapped: true } : s;
    case "scoop":
      return scoop(s, a.from);
    case "flip":
      return { ...s, step: "spread" };
    case "spread":
      return opened(s);
    case "place":
      return s.unplaced ? { ...s, unplaced: false } : opened(s);
    case "card":
      return dealCard(s, a.to, a.front);
    case "point": {
      if (s.step !== "draw") return pointAt(s, a.seat);
      return goOnDrawing(throwIn(s, a.seat, throws(s, a.seat)));
    }
    case "potSize":
      return played(s, decide(s, a.seat), true);
    case "rule":
      return played({ ...s, surprise: null }, a.as === "raise" ? { seat: a.seat, kind: "raise", to: a.to } : { seat: a.seat, kind: "call" }, true);
    case "early":
      return acted({ ...s, surprise: null, step: "bet" }, a.seat);
    case "flash":
      return a.misdeal ? { ...s, step: "redo" } : afterCard({ ...s, step: "deal" });
    case "tuck":
      return afterCard({ ...s, hands: s.hands.map((h) => h.filter((c) => !s.exposed.includes(c))), burns: s.exposed });
    case "muck":
      if (s.lying.includes(a.seat)) return { ...s, lying: s.lying.filter((i) => i !== a.seat) };
      if (s.beaten.includes(a.seat)) {
        const next = { ...s, beaten: s.beaten.filter((i) => i !== a.seat), killed: [...s.killed, a.seat] };
        return s.step === "kill" ? toKill(next) : next;
      }
      // What the player had bet goes in before anybody else acts.
      return s.front[a.seat] > 0 && !closed(s) ? { ...s, step: "take" } : goOn(s);
    case "lay":
    case "give":
      return fill(s, a);
    case "apart": {
      if (DRAWING.includes(s.step)) return fill(s, a);
      // The draw is over: beside the muck or into it is the same now.
      const { step, turn } = s;
      const taken = { ...fill(s, a), step, turn };
      return a.muck && taken.draw!.loose.every((l) => l.length === 0) ? fill(taken, { type: "merge" }) : taken;
    }
    case "merge":
      return DRAWING.includes(s.step) ? afterDraw(fill(s, a)) : fill(s, a);
    case "count":
    case "announce":
      return { ...s, step: "bet" };
    case "read": {
      const next = { ...s, reads: s.reads + 1 };
      return next.reads < readings(s).length ? next : toKill(next);
    }
    case "change":
      return s.late ? { ...s, late: null } : toCollect({ ...s, over: null });
    case "halve":
      return byBoard(s) ? openBoard(s) : cutShares(s);
    case "split":
      return cutShares(s, named({ half: s.half, board: s.boardOn }));
    case "pots":
      return afterBets({ ...gathered(s), cut: null, pots: [...s.pots.slice(0, -1), ...a.amounts] });
    case "match":
      return { ...s, cut: due(s) };
    case "return":
      return s.back ? { ...s, back: null } : giveBack(s);
    case "collect":
      return collect(s, a.seats);
    case "show":
      return show(s, a.seat);
    case "push":
      return push(s, a);
    case "award":
      return award(s, a.seats, a.seat);
    case "sweep": {
      const next = { ...s, swept: [...s.swept, ...onTable(s).filter((c) => a.cards.includes(c))] };
      if (s.step === "redo") return onTable(next).length > 0 ? next : dealtAgain(next);
      return onTable(next).length > 0 ? next : { ...next, step: isStud(s.spec) || s.moved ? "done" : "button" };
    }
    case "button":
      return onTable(s).length > 0 ? { ...s, button: a.seat, moved: true, step: "sweep" } : { ...s, button: a.seat, step: "done" };
    case "pass":
      return s;
  }
}
/** Tapped, with nothing left to do: on to the next cards. It may have been tapped before the rest was done. */
function apply(s: DealState, a: DealAction): DealState {
  const next = applied(s, a);
  if (next.step !== "tap" || !next.tapped || undone(next).length > 0) return next;
  const on = { ...next, tapped: false };
  return s.draw ? beginDraw(on) : toCards(on);
}

/** The chore the hand is at. Bets still to be cut to an all-in are none: that decides the pots. */
export const choreNow = (s: DealState): Chore | null => (s.prep < PREP.length || (s.step === "pots" && !s.cut) ? null : (CHORES.find((c) => c === s.step) ?? null));

/** The hand with the chore it is at left for later; null when it cannot wait. */
export function putOff(s: DealState): DealState | null {
  switch (choreNow(s)) {
    case "muck": {
      const seat = lastSeat(s);
      const next = { ...s, lying: [...s.lying, seat] };
      return s.front[seat] > 0 && !closed(s) ? { ...next, step: "take" } : goOn(next);
    }
    case "take":
      return goOn(s);
    // The moment is over once the next player has acted.
    case "count":
    case "announce":
      return { ...s, step: "bet" };
    case "return":
      return giveBack({ ...s, back: uncalled(s) });
    case "change":
      return toCollect({ ...s, over: null, late: { ...s.over!, bet: s.front[s.over!.seat] } });
    case "place":
      return opened({ ...s, unplaced: true });
    // All in, the next draw begins at once.
    case "discard":
      return nextSeat(s) === null && (cardsOut(s) || !runOut(s)) ? { ...s, turn: null, step: "merge" } : null;
    case "merge":
      return cardsOut(s) || !runOut(s) ? afterDraw(s) : null;
    case "read":
      return toKill(s);
    case "kill":
      return toPots(s);
    case "sweep":
      return s.moved || isStud(s.spec) ? null : { ...s, step: "button" };
    default:
      return null;
  }
}

/** The hand with one chore after the other done, up to the next step that is none. */
function* withoutChores(s: DealState): Generator<DealState> {
  let now = s;
  while (choreNow(now)) yield (now = apply(now, expectedAction(now)!));
}

/** A tap now is the one before the next cards: only chores are still to be done. */
export function tapCounts(s: DealState): boolean {
  if (s.tapped || s.step === "tap") return false;
  for (const state of withoutChores(s)) if (state.step === "tap") return true;
  return false;
}

/** Who may be given everything now, or once the chores are done. */
export function takesAllSoon(s: DealState): number | null {
  const now = takesAll(s);
  if (now !== null) return now;
  for (const state of withoutChores(s)) if (takesAll(state) !== null) return takesAll(state);
  return null;
}

/** What says no more than that a chore is to be done first. */
const CHORE_FIRST: readonly DealMistake[] = ["anteFirst", "muckFirst", "takeFirst", "countFirst", "announceFirst", "returnFirst", "changeFirst", "collectFirst", "potsFirst", "tapFirst", "placeFirst", "discardFirst", "mergeFirst", "readFirst", "killFirst", "sweepFirst"];

export function perform(s: DealState, a: DealAction): DealOutcome {
  const chore = choreNow(s);
  if (a.type === "pass") {
    const state = putOff(s);
    return state && chore ? { state, mistake: null, skipped: [chore] } : { state: s, mistake: notNow(s) };
  }
  const first = mistakeFor(s, a);
  if (!first) return { state: apply(s, a), mistake: null };
  let last = first;
  const skipped: Chore[] = [];
  for (let now = s, next = putOff(now); next; next = putOff(now)) {
    skipped.push(choreNow(now)!);
    now = next;
    const mistake = mistakeFor(now, a);
    if (!mistake) return { state: apply(now, a), mistake: null, skipped };
    last = mistake;
  }
  // Only a chore was in the way: what is wrong is what would be wrong without it, unless that is another chore.
  const waits = CHORE_FIRST.includes(first) && !CHORE_FIRST.includes(last);
  // The pot to be cut is not the next thing to do while the hands are not read or cleared away.
  if ((first === "readFirst" || first === "killFirst") && (last === "halveFirst" || last === "splitFirst")) return { state: s, mistake: first };
  return { state: s, mistake: waits && (last !== "roundOver" || a.type === "point") ? last : first };
}
