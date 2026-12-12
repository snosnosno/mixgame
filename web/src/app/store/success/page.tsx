import type { Metadata } from "next";
import { PaymentResult } from "@/components/credits/PaymentResult";

export const metadata: Metadata = { title: "결제 확인 · Payment", robots: { index: false, follow: false } };

export default function Page() {
  return <PaymentResult outcome="success" />;
}
