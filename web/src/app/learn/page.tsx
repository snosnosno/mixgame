import type { Metadata } from "next";
import { LearnIndex } from "@/components/learn/Learn";
import { pageMetadata } from "@/lib/metadata";
import { learnIndexMeta } from "@/lib/seo";

export const metadata: Metadata = pageMetadata(learnIndexMeta());

export default function Page() {
  return <LearnIndex />;
}
