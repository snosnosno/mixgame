import type { Metadata } from "next";
import { ResetPassword } from "@/components/credits/ResetPassword";

// The reset link carries a token: no indexing, and no Referer to anything this page loads.
export const metadata: Metadata = { title: "비밀번호 다시 정하기 · New password", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function Page() {
  return <ResetPassword />;
}
