import { REWARDED_ENABLED } from "./rewarded";

/** Finished games (a drill or today's mix) between two ads. */
export const GAMES_PER_AD = 3;
export const AD_GAMES_KEY = "mixgame-ad-games";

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

/** Due every few games for free players; never without an ad unit or for paying players (useSkipsForcedAds). */
export const adDue = (adFree: boolean) => REWARDED_ENABLED && !adFree && gamesSinceAd() >= GAMES_PER_AD;
export const countGame = () => {
  if (REWARDED_ENABLED) save(gamesSinceAd() + 1);
};
export const resetGames = () => save(0);
