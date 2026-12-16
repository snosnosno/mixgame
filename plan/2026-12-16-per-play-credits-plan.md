# 판당 크레딧 구현 계획

> **에이전트 작업자용:** 필수 하위 스킬 — 이 계획을 작업 단위로 구현할 때 superpowers:subagent-driven-development 또는 superpowers:executing-plans를 쓴다. 단계는 체크박스(`- [ ]`)로 추적한다.

**목표:** 종목 묶음 해제 모델을 걷어내고, 한 판 = 1크레딧(하루 무료 3판), 광고 제거(4,900원), 30일 이용권(6,900원)으로 바꾼다.

**구조:**
- 규칙은 지금처럼 순수 TS 원장(`web/src/credits/`) 한 곳에 있고, 앱(로컬 모드)과 Worker 서버가 같은 코드를 쓴다.
- 판은 시작할 때 `spend(…, "play", playId, …)`로 차감한다. 클라이언트가 만든 `playId` 덕분에 같은 요청을 다시 보내도 한 번만 빠진다.
- 광고 제거와 이용권은 결제가 승인될 때 `delta: 0`인 원장 항목으로 남기고, 환불되면 `replay`가 그 효과를 취소한다.

**기술 스택:** Next.js 정적 export, zustand, Cloudflare Worker + D1, 토스페이먼츠 v2, vitest, Playwright

**스펙:** `plan/adr/0007-per-play-credits.md` (이 계획과 함께 읽는다)

**작업 위치:** 워크트리 `C:/Users/user/Desktop/random_card/mixgame-per-play`, 브랜치 `feat/per-play-credits`. 명령은 `web/`에서 실행한다.

## 전역 제약
- 한 판 = 연습 1회(`DrillRunner` 세션). **시작할 때** 1크레딧을 뺀다. 그만둬도 돌려주지 않는다. "다시 하기"도 한 판이다.
- 판 값을 내는 순서: 이용권 → 오늘 무료 판(`FREE_PLAYS = 3`, 원격은 한국 날짜) → 크레딧 1 → 잠금
- 차감하지 않는 것: 오늘의 믹스, 계산기, 보드 리딩 가이드, 규칙 요약
- 상품:
  - `c100` 100크레딧 3,900원
  - `c270` 270크레딧 9,900원
  - `c600` 600크레딧 19,900원
  - `noads` 광고 제거 4,900원
  - `pass30` 30일 이용권 6,900원
- `EARN`: 첫 방문 30, 오늘의 믹스 3, 7일 연속 10, 배지 5, 승급 10, 광고 2(하루 5회, 30초 간격). `drill`과 `legacy`는 삭제한다.
- 원격 모드에서 서버에 닿지 못하면 판을 시작하지 않는다. 화면에는 "인터넷 연결이 필요합니다"를 띄운다.
- 강제 광고(3판마다, `AdGate`)는 무료 사용자에게만 나온다. 광고 제거 구매자와 이용권 사용자에게는 배너와 강제 광고가 모두 없다. 보상형 광고 버튼은 광고 제거 구매자에게만 보이고, 이용권 사용자에게는 숨긴다.
- 무작위 보상, 현금화, 양도는 만들지 않는다. 연습 화면 안에는 광고를 넣지 않는다. 서버는 클라이언트가 보낸 가격을 믿지 않는다.
- 사용자에게 보이는 문구는 한/영 둘 다 `i18n/messages.ts`에 둔다.

## 검토 초점
1. **응답을 잃고 같은 판을 다시 보내는 경우** → 한 번만 차감된다. 다시 보낸 시점에 무료 판이 다 떨어졌어도 유료 판으로 다시 빠지지 않는다. (Task 1, Task 3 테스트)
2. **자정을 넘긴 경우** → 새 날짜에는 무료 3판이 다시 생긴다. 어제의 `playId`를 다시 보내면 여전히 "이미 했다"로 처리한다. (Task 1)
3. **두 탭에서 잔액 1로 동시에 시작한 경우** → 하나만 통과하고 다른 하나는 `insufficient`가 된다. (Task 3)
4. **이용권이 끝나는 바로 그 시각** → 끝난 것으로 본다. 구간은 시작 포함, 끝 제외로 센다. 이용권 판이 그날의 무료 3판을 쓰지 않는다. (Task 1)
5. **오프라인에서 시작 버튼을 누른 경우** → 판을 시작하지 않고, 원장에 아무것도 남지 않으며, 안내를 띄운다. (Task 4)

---

### Task 1: 카탈로그와 판 차감 규칙

**파일:**
- 수정: `web/src/credits/catalog.ts`, `web/src/credits/ledger.ts`
- 테스트: `web/src/credits/ledger.test.ts` (catalogue·spending 묶음을 새로 쓰고, earning에서 drill·legacy 사례를 뺀다)

**인터페이스 (만드는 것):**
- `catalog.ts`
  - 삭제: `PACKS`, `PACK_IDS`, `PackId`, `packFor`, `isPackId`, `allPacksCost`, `DRILL_CAP`, `EARN.drill`, `EARN.legacy`
  - `PRODUCTS`: `{ id, kind: "credits" | "noAds" | "pass", credits, price }[]` (값은 전역 제약). 함께 `ProductKind`, `productById`
  - `COSTS = { play: 1 }`
  - `SinkId = "play"`
  - `FREE_PLAYS = 3`, `PASS_DAYS = 30`, `REFUND_DAYS = 7`
- `ledger.ts`
  - `CreditState = { free: number; paid: number; total: number; noAds: boolean; passUntil: string | null }`
  - `Access = "pass" | "freePlay" | "credit" | "locked"`
  - `accessFor(entries: readonly Entry[], today: string, at: string): Access`
  - `freePlaysLeft(entries: readonly Entry[], today: string): number`
  - `spend(entries, sink: "play", playId: string, today: string, at: string): LedgerResult`
  - `isPlayId(v: unknown): v is string` (`/^[A-Za-z0-9_-]{8,32}$/`)
- 판 항목의 `ref` 모양:
  - 무료 판: `reason: "freePlay"`, `ref: "{today}#{playId}"`, `kind: "free"`, `delta: 0`
  - 이용권 판: `reason: "passPlay"`, `ref: "{today}#{playId}@{orderId}"`, `kind: "free"`, `delta: 0`
  - 유료 판: `reason: "play"`, `ref: "{today}#{playId}"`. `charge` 결과대로 적립분을 먼저 쓴다.
- 이용권 구간(`passWindows`)은 Task 2에서 만든다. 이 작업에서는 `accessFor`가 이용권 항목이 없다고 보고 돌아가면 된다. Task 2가 그 자리를 채운다.

- [ ] **Step 1: 실패하는 테스트를 쓴다** (`describe("playing")`)
```ts
const PID = "p1234567";
it("three free plays a day, then a credit, then locked", () => {
  let e: Entry[] = [{ reason: "welcome", ref: "1", kind: "free", delta: 1, at: AT }];
  for (let i = 0; i < 3; i++) {
    expect(accessFor(e, T, AT)).toBe("freePlay");
    e = ok(e, spend(e, "play", `p000000${i}`, T, AT));
  }
  expect(freePlaysLeft(e, T)).toBe(0);
  expect(accessFor(e, T, AT)).toBe("credit");
  e = ok(e, spend(e, "play", PID, T, AT));
  expect(replay(e).total).toBe(0);
  expect(accessFor(e, T, AT)).toBe("locked");
  expect(errorOf(spend(e, "play", "p7654321", T, AT))).toBe("insufficient");
  expect(freePlaysLeft(e, "2026-12-13")).toBe(3);
});
it("the same play sent again is charged once, even after the free plays ran out", () => {
  let e: Entry[] = [{ reason: "welcome", ref: "1", kind: "free", delta: 5, at: AT }];
  e = ok(e, spend(e, "play", PID, T, AT));
  for (const id of ["pa000001", "pa000002"]) e = ok(e, spend(e, "play", id, T, AT));
  expect(spend(e, "play", PID, T, AT)).toEqual({ ok: true, entries: [] });
  expect(spend(e, "play", PID, "2026-12-13", AT)).toEqual({ ok: true, entries: [] });
});
it("bad play ids and unknown sinks are refused", () => {
  expect(errorOf(spend([], "play", "x", T, AT))).toBe("badTarget");
  expect(errorOf(spend([], "unlock", "stud", T, AT))).toBe("unknownSink");
});
```
catalogue 묶음에 추가할 것:
- 5개 상품의 id·kind·가격이 전역 제약과 같다
- 크레딧 팩은 클수록 1크레딧 값이 비싸지 않다
- `EARN`에 `drill`과 `legacy`가 없다

- [ ] **Step 2:** `npx vitest run src/credits/ledger.test.ts` → 새 사례가 실패한다(import 오류 또는 FAIL)
- [ ] **Step 3: 구현한다** — 위 인터페이스대로 `catalog.ts`와 `ledger.ts`를 고친다.
  - "이미 한 판"인지는 `freePlay`·`passPlay`·`play` 항목의 `ref`에서 `#` 뒤, `@` 앞을 꺼내 `playId`와 비교한다. 날짜와 상관없이 본다.
  - `replay`에서는 `unlocked`·`dayPasses`를 뺀다.
  - `earn`에서는 `drill`·`legacy` 분기를 지운다.
- [ ] **Step 4:** `npx vitest run src/credits` → PASS
- [ ] **Step 5: 커밋한다** — `feat: 판당 크레딧 규칙 — 하루 무료 3판, 같은 판은 한 번만 차감`

### Task 2: 광고 제거·이용권 원장 항목과 환불 계산

**파일:** 수정 `web/src/credits/ledger.ts`, 테스트 `web/src/credits/ledger.test.ts` (`describe("passes and no-ads")`, refunds 묶음)

**인터페이스:**
- 쓰는 것: Task 1의 `PRODUCTS`(kind), `PASS_DAYS`, `REFUND_DAYS`
- 만드는 것:
  - `paidEntry(order: { orderId: string; productId: string; credits: number }, at: string): Entry`
    - 크레딧 상품 → 기존 `purchaseEntry`
    - `noAds` → `{ reason: "noAds", ref: orderId, kind: "paid", delta: 0 }`
    - `pass` → `{ reason: "pass", ref: orderId, kind: "paid", delta: 0 }`
  - `passWindows(entries): { orderId: string; start: string; end: string }[]`
    - 환불 항목(`refund`, `ref`가 `"{orderId}:"`로 시작)이 있는 이용권은 뺀다.
    - 남은 것을 `at` 순으로 이어 붙인다: `start = max(결제 시각, 앞 구간의 end)`, `end = start + 30일`
  - `replay`:
    - `noAds` = 환불되지 않은 `noAds` 항목이 있다
    - `passUntil` = 마지막 구간의 `end`, 없으면 `null`
  - `accessFor`: `start <= at < end`인 구간이 있으면 `"pass"`
  - `spend`의 이용권 판 `ref`에는 그 구간의 `orderId`를 넣는다.
  - `refundFor(entries, order: { orderId: string; productId: string; credits: number; amount: number }, refunded: number, at: string): { credits: number; amount: number }`
    - 크레딧 상품 → 지금 규칙 그대로
    - `noAds` → 환불되지 않았고 결제 후 7일 이내면 전액, 아니면 0
    - `pass` → 구간이 없으면 0. 결제 후 7일 이내이고 `@{orderId}`로 끝나는 `passPlay`가 없으면 전액. 그 밖에는 `floor(amount × floor(max(0, end − max(at, start)) / 1일) / 30)`
    - 두 경우 모두 `credits: 0`

- [ ] **Step 1: 실패하는 테스트를 쓴다**
```ts
const P1 = paidEntry({ orderId: "o1", productId: "pass30", credits: 0 }, "2026-12-01T00:00:00.000Z");
const P2 = paidEntry({ orderId: "o2", productId: "pass30", credits: 0 }, "2026-12-10T00:00:00.000Z");
it("passes chain, end is exclusive, and pass plays leave the free plays alone", () => {
  expect(passWindows([P1, P2]).map((w) => w.end)).toEqual(["2026-12-31T00:00:00.000Z", "2027-01-30T00:00:00.000Z"]);
  expect(accessFor([P1], T, "2026-12-30T23:59:59.000Z")).toBe("pass");
  expect(accessFor([P1], "2026-12-31", "2026-12-31T00:00:00.000Z")).toBe("freePlay");
  const e = ok([P1], spend([P1], "play", "p1234567", T, AT));
  expect(e.at(-1)).toMatchObject({ reason: "passPlay", ref: `${T}#p1234567@o1`, delta: 0 });
  expect(freePlaysLeft(e, T)).toBe(3);
});
it("refunding the first pass pulls the next one forward and ends its effect", () => {
  const e = [P1, P2, refundEntry("o1:0", 0, AT)];
  expect(passWindows(e)).toEqual([{ orderId: "o2", start: "2026-12-10T00:00:00.000Z", end: "2027-01-09T00:00:00.000Z" }]);
});
it("pass refunds: full within 7 days if unused, else the unused days", () => {
  const o = { orderId: "o1", productId: "pass30", credits: 0, amount: 6900 };
  expect(refundFor([P1], o, 0, "2026-12-05T00:00:00.000Z")).toEqual({ credits: 0, amount: 6900 });
  const used = ok([P1], spend([P1], "play", "p1234567", "2026-12-02", "2026-12-02T00:00:00.000Z"));
  expect(refundFor(used, o, 0, "2026-12-05T00:00:00.000Z")).toEqual({ credits: 0, amount: 5980 }); // 26일
  expect(refundFor([P1], o, 0, "2026-12-21T00:00:00.000Z")).toEqual({ credits: 0, amount: 2300 }); // 10일
});
it("no-ads: refunded in full within 7 days, not after; a refund turns it off", () => {
  const N = paidEntry({ orderId: "n1", productId: "noads", credits: 0 }, AT);
  const o = { orderId: "n1", productId: "noads", credits: 0, amount: 4900 };
  expect(replay([N]).noAds).toBe(true);
  expect(refundFor([N], o, 0, "2026-12-19T03:00:00.000Z")).toEqual({ credits: 0, amount: 4900 });
  expect(refundFor([N], o, 0, "2026-12-19T03:00:01.000Z").amount).toBe(0);
  expect(replay([N, refundEntry("n1:0", 0, AT)]).noAds).toBe(false);
});
```
기존 "unspent bought credits come back pro rata" 테스트는 새 시그니처(`productId`, `at`)로 고쳐서 남긴다.

- [ ] **Step 2:** `npx vitest run src/credits/ledger.test.ts` → FAIL
- [ ] **Step 3: 구현한다** — 위 인터페이스대로. `sanitizeEntries`는 `delta: 0`을 이미 받아 주므로 바꾸지 않는다.
- [ ] **Step 4:** `npx vitest run src/credits` → PASS
- [ ] **Step 5: 커밋한다** — `feat: 광고 제거와 30일 이용권을 원장에 기록하고 환불액을 계산한다`

### Task 3: 서버 — 판 차감, 세 종류 상품, 환불, 운영자 화면

**파일:**
- 수정: `web/server/src/index.ts`, `store.ts`, `payments.ts`, `admin.ts`, `adminPage.ts`
- 테스트: `web/server/src/index.test.ts`

**인터페이스:**
- 쓰는 것: Task 1·2의 `spend`, `paidEntry`, `refundFor(entries, order, refunded, at)`, `productById(...).kind`
- 바꾸는 것:
  - `/v1/spend`: 규칙의 결과 항목이 비어 있으면(같은 판을 다시 보냄) `record`를 부르지 않고 지금의 원장을 돌려준다.
  - `/v1/orders` POST: `kind === "noAds"`인데 `replay(entries).noAds`가 이미 참이면 `409 { error: "already" }`
  - `store.markPaid`: `purchaseEntry` 대신 `paidEntry(order, at)`를 넣는다.
  - `store.addRefund`: `r.credits > 0`이거나 그 주문이 크레딧 상품이 아니면 `refundEntry(r.ref, r.credits, r.at)`를 넣는다. 그래서 대기 중인 환불도 효과를 멈추고, `dropRefund`가 지우면 효과가 되살아난다.
  - `payments.refundOrder`: `nothingToRefund`는 `amount === 0`이거나 (크레딧 상품이고 `credits === 0`)일 때만 낸다. `refundFor`에 `c.at`을 넘긴다.
  - `syncOrder`는 바꾸지 않는다. 크레딧 상품이 아닌 주문은 `credits`가 0이므로, `addRefund`가 `delta: 0` 환불 항목을 넣어 효과를 끝낸다.
  - `store.stats`: `spent` = `reason IN ('play')`의 `-delta` 합. `plays` = `reason IN ('freePlay','passPlay','play')`의 개수. `DayStats`에 `plays: number`를 더한다.
  - `adminPage.ts`:
    - `REASONS`에서 `unlock`, `day`, `drill`, `legacy`를 빼고 `freePlay: "무료 판"`, `passPlay: "이용권 판"`, `play: "판"`, `pass: "이용권"`을 더한다.
    - 잔액 줄은 `"적립 n, 충전 n" + (noAds ? ", 광고 제거" : "") + (passUntil ? ", 이용권 ~" + 날짜 : "")`
  - `admin.ts`: `refundFor`에 `productId`와 `today`가 아닌 `at`(ISO)을 넘긴다.

- [ ] **Step 1: 실패하는 테스트를 쓴다** (지금 쓰는 `call`·`newAccount`·`balance` 도우미를 그대로 쓴다)
  - `"plays: three free, then credits; the same play twice is charged once"`
    - 새 계정에 welcome(30)을 적립하고 `/v1/spend {sink:"play", target}`을 서로 다른 id로 4번 보낸다 → 잔액 29
    - 4번째 id를 다시 보낸다 → 200, 잔액 29
  - `"two plays at once with one credit: one goes through"`
    - 잔액 1, 무료 판 0인 계정에 다른 id 두 개로 `Promise.all` → 하나는 200, 하나는 409 `insufficient`, 잔액 0
  - `"no-ads and pass orders add their entry, not credits; no-ads cannot be bought twice"`
    - `noads` 주문과 승인(토스 모킹 `totalAmount: 4900`) → `replay(...).noAds === true`, `total`은 그대로
    - 다시 주문 → 409 `already`
    - `pass30` → `passUntil`이 승인 시각 + 30일
  - `"refunding a pass ends it; a refusal from Toss brings it back"`
    - 승인한 `pass30`을 운영자 환불 → `passUntil === null`, 토스 취소 금액 6900
    - 같은 사례에서 토스가 거절하고 조회 결과도 취소가 없으면 → `passUntil`이 되살아난다
  - `"a partial cancel at Toss ends a pass"`
    - `syncOrder`에 `balanceAmount: 3450` → `passUntil === null`
  - 기존 unlock·day·noAds(150크레딧) 사례는 지운다.
- [ ] **Step 2:** `npx vitest run server` → FAIL
- [ ] **Step 3: 구현한다** — 위 "바꾸는 것" 목록대로
- [ ] **Step 4:** `npx vitest run server src/credits` → PASS. `npx tsc --noEmit` → 서버 쪽 오류 0 (앱 쪽 오류는 Task 4~6에서 없어진다)
- [ ] **Step 5: 커밋한다** — `feat: 서버가 판을 차감하고 광고 제거·이용권 주문과 환불을 처리한다`

### Task 4: 앱 스토어 — 판 차감, 접근 상태, 광고 면제

**파일:**
- 수정: `web/src/stores/credits.ts`, `web/src/ads/gate.ts`, `web/src/credits/client.ts`(필요하면)
- 테스트: `web/src/stores/credits.test.ts`(없으면 만든다), `web/src/ads/gate.test.ts`

**인터페이스:**
- 쓰는 것: Task 1·2의 `accessFor`, `freePlaysLeft`, `replay`, `isPlayId`, `spend`
- 만드는 것:
  - `newPlayId(): string` — `crypto.randomUUID()`에서 `-`를 빼고 앞 20자
  - `useCredits` 상태에 `play: (playId: string) => Promise<CreditResult>` 추가
    - 원격: `api.spend(token, "play", playId)`
    - 로컬: `spendLocal`
    - 서버에 닿지 못하면 `{ ok: false, error: "offline" }`이고 원장은 그대로
  - 삭제: `trials`, `takeTrial`, `useTrialLeft`. `persist`의 `version`을 2로 올리고, `partialize`·`merge`에서 `trials`를 뺀다.
  - `init: () => Promise<void>` (`hasRecords` 인자와 legacy 적립을 지운다. 호출하는 곳을 고친다)
  - `useAccess(today: string | null): Access | "free" | null`
  - 크레딧이 꺼져 있으면 `"free"`
  - 날짜를 아직 모르면 `null` (화면은 잠금이 아니라 준비 중으로 그린다)
  - 그 밖에는 `accessFor(entries, today, now)`
- 7일 기준은 결제 시각부터 7×24시간까지 포함한다 (Task 2의 `noAds` 테스트가 경계를 고정한다)
  - `useFreePlaysLeft(today: string | null): number`
  - `useAdFree(): boolean` — `CREDITS_ENABLED && (noAds || 이용권이 지금 유효함)`
- `gate.ts`:
  - `adDue(adFree: boolean): boolean` — `REWARDED_ENABLED && !adFree && gamesSinceAd() >= GAMES_PER_AD`
  - `countGame()`은 `REWARDED_ENABLED`면 언제나 센다. `!CREDITS_ENABLED` 조건을 지운다.

- [ ] **Step 1: 실패하는 테스트를 쓴다**
  - `gate.test.ts`: `"ad-free players never get the gate"` — 3판을 센 뒤 `adDue(true) === false`, `adDue(false) === true`. 기존 사례는 `adDue(false)`로 고친다.
  - `credits.test.ts` (로컬 모드, `NEXT_PUBLIC_CREDITS_ENABLED=1`, API 없음):
    - `"play charges through the ledger and repeats are free"` — `init()` 뒤 `play("p1234567")`를 두 번 → `freePlay` 항목 1개
    - `"offline: play fails and leaves the ledger alone"` — 원격 모드로 두고 `api.spend`가 `ApiError("offline")`를 던지게 모킹 → `{ ok:false, error:"offline" }`, `entries` 길이 변화 없음
- [ ] **Step 2:** `npx vitest run src/stores src/ads` → FAIL
- [ ] **Step 3: 구현한다** — 위 인터페이스대로
- [ ] **Step 4:** `npx vitest run src/stores src/ads src/credits` → PASS
- [ ] **Step 5: 커밋한다** — `feat: 앱이 판을 시작할 때 크레딧을 쓰고, 광고 제거·이용권 사용자는 강제 광고를 건너뛴다`

### Task 5: 연습 화면 — 시작할 때 차감, 잠금 화면, 판 값 표시

**파일:**
- 수정: `web/src/components/drills/DrillRunner.tsx`, `web/src/components/credits/Credits.tsx`(`LockGate`, `AdBanner`, `RewardedAdButton`), `web/src/components/daily/DailyRunner.tsx`(`adDue` 인자만), `web/src/components/Home.tsx`, `web/src/components/VariantPage.tsx`, `web/src/i18n/messages.ts`

**인터페이스:**
- 쓰는 것: Task 4의 `useCredits().play`, `newPlayId`, `useAccess`, `useFreePlaysLeft`, `useAdFree`, `adDue(adFree)`
- `DrillRunner.start()`:
  1. `adDue(adFree)`이면 `go("ad")`
  2. 크레딧이 켜져 있으면 `await play(playIdRef.current)`
     - `insufficient` → 잠금 화면
     - `offline` → 시작 화면에 `needOnline` 안내
     - 그 밖의 실패 → 시작 화면
  3. 성공하면 `playIdRef.current = newPlayId()`로 바꾸고 판을 시작한다.
  - 같은 시작 시도를 다시 할 때는 같은 id를 쓴다.
  - 이 흐름에서 지울 것: `earnCredits("drill")` 호출, `pack`·`locked`·`takeTrial`·`trial` 인자, 쇼다운 체험
- `LockGate({ today })`:
  - `lockOutTitle`·`lockOutBody`
  - `RewardedAdButton` (보상을 받으면 잠금 화면이 사라지고 다시 시작할 수 있다)
  - 상점으로 가는 링크 2개: `/store#credits`, `/store#pass`
  - 묶음 목록, 해제·1일 이용권·체험 버튼은 지운다.
- 시작 화면의 판 값 `PlayCost({ today })`: `access`에 따라 `playPass`(날짜) / `playFree`(남은 n) / `playCredit`(잔액 n) / `lockOutTitle`
- `AdBanner`: `useAdFree()`면 숨긴다.
- `RewardedAdButton`: 이용권이 유효하면 숨긴다.
- `Home`: 종목 카드의 자물쇠(`locked`)를 지운다. 머리에 잔액과 `playFree`를 보여 준다.
- `VariantPage`: 묶음 잠금 띠를 지운다.
- 문구 (한국어는 그대로, 영어는 같은 뜻으로):
  - `playFree` "무료 {n}판 남음"
  - `playCredit` "1크레딧 (잔액 {n})"
  - `playPass` "이용권 {date}까지"
  - `lockOutTitle` "오늘 무료 판을 다 썼어요"
  - `lockOutBody` "광고를 보고 크레딧을 받거나, 크레딧이나 30일 이용권을 사면 계속할 수 있어요."
  - `needOnline` "인터넷 연결이 필요합니다"
  - 묶음·1일 이용권·체험 관련 키(`packUnlock`, `packDay`, `packDayActive`, `lockTitle`, `lockTrial`, `lockTrialUsed` 등)는 지운다.

- [ ] **Step 1:** `npx tsc --noEmit` → Task 1~4가 바꾼 이름 때문에 위 파일에서 오류가 난다. 이것이 이 작업의 시작점이다.
- [ ] **Step 2: 구현한다** — 위 목록대로
- [ ] **Step 3:** `npx tsc --noEmit && npx eslint src && npx vitest run` → 오류 0, 테스트 PASS
- [ ] **Step 4: 커밋한다** — `feat: 연습을 시작할 때 판 값을 보여 주고 차감하며, 다 쓰면 잠금 화면을 띄운다`

### Task 6: 상점·약관과 e2e

**파일:**
- 수정: `web/src/components/credits/Store.tsx`, `Terms.tsx`, `web/src/i18n/messages.ts`, `web/e2e/credits.spec.ts`, `web/e2e/adGate.spec.ts`(`adDue` 변화에 따른 부분만)

**인터페이스:** 쓰는 것 — `PRODUCTS`(kind), `useCreditState`(`noAds`, `passUntil`), `useCredits().buy`

- 상점은 세 칸으로 나눈다(`id="credits"`, `id="noads"`, `id="pass"`):
  - 크레딧 팩 3종
  - 광고 제거 4,900원 — 이미 샀으면 버튼 대신 "구매함"
  - 30일 이용권 6,900원 — 유효하면 "{date}까지"를 표시하고, 버튼은 "30일 더하기"
  - 보상형 광고 버튼·복구 코드·주문 내역은 유지한다. 묶음 목록, `allPacksCost`, 해제·1일 이용권 버튼은 지운다.
- 약관에 넣을 것: 판당 1크레딧, 하루 무료 3판, 시작하면 돌려주지 않음, 오프라인에서는 시작 불가, 다섯 상품 가격, ADR-0007 §8의 환불 규칙(크레딧 / 광고 제거 / 이용권)
- e2e `credits.spec.ts` (로컬 모드 빌드):
  - 기존 "first visit…locked…free showdown", "open a pack", "open every game at once" 테스트는 지운다.
  - `"first visit: three free plays, then one credit a game; free tools stay open"`
    - 시작 화면에 "무료 3판 남음"
    - 3판을 시작한 뒤 "1크레딧 (잔액 30)"
    - 4번째를 시작한 뒤 잔액 29
    - 오늘의 믹스와 계산기는 잔액이 바뀌지 않는다
  - `"out of credits: the lock screen offers an ad and the store"`
    - `localStorage`에 잔액 0과 오늘 무료 판 3개를 넣는다
    - 시작 → "오늘 무료 판을 다 썼어요"와 상점 링크
  - `"store: three packs, no-ads and the 30-day pass; buying needs the server"`
    - 상품 5개와 가격이 보인다
    - 로컬 모드에서는 구매 버튼이 막혀 있다
  - "payment pages", "credits off", "seller details" 테스트는 그대로 둔다.

- [ ] **Step 1:** `credits.spec.ts`를 위 시나리오로 고친다
- [ ] **Step 2:** `npm run e2e -- e2e/credits.spec.ts` → 새 시나리오가 FAIL (상점과 약관이 아직 옛 내용)
- [ ] **Step 3: 구현한다** — `Store.tsx`, `Terms.tsx`, 문구
- [ ] **Step 4:** `npm run e2e -- e2e/credits.spec.ts e2e/adGate.spec.ts` → PASS. 실제 브라우저에서 상점과 잠금 화면을 한 번 보고 unslop로 점검한다.
- [ ] **Step 5: 커밋한다** — `feat: 상점을 크레딧 팩·광고 제거·30일 이용권으로 바꾸고 약관에 판당 규칙과 환불을 적는다`

### Task 7: 문서와 전체 검증

**파일:**
- 수정: `plan/08-business.md` (§3.2~§3.7, §4.1의 오프라인 문장, §8의 B2·B3)
- 수정: `plan/adr/0006-full-paid-operations.md` (Status를 "부분 대체 — §1은 ADR-0007")
- 수정: `plan/adr/0007-per-play-credits.md` (Status를 Accepted)
- 수정: `plan/adr/README.md` (0007 추가)
- 수정: `web/src/credits/enabled.ts` 주석

- [ ] **Step 1:** 위 문서를 ADR-0007대로 고친다. 매출 시나리오는 이용권 기준으로 다시 쓴다. "오프라인에서 모든 드릴"이라는 약속을 거둔다는 내용을 다음 릴리스 노트 초안 항목으로 `08-business.md`에 적는다.
- [ ] **Step 2:** `npx tsc --noEmit && npx eslint && npx vitest run && npm run build && npm run e2e` → 모두 통과 (출력의 통과·실패 개수를 기록한다)
- [ ] **Step 3: 커밋한다** — `docs: 판당 크레딧 결정을 사업 문서와 ADR 목록에 반영한다`
