import type { Metadata } from "next";
import { Moved } from "@/components/Moved";
import { movedMetadata } from "@/lib/metadata";

export const metadata: Metadata = movedMetadata("HI/LO 보드 리딩 · HI/LO Board Reading", "/games/plo8/showdown/");

export default function Page() {
  return <Moved to="/games/plo8/showdown/" />;
}
