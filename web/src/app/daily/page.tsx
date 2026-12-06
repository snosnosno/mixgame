import type { Metadata } from "next";
import { DailyRunner } from "@/components/daily/DailyRunner";

export const metadata: Metadata = { title: "오늘의 믹스 · Today's Mix" };

export default function Page() {
  return <DailyRunner />;
}
