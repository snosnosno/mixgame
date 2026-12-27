import { drillHome } from "@/poker/variants/registry";
import { parseSeed } from "../registry";
import { noteKey, type NoteQuestion } from "./notes";

/**
 * A report that a ruling looks wrong (plan/08-business.md §3.4): a mail with the question's code, so
 * the exact question can be dealt again (`dealNote`) and checked against plan/06-house-rules.md.
 * Nothing about the player goes in but, with credits on, the account number the reward is granted
 * to (REPORT_REWARD, by hand on the admin page); they write what looks wrong themselves.
 */
export interface ReportText {
  subject: string;
  /** "{game}·{drill}" filled in. */
  intro: string;
  codeLabel: string;
  linkLabel: string;
  versionLabel: string;
  ask: string;
  /** Credits on: the account to reward and a line saying how. */
  reward?: { accountLabel: string; account: string; note: string };
}

/** A practice link that deals this question again, when its seed came from a practice game. */
export function replayLink(site: string, q: NoteQuestion): { url: string; n: number } | null {
  const m = /^(.+):(\d+)$/.exec(q.seed);
  if (!m || !parseSeed(m[1])) return null;
  const params = new URLSearchParams({ seed: m[1], players: String(q.players) });
  if (q.sd) params.set("sd", q.sd);
  if (q.bb !== undefined) params.set("bb", String(q.bb));
  return { url: `${site}/games/${drillHome(q.variant, q.drill)}/${q.drill}/?${params}`, n: Number(m[2]) };
}

export function reportMailto(email: string, site: string, version: string, q: NoteQuestion, text: ReportText): string {
  const link = replayLink(site, q);
  const body = [
    text.intro,
    "",
    `${text.codeLabel}: ${noteKey(q)}`,
    ...(link ? [`${text.linkLabel}: ${link.url} (#${link.n})`] : []),
    `${text.versionLabel}: ${version}`,
    ...(text.reward ? [`${text.reward.accountLabel}: ${text.reward.account}`, "", text.reward.note] : []),
    "",
    text.ask,
    "",
  ].join("\n");
  return `mailto:${email}?subject=${encodeURIComponent(text.subject)}&body=${encodeURIComponent(body)}`;
}
