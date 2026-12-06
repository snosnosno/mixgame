import type { Metadata } from "next";
import { SidePotCalculator } from "@/components/games/SidePotCalculator";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "사이드팟 계산기 · Side Pot Calculator",
  description: "올인이 여러 명일 때 메인 팟과 사이드팟 금액, 팟마다 자격자, 죽은 돈과 콜되지 않은 벳 반환까지 계산합니다.",
  path: "/tools/side-pot-calculator/",
});

export default function Page() {
  return <SidePotCalculator />;
}
