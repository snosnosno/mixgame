import type { Metadata } from "next";
import { PaymentResult } from "@/components/credits/PaymentResult";

export const metadata: Metadata = { title: "결제 실패 · Payment failed", robots: { index: false, follow: false } };

export default function Page() {
  return <PaymentResult outcome="fail" />;
}
