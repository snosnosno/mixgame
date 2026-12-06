import type { Metadata } from "next";
import { Moved } from "@/components/Moved";

export const metadata: Metadata = { title: "팟 리밋 계산기 · Pot Limit Calculator" };

export default function Page() {
  return <Moved to="/tools/pot-calculator/" body="movedBodyCalc" />;
}
