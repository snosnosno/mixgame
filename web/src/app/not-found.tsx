import type { Metadata } from "next";
import { NotFound } from "@/components/NotFound";

export const metadata: Metadata = { title: "없는 페이지 · Page not found", robots: { index: false } };

/** Exported as 404.html, which the host sends for every address that is not there. */
export default function Page() {
  return <NotFound />;
}
