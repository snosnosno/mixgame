import type { Metadata } from "next";
import { DrillRunner } from "@/components/drills/DrillRunner";
import { Moved } from "@/components/Moved";
import { drillPairs } from "@/drills/registry";
import { movedMetadata, pageMetadata } from "@/lib/metadata";
import { drillMeta } from "@/lib/seo";
import { drillHome, getVariant } from "@/poker/variants/registry";
import type { DrillId } from "@/poker/variants/spec";

export const dynamicParams = false;

// Both segments come from here (bottom-up). Drills shared between games keep their old pages, which forward.
export function generateStaticParams() {
  return drillPairs();
}

type Props = { params: Promise<{ variant: string; drill: DrillId }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { variant, drill } = await params;
  const home = drillHome(variant, drill);
  const meta = drillMeta(getVariant(home), drill);
  return home === variant ? pageMetadata(meta) : movedMetadata(meta.title, meta.path);
}

export default async function Page({ params }: Props) {
  const { variant, drill } = await params;
  const home = drillHome(variant, drill);
  if (home !== variant) return <Moved to={`/games/${home}/${drill}/`} body="movedShared" />;
  return <DrillRunner variant={variant} drill={drill} />;
}
