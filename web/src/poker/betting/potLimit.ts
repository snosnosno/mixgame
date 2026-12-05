import type { NLTable } from "./noLimit";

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

/**
 * The most a seat may raise to at a pot-limit table (06-house-rules: call first, then raise by the
 * whole pot). The seat's own chips on this street are not counted twice: they are part of the call.
 * deadPot = the pot from earlier streets (0 preflop).
 */
export function potRaiseTo(t: NLTable, seat: number, deadPot = 0): number {
  const onTable = t.seats.reduce((sum, s) => sum + s.committed, 0);
  return potLimit(deadPot + onTable - t.seats[seat].committed, t.round.currentBet);
}

export function formatAmount(amount: number): string {
  return amount.toLocaleString("en-US");
}

export interface CalcLabels {
  sb: string;
  bb: string;
  bet: string;
  basePot: string;
  /** The acting player's own chips already in on this street. */
  own?: string;
}

export interface CalcResult {
  potLimit: number;
  currentPot: number;
  callAmount: number;
  explanation: string;
}

/**
 * Preflop: blinds plus every bet/raise in order; the last bet is the amount to call.
 * own: what the acting player already has in (their blind, or their earlier raise when re-raising).
 * It comes off the pot because it is part of their call (06-house-rules), so it is not counted twice.
 */
export function preflopPotLimit(sb: number, bb: number, bets: number[], labels: CalcLabels, own = 0): CalcResult {
  const callAmount = bets.length > 0 ? bets[bets.length - 1] : bb;
  const parts = [`${formatAmount(sb)}(${labels.sb})`, `${formatAmount(bb)}(${labels.bb})`, ...bets.map((b) => `${formatAmount(b)}(${labels.bet})`)];
  return finish(sb + bb + bets.reduce((s, b) => s + b, 0), callAmount, parts, labels, own, true);
}

/** Postflop: the pot from earlier streets plus every bet/raise on this street; own as preflop. */
export function postflopPotLimit(basePot: number, bets: number[], labels: CalcLabels, own = 0): CalcResult {
  const callAmount = bets.length > 0 ? bets[bets.length - 1] : 0;
  const parts = [`${formatAmount(basePot)}(${labels.basePot})`, ...bets.map((b) => `${formatAmount(b)}(${labels.bet})`)];
  return finish(basePot + bets.reduce((s, b) => s + b, 0), callAmount, parts, labels, own, bets.length > 0);
}

function finish(total: number, callAmount: number, parts: string[], labels: CalcLabels, own: number, showSum: boolean): CalcResult {
  const currentPot = total - own;
  const result = potLimit(currentPot, callAmount);
  const ownPart = own > 0 ? ` − ${formatAmount(own)}(${labels.own ?? "own"})` : "";
  const potLine = showSum || own > 0 ? `${parts.join(" + ")}${ownPart} = ${formatAmount(currentPot)}\n` : "";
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
