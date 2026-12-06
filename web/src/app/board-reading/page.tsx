import type { Metadata } from "next";
import { Moved } from "@/components/Moved";
import { movedMetadata } from "@/lib/metadata";

export const metadata: Metadata = movedMetadata("보드 리딩 · Board Reading", "/games/plo/showdown/");

export default function Page() {
  return <Moved to="/games/plo/showdown/" />;
}
