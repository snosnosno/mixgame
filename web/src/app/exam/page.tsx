import type { Metadata } from "next";
import { ExamRunner } from "@/components/exam/ExamRunner";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "딜러 모의 시험 · Dealer Mock Exam",
  description: "홀덤·오마하·스터드·드로우 10종목 20문제 딜러 모의 시험. 80% 이상 맞히면 합격입니다.",
  path: "/exam/",
});

export default function Page() {
  return <ExamRunner />;
}
