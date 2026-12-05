/**
 * Pot-limit math shared by the calculator and the pot game.
 *
 * POT! (the maximum a player may raise to) = current pot + call amount x 2,
 * where "current pot" includes every chip already in the middle except the
 * acting player's own bet on this street, and "call amount" is the biggest bet.
 */
export function potLimit(currentPot: number, callAmount: number): number {
  return currentPot + callAmount * 2;
}

export function formatAmount(amount: number): string {
  return amount.toLocaleString("en-US");
}

export interface CalcLabels {
  sb: string;
  bb: string;
  bet: string;
  basePot: string;
}

export interface CalcResult {
  potLimit: number;
  currentPot: number;
  callAmount: number;
  explanation: string;
}

/** Preflop: blinds plus every bet/raise in order; the last bet is the amount to call. */
export function preflopPotLimit(sb: number, bb: number, bets: number[], labels: CalcLabels): CalcResult {
  const currentPot = sb + bb + bets.reduce((s, b) => s + b, 0);
  const callAmount = bets.length > 0 ? bets[bets.length - 1] : bb;
  const result = potLimit(currentPot, callAmount);
  const parts = [`${formatAmount(sb)}(${labels.sb})`, `${formatAmount(bb)}(${labels.bb})`, ...bets.map((b) => `${formatAmount(b)}(${labels.bet})`)];
  const explanation = `${parts.join(" + ")} = ${formatAmount(currentPot)}\n${formatAmount(currentPot)} + (${formatAmount(callAmount)} × 2) = ${formatAmount(result)}`;
  return { potLimit: result, currentPot, callAmount, explanation };
}

/** Postflop: the pot from earlier streets plus every bet/raise on this street. */
export function postflopPotLimit(basePot: number, bets: number[], labels: CalcLabels): CalcResult {
  const currentPot = basePot + bets.reduce((s, b) => s + b, 0);
  const callAmount = bets.length > 0 ? bets[bets.length - 1] : 0;
  const result = potLimit(currentPot, callAmount);
  const parts = [`${formatAmount(basePot)}(${labels.basePot})`, ...bets.map((b) => `${formatAmount(b)}(${labels.bet})`)];
  const potLine = bets.length > 0 ? `${parts.join(" + ")} = ${formatAmount(currentPot)}\n` : "";
  const explanation = `${potLine}${formatAmount(currentPot)} + (${formatAmount(callAmount)} × 2) = ${formatAmount(result)}`;
  return { potLimit: result, currentPot, callAmount, explanation };
}

/** Parses a whole, non-negative number typed by the user (commas allowed). */
export function parseAmount(input: string): number | null {
  const cleaned = input.replace(/,/g, "").trim();
  if (!/^\d+$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return Number.isSafeInteger(value) ? value : null;
}
