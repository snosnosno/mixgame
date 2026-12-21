import type { Metadata } from "next";
import { About } from "@/components/about/About";
import { pageMetadata } from "@/lib/metadata";

export const metadata: Metadata = pageMetadata({
  title: "딜러 마스터 소개 · About Dealer Master",
  description: "포커 딜러 판정·팟 계산 연습 웹앱. 홀덤·오마하·스터드·드로우 전 종목, APT·TDA 규칙 기준, 모의 시험과 수료증. 딜러 지망생·현직 딜러·매장·아카데미용.",
  path: "/about/",
});

export default function Page() {
  return <About />;
}
