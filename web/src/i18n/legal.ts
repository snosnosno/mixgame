import { CARD_COMPANY, CREDITS_ENABLED, SKINS_ENABLED, TRANSFER_ON, WAYS } from "@/credits/enabled";
import { AD_CAP, COSTS, CREDIT_WON, EARN, FREE_PLAYS, PASS_DAYS, passesFor, productById, REFUND_DAYS, type ProductId, type SkinItem } from "@/credits/catalog";
import type { GuideSection } from "./guides";

/**
 * Terms of the credit store and the refund policy (/terms/, plan/08-business.md §4.2). Have them
 * reviewed before selling (decision B8); keep in step with src/credits (amounts) and the server.
 */
const priceKo = (id: ProductId) => `${productById(id)!.price.toLocaleString("ko-KR")}원`;
const priceEn = (id: ProductId) => `₩${productById(id)!.price.toLocaleString("en-US")}`;

/** The payment companies named in the terms and the privacy policy: PortOne passes payments on to them. */
const COMPANIES = {
  kicc: { ko: "이지페이(KICC)", koCompany: "한국정보통신(주)", en: "EasyPay (KICC)", enCompany: "KICC" },
  inicis: { ko: "KG이니시스", koCompany: "(주)케이지이니시스", en: "KG Inicis", enCompany: "KG Inicis" },
  kakaopay: { ko: "카카오페이", koCompany: "(주)카카오페이", en: "Kakao Pay", enCompany: "Kakao Pay" },
  tosspay: { ko: "토스페이", koCompany: "(주)비바리퍼블리카", en: "Toss Pay", enCompany: "Viva Republica" },
};
/** Whether anything is, or will be, paid in a payment window. Not when bank transfers are all there is. */
const BY_WINDOW = WAYS.length > 0 || !TRANSFER_ON;
const used = [
  ...(WAYS.length === 0 || WAYS.some((w) => !w.own) ? [COMPANIES[CARD_COMPANY]] : []),
  ...WAYS.filter((w) => w.own).map((w) => COMPANIES[w.method as "kakaopay" | "tosspay"]),
];
const PG = {
  ko: used.map((c) => c.ko).join(", "),
  koCompany: `(주)코리아포트원, ${used.map((c) => c.koCompany).join(", ")}(국내)`,
  en: used.map((c) => c.en).join(", "),
  enCompany: `PortOne Korea and ${used.map((c) => c.enCompany).join(", ")} (Korea)`,
  /** Cards need the card channel; a company's own channel takes only its easy pay. */
  card: WAYS.length === 0 || WAYS.some((w) => w.method === "card"),
};
const ifWindow = (...lines: string[]) => (BY_WINDOW ? lines : []);
/** Lines about bank transfers, only while the store takes them. */
const ifTransfer = (...lines: string[]) => (TRANSFER_ON ? lines : []);

/** Lines about the skins, only while the store shows them. */
const ifSkins = (...lines: string[]) => (SKINS_ENABLED ? lines : []);
/** The credit packs, which stop selling once the skins are on sale. Their refund rule stays for those already bought. */
const ifPacks = (...lines: string[]) => (SKINS_ENABLED ? [] : lines);
/** "1일권 500원(5크레딧), 7일권 …" */
const skinPrices = (item: SkinItem, lang: "ko" | "en") =>
  passesFor(item)
    .map((p) => (lang === "ko" ? `${p.days}일권 ${priceKo(p.id)}(${p.credits}크레딧 포함)` : `${p.days} ${p.days === 1 ? "day" : "days"} ${priceEn(p.id)} (with ${p.credits} credits)`))
    .join(", ");

const creditTerms: Record<"ko" | "en", GuideSection[]> = {
  ko: [
    {
      title: "서비스",
      points: [
        "딜러 마스터는 포커 딜러의 판정·계산을 연습하는 교육용 앱입니다.",
        "실제 돈이나 재화를 걸거나 따는 기능은 없습니다. 점수와 크레딧은 어떤 경우에도 현금 가치가 없습니다.",
      ],
    },
    {
      title: "이용 방법",
      points: [
        `연습은 한 판(연습 1회)을 시작할 때 ${COSTS.play}크레딧을 쓰고, '시간 제한 없이 풀기'는 한 판에 ${COSTS.untimed}크레딧을 씁니다. 결과 화면의 '다시 하기'도 새 한 판입니다.`,
        `하루 ${FREE_PLAYS}판은 크레딧 없이 할 수 있습니다(한국 시간 기준 날짜). 판 값은 30일 이용권, 오늘 남은 무료 판, 크레딧 순서로 냅니다.`,
        "판을 시작한 뒤에는 중간에 그만두어도 크레딧이나 무료 판을 돌려드리지 않습니다.",
        "판을 시작하려면 인터넷 연결이 필요합니다. 오프라인에서는 판을 시작할 수 없습니다.",
        "오늘의 믹스, 계산기, 보드 리딩 가이드, 규칙 요약은 크레딧 없이 씁니다.",
      ],
    },
    {
      title: "크레딧",
      points: [
        "크레딧은 이 앱 안에서 연습 판과 테이블 테마에만 쓰는 이용권입니다. 현금으로 바꾸거나, 다른 사람에게 보내거나, 선물할 수 없습니다.",
        "무료로 받은 크레딧(적립)과 결제로 산 크레딧(충전)을 따로 기록합니다. 쓸 때는 적립 크레딧부터 차감합니다.",
        `테이블 테마는 하나에 ${COSTS.theme}크레딧이고, 한 번 사면 그 계정에서 계속 씁니다. 화면 색만 바뀌고 문제나 점수에는 영향이 없습니다.`,
        ...ifSkins("스킨(카드 뒷면, 테이블, 칩, 아바타) 기간권을 사면 상품에 적힌 수만큼 연습 크레딧을 함께 드립니다. 이 크레딧은 충전 크레딧으로 기록하며, 쓰는 순서와 유효기간도 같아서 스킨 기간이 끝나도 남습니다. 스킨은 모양만 바꾸고 문제, 점수, 판정에는 영향이 없습니다."),
        "받는 양은 항목마다 미리 정해져 있고, 무작위로 주는 보상은 없습니다.",
        `보상형 광고(Google Ad Manager 제공)는 그날의 무료 판을 다 쓴 뒤 원할 때만 직접 열어 봅니다. 끝까지 보면 한 번에 ${EARN.ad}크레딧을 적립하며, 하루 ${AD_CAP}번까지 볼 수 있습니다. 30일 이용권을 쓰는 동안에는 보이지 않습니다.`,
        "충전 크레딧의 유효기간은 구매일부터 1년, 적립 크레딧도 받은 날부터 1년입니다.",
      ],
    },
    {
      title: "상품과 가격",
      points: [
        ...ifPacks(`크레딧 100: ${priceKo("c100")}`, `크레딧 270: ${priceKo("c270")}`),
        `30일 이용권: ${priceKo("pass30")}. 결제한 때부터 ${PASS_DAYS}일 동안 판마다 크레딧을 쓰지 않고, 광고가 나오지 않습니다. 이용권이 남아 있을 때 또 사면 끝나는 날부터 ${PASS_DAYS}일을 이어 붙입니다.`,
        ...ifSkins(
          `아바타 스킨: ${skinPrices("midnight-owl", "ko")}`,
          `칩 스킨: ${skinPrices("midnight-chip", "ko")}`,
          `카드 뒷면 스킨: ${skinPrices("midnight-card", "ko")}`,
          `테이블 스킨: ${skinPrices("midnight-table", "ko")}`,
          `스킨 세트(카드, 테이블, 칩, 아바타): ${skinPrices("midnight-set", "ko")}. 들어 있는 스킨을 이미 쓰고 있어도 가격은 같고, 그 스킨은 기간이 이어집니다.`,
          "스킨 기간권은 결제한 때부터 표시된 날수(하루는 24시간) 동안 그 계정에서 씁니다. 같은 스킨을 쓰는 중에 또 사면 끝나는 때부터 이어 붙입니다. 기간이 끝나면 기본 모양으로 돌아가고, 자동으로 연장되거나 결제되지 않습니다.",
          "스킨 기간권은 모양만 바꾸는 상품으로, 연습을 크레딧 없이 하는 30일 이용권과 다릅니다. 다른 사람에게 보내거나 팔 수 없습니다.",
        ),
      ],
    },
    {
      title: "결제",
      points: [
        "가격은 부가가치세를 포함합니다.",
        ...ifWindow(`${PG.card ? "카드·간편결제" : "간편결제"}는 결제대행사(${PG.ko})를 통해 합니다. 결제 정보(카드 번호 등)는 이 앱이 저장하지 않습니다.`),
        "상품은 모두 디지털 상품이라 배송이 없고 배송비도 없습니다. 결제가 확인되면 바로 로그인한 계정에 넣어 드리며, 이 사이트에서 바로 쓸 수 있습니다.",
        ...ifTransfer("계좌이체는 주문할 때 안내하는 계좌로 기한 안에 보냅니다. 운영자가 입금을 확인한 때를 결제한 때로 보고 상품을 넣어 드립니다. 기한이 지나도록 입금하지 않은 주문은 없던 것으로 합니다."),
        "만 19세 미만이 법정대리인 동의 없이 결제한 경우 취소할 수 있습니다.",
      ],
    },
    {
      title: "청약철회 · 환불",
      points: [
        `크레딧 팩: 구매 후 ${REFUND_DAYS}일 안에 충전 크레딧을 쓰지 않았으면 전액 환불합니다. 그 밖에는 남은 충전 크레딧의 비율만큼 결제 금액을 돌려드립니다(원 단위 버림).`,
        `30일 이용권: 결제 후 ${REFUND_DAYS}일 안이고 그 이용권으로 한 판도 하지 않았으면 전액 환불합니다. 그 밖에는(판을 했거나 ${REFUND_DAYS}일이 지났으면) 아직 쓰지 않은 날의 비율만큼 환불합니다(일 단위 내림). 이어 붙여 아직 시작하지 않은 이용권은 전액 환불합니다. 환불하면 그 이용권은 바로 끝납니다.`,
        ...ifSkins(
          `스킨 기간권: 결제 후 ${REFUND_DAYS}일 안이거나 기간이 남아 있으면 환불합니다. 결제 금액을 크레딧 몫(함께 받은 크레딧 1개에 ${CREDIT_WON}원)과 스킨 몫(나머지)으로 나누어, 크레딧 몫은 남은 크레딧만큼, 스킨 몫은 아직 시작하지 않은 날의 비율만큼 돌려드립니다(원 단위 버림). 시작한 날은 쓴 날로 세고, 이어 붙여 아직 시작하지 않은 기간권은 스킨 몫을 모두 돌려드립니다. 환불하면 그 기간과 남은 크레딧은 사라집니다.`,
          "스킨은 결제하면 바로 적용되는 디지털 상품이라, 사기 전에 상점에서 모양을 미리 볼 수 있습니다.",
          "상품이 표시된 내용과 다르면 받은 날부터 3개월 안, 그 사실을 안 날부터 30일 안에 환불을 신청할 수 있습니다.",
        ),
        "무료로 받은 크레딧과 하루 무료 판은 환불 대상이 아닙니다. 이미 시작한 판과 산 테마에 쓴 크레딧은 돌려드리지 않습니다.",
        "환불은 상점의 결제 내역에서 '환불 문의'를 누르거나, 주문 번호를 적어 아래 연락처로 신청해 주세요. 결제한 수단으로 취소됩니다.",
        ...ifTransfer("계좌이체로 산 상품은 알려 주신 구매자 본인 계좌로, 환불 금액을 확인한 날부터 3영업일 안에 보냅니다."),
      ],
    },
    {
      title: "계정 · 기기",
      points: [
        "게임과 무료 크레딧은 가입 없이 쓰며, 크레딧 내역은 이름·연락처 없이 만든 익명 계정에 저장됩니다.",
        "구매하려면 이메일과 비밀번호로 가입해야 합니다. 가입하면 그 기기의 크레딧이 회원 계정으로 이어지고, 다른 기기에서는 로그인으로 같은 크레딧과 구매 내역을 씁니다. 비밀번호를 잊으면 가입한 이메일로 다시 정합니다.",
        "가입하지 않았다면 기기를 바꾸거나 브라우저 데이터를 지웠을 때 상점의 복구 코드로 되찾을 수 있습니다. 가입하면 복구 코드는 더 이상 쓰이지 않습니다.",
        "회원은 상점의 로그인 칸에서 언제든 탈퇴할 수 있습니다. 탈퇴하면 크레딧과 사용 내역이 바로 지워지고 되살릴 수 없습니다. 충전 크레딧이나 이용 기간이 남아 있으면 탈퇴하기 전에 환불을 신청해 주세요.",
      ],
    },
    {
      title: "변경 · 중단",
      points: [
        "가격이나 받는 양을 바꿀 때는 앱에 미리 알립니다. 이미 산 크레딧과 이용권에는 영향이 없습니다.",
        "서비스를 중단할 때는 30일 전에 알리고, 남은 충전 크레딧과 이용권의 남은 날만큼 환불합니다.",
        ...ifSkins("스킨 기간권도 남은 날만큼 환불합니다."),
      ],
    },
  ],
  en: [
    {
      title: "The service",
      points: [
        "Dealer Master is a training app for poker dealers' rulings and pot math.",
        "Nothing can be wagered or won. Scores and credits never have cash value.",
      ],
    },
    {
      title: "How it works",
      points: [
        `Starting a round (one practice) costs ${COSTS.play} credit, or ${COSTS.untimed} credits with "No time limit" on. "Play again" on the results screen is a new round.`,
        `${FREE_PLAYS} rounds a day need no credits (the date in Korea). A round is paid by a 30-day pass first, then today's free rounds, then credits.`,
        "A round that has started is not given back, even if you stop halfway.",
        "Starting a round needs an internet connection. Rounds cannot start offline.",
        "Today's mix, the calculators, the board reading guide and the rules summaries need no credits.",
      ],
    },
    {
      title: "Credits",
      points: [
        "Credits are used inside this app for practice rounds and table themes only. They cannot be exchanged for money, sent to someone else, or gifted.",
        "Earned (free) credits and bought credits are kept apart. Earned credits are spent first.",
        `A table theme costs ${COSTS.theme} credits once and stays with the account. It changes colours only, never the questions or scores.`,
        ...ifSkins("A skin pass (card back, table, chips, avatar) comes with the number of practice credits shown on it. They are kept as bought credits, with the same order of use and the same validity, so they stay after the skin ends. Skins change looks only, never the questions, scores or rulings."),
        "Every reward is a fixed amount; there are no random rewards.",
        `Rewarded ads (served by Google Ad Manager) are offered once the day's free rounds are used and play only when you start one. Watched to the end, each adds ${EARN.ad} credits, up to ${AD_CAP} times a day. They are hidden while a 30-day pass runs.`,
        "Bought credits are valid for 1 year from purchase, earned credits for 1 year from the day you get them.",
      ],
    },
    {
      title: "Products and prices",
      points: [
        ...ifPacks(`100 credits: ${priceEn("c100")}`, `270 credits: ${priceEn("c270")}`),
        `30-day pass: ${priceEn("pass30")}. For ${PASS_DAYS} days from payment, rounds cost no credits and no ads appear. Buying again while one runs adds ${PASS_DAYS} days after it ends.`,
        ...ifSkins(
          `Avatar skin: ${skinPrices("midnight-owl", "en")}`,
          `Chip skin: ${skinPrices("midnight-chip", "en")}`,
          `Card back skin: ${skinPrices("midnight-card", "en")}`,
          `Table skin: ${skinPrices("midnight-table", "en")}`,
          `Skin set (cards, table, chips, avatar): ${skinPrices("midnight-set", "en")}. The price is the same if you already use a skin in it, and that skin is extended.`,
          "A skin pass runs on the account for the days shown (24 hours each) from payment. The same skin bought again while it runs is added on at the end. When it ends the default look comes back; nothing renews or is charged automatically.",
          "A skin pass changes looks only and is not the 30-day pass, which covers practice rounds. It cannot be sent or sold to anyone.",
        ),
      ],
    },
    {
      title: "Payment",
      points: [
        "Prices include VAT.",
        ...ifWindow(`${PG.card ? "Card and easy pay payments go" : "Easy pay payments go"} through ${PG.en}. This app never stores card details.`),
        "Every product is digital: nothing is shipped and there is no delivery fee. It is added to the account you are logged in to as soon as the payment is confirmed, and works on this site at once.",
        ...ifTransfer("A bank transfer goes to the account shown when you order, by the date shown. The product is added, and counts as paid, once the operator has seen the money. An order not paid in time is void."),
        "A purchase by a minor without a guardian's consent can be canceled.",
      ],
    },
    {
      title: "Withdrawal and refunds",
      points: [
        `Credit packs: refunded in full if none of the bought credits were used within ${REFUND_DAYS} days of purchase. Otherwise the unused share of bought credits is refunded pro rata (rounded down to the won).`,
        `30-day pass: refunded in full within ${REFUND_DAYS} days of payment if no round was played with it. Otherwise (a round was played or ${REFUND_DAYS} days have passed) the unused days are refunded pro rata (whole days, rounded down). A pass added after another that has not started yet is refunded in full. A refunded pass ends at once.`,
        ...ifSkins(
          `Skin passes: refundable within ${REFUND_DAYS} days of payment or while they run. The price is split into the credits' share (₩${CREDIT_WON} for each credit that came with it) and the skin's share (the rest). The first is refunded for the credits left, the second by the days not yet begun (rounded down to the won). A day that has begun counts as used; a pass added on that has not started yet gets its whole skin share back. The days and the credits left go with the refund.`,
          "A skin is a digital product that goes on as soon as it is paid for, so the store shows what it looks like before you buy.",
          "If a product differs from what was shown, you can ask for a refund within 3 months of receiving it and within 30 days of finding out.",
        ),
        "Free credits and the daily free rounds are not refundable. Credits spent on rounds already started or on themes are not given back.",
        "To ask for a refund, use \"Ask for a refund\" under Payments in the store, or send your order number to the contact below. The payment is canceled on the method used.",
        ...ifTransfer("For a bank transfer the money goes to an account in the buyer's own name, within 3 business days of the refund being confirmed."),
      ],
    },
    {
      title: "Account and devices",
      points: [
        "Games and free credits need no sign-up; credits are kept in an anonymous account, with no name or contact details.",
        "Buying needs a sign-up with email and password. Signing up carries this device's credits into the member account; on other devices, logging in shows the same credits and purchases. A forgotten password is reset by email.",
        "Without a sign-up, the store's recovery code brings credits back on a new device or after clearing browser data. After signing up, the recovery code no longer works.",
        "Members can delete their account at any time in the store's login section. Credits and the credit history are deleted at once and cannot be brought back. If bought credits or time on a pass are left, ask for a refund first.",
      ],
    },
    {
      title: "Changes and closing",
      points: [
        "Changes to prices or rewards are announced in the app first. Credits and passes already bought are not affected.",
        "If the service closes, it is announced 30 days ahead and unused bought credits and the days left on a pass are refunded.",
        ...ifSkins("The days left on skin passes are refunded too."),
      ],
    },
  ],
};

/** Terms while credits are off: nothing is sold, ads pay for the app. */
const freeTerms: Record<"ko" | "en", GuideSection[]> = {
  ko: [
    {
      title: "서비스",
      points: [
        "딜러 마스터는 포커 딜러의 판정·계산을 연습하는 교육용 앱입니다.",
        "실제 돈이나 재화를 걸거나 따는 기능은 없습니다. 점수는 어떤 경우에도 현금 가치가 없습니다.",
        "모든 종목을 무료로 쓸 수 있고, 지금은 앱 안에서 파는 상품이 없습니다.",
      ],
    },
    {
      title: "광고",
      points: [
        "홈과 결과 화면에는 배너 광고(카카오 애드핏)가 나올 수 있습니다. 연습 도중에는 광고가 나오지 않습니다.",
      ],
    },
    {
      title: "기록",
      points: ["연습 기록은 이 기기의 브라우저에만 저장됩니다. 내 기록 화면에서 파일로 저장해 두지 않았다면, 브라우저 데이터를 지우거나 기기를 바꿨을 때 되찾을 수 없습니다."],
    },
    {
      title: "변경 · 중단",
      points: ["유료 기능을 시작하거나 서비스를 중단할 때는 앱에 미리 알립니다."],
    },
  ],
  en: [
    {
      title: "The service",
      points: [
        "Dealer Master is a training app for poker dealers' rulings and pot math.",
        "Nothing can be wagered or won. Scores never have cash value.",
        "Every game is free, and nothing is sold in the app for now.",
      ],
    },
    {
      title: "Ads",
      points: [
        "The home and results screens may show a banner ad (Kakao AdFit). Ads never appear during a practice.",
      ],
    },
    {
      title: "Records",
      points: ["Practice records are saved only in this device's browser. Unless you saved them to a file on the records page, they cannot be recovered after clearing browser data or changing devices."],
    },
    {
      title: "Changes and closing",
      points: ["Paid features or closing the service are announced in the app first."],
    },
  ],
};

export const termsSections = CREDITS_ENABLED ? creditTerms : freeTerms;

/**
 * The refund policy on its own page (/refund/), for payment reviews that ask for a refund URL. Always
 * the credit store's payment and refund sections, so the page can be checked before credits go on.
 */
export const refundSections: Record<"ko" | "en", GuideSection[]> = {
  ko: creditTerms.ko.filter((s) => s.title === "결제" || s.title === "청약철회 · 환불"),
  en: creditTerms.en.filter((s) => s.title === "Payment" || s.title === "Withdrawal and refunds"),
};

/**
 * Privacy policy (개인정보 처리방침, 개인정보 보호법 제30조). Keep in step with what the app actually
 * stores and sends: src/stores, server/migrations, src/ads, src/components/Analytics.tsx.
 */
export const privacySections: Record<"ko" | "en", GuideSection[]> = {
  ko: [
    {
      title: "1. 처리하는 개인정보와 목적",
      points: [
        CREDITS_ENABLED
          ? `게임은 가입 없이 쓰며, 구매할 때만 이메일로 가입합니다. 주민등록번호는 받지 않습니다.`
          : "회원가입이 없고, 이름·연락처·주민등록번호처럼 사람을 알아보는 정보는 받지 않습니다.",
        CREDITS_ENABLED
          ? "기기에만 저장: 연습 기록, 설정, 크레딧 내역은 브라우저 저장소에 둡니다. 크레딧 서버를 쓰는 경우의 크레딧 내역을 빼면 서버로 보내지 않습니다."
          : "기기에만 저장: 연습 기록과 설정은 브라우저 저장소에만 두고 서버로 보내지 않습니다.",
        ...(CREDITS_ENABLED
          ? [
              "크레딧 서버: 익명 계정 번호, 복구 코드의 해시값, 크레딧 적립·사용 내역. 크레딧 잔액 관리와 결제·환불에 씁니다.",
              "회원(구매자): 이메일, 비밀번호(복원할 수 없는 해시값으로만 보관), 가입·로그인 기록, 약관 동의 시각. 로그인, 구매자 확인, 비밀번호 재설정에 씁니다.",
              `결제: 주문번호, 금액, 결제 키, 결제 일시. 결제 승인과 환불에 씁니다.${BY_WINDOW ? ` 카드번호 같은 결제 수단 정보는 결제대행사(${PG.ko})가 처리하며 이 앱은 받지 않습니다.` : ""}`,
              ...ifTransfer("입금자 이름(계좌이체로 살 때): 입금 확인에 씁니다. 결제하지 않은 주문의 이름은 30일 뒤 지웁니다. 환불할 때는 환불받을 계좌를 메일로 받아 송금에만 씁니다."),
              ...ifWindow("이름, 휴대폰 번호(구매할 때): 결제창을 여는 데 필요해 이메일과 함께 결제대행사에 바로 전달합니다. 서버에는 저장하지 않고, 다음 구매를 위해 이용자의 브라우저에만 기억합니다."),
            ]
          : []),
        "자동 수집: 접속 IP, 브라우저 정보, 접속 기록. 서비스 운영과 보안(호스팅 사업자 기록), 방문 통계(쿠키 없이 집계), 광고 제공(광고 사업자의 쿠키·광고 식별자)에 씁니다.",
      ],
    },
    {
      title: "2. 보유 기간과 파기",
      points: [
        ...(CREDITS_ENABLED
          ? [
              "계정과 크레딧 내역, 회원 정보(이메일 등): 탈퇴하거나 삭제를 요청하거나 서비스가 끝날 때까지 보관합니다.",
              "결제·환불 기록은 「전자상거래 등에서의 소비자보호에 관한 법률」에 따라 5년, 소비자 불만·분쟁 처리 기록은 3년 보관합니다.",
            ]
          : []),
        "기기에 저장된 정보는 브라우저 데이터를 지우면 바로 사라집니다.",
        "기간이 끝난 정보는 다시 살릴 수 없게 지웁니다.",
      ],
    },
    {
      title: "3. 제3자 제공",
      points: ["개인정보를 다른 곳에 제공하지 않습니다. 법령에 따라 수사기관 등이 요구하는 경우만 예외입니다."],
    },
    {
      title: "4. 처리 위탁과 국외 이전",
      points: [
        CREDITS_ENABLED
          ? "Cloudflare, Inc.(미국): 웹사이트 호스팅, 크레딧 서버·데이터베이스 운영. 계정 번호·크레딧 내역·결제 기록·접속 기록을 이용할 때마다 네트워크로 전송하며, 위탁 계약이 끝날 때까지 보관합니다."
          : "Cloudflare, Inc.(미국): 웹사이트 호스팅. 접속 기록을 이용할 때마다 네트워크로 전송하며, 위탁 계약이 끝날 때까지 보관합니다.",
        ...(CREDITS_ENABLED
          ? [
              ...ifWindow(`${PG.koCompany}: 결제 처리와 결제 취소. 이름, 휴대폰 번호, 이메일, 상품명, 금액, 주문번호를 결제할 때 전송합니다.`),
              "Supabase, Inc.(미국, 데이터는 서울 리전에 저장): 회원 로그인. 이메일·비밀번호 해시값·로그인 기록을 가입·로그인할 때 전송하며, 회원 정보를 삭제하거나 위탁 계약이 끝날 때까지 보관합니다.",
              "Resend, Inc.(미국): 가입 확인·비밀번호 재설정 메일 발송. 받는 사람의 이메일 주소를 메일을 보낼 때 전송하며, 발송 기록은 위탁 계약이 끝날 때까지 보관합니다.",
            ]
          : []),
        ...(CREDITS_ENABLED ? ["Google LLC(미국): 보상형 광고(Google Ad Manager). 광고 쿠키·광고 식별자, IP, 브라우저 정보를 광고를 볼 때 전송합니다."] : []),
        "(주)카카오(국내): 배너 광고(카카오 애드핏).",
        "GoatCounter(유럽연합): 방문 통계. 방문한 페이지, 브라우저 종류, 화면 크기, 국가를 쿠키 없이 집계하며 IP는 저장하지 않습니다.",
        CREDITS_ENABLED
          ? "국외 이전을 원하지 않으면 브라우저 설정으로 광고·통계를 막을 수 있습니다. 크레딧 서버를 거치지 않으면 크레딧 충전은 할 수 없습니다."
          : "국외 이전을 원하지 않으면 브라우저 설정으로 광고·통계를 막을 수 있습니다.",
      ],
    },
    {
      title: "5. 쿠키와 거부 방법",
      points: [
        "이 앱은 쿠키 대신 브라우저 저장소를 씁니다. 광고 사업자는 광고를 보여 주려고 쿠키를 쓸 수 있습니다.",
        "브라우저 설정에서 제3자 쿠키를 막거나, Google 광고 설정(adssettings.google.com)에서 맞춤 광고를 끌 수 있습니다. 막아도 연습은 그대로 할 수 있고, 광고가 나오지 않거나 맞춤이 아닌 광고가 나옵니다.",
      ],
    },
    {
      title: "6. 이용자의 권리",
      points: [
        CREDITS_ENABLED
          ? "회원은 상점의 로그인 칸에서 직접 탈퇴해 회원 정보와 크레딧 내역을 바로 지울 수 있습니다. 그 밖에도 언제든 개인정보의 열람·정정·삭제·처리정지를 요청할 수 있습니다. 상점의 계정 번호와 함께 아래 연락처로 보내 주세요. 10일 안에 처리합니다."
          : "언제든 개인정보의 열람·정정·삭제·처리정지를 요청할 수 있습니다. 아래 연락처로 보내 주세요. 10일 안에 처리합니다.",
        "기기에 저장된 정보는 브라우저 데이터를 지워 직접 삭제할 수 있습니다.",
      ],
    },
    {
      title: "7. 안전성 확보 조치",
      points: [
        ...(CREDITS_ENABLED
          ? [
              "복구 코드는 해시값으로만 저장해 운영자도 원래 코드를 알 수 없습니다.",
            ]
          : []),
        CREDITS_ENABLED
          ? "모든 통신은 HTTPS로 암호화하고, 관리자 기능은 별도 비밀 키로만 접근합니다."
          : "모든 통신은 HTTPS로 암호화합니다.",
      ],
    },
    {
      title: "8. 개인정보 보호책임자",
      points: ["김승호(대표). 연락처는 아래 사업자 정보에 있습니다."],
    },
    {
      title: "9. 권익침해 구제",
      points: [
        "개인정보침해신고센터 privacy.kisa.or.kr (국번 없이 118)",
        "개인정보분쟁조정위원회 kopico.go.kr (1833-6972)",
        "대검찰청 사이버수사과 spo.go.kr (국번 없이 1301)",
        "경찰청 사이버수사국 ecrm.police.go.kr (국번 없이 182)",
      ],
    },
    {
      title: "10. 변경",
      points: ["이 방침을 바꾸면 시행 7일 전에 앱에 알립니다."],
    },
  ],
  en: [
    {
      title: "1. What we process and why",
      points: [
        CREDITS_ENABLED
          ? `Games need no sign-up; only buying needs one, with an email. We never ask for ID numbers.`
          : "There is no sign-up, and we never ask for your name, contact details or ID numbers.",
        CREDITS_ENABLED
          ? "On your device only: practice records, settings and the credit history stay in browser storage and are not sent to us, except the credit history when the credits server is used."
          : "On your device only: practice records and settings stay in browser storage and are not sent to us.",
        ...(CREDITS_ENABLED
          ? [
              "Credits server: an anonymous account number, a hash of the recovery code, and credits earned and spent, to keep the balance and handle payments and refunds.",
              "Members (buyers): email, password (kept only as a hash that can't be reversed), sign-up and login records, and when the terms were accepted. To log in, identify buyers and reset passwords.",
              `Payments: order number, amount, payment key and time, to confirm and refund payments.${BY_WINDOW ? ` Card details are handled by ${PG.en}; this app never receives them.` : ""}`,
              ...ifTransfer("Sender's name (bank transfers): to find the payment. The name on an order never paid is deleted after 30 days. For a refund we ask by email for the account to send it to, and use it only for that."),
              ...ifWindow("Name and mobile number (when buying): passed with your email straight to the payment provider, which needs them to open the payment window. Our server does not store them; your own browser remembers them for the next purchase."),
            ]
          : []),
        "Collected automatically: IP address, browser details and access logs, for running and securing the service (hosting logs), visit counts (cookieless) and ads (the ad networks' cookies and ad identifiers).",
      ],
    },
    {
      title: "2. How long we keep it",
      points: [
        ...(CREDITS_ENABLED
          ? [
              "Account, credit history and member data (email and so on): until you delete your account, ask us to delete it, or the service closes.",
              "Payment and refund records: 5 years, and complaint and dispute records 3 years, as the Korean e-commerce consumer protection act requires.",
            ]
          : []),
        "Data on your device disappears when you clear the browser's data.",
        "Data past its period is deleted so it cannot be recovered.",
      ],
    },
    {
      title: "3. Sharing",
      points: ["We do not share personal data, except when the law requires it (for example, an investigation)."],
    },
    {
      title: "4. Processors and transfers abroad",
      points: [
        CREDITS_ENABLED
          ? "Cloudflare, Inc. (USA): website hosting and the credits server and database. Account number, credit history, payment records and access logs are sent over the network on each use and kept until the contract ends."
          : "Cloudflare, Inc. (USA): website hosting. Access logs are sent over the network on each use and kept until the contract ends.",
        ...(CREDITS_ENABLED
          ? [
              `${PG.enCompany}: payments and cancellations. Your name, mobile number and email, the product name, amount and order number are sent when you pay.`,
              "Supabase, Inc. (USA; data stored in the Seoul region): member login. Email, password hash and login records are sent at sign-up and login, and kept until the member data is deleted or the contract ends.",
              "Resend, Inc. (USA): sends the sign-up confirmation and password reset mails. The recipient's email address is sent when a mail goes out; delivery logs are kept until the contract ends.",
            ]
          : []),
        ...(CREDITS_ENABLED ? ["Google LLC (USA): rewarded ads (Google Ad Manager). Ad cookies and identifiers, IP and browser details are sent when you watch an ad."] : []),
        "Kakao Corp. (Korea): banner ads (Kakao AdFit).",
        "GoatCounter (EU): visit counts. Pages, browser type, screen size and country are counted without cookies; IP addresses are not stored.",
        CREDITS_ENABLED
          ? "To avoid transfers abroad, block ads and analytics in your browser. Buying credits needs the credits server."
          : "To avoid transfers abroad, block ads and analytics in your browser.",
      ],
    },
    {
      title: "5. Cookies",
      points: [
        "This app uses browser storage, not cookies. Ad networks may use cookies to show ads.",
        "Block third-party cookies in your browser, or turn off personalised ads at adssettings.google.com. Practice works the same; you'll see no ads or non-personalised ones.",
      ],
    },
    {
      title: "6. Your rights",
      points: [
        CREDITS_ENABLED
          ? "Members can delete their account, with their member data and credit history, in the store's login section. You can also ask to see, correct, delete or stop processing your data at any time: send your account number from the store to the contact below. We answer within 10 days."
          : "You can ask to see, correct, delete or stop processing your data at any time: write to the contact below. We answer within 10 days.",
        "Data on your device can be deleted by clearing the browser's data.",
      ],
    },
    {
      title: "7. Security",
      points: [
        ...(CREDITS_ENABLED
          ? [
              "Recovery codes are stored only as hashes; not even the operator can read them.",
            ]
          : []),
        CREDITS_ENABLED
          ? "All traffic is encrypted (HTTPS), and operator functions need a separate secret key."
          : "All traffic is encrypted (HTTPS).",
      ],
    },
    {
      title: "8. Privacy officer",
      points: ["Kim Seungho (owner). Contact details are in the business information below."],
    },
    {
      title: "9. Getting help (Korea)",
      points: [
        "Personal Information Infringement Report Center privacy.kisa.or.kr (118)",
        "Personal Information Dispute Mediation Committee kopico.go.kr (1833-6972)",
        "Supreme Prosecutors' Office cyber crime spo.go.kr (1301)",
        "Korean National Police Agency cyber bureau ecrm.police.go.kr (182)",
      ],
    },
    {
      title: "10. Changes",
      points: ["Changes are announced in the app 7 days before they take effect."],
    },
  ],
};
