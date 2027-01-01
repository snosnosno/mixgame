/**
 * The operator page (GET /admin), one self-contained Korean page over /v1/admin/*. It holds no data
 * itself: the operator types ADMIN_TOKEN, which stays in this tab's sessionStorage. Server values
 * are only ever set as text, and the CSP allows nothing but this page's own script and style.
 * Two views: the shop's day (#home) and one customer (#account); the browser's back button moves between them.
 */
import { PASS_DAYS, PRODUCTS, REPORT_REWARD, type SkinItem } from "../../src/credits/catalog";

const SKIN_NAMES: Record<SkinItem, string> = {
  "midnight-card": "미드나이트 카드",
  "midnight-table": "미드나이트 테이블",
  "midnight-chip": "미드나이트 칩",
  "midnight-owl": "부엉이 딜러",
  "midnight-set": "미드나이트 세트",
  "royal-card": "로열 카드",
  "royal-table": "로열 테이블",
  "royal-chip": "로열 칩",
  "royal-fox": "여우 딜러",
  "royal-set": "로열 세트",
  "dancheong-card": "단청 카드",
  "dancheong-table": "단청 테이블",
  "dancheong-chip": "단청 칩",
  "dancheong-tiger": "호랑이 딜러",
  "dancheong-set": "단청 세트",
  "neon-card": "네온 카드",
  "neon-table": "네온 테이블",
  "neon-chip": "네온 칩",
  "neon-cat": "고양이 딜러",
  "neon-set": "네온 세트",
  "blossom-card": "벚꽃 카드",
  "blossom-table": "벚꽃 테이블",
  "blossom-chip": "벚꽃 칩",
  "blossom-rabbit": "토끼 딜러",
  "blossom-set": "벚꽃 세트",
  "ocean-card": "오션 카드",
  "ocean-table": "오션 테이블",
  "ocean-chip": "오션 칩",
  "ocean-penguin": "펭귄 딜러",
  "ocean-set": "오션 세트",
};
const PRODUCT_NAMES = Object.fromEntries(PRODUCTS.map((p) => [p.id, p.kind === "pass" ? `${PASS_DAYS}일 이용권` : p.kind === "skin" ? `스킨 ${SKIN_NAMES[p.item]} ${p.days}일권 (+${p.credits} 크레딧)` : `${p.credits} 크레딧`]));

const STYLE = `
:root { color-scheme: light; font: 15px/1.6 system-ui, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; color: #171717; background: #f7f7f7;
  --sub: #525252; --line: #e2e2e2; --accent: #1d5a3f; --bad: #b3261e; }
* { box-sizing: border-box; }
body { margin: 0 auto; max-width: 960px; padding: 0 16px 96px; word-break: keep-all; overflow-wrap: anywhere; }
h1, h3 { font-size: 16px; margin: 0; } h2 { font-size: 20px; margin: 0; } p, dl, dd { margin: 0; }
header { display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 64px; }
section, .figures div, #login { background: #fff; border: 1px solid var(--line); border-radius: 12px; }
section { padding: 20px; margin-bottom: 16px; } section > h3 { margin-bottom: 12px; }
.bar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; } .head { justify-content: space-between; margin-bottom: 12px; } .gap { margin-bottom: 16px; }
form { display: flex; flex-wrap: wrap; gap: 8px; align-items: end; }
label { display: grid; gap: 4px; font-size: 14px; color: var(--sub); flex: 1 1 200px; }
input { font: inherit; font-size: 16px; color: #171717; min-height: 44px; padding: 0 12px; border: 1px solid #8c8c8c; border-radius: 8px; width: 100%; background: #fff; }
button { font: inherit; font-weight: 500; min-height: 44px; padding: 0 16px; border: 1px solid var(--accent); border-radius: 8px; background: var(--accent); color: #fff; cursor: pointer; }
button:hover { background: #174832; } button.plain { background: #fff; color: var(--accent); border-color: #b9c4be; } button.danger { background: #fff; color: var(--bad); border-color: var(--bad); }
button.plain:hover { background: #f0f4f1; } button.danger:hover { background: #fdf1f0; } button:disabled { opacity: .5; cursor: default; }
:focus-visible { outline: 3px solid #d79b1e; outline-offset: 2px; }
#login { max-width: 420px; margin: 48px auto; padding: 24px; } #login > * { flex: 1 1 100%; }
.sub { font-size: 14px; color: var(--sub); }
.figures { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; } .figures div { padding: 16px; }
.figures dt { font-size: 14px; color: var(--sub); } .figures .big { font-size: 24px; font-weight: 600; line-height: 1.4; font-variant-numeric: tabular-nums; }
button.row { display: grid; grid-template-columns: 1fr auto; gap: 0 16px; width: 100%; min-height: 64px; padding: 12px 8px; text-align: left; font-weight: 400; color: inherit; background: none; border: 0; border-top: 1px solid var(--line); border-radius: 0; }
button.row:hover { background: #f4f4f4; } .row > :nth-child(even) { text-align: right; } strong { font-weight: 600; font-variant-numeric: tabular-nums; }
.order { border-top: 1px solid var(--line); padding: 16px 0; display: grid; gap: 8px; } .order:last-child { padding-bottom: 0; }
.order .top { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 16px; }
.paid { color: var(--accent); } .refunded { color: var(--sub); } .pending { color: var(--bad); font-weight: 600; }
.note { padding: 12px; border-radius: 8px; background: #fdf1f0; color: #7d1b15; font-size: 14px; }
.scroll { overflow-x: auto; } table { border-collapse: collapse; width: 100%; font-size: 14px; font-variant-numeric: tabular-nums; }
th, td { text-align: left; padding: 8px 12px 8px 0; border-bottom: 1px solid var(--line); white-space: nowrap; }
th { color: var(--sub); font-weight: 500; } .n { text-align: right; }
summary { font-weight: 600; cursor: pointer; min-height: 24px; } details[open] summary { margin-bottom: 12px; }
#status { position: fixed; left: 16px; right: 16px; bottom: 24px; margin: 0 auto; width: fit-content; padding: 12px 20px; border-radius: 8px; background: #171717; color: #fff; font-weight: 500; cursor: pointer; }
#status.bad { background: var(--bad); } #status:empty { visibility: hidden; }
.periods button[aria-pressed="true"] { background: var(--accent); color: #fff; border-color: var(--accent); }
section .figures div { padding: 0; border: 0; } #visits[aria-busy="true"] { opacity: .5; }
.trend { display: flex; align-items: end; gap: 2px; height: 96px; border-bottom: 1px solid var(--line); } .trend i { flex: 1; min-height: 1px; background: var(--accent); border-radius: 2px 2px 0 0; }
.ends { display: flex; justify-content: space-between; margin-bottom: 24px; }
.lists { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 24px 32px; } .lists h4 { font-size: 15px; margin: 0 0 8px; }
.lists ul { list-style: none; margin: 0; padding: 0; } .lists li { display: grid; grid-template-columns: 1fr auto; gap: 0 12px; padding: 4px 0; font-size: 14px; }
.lists li i { grid-column: 1 / -1; height: 4px; border-radius: 2px; background: #a9c3b5; }
code { font: 13px Consolas, Menlo, monospace; } [hidden] { display: none !important; }
`;

const SCRIPT = `
const $ = (id) => document.getElementById(id);
const KEY = "dm-admin";
let account = null;
const ERRORS = {
  unauthorized: "관리자 토큰이 맞지 않습니다.", notFound: "찾지 못했습니다. 이메일이나 번호를 확인해 주세요.", badOrder: "환불할 수 없는 주문입니다.",
  nothingToRefund: "돌려줄 금액이 없습니다.", busy: "다른 처리와 겹쳤습니다. 다시 눌러 주세요.", tooSoon: "요청이 많습니다. 1분 뒤에 다시 해 주세요.",
  refundPending: "포트원의 답을 받지 못했습니다. 크레딧은 회수해 두었으니 환불을 한 번 더 눌러 주세요. 두 번 환불되지는 않습니다.",
  cancelFailed: "결제사가 환불을 거절했습니다. 크레딧은 되돌려 놓았습니다.", portoneUnavailable: "포트원에서 결제를 조회하지 못했습니다.",
  providerOff: "이 서버로 처리할 수 없는 주문입니다. 포트원 키가 없거나, 전에 페이앱으로 받은 주문입니다(페이앱 판매자 관리에서 처리).",
  accountDeleted: "탈퇴한 손님의 주문입니다. 크레딧을 줄 수 없으니 받은 돈을 직접 돌려보내 주세요.",
  badGrant: "지급 내용을 확인해 주세요(1~1000).", hasPaidCredits: "충전 크레딧이 남아 있습니다. 환불한 뒤 삭제해 주세요.",
  visitsOff: "방문 통계 읽기 키(GOATCOUNTER_TOKEN)가 서버에 아직 없습니다. 키를 넣으면 여기에 숫자가 나옵니다.",
  visitsKey: "GoatCounter가 읽기 키를 받아들이지 않았습니다. 키와 통계 읽기 권한을 확인해 주세요.",
  visitsFailed: "GoatCounter에서 숫자를 받지 못했습니다. 잠시 뒤 기간을 다시 눌러 주세요.",
  hasPurchase: "기간이 남은 이용권이나 스킨이 있습니다. 환불한 뒤 삭제해 주세요.",
};
const REASONS = { welcome: "가입 환영", daily: "오늘의 믹스", ad: "광고 시청", purchase: "결제 충전", refund: "환불 회수", admin: "운영자 지급", freePlay: "무료 판", passPlay: "이용권 판", play: "연습 한 판", theme: "테마 구매", pass: "이용권 시작", skin: "스킨 구매" };
const PRODUCTS = ${JSON.stringify(PRODUCT_NAMES)};
const STATUS = { paid: "결제 완료", refunded: "환불 완료", pending: "환불 확인 필요" };
const ALERTS = {
  payment: ["결제 확인 필요", "돈이 오갔는데 크레딧이 맞지 않을 수 있습니다. 아래 주문 번호로 찾아 포트원과 맞춰 주세요. 401이나 403이 보이면 포트원 키를 확인해 주세요."],
  portone: ["포트원 응답 없음", "포트원에서 결제를 조회하지 못한 일이 있습니다. 계속되면 포트원 상태를 확인해 주세요."],
  server: ["서버 오류", "요청을 처리하지 못한 일이 있습니다. 계속되면 Cloudflare의 Worker 기록을 확인해 주세요."],
  backup: ["결제 기록 백업 실패", "다음 백업이 성공하면 저절로 사라집니다. 급하면 아래에서 결제 기록을 내려받아 두세요."],
  supabase: ["로그인 서버 확인 실패", "Supabase가 멈췄을 수 있습니다. 다음 확인이 성공하면 저절로 사라집니다."],
};
const num = (n) => Number(n).toLocaleString("ko-KR");
const won = (n) => num(n) + "원";
const time = (iso) => (iso ? new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" }) : "-");
let hide = 0;
/** 화면 아래 알림: 성공은 6초 뒤 사라지고, 오류는 누르거나 다음 동작을 할 때까지 남는다. */
const say = (text, bad = false) => {
  clearTimeout(hide);
  $("status").textContent = text; $("status").className = bad ? "bad" : "";
  if (text && !bad) hide = setTimeout(() => say(""), 6000);
};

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
  say("");
  try { await work(); } catch (e) { say(e.message, true); } finally { if (button) button.disabled = false; }
}
function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}
function button(text, kind, work) {
  const b = el("button", kind, text);
  b.type = "button";
  b.onclick = () => run(b, work);
  return b;
}
const list = (id, nodes, empty) => $(id).replaceChildren(...(nodes.length ? nodes : [el("p", "sub", empty)]));
const figures = (id, items) => $(id).replaceChildren(...items.map(([label, value, note]) => el("div", "", el("dt", "", label), el("dd", "big", value), el("dd", "sub", note))));

let daily = [];
async function loadStats() {
  const s = await api("stats", { days: 30 });
  daily = s.days;
  const total = (k) => s.days.reduce((n, d) => n + d[k], 0);
  const today = s.days.find((d) => d.day === new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" })) || { orders: 0, sales: 0, accounts: 0, plays: 0 };
  figures("summary", [
    ["오늘 매출", won(today.sales), "결제 " + num(today.orders) + "건"],
    ["최근 30일 매출", won(total("sales")), "결제 " + num(total("orders")) + "건, 환불 " + won(total("refunds"))],
    ["오늘 새 계정", num(today.accounts), "오늘 연습 " + num(today.plays) + "판"],
    ["남은 충전 크레딧", num(s.unspentPaid), "손님이 사고 아직 쓰지 않은 양"],
  ]);
  list("recent", s.orders.map((o) => {
    const state = o.pending ? "pending" : o.status;
    const row = button("", "row", () => openAccount(o.accountId, true));
    row.append(el("strong", "", o.email || "비회원"), el("strong", "", won(o.amount)), el("span", "sub", (PRODUCTS[o.productId] || o.productId) + ", " + time(o.paidAt)), el("span", state, STATUS[state]));
    return row;
  }), "아직 결제가 없습니다.");
  $("waiting").hidden = !s.waiting.length;
  $("waiting-list").replaceChildren(...s.waiting.map((o) => el("div", "order",
    el("div", "top", el("strong", "", (o.payer || "이름 없음") + ", " + won(o.amount)), el("span", "sub", time(o.createdAt) + " 주문")),
    el("p", "sub", (PRODUCTS[o.productId] || o.productId) + ", " + (o.email || "탈퇴한 손님")),
    el("p", "sub", "주문 번호 ", el("code", "", o.orderId)),
    el("div", "bar", button("입금 확인하고 지급", "", async () => {
      if (!confirm(o.payer + " 이름으로 " + won(o.amount) + "이 통장에 들어왔나요?\\n확인하면 바로 지급합니다.")) return;
      await api("confirm-transfer", { orderId: o.orderId });
      await loadStats();
      say((o.email || o.payer) + "님에게 지급했습니다.");
    })))));
  $("alerts").hidden = !s.alerts.length;
  $("alert-list").replaceChildren(...s.alerts.map((a) => {
    const [title, help] = ALERTS[a.kind] || [a.kind, ""];
    return el("div", "order",
      el("div", "top", el("strong", "pending", title), el("span", "sub", num(a.count) + "번, 마지막 " + time(a.lastAt))),
      el("p", "", help), el("p", "sub", el("code", "", a.detail)),
      el("div", "bar", button("확인했음", "plain", async () => { await api("clear-alert", { kind: a.kind }); await loadStats(); say("알림을 지웠습니다."); })));
  }));
  $("days").replaceChildren(...s.days.map((d) => el("tr", "", el("td", "", d.day), ...["orders", "sales", "refunds", "accounts", "plays", "earned", "spent", "ads"].map((k) => el("td", "n", num(d[k]))))));
}

const PAGES = { "/": "첫 화면", "/about": "소개", "/account/reset": "비밀번호 재설정", "/board-reading": "보드 읽기", "/calculator": "계산기", "/daily": "오늘의 믹스", "/exam": "모의시험", "/hi-low": "하이로", "/learn": "규칙 가이드", "/notes": "오답 노트", "/pot-limit": "팟 리밋", "/privacy": "개인정보처리방침", "/refund": "환불 안내", "/stats": "내 기록", "/store": "상점", "/store/success": "결제 완료 화면", "/terms": "이용약관", "/tools/pot-calculator": "팟 계산기", "/tools/side-pot-calculator": "사이드 팟 계산기" };
const SIZES = { phone: "휴대폰", tablet: "태블릿", desktop: "컴퓨터", desktophd: "큰 화면 컴퓨터", unknown: "알 수 없음" };
const FLOW = { "store-view": "상점 보기", "buy-click": "구매 누름", "transfer-order": "계좌이체 주문", "buy-login": "로그인 필요로 멈춤", "buy-done": "결제 완료", "buy-fail": "결제 실패", "buy-cancel": "결제 취소" };
const USE = { signup: "가입", login: "로그인", "drill-start": "연습 시작", "drill-finish": "연습 완료", "daily-start": "오늘의 믹스 시작", "daily-finish": "오늘의 믹스 완료", "exam-start": "모의시험 시작", "exam-finish": "모의시험 완료", paywall: "무료 판을 다 씀", share: "결과 공유", installed: "앱 설치" };
const country = (code) => { try { return new Intl.DisplayNames("ko", { type: "region" }).of(code); } catch { return code || "알 수 없음"; } };
const source = (name) => (name === "" ? "직접 접속, 알 수 없음" : name === "share" ? "공유 링크" : name);
const daysAgo = (n) => new Date(Date.now() - n * 864e5).toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });

/** 이름, 숫자, 가장 큰 값에 견준 막대. */
function ranking(title, rows, empty) {
  const top = Math.max(1, ...rows.map((r) => r.count));
  const items = rows.map((r) => {
    const bar = el("i", "");
    bar.style.width = (r.count / top) * 100 + "%";
    return el("li", "", el("span", "", r.name), el("strong", "", num(r.count)), bar);
  });
  return el("div", "", el("h4", "", title), items.length ? el("ul", "", ...items) : el("p", "sub", empty || "아직 없습니다."));
}
let asked = 0;
/** 매출과 따로 읽는다: 방문 통계가 안 나와도 다른 일은 할 수 있어야 한다. */
async function loadVisits(days) {
  const mine = ++asked;
  for (const b of document.querySelectorAll(".periods button")) b.setAttribute("aria-pressed", String(Number(b.dataset.days) === days));
  $("visits").setAttribute("aria-busy", "true");
  let v, failed;
  try { v = await api("visits", { days }); } catch (e) { failed = e.message; }
  if (mine !== asked) return; // 그사이 다른 기간을 눌렀다
  $("visits").removeAttribute("aria-busy");
  if (failed) return $("visits").replaceChildren(el("p", "sub", failed));
  const named = (rows, name) => rows.map((r) => ({ name: name(r.name), count: r.count }));
  const events = (names) => Object.entries(names).map(([k, name]) => ({ name, count: v.events[k] || 0 }));
  const top = Math.max(1, ...v.days.map((d) => d.count));
  const trend = el("div", "trend", ...v.days.map((d) => {
    const bar = el("i", "");
    bar.style.height = (d.count / top) * 100 + "%";
    bar.title = d.name + ": " + num(d.count);
    return bar;
  }));
  trend.setAttribute("role", "img");
  trend.setAttribute("aria-label", "날짜별 조회: " + v.days.map((d) => d.name + " " + num(d.count)).join(", "));
  const totals = el("dl", "figures gap");
  totals.id = "totals";
  const lists = el("div", "lists",
    ranking("유입(어디서 왔나)", named(v.refs, source)),
    ranking("인기 페이지", named(v.pages, (p) => PAGES[p] || p)),
    ranking("구매 흐름", events(FLOW)),
    ranking("국가", named(v.countries, country)),
    ranking("기기", named(v.sizes, (s) => SIZES[s] || s)),
    ranking("브라우저", v.browsers),
    ranking("이용", events(USE)));
  $("visits").replaceChildren(totals, ...(v.days.length > 1 ? [trend, el("div", "ends sub", el("span", "", v.days[0].name), el("span", "", v.days.at(-1).name))] : []), lists,
    ...(v.more ? [el("p", "sub", "페이지가 많아 드물게 본 일부는 빠졌습니다.")] : []));
  figures("totals", [
    ["페이지 조회", num(v.total), "같은 방문에서 같은 페이지는 한 번"],
    ["새 계정", num(daily.filter((d) => d.day >= daysAgo(days - 1)).reduce((n, d) => n + d.accounts, 0)), "처음 온 기기에 하나씩"],
    ["가입", num(v.events.signup || 0), "이메일로 가입한 횟수"],
  ]);
}

function orderCard(o, who) {
  const back = o.refunds.reduce((n, x) => n + x.amount, 0);
  const pending = o.refunds.find((x) => x.status === "pending");
  const can = pending || o.refundable;
  const state = pending ? "pending" : o.status;
  const card = el("div", "order",
    el("div", "top", el("strong", "", (PRODUCTS[o.productId] || o.productId) + ", " + won(o.amount)), el("span", state, STATUS[state])),
    el("p", "sub", time(o.paidAt) + ", " + ({ portone: "포트원", transfer: "계좌이체", payapp: "페이앱", toss: "토스" }[o.provider] || o.provider) + (back ? (pending ? ", 환불 요청 " : ", 환불액 ") + won(back) : "")),
    el("p", "sub", "주문 번호 ", el("code", "", o.orderId)));
  const actions = el("div", "bar");
  if (o.provider === "transfer" && pending) actions.append(button("송금을 마쳤음", "", async () => {
    if (!confirm(who + "\\n" + won(pending.amount) + "을 손님 계좌로 보냈나요? 환불 완료로 바꿉니다.")) return;
    await api("refund-sent", { orderId: o.orderId });
    await refresh();
    say("환불 완료로 바꿨습니다.");
  }));
  else if (o.status === "paid" && can.amount > 0) actions.append(button(pending ? "환불 다시 요청" : won(can.amount) + " 환불", "danger", async () => {
    if (!confirm(who + "\\n" + won(can.amount) + "을 환불하고 " + (can.credits > 0 ? num(can.credits) + " 크레딧을 회수합니다." : "이용권을 끝냅니다.") + " 되돌릴 수 없습니다.")) return;
    let d;
    try { d = await api("refund", { orderId: o.orderId }); } catch (e) { await refresh(); throw e; }
    await refresh();
    say(d.send ? won(d.amount) + "을 손님 계좌로 보낸 뒤 송금을 마쳤음을 눌러 주세요. 크레딧은 회수해 두었습니다." : won(d.amount) + "을 환불했습니다.");
  }));
  else if (o.status === "paid") card.append(el("p", "sub", "환불할 수 있는 금액이 없습니다."));
  if (o.provider === "portone") actions.append(button("포트원과 맞추기", "plain", async () => {
    const { result } = await api("sync", { orderId: o.orderId });
    await refresh();
    say(result === "ok" ? "포트원의 결제 상태와 맞췄습니다." : result === "mismatch" ? "포트원의 결제가 이 주문과 다릅니다(금액 또는 테스트 결제). 포트원에서 확인해 주세요." : "포트원에 완료된 결제가 없습니다.");
  }));
  if (actions.childNodes.length) card.append(actions);
  return card;
}

function show(view) {
  $("home").hidden = view !== "home"; $("account").hidden = view !== "account";
  scrollTo(0, 0);
}
/** 처리한 뒤 다시 읽는다. 읽기에 실패해도 이미 끝난 처리를 실패로 알리지 않는다. */
async function refresh() {
  try { await openAccount(account.id); await loadStats(); } catch { /* 다음에 열 때 다시 읽는다 */ }
}
async function openAccount(q, push) {
  const r = await api("account", { q });
  const other = !account || account.id !== r.account.id;
  account = r.account;
  const who = r.member ? r.member.email : "비회원 계정";
  $("who").textContent = who + (account.deleted ? " (삭제됨)" : "");
  $("since").replaceChildren(time(account.createdAt) + " 시작, 계정 번호 ", el("code", "", account.id));
  const { passUntil } = r.state;
  const running = passUntil && Date.parse(passUntil) > Date.now();
  figures("balance", [
    ["충전 크레딧", num(r.state.paid), "결제로 산 크레딧"],
    ["적립 크레딧", num(r.state.free), "무료로 받은 크레딧"],
    ["이용권", running ? "이용 중" : "없음", passUntil ? time(passUntil) + (running ? "까지" : "에 끝남") : "산 적 없음"],
  ]);
  list("orders", r.orders.map((o) => orderCard(o, who)), "결제한 주문이 없습니다.");
  $("entries").replaceChildren(...r.entries.map((e) => el("tr", "", el("td", "", time(e.at)), el("td", "", REASONS[e.reason] || e.reason), el("td", "n", (e.delta > 0 ? "+" : "") + num(e.delta)), el("td", "", e.kind === "paid" ? "충전" : "적립"), el("td", "", el("code", "", e.ref)))));
  $("history").hidden = !r.entries.length;
  $("manage").hidden = $("danger").hidden = !!account.deleted;
  if (other) { $("grant").reset(); for (const d of document.querySelectorAll("#account details")) d.open = false; }
  if (push) history.pushState({ id: account.id }, "");
  if (push || $("account").hidden) show("account");
}
async function enter() {
  await loadStats();
  $("login").hidden = true; $("app").hidden = false; $("logout").hidden = false;
  loadVisits(7);
  if (history.state && history.state.id) await openAccount(history.state.id);
}
$("login").onsubmit = (e) => { e.preventDefault(); sessionStorage.setItem(KEY, $("token").value.trim()); $("token").value = ""; run(e.submitter, enter); };
$("logout").onclick = () => { sessionStorage.removeItem(KEY); history.replaceState(null, ""); location.reload(); };
$("status").onclick = () => say("");
$("reload").onclick = (e) => run(e.target, async () => { await loadStats(); loadVisits(Number(document.querySelector(".periods [aria-pressed=true]").dataset.days)); say("새로 불러왔습니다."); });
for (const b of document.querySelectorAll(".periods button")) b.onclick = () => loadVisits(Number(b.dataset.days));
$("export").onclick = (e) => run(e.target, async () => {
  const { name, sql } = await api("export");
  const a = el("a", "");
  a.href = URL.createObjectURL(new Blob([sql], { type: "application/sql" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  say("결제 기록을 내려받았습니다.");
});
$("back").onclick = () => { history.pushState(null, ""); show("home"); };
onpopstate = (e) => {
  if ($("app").hidden) return;
  if (e.state && e.state.id) run(null, () => openAccount(e.state.id)); else show("home");
};
$("search").onsubmit = (e) => { e.preventDefault(); run(e.submitter, () => openAccount($("q").value.trim(), true)); };
$("grant").onsubmit = (e) => {
  e.preventDefault();
  run(e.submitter, async () => {
    const credits = Number($("credits").value);
    const r = await api("grant", { accountId: account.id, credits, ref: $("ref").value.trim() });
    if (r.added) e.target.reset();
    await refresh();
    say(r.added ? num(credits) + " 크레딧을 지급했습니다." : "같은 사유로 이미 지급했습니다. 또 주려면 사유를 바꿔 주세요.", !r.added);
  });
};
$("report").onclick = () => { $("credits").value = "${REPORT_REWARD}"; $("ref").value = "오류신고-"; $("ref").focus(); };
$("remove").onclick = (e) => run(e.target, async () => {
  if (!confirm($("who").textContent + "\\n이 계정의 크레딧 내역을 삭제합니다. 복구 코드도 쓸 수 없게 되며 되돌릴 수 없습니다.")) return;
  await api("delete-account", { accountId: account.id });
  await refresh();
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
<form id="login"><h2>운영자 로그인</h2><p class="sub">서버를 설정할 때 만든 관리자 토큰을 넣어 주세요. 이 탭을 닫으면 지워집니다.</p>
<label>관리자 토큰 <input id="token" type="password" autocomplete="off" required></label><button>들어가기</button></form>
<main id="app" hidden>
<div id="home">
<form id="search" class="gap"><label>손님 찾기 <input id="q" required maxlength="254" autocomplete="off" placeholder="이메일, 주문 번호, 계정 번호"></label><button>찾기</button></form>
<section id="waiting" aria-labelledby="h-waiting" hidden><h3 id="h-waiting">입금 확인 대기</h3><p class="sub gap">은행 앱에서 이름과 금액이 맞는 입금을 확인한 뒤 눌러 주세요.</p><div id="waiting-list"></div></section>
<section id="alerts" aria-labelledby="h-alerts" hidden><h3 id="h-alerts">확인할 문제</h3><div id="alert-list"></div></section>
<dl class="figures gap" id="summary"></dl>
<section aria-labelledby="h-recent"><div class="bar head"><h3 id="h-recent">최근 주문</h3><button id="reload" class="plain" type="button">새로 고침</button></div><div id="recent"></div></section>
<section aria-labelledby="h-visits"><div class="bar head"><h3 id="h-visits">방문 통계</h3><div class="bar periods" role="group" aria-label="기간"><button class="plain" type="button" data-days="1" aria-pressed="false">오늘</button><button class="plain" type="button" data-days="7" aria-pressed="true">7일</button><button class="plain" type="button" data-days="30" aria-pressed="false">30일</button></div></div>
<div id="visits"><p class="sub">불러오는 중입니다.</p></div></section>
<section aria-labelledby="h-stats"><h3 id="h-stats">일별 현황(최근 30일)</h3>
<div class="scroll" tabindex="0" role="region" aria-labelledby="h-stats"><table>${th("날짜,#결제,#매출,#환불,#새 계정,#연습 판,#무료 적립,#크레딧 사용,#광고 시청")}<tbody id="days"></tbody></table></div></section>
<section aria-labelledby="h-export"><h3 id="h-export">결제 기록 보관</h3><p class="sub gap">서버가 날마다 결제와 환불 기록을 따로 저장합니다. 가끔 내려받아 컴퓨터에도 보관해 주세요. 이메일과 이름은 들어 있지 않습니다.</p><button id="export" class="plain" type="button">결제 기록 내려받기</button></section>
</div>
<div id="account" hidden>
<button id="back" class="plain gap" type="button">목록으로</button>
<div class="gap"><h2 id="who"></h2><p class="sub" id="since"></p></div>
<dl class="figures gap" id="balance"></dl>
<section aria-labelledby="h-orders"><h3 id="h-orders">주문과 환불</h3><div id="orders"></div></section>
<section id="manage" aria-labelledby="h-grant"><h3 id="h-grant">크레딧 지급</h3>
<form id="grant"><label>크레딧(1~1000) <input id="credits" type="number" min="1" max="1000" required></label><label>사유(같은 사유로는 한 번만 지급) <input id="ref" maxlength="60" required placeholder="오류신고-12"></label><button>지급</button><button id="report" class="plain" type="button">오류 신고 보상 ${REPORT_REWARD} 채우기</button></form></section>
<section id="history"><details><summary>크레딧 내역(최근 100건)</summary><div class="scroll" tabindex="0" role="region" aria-label="크레딧 내역"><table>${th("시각,항목,#크레딧,종류,구분값")}<tbody id="entries"></tbody></table></div></details></section>
<section id="danger"><details><summary>계정 삭제</summary><p class="sub gap">손님이 탈퇴를 요청했을 때만 쓰세요. 크레딧 내역이 지워지고 되돌릴 수 없습니다. 충전 크레딧이나 기간이 남은 이용권·스킨이 있으면 먼저 환불해야 합니다. 로그인 계정은 Supabase에서 따로 지워야 합니다. 손님이 상점에서 직접 탈퇴하면 둘 다 지워집니다.</p><button id="remove" class="danger" type="button">계정 삭제</button></details></section>
</div>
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
