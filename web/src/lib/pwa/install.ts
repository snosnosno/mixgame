/**
 * When to suggest adding the app to the home screen (plan/08-business.md §6.2): only to players who
 * came back for a few games, never in the installed app, and not again soon after a "later".
 */
export type InstallKind = "prompt" | "ios";

export const INSTALL_MIN_PLAYS = 3;
export const INSTALL_SNOOZE_DAYS = 14;
/** After this many "later"s the card stays away for good. */
export const INSTALL_MAX_DISMISSALS = 2;
export const INSTALL_KEY = "mixgame-install";

export interface InstallState {
  dismissals: number;
  /** ISO time of the last "later". */
  lastDismissed: string | null;
}

export const NO_INSTALL_STATE: InstallState = { dismissals: 0, lastDismissed: null };

/** How this browser can install: its own prompt (Chromium), the Share menu (iOS Safari), or not at all. */
export function installKind(userAgent: string, hasPrompt: boolean, maxTouchPoints = 0): InstallKind | null {
  if (hasPrompt) return "prompt";
  // iPadOS 13+ says "Macintosh" but has touch points.
  const ios = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  // Only Safari can add to the home screen on older iOS; in-app browsers (KAKAOTALK, Instagram, …) can't.
  const safari = /Safari\//.test(userAgent) && !/CriOS|FxiOS|EdgiOS|KAKAOTALK|Instagram|FBAN|FBAV|NAVER|Line\//.test(userAgent);
  return ios && safari ? "ios" : null;
}

export function installDue(o: { kind: InstallKind | null; standalone: boolean; plays: number; state: InstallState; now: Date }): boolean {
  if (!o.kind || o.standalone || o.plays < INSTALL_MIN_PLAYS) return false;
  if (o.state.dismissals >= INSTALL_MAX_DISMISSALS) return false;
  if (!o.state.lastDismissed) return true;
  const since = o.now.getTime() - Date.parse(o.state.lastDismissed);
  return !(since < INSTALL_SNOOZE_DAYS * 86_400_000);
}

export function dismissInstall(state: InstallState, now: Date): InstallState {
  return { dismissals: state.dismissals + 1, lastDismissed: now.toISOString() };
}

/** Reads the saved state, ignoring anything malformed. */
export function parseInstallState(raw: string | null): InstallState {
  try {
    const p = JSON.parse(raw ?? "null") as Partial<InstallState> | null;
    const dismissals = Number.isInteger(p?.dismissals) && p!.dismissals! >= 0 ? p!.dismissals! : 0;
    const lastDismissed = typeof p?.lastDismissed === "string" && !Number.isNaN(Date.parse(p.lastDismissed)) ? p.lastDismissed : null;
    return { dismissals, lastDismissed };
  } catch {
    return NO_INSTALL_STATE;
  }
}
