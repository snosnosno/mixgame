import type { Metadata } from "next";
import { pageMetadata } from "@/lib/metadata";
import { Privacy } from "@/components/credits/Terms";

export const metadata: Metadata = pageMetadata({
  title: "개인정보 처리방침 · Privacy policy",
  description: "딜러 마스터가 처리하는 개인정보의 항목, 목적, 보관 기간과 삭제 요청 방법입니다.",
  path: "/privacy/",
});

export default function Page() {
  return <Privacy />;
}
