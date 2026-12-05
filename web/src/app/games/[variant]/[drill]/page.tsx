import type { Metadata } from "next";
import { DrillRunner } from "@/components/drills/DrillRunner";
import { drillRoutes } from "@/drills/registry";
import { ko, en, type MessageKey } from "@/i18n/messages";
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
  const key = `drill_${drill}` as MessageKey;
  return { title: `${getVariant(variant).short} ${ko[key]} · ${en[key]}` };
}

export default async function Page({ params }: Props) {
  const { variant, drill } = await params;
  return <DrillRunner variant={variant} drill={drill} />;
}
