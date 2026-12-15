import type { Metadata } from "next";
import { Refund } from "@/components/credits/Terms";

export const metadata: Metadata = { title: "환불 규정 · Refund policy" };

export default function Page() {
  return <Refund />;
}
