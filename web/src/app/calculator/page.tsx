import type { Metadata } from "next";
import { Moved } from "@/components/Moved";
import { movedMetadata } from "@/lib/metadata";

export const metadata: Metadata = movedMetadata("팟 리밋 계산기 · Pot Limit Calculator", "/tools/pot-calculator/");

export default function Page() {
  return <Moved to="/tools/pot-calculator/" body="movedBodyCalc" />;
}
