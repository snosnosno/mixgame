import type { Metadata } from "next";
import { Terms } from "@/components/credits/Terms";

export const metadata: Metadata = { title: "이용약관 · 환불 규정 · Terms" };

export default function Page() {
  return <Terms />;
}
