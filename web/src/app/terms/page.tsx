import type { Metadata } from "next";
import { CREDITS_ENABLED } from "@/credits/enabled";
import { Terms } from "@/components/credits/Terms";

export const metadata: Metadata = { title: CREDITS_ENABLED ? "이용약관 · 환불 규정 · Terms" : "이용약관 · Terms" };

export default function Page() {
  return <Terms />;
}
