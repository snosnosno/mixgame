import type { Metadata } from "next";
import { DealingTable } from "@/components/dealing/DealingTable";

// A first version to try the feel of the cards: not linked from the home page or indexed yet.
export const metadata: Metadata = { title: "홀덤 딜링", robots: { index: false } };

export default function Page() {
  return <DealingTable />;
}
