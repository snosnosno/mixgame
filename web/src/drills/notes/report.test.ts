import { describe, expect, it } from "vitest";
import { replayLink, reportMailto } from "./report";

const SITE = "https://dealermaster.site";
const text = { subject: "[판정 오류] PLO · 쇼다운", intro: "PLO · 쇼다운 판정", codeLabel: "문제 코드", linkLabel: "다시 보기", versionLabel: "버전", ask: "이상한 점:" };

describe("ruling report", () => {
  it("links practice questions back to the same deal, with house rule and blind", () => {
    expect(replayLink(SITE, { variant: "plo", drill: "showdown", seed: "abc123:4", players: 5 })).toEqual({ url: `${SITE}/games/plo/showdown/?seed=abc123&players=5`, n: 4 });
    expect(replayLink(SITE, { variant: "shortdeck", drill: "showdown", seed: "x:1", players: 6, sd: "00" })?.url).toBe(`${SITE}/games/shortdeck/showdown/?seed=x&players=6&sd=00`);
    expect(replayLink(SITE, { variant: "plo", drill: "potLimit", seed: "x:2", players: 4, bb: 200 })?.url).toContain("&bb=200");
    // Today's mix and exam seeds aren't practice links: the code alone identifies them.
    expect(replayLink(SITE, { variant: "plo", drill: "showdown", seed: "exam:K7MQ2XRA:plo:2", players: 4 })).toBeNull();
    expect(replayLink(SITE, { variant: "plo", drill: "showdown", seed: "nonumber", players: 4 })).toBeNull();
  });

  it("writes a mail with the code, the link and the version, and nothing about the player", () => {
    const url = reportMailto("help@example.com", SITE, "3.11.0", { variant: "plo", drill: "showdown", seed: "abc:4", players: 5 }, text);
    expect(url.startsWith("mailto:help@example.com?subject=")).toBe(true);
    const params = new URLSearchParams(url.slice(url.indexOf("?") + 1));
    expect(params.get("subject")).toBe(text.subject);
    const body = params.get("body")!;
    expect(body).toContain("문제 코드: plo|showdown|abc:4|5||");
    expect(body).toContain(`다시 보기: ${SITE}/games/plo/showdown/?seed=abc&players=5 (#4)`);
    expect(body).toContain("버전: 3.11.0");
    expect(body.trim().endsWith("이상한 점:")).toBe(true);
    expect(body).not.toContain("계정");
  });

  it("with credits on, names the account the reward goes to", () => {
    const reward = { accountLabel: "계정 번호", account: "a_abc123", note: "확인되면 20크레딧" };
    const url = reportMailto("help@example.com", SITE, "3.13.0", { variant: "plo", drill: "showdown", seed: "abc:4", players: 5 }, { ...text, reward });
    const body = new URLSearchParams(url.slice(url.indexOf("?") + 1)).get("body")!;
    expect(body).toContain("계정 번호: a_abc123");
    expect(body).toContain("확인되면 20크레딧");
  });
});
