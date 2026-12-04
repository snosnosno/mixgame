import type { Metadata } from "next";
import { HiLowGame } from "@/components/games/HiLowGame";

export const metadata: Metadata = { title: "Hi/Low 보드 리딩" };

export default function Page() {
  return <HiLowGame />;
}
