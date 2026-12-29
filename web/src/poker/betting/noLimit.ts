/**
 * No-limit raise sizing and re-opening (APT poker rules + TDA Rules 45 and 49).
 *
 * - APT / TDA 45-A: a raise must be at least the largest prior full bet or raise of the round; the
 *   first bet is at least the big blind. Example (06-house-rules): blinds 100/200, raise to 500
 *   (a 300 raise) → the next raise is to at least 800.
 * - TDA 49-A: an all-in (or several short all-ins together) totalling less than a full bet or raise
 *   does not reopen the betting for players who already acted and are not facing at least a full
 *   bet or raise when the action returns to them. After short all-ins the minimum raise is still
 *   the last full bet or raise.
 *
 * Amounts are round totals ("raise to"), as dealers announce them.
 */
export interface NoLimitRound {
  /** The highest total bet on this round (preflop starts at the big blind, postflop at 0). */
  currentBet: number;
  /** Size of the last full bet or raise (starts at the big blind). Short all-ins leave it alone. */
  lastRaiseSize: number;
  bigBlind: number;
}

/** The smallest total a player may raise (or bet) to. */
export function minRaiseTo({ currentBet, lastRaiseSize, bigBlind }: NoLimitRound): number {
  return currentBet + Math.max(lastRaiseSize, bigBlind);
}

/** The round after a player raises to `raiseTo` (must be a legal full raise). */
export function afterRaise(round: NoLimitRound, raiseTo: number): NoLimitRound {
  if (raiseTo < minRaiseTo(round)) throw new Error(`Raise to ${raiseTo} is below the minimum ${minRaiseTo(round)}`);
  return { ...round, currentBet: raiseTo, lastRaiseSize: raiseTo - round.currentBet };
}

/** Preflop starting state for blinds sb/bb. */
export function preflopRound(bigBlind: number): NoLimitRound {
  return { currentBet: bigBlind, lastRaiseSize: bigBlind, bigBlind };
}

/** Postflop starting state: no bet yet; the smallest bet is the big blind. */
export function postflopRound(bigBlind: number): NoLimitRound {
  return { currentBet: 0, lastRaiseSize: bigBlind, bigBlind };
}

// ── A whole betting round, seat by seat ──

export type NLActionKind = "bet" | "raise" | "call" | "check" | "fold" | "allIn" | "bringIn" | "complete";

export interface NLAction {
  seat: number;
  kind: NLActionKind;
  /** Round total for bet / raise / allIn (an all-in may be below, equal to or above the current bet). */
  to?: number;
}

export interface NLSeat {
  /** Chips put in on this round (blinds included). */
  committed: number;
  /** The current bet when this seat last acted; null = has not acted on this round (blinds have not). */
  actedAt: number | null;
  allIn: boolean;
  folded: boolean;
}

export interface NLTable {
  round: NoLimitRound;
  seats: NLSeat[];
}

/** What an all-in or raise to `to` does to the round. */
export type RaiseEffect = "call" | "full" | "short";

export function raiseEffect(round: NoLimitRound, to: number): RaiseEffect {
  if (to <= round.currentBet) return "call";
  return to >= minRaiseTo(round) ? "full" : "short";
}

/**
 * Starts a round with `players` seats. Preflop, seat 0 posts the small blind and seat 1 the big
 * blind (heads-up too); posting is not acting, so both still have their option.
 */
export function startTable(players: number, blinds: { small: number; big: number }, street: "preflop" | "postflop"): NLTable {
  if (players < 2) throw new Error("A betting round needs at least two players");
  const seats: NLSeat[] = Array.from({ length: players }, () => ({ committed: 0, actedAt: null, allIn: false, folded: false }));
  if (street === "postflop") return { round: postflopRound(blinds.big), seats };
  seats[0].committed = blinds.small;
  seats[1].committed = blinds.big;
  return { round: preflopRound(blinds.big), seats };
}

/** Amount this seat must add to call. */
export const toCall = (t: NLTable, seat: number) => Math.max(0, t.round.currentBet - t.seats[seat].committed);

/**
 * May this seat raise when it is their turn? Someone who has not acted may always raise.
 * Someone who acted may raise only when facing at least a full bet or raise since then (TDA 49-A).
 */
export function canRaise(t: NLTable, seat: number): boolean {
  const s = t.seats[seat];
  if (s.folded || s.allIn) return false;
  if (s.actedAt === null) return true;
  return t.round.currentBet - s.actedAt >= t.round.lastRaiseSize;
}

/** How much more the bet went up since this seat last acted (0 if it has not acted). */
export const facedIncrease = (t: NLTable, seat: number) => {
  const at = t.seats[seat].actedAt;
  return at === null ? 0 : t.round.currentBet - at;
};

/** Applies one action. Throws on an illegal action, so scenario generators cannot build a wrong deal. */
export function act(t: NLTable, a: NLAction): NLTable {
  const seats = t.seats.map((s) => ({ ...s }));
  const s = seats[a.seat];
  if (!s || s.folded || s.allIn) throw new Error(`Seat ${a.seat} cannot act`);
  let round = t.round;
  switch (a.kind) {
    case "fold":
      s.folded = true;
      break;
    case "check":
      if (s.committed !== round.currentBet) throw new Error("Cannot check facing a bet");
      break;
    case "call":
      if (round.currentBet === s.committed) throw new Error("Nothing to call");
      s.committed = round.currentBet;
      break;
    case "bet":
    case "raise": {
      const to = a.to ?? NaN;
      if (a.kind === "bet" && round.currentBet !== 0) throw new Error("Use raise when facing a bet");
      if (a.kind === "raise" && round.currentBet === 0) throw new Error("Use bet when nobody has bet");
      if (!canRaise(t, a.seat)) throw new Error(`Seat ${a.seat} may not raise: the betting was not reopened`);
      round = afterRaise(round, to);
      s.committed = to;
      break;
    }
    case "allIn": {
      const to = a.to ?? NaN;
      if (!(to > s.committed)) throw new Error("An all-in must add chips");
      const effect = raiseEffect(round, to);
      if (effect !== "call" && !canRaise(t, a.seat)) throw new Error(`Seat ${a.seat} may not raise: the betting was not reopened`);
      if (effect === "full") round = afterRaise(round, to);
      else if (effect === "short") round = { ...round, currentBet: to };
      s.committed = to;
      s.allIn = true;
      break;
    }
    case "bringIn":
    case "complete":
      throw new Error("Only limit stud has a bring-in (limitRound.ts)");
  }
  s.actedAt = round.currentBet;
  return { round, seats };
}

/** Applies actions in order. */
export const actAll = (t: NLTable, actions: readonly NLAction[]) => actions.reduce(act, t);
