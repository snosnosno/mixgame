import { postflopRound, preflopRound, type NLTable } from "@/poker/betting/noLimit";

export const BLINDS = { small: 100, big: 200 };

/** Heads-up the button posts the small blind (house rules). */
export const smallBlind = (players: number, button: number) => (players === 2 ? button : (button + 1) % players);

/** The first round, with the blinds out if the game has any. Seats are the seats at the table. */
export function openTable(players: number, button: number, blinds: typeof BLINDS | null = BLINDS): NLTable {
  const small = smallBlind(players, button);
  const big = (small + 1) % players;
  return {
    round: preflopRound(BLINDS.big),
    seats: Array.from({ length: players }, (_, i) => ({ committed: !blinds ? 0 : i === small ? blinds.small : i === big ? blinds.big : 0, actedAt: null, allIn: false, folded: false })),
  };
}

export const openStreet = (t: NLTable): NLTable => ({ round: postflopRound(BLINDS.big), seats: t.seats.map((s) => ({ ...s, committed: 0, actedAt: null })) });

/** Seats still in the hand. */
export const live = (t: NLTable) => t.seats.flatMap((s, i) => (s.folded ? [] : [i]));
/** Seats that still have chips to bet. */
export const canBet = (t: NLTable) => live(t).filter((i) => !t.seats[i].allIn);

/** The next seat to act going round from `after`, or null when the round is over. */
export function nextToAct(t: NLTable, after: number): number | null {
  if (live(t).length < 2) return null;
  const able = canBet(t);
  const n = t.seats.length;
  for (let k = 1; k <= n; k++) {
    const seat = (after + k) % n;
    const { committed, actedAt } = t.seats[seat];
    // With everybody else all in there is nobody to bet against: only a bet still to be called is left.
    if (able.includes(seat) && (committed < t.round.currentBet || (actedAt === null && able.length > 1))) return seat;
  }
  return null;
}
