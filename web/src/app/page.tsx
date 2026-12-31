import type { Metadata } from "next";
import { Home } from "@/components/home/Home";
import { pageMetadata } from "@/lib/metadata";
import { SITE_NAME } from "@/lib/seo";
import pkg from "../../package.json";

export const metadata: Metadata = {
  ...pageMetadata({
    title: SITE_NAME,
    description: "홀덤·오마하·스터드·드로우 딜러 연습. 쇼다운 판정, 팟·사이드팟 계산, 분배, 오늘의 믹스. 로그인 없이 무료로 시작. Poker dealer practice for every game, free to start.",
    path: "/",
  }),
  // The home page shows the bare site name, not the "· 딜러 마스터" template.
  title: { absolute: SITE_NAME },
};

export default function Page() {
  return <Home version={pkg.version} />;
}
