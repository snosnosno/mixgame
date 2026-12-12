import type { Metadata } from "next";
import { Store, StoreClosed } from "@/components/credits/Store";
import { CREDITS_ENABLED } from "@/credits/enabled";

export const metadata: Metadata = { title: "크레딧 상점 · Credit store", robots: { index: false, follow: true } };

export default function Page() {
  return CREDITS_ENABLED ? <Store /> : <StoreClosed />;
}
