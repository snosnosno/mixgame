/**
 * The operator page (GET /admin), one self-contained Korean page over /v1/admin/*. It holds no data
 * itself: the operator types ADMIN_TOKEN, which stays in this tab's sessionStorage. Server values
 * are only ever set as text, and the CSP allows nothing but this page's own script and style.
 */
import { REPORT_REWARD } from "../../src/credits/catalog";

const STYLE = `
:root { color-scheme: light; font: 15px/1.5 system-ui, "Malgun Gothic", sans-serif; color: #17211c; background: #f3f5f2; }
* { box-sizing: border-box; }
body { margin: 0 auto; max-width: 1040px; padding: 20px 16px 48px; }
h1 { font-size: 20px; margin: 0; } h2 { font-size: 16px; margin: 0 0 8px; } * + h2 { margin-top: 24px; } .scroll + p { margin-top: 24px; }
header { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 16px; }
section { background: #fff; border: 1px solid #d9dfd9; border-radius: 8px; padding: 16px; margin-bottom: 16px; }
form { display: flex; flex-wrap: wrap; gap: 8px; align-items: end; }
label { display: grid; gap: 2px; font-size: 13px; color: #47554d; flex: 1 1 160px; }
input { font: inherit; min-height: 44px; padding: 0 10px; border: 1px solid #9aa79f; border-radius: 6px; width: 100%; }
button { font: inherit; min-height: 44px; padding: 0 14px; border: 1px solid #1d5a3f; border-radius: 6px; background: #1d5a3f; color: #fff; cursor: pointer; white-space: nowrap; }
button.plain { background: #fff; color: #1d5a3f; } button.danger { background: #fff; color: #a3231b; border-color: #a3231b; }
button:disabled { opacity: .5; cursor: default; }
:focus-visible { outline: 3px solid #d79b1e; outline-offset: 2px; }
.scroll { overflow-x: auto; } table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }
th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #e4e9e4; white-space: nowrap; }
th { font-size: 13px; color: #47554d; font-weight: 600; } .n { text-align: right; }
td button { min-height: 36px; margin-right: 4px; } p { margin: 0 0 8px; }
#status { min-height: 24px; font-weight: 600; } #status.bad { color: #a3231b; }
code { font: 13px Consolas, Menlo, monospace; } [hidden] { display: none !important; }
`;

const SCRIPT = `
const $ = (id) => document.getElementById(id);
const KEY = "dm-admin";
let account = null;
const ERRORS = {
  unauthorized: "관리자 토큰이 맞지 않습니다.", notFound: "찾지 못했습니다.", badOrder: "환불할 수 없는 주문입니다.",
  nothingToRefund: "돌려줄 금액이 없습니다.", busy: "다른 처리와 겹쳤습니다. 다시 눌러 주세요.", tooSoon: "요청이 많습니다. 1분 뒤에 다시 해 주세요.",
  refundPending: "토스의 답을 받지 못했습니다. 크레딧은 회수해 두었으니 환불을 한 번 더 눌러 주세요. 두 번 환불되지는 않습니다.",
  cancelFailed: "결제사가 환불을 거절했습니다. 크레딧은 되돌려 놓았습니다.", tossUnavailable: "토스에서 결제를 조회하지 못했습니다.",
  refundCheck: "페이앱의 답이 분명하지 않습니다. 크레딧은 회수해 두었습니다. 페이앱 판매자 관리에서 취소됐는지 확인한 뒤 '취소됨' 또는 '취소 안 됨'을 눌러 주세요.",
  providerOff: "페이앱 연동 키가 서버에 없습니다.", noLookup: "페이앱 결제는 조회할 수 없습니다.",
  badGrant: "지급 내용을 확인해 주세요(1~1000).", hasPaidCredits: "충전 크레딧이 남아 있습니다. 환불한 뒤 삭제해 주세요.",
  hasPurchase: "이용 중인 이용권이 있습니다. 환불한 뒤 삭제해 주세요.",
};
const REASONS = { welcome: "첫 방문", daily: "오늘의 믹스", ad: "광고", purchase: "충전", refund: "환불", admin: "지급", freePlay: "무료 판", passPlay: "이용권 판", play: "판", theme: "테마", pass: "이용권" };
const STATUS = { paid: "결제 완료", refunded: "환불 완료" };
const num = (n) => Number(n).toLocaleString("ko-KR");
const time = (iso) => (iso ? new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" }) : "-");
const say = (text, bad = false) => { $("status").textContent = text; $("status").className = bad ? "bad" : ""; };

async function api(path, body) {
  let res;
  try {
    res = await fetch("/v1/admin/" + path, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + sessionStorage.getItem(KEY) }, body: JSON.stringify(body || {}) });
  } catch { throw new Error("서버에 연결하지 못했습니다."); }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((ERRORS[json.error] || "처리하지 못했습니다.") + (json.message ? " (" + json.message + ")" : ""));
  return json;
}
/** 버튼이 두 번 눌리지 않게 막고 결과를 알린다. */
async function run(button, work) {
  if (button) button.disabled = true;
  try { await work(); } catch (e) { say(e.message, true); } finally { if (button) button.disabled = false; }
}
function cell(value, numeric) {
  const td = document.createElement("td");
  if (value instanceof Node) td.append(value); else td.textContent = value;
  if (numeric) td.className = "n";
  return td;
}
function fill(id, rows, empty, columns) {
  const body = $(id);
  body.replaceChildren(...rows.map((cells) => { const tr = document.createElement("tr"); tr.append(...cells); return tr; }));
  if (!rows.length) { const td = cell(empty); td.colSpan = columns; const tr = document.createElement("tr"); tr.append(td); body.append(tr); }
}
function button(text, kind, work) {
  const b = document.createElement("button");
  b.type = "button"; b.textContent = text; b.className = kind;
  b.onclick = () => run(b, work);
  return b;
}
const group = (...nodes) => { const s = document.createElement("span"); s.append(...nodes); return s; };
const code = (text) => { const c = document.createElement("code"); c.textContent = text; return c; };

async function loadStats() {
  const s = await api("stats", { days: 30 });
  const total = (k) => s.days.reduce((n, d) => n + d[k], 0);
  $("summary").textContent = "최근 30일 매출 " + num(total("sales")) + "원, 환불 " + num(total("refunds")) + "원. 사용자가 아직 쓰지 않은 충전 크레딧 " + num(s.unspentPaid) + ".";
  fill("days", s.days.map((d) => [cell(d.day), cell(num(d.orders), 1), cell(num(d.sales), 1), cell(num(d.refunds), 1), cell(num(d.earned), 1), cell(num(d.ads), 1), cell(num(d.plays), 1), cell(num(d.spent), 1), cell(num(d.accounts), 1)]), "아직 기록이 없습니다.", 9);
  fill("recent", s.orders.map((o) => [cell(time(o.paidAt)), cell(code(o.orderId)), cell(num(o.amount), 1), cell(STATUS[o.status]), cell(button("열기", "plain", () => open(o.orderId)))]), "아직 결제가 없습니다.", 5);
}
async function open(q) {
  const r = await api("account", { q });
  account = r.account;
  $("account").hidden = false;
  $("who").textContent = r.account.id + (r.account.deleted ? " (삭제됨)" : "") + ", 가입 " + time(r.account.createdAt) + (r.member ? ", 회원 " + r.member.email : ", 비회원");
  $("balance").textContent = "적립 " + num(r.state.free) + ", 충전 " + num(r.state.paid) + (r.state.passUntil ? ", 이용권 ~" + time(r.state.passUntil) : "");
  fill("orders", r.orders.map((o) => {
    const back = o.refunds.reduce((n, x) => n + x.amount, 0);
    const pending = o.refunds.find((x) => x.status === "pending");
    const can = pending || o.refundable;
    const actions = group();
    if (o.status === "paid" && can.amount > 0) actions.append(button(pending ? "환불 다시 요청" : num(can.amount) + "원 환불", "danger", async () => {
      if (!confirm(num(can.amount) + "원을 환불하고 " + (can.credits > 0 ? num(can.credits) + " 크레딧을 회수합니다." : "이용권을 끝냅니다.") + " 되돌릴 수 없습니다.")) return;
      const d = await api("refund", { orderId: o.orderId });
      await open(account.id); await loadStats();
      say(num(d.amount) + "원을 환불했습니다.");
    }));
    if (o.provider === "payapp" && pending) for (const [text, canceled] of [["취소됨", true], ["취소 안 됨", false]]) actions.append(button(text, "plain", async () => {
      if (!confirm(canceled ? "페이앱에서 취소된 것을 확인했나요? 환불 완료로 바꿉니다." : "페이앱에서 취소되지 않은 것을 확인했나요? 크레딧을 돌려줍니다.")) return;
      await api("resolve-refund", { orderId: o.orderId, canceled });
      await open(account.id); await loadStats();
      say(canceled ? "환불 완료로 바꿨습니다." : "크레딧을 되돌렸습니다.");
    }));
    if (o.provider !== "payapp") actions.append(button("토스와 맞추기", "plain", async () => { await api("sync", { orderId: o.orderId }); await open(account.id); say("토스의 결제 상태와 맞췄습니다."); }));
    return [cell(time(o.paidAt)), cell(group(code(o.orderId), " " + (o.provider === "payapp" ? "페이앱" : "토스"))), cell(num(o.credits), 1), cell(num(o.amount), 1), cell(num(back), 1), cell(pending ? "환불 확인 중" : STATUS[o.status]), cell(actions)];
  }), "결제한 주문이 없습니다.", 7);
  fill("entries", r.entries.map((e) => [cell(time(e.at)), cell(REASONS[e.reason] || e.reason), cell(code(e.ref)), cell(e.kind === "paid" ? "충전" : "적립"), cell((e.delta > 0 ? "+" : "") + num(e.delta), 1)]), "내역이 없습니다.", 5);
  say("계정을 열었습니다.");
  $("account").scrollIntoView({ block: "start" });
}
async function enter() {
  await loadStats();
  $("login").hidden = true; $("app").hidden = false; $("logout").hidden = false;
  say("");
}
$("login").onsubmit = (e) => { e.preventDefault(); sessionStorage.setItem(KEY, $("token").value.trim()); $("token").value = ""; run(e.submitter, enter); };
$("logout").onclick = () => { sessionStorage.removeItem(KEY); location.reload(); };
$("search").onsubmit = (e) => { e.preventDefault(); run(e.submitter, () => open($("q").value.trim())); };
$("grant").onsubmit = (e) => {
  e.preventDefault();
  run(e.submitter, async () => {
    const r = await api("grant", { accountId: account.id, credits: Number($("credits").value), ref: $("ref").value.trim() });
    await open(account.id);
    say(r.added ? "지급했습니다." : "같은 사유로 이미 지급했습니다.", !r.added);
    if (r.added) e.target.reset();
  });
};
$("report").onclick = () => { $("credits").value = "${REPORT_REWARD}"; $("ref").value = "오류신고-"; $("ref").focus(); };
$("remove").onclick = (e) => run(e.target, async () => {
  if (!confirm("이 계정의 크레딧 내역을 삭제합니다. 복구 코드도 쓸 수 없게 되며 되돌릴 수 없습니다.")) return;
  await api("delete-account", { accountId: account.id });
  await open(account.id);
  say("계정을 삭제했습니다. 결제·환불 기록은 법정 기간 동안 남습니다.");
});
if (sessionStorage.getItem(KEY)) run(null, enter);
`;

const th = (names: string) =>
  `<thead><tr>${names
    .split(",")
    .map((n) => (n.startsWith("#") ? `<th class="n">${n.slice(1)}</th>` : `<th>${n}</th>`))
    .join("")}</tr></thead>`;

const BODY = `
<header><h1>딜러 마스터 운영</h1><button id="logout" class="plain" hidden>나가기</button></header>
<p id="status" role="status"></p>
<form id="login"><label>관리자 토큰 <input id="token" type="password" autocomplete="off" required></label><button>들어가기</button></form>
<main id="app" hidden>
<section aria-labelledby="h-search"><h2 id="h-search">계정 찾기</h2>
<form id="search"><label>계정 번호(a_…), 회원 이메일 또는 주문 번호(dm_…) <input id="q" required maxlength="254" autocomplete="off"></label><button>찾기</button></form></section>
<section id="account" aria-labelledby="h-account" hidden><h2 id="h-account">계정</h2><p id="who"></p><p id="balance"></p>
<h2>주문</h2><div class="scroll"><table>${th("결제 시각,주문 번호,#크레딧,#금액,#환불액,상태,처리")}<tbody id="orders"></tbody></table></div>
<h2>크레딧 지급</h2><form id="grant"><label>크레딧 <input id="credits" type="number" min="1" max="1000" required></label><label>사유(같은 사유는 한 번만 지급) <input id="ref" maxlength="60" required placeholder="오류신고-12"></label><button>지급</button> <button id="report" type="button">판정 오류 신고 보상(${REPORT_REWARD})</button></form>
<h2>크레딧 내역(최근 100건)</h2><div class="scroll"><table>${th("시각,항목,구분값,종류,#크레딧")}<tbody id="entries"></tbody></table></div>
<p><button id="remove" class="danger" type="button">계정 삭제</button></p></section>
<section aria-labelledby="h-stats"><h2 id="h-stats">일별 현황(한국 시간)</h2><p id="summary"></p>
<div class="scroll"><table>${th("날짜,#결제,#매출,#환불,#무료 적립,#광고 시청,#판,#크레딧 사용,#새 계정")}<tbody id="days"></tbody></table></div></section>
<section aria-labelledby="h-recent"><h2 id="h-recent">최근 주문</h2><div class="scroll"><table>${th("결제 시각,주문 번호,#금액,상태,")}<tbody id="recent"></tbody></table></div></section>
</main>`;

export function adminPage(): Response {
  const nonce = crypto.randomUUID();
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>딜러 마스터 운영</title><style nonce="${nonce}">${STYLE}</style></head><body>${BODY}<script nonce="${nonce}">${SCRIPT}</script></body></html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'`,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}
