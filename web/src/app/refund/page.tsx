import type { Metadata } from "next";
import { pageMetadata } from "@/lib/metadata";
import { Refund } from "@/components/credits/Terms";

export const metadata: Metadata = pageMetadata({
  title: "환불 규정 · Refund policy",
  description: "딜러 마스터 크레딧과 30일 이용권의 청약철회·환불 기준, 신청 방법입니다.",
  path: "/refund/",
});

export default function Page() {
  return <Refund />;
}
