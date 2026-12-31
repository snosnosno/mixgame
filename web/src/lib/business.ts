/**
 * Seller details the Electronic Commerce Act (전자상거래법 제10조) requires on the site: shown in the
 * home footer, the terms and the privacy policy. From the business registration (사업자등록증명,
 * 2026-01-19; address as the owner confirmed on 2026-12-31) and the mail-order sales report (통신판매업신고증, 2026-02-03). Never add the
 * representative's resident registration number or date of birth.
 *
 * Contact details are build settings so they can change without a code change:
 * NEXT_PUBLIC_SUPPORT_EMAIL, NEXT_PUBLIC_SUPPORT_PHONE.
 */
export const BUSINESS = {
  name: { ko: "스노스튜디오", en: "Sno Studio (스노스튜디오)" },
  owner: { ko: "김승호", en: "Kim Seungho (김승호)" },
  regNo: "107-37-40217",
  mailOrderNo: "제2026-인천부평-0255호",
  address: {
    ko: "인천광역시 부평구 장제로 177, 201호(부평동)",
    en: "201, 177 Jangje-ro, Bupyeong-gu, Incheon, Republic of Korea",
  },
  hosting: "Cloudflare, Inc.",
  email: process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "",
  phone: process.env.NEXT_PUBLIC_SUPPORT_PHONE ?? "",
} as const;

/** Fair Trade Commission page that confirms the mail-order registration (사업자 정보 확인). */
export const BUSINESS_CHECK_URL = `https://www.ftc.go.kr/bizCommPop.do?wrkr_no=${BUSINESS.regNo.replace(/-/g, "")}`;
