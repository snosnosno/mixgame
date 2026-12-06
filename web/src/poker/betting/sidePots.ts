/**
 * Main pot and side pots (06-house-rules §1 "올인·사이드팟"): a player all in is eligible only up to
 * what they put in; chips bet beyond that make a side pot, one more for every all-in level.
 *
 * Input is what each player put in over the whole hand (chips in front plus earlier streets).
 * 1. Uncalled bet: if one player put in more than anybody else (folded players included), the
 *    excess was never called and goes back to that player before any pot is made.
 * 2. Levels: the distinct amounts of the players still in (not folded), lowest first.
 * 3. Pot k collects, from every player, what they put in between level k-1 and level k (folded
 *    players' chips are dead money and fill the layers they reach). Eligible: the players still in
 *    who reached level k.
 * 4. Dead money above the highest level (only possible when folded players out-bet everyone still
 *    in, which the uncalled-bet step normally prevents) is added to the last pot.
 */
export interface Contribution {
  /** Total chips put in this hand. */
  amount: number;
  /** Folded: the chips stay in the pot, but the player is eligible for nothing. */
  folded?: boolean;
}

export interface PotPart {
  seat: number;
  amount: number;
}

export interface Pot {
  /** Chips in this pot. */
  amount: number;
  /** Players who can win it (still in and reached `level`), in seat order. */
  eligible: number[];
  /** Contribution level that closes this pot, and the level of the pot below it (0 for the main pot). */
  from: number;
  level: number;
  /** Players who paid the whole layer (level − from), folded ones included. */
  full: number[];
  /** Players who paid part of the layer (folded players with less than `level`), plus dead money from above the top level. */
  partial: PotPart[];
}

export interface SidePotResult {
  /** Main pot first, then side pots in order. */
  pots: Pot[];
  /** Uncalled excess handed back before the pots are made (null if none). */
  returned: PotPart | null;
  /** Everything put in, returned chips included. */
  total: number;
}

export function buildPots(contributions: readonly Contribution[]): SidePotResult {
  for (const c of contributions) if (!(Number.isInteger(c.amount) && c.amount >= 0)) throw new Error(`Bad contribution ${c.amount}`);
  const total = contributions.reduce((s, c) => s + c.amount, 0);
  const amounts = contributions.map((c) => c.amount);

  // 1. The top contributor's chips above the second-highest were never called.
  let returned: PotPart | null = null;
  if (amounts.length > 0) {
    const top = Math.max(...amounts);
    const topSeats = amounts.flatMap((a, i) => (a === top ? [i] : []));
    if (topSeats.length === 1 && top > 0) {
      const second = Math.max(0, ...amounts.filter((_, i) => i !== topSeats[0]));
      returned = { seat: topSeats[0], amount: top - second };
      amounts[topSeats[0]] = second;
    }
  }

  // 2. Levels of the players still in.
  const live = contributions.flatMap((c, i) => (c.folded || amounts[i] === 0 ? [] : [i]));
  const levels = [...new Set(live.map((i) => amounts[i]))].sort((a, b) => a - b);

  // 3. One pot per level.
  const pots: Pot[] = [];
  let from = 0;
  for (const level of levels) {
    const full: number[] = [];
    const partial: PotPart[] = [];
    let amount = 0;
    amounts.forEach((a, seat) => {
      const part = Math.min(a, level) - Math.min(a, from);
      if (part <= 0) return;
      amount += part;
      if (part === level - from) full.push(seat);
      else partial.push({ seat, amount: part });
    });
    pots.push({ amount, eligible: live.filter((i) => amounts[i] >= level), from, level, full, partial });
    from = level;
  }

  // 4. Dead money above the top level joins the last pot (or is the only "pot" if nobody is still in).
  const above = amounts.map((a, seat) => ({ seat, amount: a - Math.min(a, from) })).filter((p) => p.amount > 0);
  if (above.length > 0) {
    const extra = above.reduce((s, p) => s + p.amount, 0);
    const last = pots.at(-1);
    if (last) {
      last.amount += extra;
      last.partial.push(...above);
    } else pots.push({ amount: extra, eligible: [], from: 0, level: Math.max(...above.map((p) => p.amount)), full: [], partial: above });
  }
  return { pots, returned, total };
}
