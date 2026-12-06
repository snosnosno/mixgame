import type { Metadata } from "next";
import { SidePotCalculator } from "@/components/games/SidePotCalculator";

export const metadata: Metadata = { title: "사이드팟 계산기 · Side Pot Calculator" };

export default function Page() {
  return <SidePotCalculator />;
}
