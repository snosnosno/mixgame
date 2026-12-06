import type { Metadata } from "next";
import { PotCalculator } from "@/components/games/PotCalculator";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "팟 리밋 계산기 · Pot Limit Calculator",
  description: "팟 리밋 POT! 금액 계산기: 프리플랍·포스트플랍, 리레이즈까지 딜러가 부를 최대 레이즈 금액을 바로 계산합니다.",
  path: "/tools/pot-calculator/",
});

export default function Page() {
  return <PotCalculator />;
}
