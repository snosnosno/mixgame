import type { Metadata } from "next";
import { VariantPage } from "@/components/VariantPage";
import { getVariant, VARIANTS } from "@/poker/variants/registry";
import { pageMetadata } from "@/lib/metadata";
import { variantMeta } from "@/lib/seo";

// Static export (ADR-0002): every game page is built from the registry; anything else is a 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return VARIANTS.map((v) => ({ variant: v.id }));
}

type Props = { params: Promise<{ variant: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return pageMetadata(variantMeta(getVariant((await params).variant)));
}

export default async function Page({ params }: Props) {
  return <VariantPage id={(await params).variant} />;
}
