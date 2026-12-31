import type { Metadata } from "next";
import { Challenge } from "@/components/home/Challenge";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "도전: 오늘의 믹스·모의 시험·오답 노트 · Challenge",
  description: "여러 종목을 섞어 푸는 오늘의 믹스와 모의 시험, 틀린 문제를 다시 푸는 오답 노트.",
  path: "/challenge/",
});

export default function Page() {
  return <Challenge />;
}
