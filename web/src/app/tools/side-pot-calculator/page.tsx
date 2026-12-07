import type { Metadata } from "next";
import { SidePotCalculator } from "@/components/games/SidePotCalculator";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "사이드팟 계산기 · Side Pot Calculator",
  description: "올인이 여러 명일 때 메인팟·사이드팟, 자격자, 데드 머니, 콜 안 된 벳 반환까지 계산.",
  path: "/tools/side-pot-calculator/",
});

export default function Page() {
  return <SidePotCalculator />;
}
