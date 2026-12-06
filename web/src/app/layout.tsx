import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { ServiceWorker } from "@/components/ServiceWorker";
import { SettingsHydrator } from "@/components/SettingsHydrator";
import "./globals.css";

// Set NEXT_PUBLIC_SITE_URL (e.g. https://dealer-master.pages.dev) at build time so share previews get absolute URLs.
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  metadataBase: siteUrl ? new URL(siteUrl) : undefined,
  title: {
    default: "딜러 마스터 · Dealer Master",
    template: "%s · 딜러 마스터",
  },
  description:
    "포커 딜러를 위한 무료 훈련: 홀덤·오마하·스터드·드로우 쇼다운 판정과 팟 계산. Free dealer training for showdowns and pot math in every poker game.",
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
    siteName: "딜러 마스터 · Dealer Master",
    title: "딜러 마스터 · Dealer Master",
    description: "쇼다운 판정 · 팟 계산 · 전 종목 규칙. 포커 딜러를 위한 무료 훈련.",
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
        <ServiceWorker />
        {children}
        <Script data-goatcounter="https://mixgame.goatcounter.com/count" src="https://gc.zgo.at/count.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
