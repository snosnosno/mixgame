/**
 * Chip set every amount in the app is made of (user decision 2026-12-06): the smallest chip is 100,
 * so every bet, blind, stack, pot and share is a positive multiple of 100.
 */
export const CHIP_DENOMINATIONS = [100, 500, 1000, 5000, 25000, 100000, 500000] as const;
export type ChipDenomination = (typeof CHIP_DENOMINATIONS)[number];
export const MIN_CHIP: ChipDenomination = CHIP_DENOMINATIONS[0];

/** True for an amount the chip set can pay exactly: a positive multiple of the smallest chip. */
export const isChipAmount = (amount: number): boolean => Number.isInteger(amount) && amount >= MIN_CHIP && amount % MIN_CHIP === 0;

/** Fewest chips that make `amount` (largest first), e.g. 2,600 → 1000×2, 500×1, 100×1. */
export function chipBreakdown(amount: number): { denomination: ChipDenomination; count: number }[] {
  if (!isChipAmount(amount)) throw new Error(`${amount} is not payable in chips of ${MIN_CHIP}`);
  const out: { denomination: ChipDenomination; count: number }[] = [];
  let left = amount;
  for (const d of [...CHIP_DENOMINATIONS].reverse()) {
    const count = Math.floor(left / d);
    if (count > 0) out.push({ denomination: d, count });
    left -= count * d;
  }
  return out;
}
