import type { Metadata } from "next";
import { BoardReadingGame } from "@/components/games/BoardReadingGame";

export const metadata: Metadata = { title: "보드 리딩 · Board Reading" };

export default function Page() {
  return <BoardReadingGame />;
}
