import type { Metadata } from "next";
import { DrillRunner } from "@/components/drills/DrillRunner";
import { drillRoutes } from "@/drills/registry";
import { pageMetadata } from "@/lib/metadata";
import { drillMeta } from "@/lib/seo";
import { getVariant } from "@/poker/variants/registry";
import type { DrillId } from "@/poker/variants/spec";

export const dynamicParams = false;

// Both segments come from here (bottom-up), so games with no playable drill yet get no drill pages.
export function generateStaticParams() {
  return drillRoutes();
}

type Props = { params: Promise<{ variant: string; drill: DrillId }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { variant, drill } = await params;
  return pageMetadata(drillMeta(getVariant(variant), drill));
}

export default async function Page({ params }: Props) {
  const { variant, drill } = await params;
  return <DrillRunner variant={variant} drill={drill} />;
}
