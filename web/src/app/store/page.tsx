import type { Metadata } from "next";
import { Store } from "@/components/credits/Store";

export const metadata: Metadata = { title: "크레딧 상점 · Credit store", robots: { index: false, follow: true } };

export default function Page() {
  return <Store />;
}
