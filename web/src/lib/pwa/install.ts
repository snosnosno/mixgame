/**
 * When to suggest adding the app to the home screen (plan/08-business.md §6.2): only to players who
 * came back for a few games, never in the installed app, and never again once closed.
 */
export type InstallKind = "prompt" | "ios";

export const INSTALL_MIN_PLAYS = 3;
/** Set once the player closes the card: it never comes back. */
export const INSTALL_KEY = "mixgame-install";

/** How this browser can install: its own prompt (Chromium), the Share menu (iOS Safari), or not at all. */
export function installKind(userAgent: string, hasPrompt: boolean, maxTouchPoints = 0): InstallKind | null {
  if (hasPrompt) return "prompt";
  // iPadOS 13+ says "Macintosh" but has touch points.
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  // Only Safari can add to the home screen on older iOS; in-app browsers (KAKAOTALK, Instagram, …) can't.
  const safari = /Safari\//.test(userAgent) && !/CriOS|FxiOS|EdgiOS|KAKAOTALK|Instagram|FBAN|FBAV|NAVER|Line\//.test(userAgent);
  return ios && safari ? "ios" : null;
}

export function installDue(o: { kind: InstallKind | null; standalone: boolean; plays: number; dismissed: boolean }): boolean {
  return !!o.kind && !o.standalone && !o.dismissed && o.plays >= INSTALL_MIN_PLAYS;
}
