import type { Metadata } from "next";
import { VariantPage } from "@/components/VariantPage";
import { getVariant, VARIANTS } from "@/poker/variants/registry";

// Static export (ADR-0002): every game page is built from the registry; anything else is a 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return VARIANTS.map((v) => ({ variant: v.id }));
}

type Props = { params: Promise<{ variant: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const spec = getVariant((await params).variant);
  return { title: `${spec.name.ko} · ${spec.name.en}` };
}

export default async function Page({ params }: Props) {
  return <VariantPage id={(await params).variant} />;
}
