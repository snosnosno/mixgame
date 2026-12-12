import { CREDITS_ENABLED } from "@/credits/enabled";
import { REWARDED_ENABLED } from "./rewarded";

/** Finished games (a drill or today's mix) between two ads. */
export const GAMES_PER_AD = 3;
export const AD_GAMES_KEY = "mixgame-ad-games";

/** The ad gate stands in for credits; without an ad unit there is nothing to watch. */
const GATE_ENABLED = REWARDED_ENABLED && !CREDITS_ENABLED;

/** Games finished since the last ad. Blocked storage or a broken value counts as none: play on. */
export function gamesSinceAd(): number {
  try {
    const n = Number(localStorage.getItem(AD_GAMES_KEY));
    return Number.isInteger(n) && n > 0 ? n : 0;
  } catch {
    return 0;
  }
}

function save(n: number) {
  try {
    localStorage.setItem(AD_GAMES_KEY, String(n));
  } catch {
    // Storage blocked (private mode): no gate.
  }
}

export const adDue = () => GATE_ENABLED && gamesSinceAd() >= GAMES_PER_AD;
export const countGame = () => {
  if (GATE_ENABLED) save(gamesSinceAd() + 1);
};
export const resetGames = () => save(0);
