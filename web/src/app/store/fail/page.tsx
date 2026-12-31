import type { Metadata } from "next";
import { CREDITS_ENABLED } from "@/credits/enabled";
import { StoreClosed } from "@/components/credits/Store";
import { PaymentResult } from "@/components/credits/PaymentResult";

export const metadata: Metadata = { title: "결제 실패 · Payment failed", robots: { index: false, follow: false } };

export default function Page() {
  return CREDITS_ENABLED ? <PaymentResult outcome="fail" /> : <StoreClosed />;
}
