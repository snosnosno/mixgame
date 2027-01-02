import type { Alert, Store } from "./store";

/**
 * What goes wrong without anyone looking at the screen. "payment": money may have moved without its
 * credits. "portone", "play": PortOne or Google Play gave no usable answer. "server": a request failed on our side. "backup"
 * and "supabase": a scheduled job failed (its next success clears it).
 */
export type AlertKind = "payment" | "portone" | "play" | "server" | "backup" | "supabase";

/** One lost answer is normal; this many within a day of each other are not. */
const ENOUGH: Partial<Record<AlertKind, number>> = { portone: 3, play: 3, server: 3, supabase: 2 };

/** Writes a problem down. Never throws: the request it happened in has to go on. */
export async function raise(store: Store, kind: AlertKind, detail: string, at: string): Promise<void> {
  console.error("alert", kind, detail);
  await store.addAlert(kind, detail.slice(0, 200), at).catch((e) => console.error("alert not saved", e));
}

/** The kinds worth telling the operator about. */
export const problems = (alerts: readonly Alert[]): string[] => alerts.filter((a) => a.count >= (ENOUGH[a.kind as AlertKind] ?? 1)).map((a) => a.kind);

/** What each kind is called and what to do about it: the operator page and the mail say the same. */
export const ALERT_TEXT: Record<AlertKind, [title: string, help: string]> = {
  payment: ["결제 확인 필요", "돈이 오갔는데 크레딧이 맞지 않을 수 있습니다. 아래 주문 번호로 찾아 포트원과 맞춰 주세요. 401이나 403이 보이면 포트원 키를 확인해 주세요."],
  portone: ["포트원 응답 없음", "포트원에서 결제를 조회하지 못한 일이 있습니다. 계속되면 포트원 상태를 확인해 주세요."],
  play: ["구글 플레이 응답 없음", "구글 플레이에서 결제나 취소를 조회하지 못한 일이 있습니다. 서비스 계정 키와 Play Console 권한을 확인해 주세요."],
  server: ["서버 오류", "요청을 처리하지 못한 일이 있습니다. 계속되면 Cloudflare의 Worker 기록을 확인해 주세요."],
  backup: ["결제 기록 백업 실패", "다음 백업이 성공하면 저절로 사라집니다. 급하면 운영자 화면에서 결제 기록을 내려받아 두세요."],
  supabase: ["로그인 서버 확인 실패", "Supabase가 멈췄을 수 있습니다. 다음 확인이 성공하면 저절로 사라집니다."],
};

/** The part of Cloudflare's send_email binding used here. */
export interface MailLike {
  send(message: { to: string; from: { email: string; name: string }; subject: string; text: string }): Promise<unknown>;
}

const HOUR = 3_600_000;
/** A problem that goes on is mailed again only after this long: one broken order is looked up many times. */
const again = (kind: string) => (kind === "payment" ? HOUR : 24 * HOUR);

/**
 * Mails the operator about problems they have not heard of. Runs every few minutes from the cron, so the
 * request a problem happened in never waits for a mail, and a mail that failed goes out on the next run.
 */
export async function tellOperator(store: Store, mail: { via: MailLike; to: string; from: string; adminUrl?: string }, now: Date): Promise<void> {
  const waiting = await store.alerts();
  const serious = new Set(problems(waiting));
  const news = waiting.filter((a) => serious.has(a.kind) && (!a.mailedAt || (a.lastAt > a.mailedAt && now.getTime() - Date.parse(a.mailedAt) >= again(a.kind))));
  if (news.length === 0) return;
  const text = (a: Alert) => ALERT_TEXT[a.kind as AlertKind] ?? [a.kind, ""];
  const time = (iso: string) => new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" });
  await mail.via.send({
    to: mail.to,
    from: { email: mail.from, name: "딜러 마스터 서버" },
    subject: `[딜러 마스터] ${news.map((a) => text(a)[0]).join(", ")}`,
    text: [
      ...news.map((a) => `${text(a)[0]}\n${text(a)[1]}\n${a.count}번, 마지막 ${time(a.lastAt)}\n${a.detail}\n`),
      `운영자 화면의 "확인할 문제"에서 본 뒤 "확인했음"을 눌러 주세요.${mail.adminUrl ? `\n${mail.adminUrl}` : ""}`,
    ].join("\n"),
  });
  for (const a of news) await store.alertMailed(a.kind, now.toISOString());
}
