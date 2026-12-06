import type { Metadata } from "next";
import { DailyRunner } from "@/components/daily/DailyRunner";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "오늘의 믹스 · Today's Mix",
  description: "날짜로 정해진 8-Game·HORSE 로테이션 문제를 종목마다 3문제씩. 오늘은 누구나 같은 문제로 딜러 판정을 겨룹니다.",
  path: "/daily/",
});

export default function Page() {
  return <DailyRunner />;
}
