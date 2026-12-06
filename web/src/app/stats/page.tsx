import type { Metadata } from "next";
import { Stats } from "@/components/stats/Stats";

// Saved on this device only: nothing for search engines.
export const metadata: Metadata = { title: "기록 · Records", robots: { index: false, follow: true } };

export default function Page() {
  return <Stats />;
}
