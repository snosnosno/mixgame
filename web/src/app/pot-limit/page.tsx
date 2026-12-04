import type { Metadata } from "next";
import { PotLimitGame } from "@/components/games/PotLimitGame";

export const metadata: Metadata = { title: "팟 리밋 계산 · Pot Limit Practice" };

export default function Page() {
  return <PotLimitGame />;
}
