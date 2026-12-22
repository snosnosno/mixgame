import type { Metadata } from "next";
import { CREDITS_ENABLED } from "@/credits/enabled";
import { pageMetadata } from "@/lib/metadata";
import { Terms } from "@/components/credits/Terms";

export const metadata: Metadata = pageMetadata({
  title: CREDITS_ENABLED ? "이용약관 · 환불 규정 · Terms" : "이용약관 · Terms",
  description: "딜러 마스터 서비스 이용약관입니다. 이용 조건과 사업자 정보를 확인하세요.",
  path: "/terms/",
});

export default function Page() {
  return <Terms />;
}
