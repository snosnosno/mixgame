import type { Metadata } from "next";
import { Privacy } from "@/components/credits/Terms";

export const metadata: Metadata = { title: "개인정보 처리방침 · Privacy policy" };

export default function Page() {
  return <Privacy />;
}
