import type { Metadata } from "next";
import { ExamRunner } from "@/components/exam/ExamRunner";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "딜러 모의 시험 · Dealer Mock Exam",
  description: "홀덤·오마하·스터드·드로우 10종목 20문제 딜러 모의 시험. 80% 이상 맞히면 수료증 이미지를 받을 수 있습니다.",
  path: "/exam/",
});

export default function Page() {
  return <ExamRunner />;
}
