import type { Metadata } from "next";
import { DailyRunner } from "@/components/daily/DailyRunner";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "오늘의 믹스 · Today's Mix",
  description: "매일 바뀌는 8종목(딜러스 초이스)과 HORSE·8-Game, 종목당 3문제. 모두 같은 문제.",
  path: "/daily/",
});

export default function Page() {
  return <DailyRunner />;
}
