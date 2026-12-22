import type { Metadata, Viewport } from "next";
import { Analytics } from "@/components/Analytics";
import { ServiceWorker } from "@/components/ServiceWorker";
import { SettingsHydrator } from "@/components/SettingsHydrator";
import { SITE_NAME, SITE_URL } from "@/lib/seo";
import "./globals.css";

export const metadata: Metadata = {
  // NEXT_PUBLIC_SITE_URL at build time (src/lib/seo.ts): canonical links, share previews, sitemap.
  metadataBase: new URL(SITE_URL),
  applicationName: SITE_NAME,
  title: {
    default: SITE_NAME,
    template: "%s · 딜러 마스터",
  },
  description:
    "홀덤·오마하·스터드·드로우 딜러 연습. 쇼다운 판정과 팟 계산을 로그인 없이 무료로 시작. Poker dealer practice: showdowns and pot math in every game.",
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
    siteName: SITE_NAME,
    locale: "ko_KR",
    title: SITE_NAME,
    description: "전 종목 쇼다운 판정과 팟 계산. 무료로 시작하는 딜러 연습.",
    images: [{ url: "/og.jpg", width: 1200, height: 630 }],
  },
  twitter: { card: "summary_large_image", images: ["/og.jpg"] },
};

export const viewport: Viewport = {
  themeColor: "#082515",
  width: "device-width",
  initialScale: 1,
  // Lets env(safe-area-inset-*) report the home indicator and notch, so the pinned keypad clears them.
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body className="antialiased">
        <SettingsHydrator />
        <ServiceWorker />
        {children}
        <Analytics />
      </body>
    </html>
  );
}
