import type { Metadata } from "next";
import { Stats } from "@/components/stats/Stats";

export const metadata: Metadata = { title: "기록 · Records" };

export default function Page() {
  return <Stats />;
}
