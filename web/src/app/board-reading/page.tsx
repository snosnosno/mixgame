import type { Metadata } from "next";
import { Moved } from "@/components/Moved";

export const metadata: Metadata = { title: "보드 리딩 · Board Reading" };

export default function Page() {
  return <Moved to="/games/plo/showdown/" />;
}
