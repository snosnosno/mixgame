import type { Metadata } from "next";
import { PotCalculator } from "@/components/games/PotCalculator";

export const metadata: Metadata = { title: "팟 리밋 계산기 · Pot Limit Calculator" };

export default function Page() {
  return <PotCalculator />;
}
