import type { Metadata } from "next";
import { PotCalculator } from "@/components/games/PotCalculator";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "팟 리밋 계산기 · Pot Limit Calculator",
  description: "팟 리밋 최대 레이즈(POT!) 계산기. 프리플랍·포스트플랍·리레이즈.",
  path: "/tools/pot-calculator/",
});

export default function Page() {
  return <PotCalculator />;
}
