import type { Metadata } from "next";
import { DealingPractice } from "@/components/dealing/DealingPractice";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "홀덤 딜링 연습 · Hold'em Dealing",
  description: "3D 테이블에서 셔플, 딜, 베팅 진행, 번과 보드, 쇼다운, 팟 밀기, 버튼 이동까지 홀덤 한 핸드를 직접 딜링합니다.",
  path: "/dealing/",
});

export default function Page() {
  return <DealingPractice />;
}
