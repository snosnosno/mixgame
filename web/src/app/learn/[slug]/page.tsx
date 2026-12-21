import type { Metadata } from "next";
import { LearnPage } from "@/components/learn/Learn";
import { LEARN_ARTICLES, learnArticle } from "@/i18n/learn";
import { pageMetadata } from "@/lib/metadata";
import { learnMeta } from "@/lib/seo";

// Static export: one page per guide; any other slug is a 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return LEARN_ARTICLES.map((a) => ({ slug: a.slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return pageMetadata(learnMeta(learnArticle((await params).slug)!));
}

export default async function Page({ params }: Props) {
  return <LearnPage slug={(await params).slug} />;
}
