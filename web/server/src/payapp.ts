import { sameText } from "./http";

/**
 * PayApp server calls (docs.payapp.kr/dev_center01.html: 결제요청, 결제통보, 결제 취소). Calls are form
 * POSTs, answers are URL-encoded pairs with state=1 for success. PayApp's manual has no payment
 * lookup, so an order is only ever paid by a notice that proves it knows our keys.
 */
const API = "https://api.payapp.kr/oapi/v2";
/** Cards and easy pay only: phone bills cannot be canceled freely and virtual accounts are paid later. */
const PAY_TYPES = "card,kakaopay,naverpay,applepay,payco,tosspay,smilepay";

export interface PayAppKeys {
  userid: string;
  /** 연동 KEY */
  linkkey: string;
  /** 연동 VALUE */
  linkval: string;
  /** 결제 KEY: signs our cancels and their notices. Never sent. */
  requestkey: string;
}

export type PayAppResult = { ok: true; body: Record<string, string> } | { ok: false; unknown: boolean; code: string; message: string };

/** Never throws. `unknown`: no usable answer, so the request may have gone through. */
async function call(fields: Record<string, string>, fetcher: typeof fetch): Promise<PayAppResult> {
  try {
    const res = await fetcher(API, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded; charset=utf-8" }, body: new URLSearchParams(fields).toString() });
    const body = Object.fromEntries(new URLSearchParams((await res.text()).trim()));
    if (res.ok && body.state === "1") return { ok: true, body };
    return { ok: false, unknown: !res.ok || body.state !== "0", code: body.errno || "UNKNOWN", message: (body.errorMessage ?? "").slice(0, 200) };
  } catch {
    return { ok: false, unknown: true, code: "NETWORK", message: "" };
  }
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** yyyymmddhhiiss in Korea; PayApp allows 15 minutes either way. */
const koreaStamp = (at: string) => new Date(Date.parse(at) + 9 * 3_600_000).toISOString().replace(/\D/g, "").slice(0, 14);

/** A Korean mobile number as digits, or "" when it is not one. */
export function mobileNumber(v: unknown): string {
  const digits = typeof v === "string" && v.length <= 20 ? v.replace(/[\s-]/g, "") : "";
  return /^01[016789]\d{7,8}$/.test(digits) ? digits : "";
}

/** Asks for a payment. The answer has the payment page's address (payurl) and PayApp's number (mul_no). */
export const requestPayment = (
  keys: PayAppKeys,
  p: { orderId: string; name: string; amount: number; phone: string; feedbackUrl: string; returnUrl: string },
  fetcher: typeof fetch,
) =>
  call(
    {
      cmd: "payrequest",
      userid: keys.userid,
      goodname: p.name,
      price: String(p.amount),
      recvphone: p.phone,
      feedbackurl: p.feedbackUrl,
      returnurl: p.returnUrl,
      var1: p.orderId,
      smsuse: "n",
      checkretry: "y",
      skip_cstpage: "y",
      openpaytype: PAY_TYPES,
    },
    fetcher,
  );

/** Cancels all or part of a payment. PayApp has no idempotency key: never repeat a partial cancel blindly. */
export async function cancelPayApp(keys: PayAppKeys, p: { requestNo: string; amount: number; partial: boolean; reason: string; at: string }, fetcher: typeof fetch) {
  const requestdate = koreaStamp(p.at);
  return call(
    {
      cmd: "paycancel",
      userid: keys.userid,
      linkkey: keys.linkkey,
      requestdate,
      hash: await sha256(keys.userid + requestdate + keys.requestkey),
      mul_no: p.requestNo,
      cancelmemo: p.reason,
      partcancel: p.partial ? "1" : "0",
      ...(p.partial ? { cancelprice: String(p.amount) } : {}),
    },
    fetcher,
  );
}

const SIGNED = ["4", "9", "64", "70", "71"];

/** Whether a notice comes from PayApp: our account and both keys, and the hash on every notice that moves money. */
export async function genuineNotice(keys: PayAppKeys, n: URLSearchParams): Promise<boolean> {
  const field = (name: string) => n.get(name) ?? "";
  if (!sameText(field("userid"), keys.userid) || !sameText(field("linkkey"), keys.linkkey) || !sameText(field("linkval"), keys.linkval)) return false;
  if (!SIGNED.includes(field("pay_state"))) return true;
  return /^\d{14}$/.test(field("responsedate")) && sameText(field("hash").toLowerCase(), await sha256(keys.userid + field("responsedate") + keys.requestkey));
}
