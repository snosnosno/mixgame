import type { Metadata } from "next";
import { Moved } from "@/components/Moved";

export const metadata: Metadata = { title: "Hi/Low 보드 리딩 · Hi/Low Board Reading" };

export default function Page() {
  return <Moved to="/games/o8/showdown/" />;
}
