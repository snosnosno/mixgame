import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { SettingsHydrator } from "@/components/SettingsHydrator";
import "./globals.css";

// Set NEXT_PUBLIC_SITE_URL (e.g. https://plo.example.com) at build time so share previews get absolute URLs.
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title: {
    default: "PL OMAHA 연습 · PLO Practice",
    template: "%s · PLO Practice",
  },
  description:
    "팟 리밋 오마하(PLO) 보드 리딩, Hi/Low 판정, 팟 리밋 계산을 연습하는 무료 웹 게임. Practice PLO board reading and pot-limit math.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/logo.svg", type: "image/svg+xml" },
      { url: "/favicon.png", type: "image/png", sizes: "48x48" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
  openGraph: {
    type: "website",
    siteName: "PL OMAHA 연습",
    title: "PL OMAHA 연습 · PLO Practice",
    description: "보드 리딩 · Hi/Low 판정 · 팟 리밋 계산. 딜러와 플레이어를 위한 무료 훈련.",
    images: [{ url: "/og.jpg", width: 1200, height: 630 }],
  },
  twitter: { card: "summary_large_image", images: ["/og.jpg"] },
};

export const viewport: Viewport = {
  themeColor: "#082515",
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
