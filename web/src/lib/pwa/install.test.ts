import { describe, expect, it } from "vitest";
import { dismissInstall, INSTALL_MIN_PLAYS, installDue, installKind, NO_INSTALL_STATE, parseInstallState } from "./install";

const IPHONE_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const IPHONE_KAKAO = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.4.5";
const IPHONE_CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1";
const IPAD = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const ANDROID = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36";

describe("home-screen install suggestion", () => {
  it("knows how each browser installs", () => {
    expect(installKind(ANDROID, true)).toBe("prompt");
    expect(installKind(ANDROID, false)).toBe(null);
    expect(installKind(IPHONE_SAFARI, false)).toBe("ios");
    expect(installKind(IPAD, false, 5)).toBe("ios");
    expect(installKind(IPAD, false, 0)).toBe(null); // a real Mac
    expect(installKind(IPHONE_KAKAO, false)).toBe(null);
    expect(installKind(IPHONE_CHROME, false)).toBe(null);
  });

  const now = new Date("2026-12-21T10:00:00Z");
  const base = { kind: "prompt" as const, standalone: false, plays: INSTALL_MIN_PLAYS, state: NO_INSTALL_STATE, now };

  it("shows after a few games, never in the installed app or where it can't install", () => {
    expect(installDue(base)).toBe(true);
    expect(installDue({ ...base, plays: INSTALL_MIN_PLAYS - 1 })).toBe(false);
    expect(installDue({ ...base, standalone: true })).toBe(false);
    expect(installDue({ ...base, kind: null })).toBe(false);
  });

  it("'later' snoozes it for two weeks, and two 'later's end it", () => {
    const once = dismissInstall(NO_INSTALL_STATE, now);
    expect(once).toEqual({ dismissals: 1, lastDismissed: now.toISOString() });
    expect(installDue({ ...base, state: once, now: new Date("2027-01-03T10:00:00Z") })).toBe(false);
    expect(installDue({ ...base, state: once, now: new Date("2027-01-04T10:00:00Z") })).toBe(true);
    const twice = dismissInstall(once, new Date("2027-01-04T10:00:00Z"));
    expect(installDue({ ...base, state: twice, now: new Date("2028-01-01T00:00:00Z") })).toBe(false);
  });

  it("reads saved state defensively", () => {
    expect(parseInstallState(null)).toEqual(NO_INSTALL_STATE);
    expect(parseInstallState("{bad")).toEqual(NO_INSTALL_STATE);
    expect(parseInstallState('{"dismissals":-1,"lastDismissed":"x"}')).toEqual(NO_INSTALL_STATE);
    expect(parseInstallState('{"dismissals":1,"lastDismissed":"2026-12-21T10:00:00.000Z"}')).toEqual({ dismissals: 1, lastDismissed: "2026-12-21T10:00:00.000Z" });
  });
});
