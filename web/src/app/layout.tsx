import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { SettingsHydrator } from "@/components/SettingsHydrator";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "PL OMAHA 연습 · PLO Practice",
    template: "%s · PLO Practice",
  },
  description:
    "팟 리밋 오마하(PLO) 보드 리딩, Hi/Low 판정, 팟 리밋 계산을 연습하는 무료 웹 게임. Practice PLO board reading and pot-limit math.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/favicon.png", apple: "/icons/Icon-192.png" },
};

export const viewport: Viewport = {
  themeColor: "#1b5e20",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body className="antialiased">
        <SettingsHydrator />
        {children}
        <Script data-goatcounter="https://mixgame.goatcounter.com/count" src="https://gc.zgo.at/count.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
