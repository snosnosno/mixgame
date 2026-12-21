import type { Metadata } from "next";
import { NotesRunner } from "@/components/notes/NotesRunner";
import { pageMetadata } from "@/lib/metadata";

// Each player's own notebook: nothing for search to show.
export const metadata: Metadata = {
  ...pageMetadata({
    title: "오답 노트 · Missed questions",
    description: "연습·오늘의 믹스·모의 시험에서 틀린 문제를 똑같이 다시 풉니다. 맞히면 노트에서 빠집니다.",
    path: "/notes/",
  }),
  robots: { index: false },
};

export default function Page() {
  return <NotesRunner />;
}
