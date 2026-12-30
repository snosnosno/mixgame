import type { Metadata } from "next";
import { DrillRunner } from "@/components/drills/DrillRunner";
import { Moved } from "@/components/Moved";
import { drillPairs } from "@/drills/registry";
import { movedMetadata, pageMetadata } from "@/lib/metadata";
import { drillMeta } from "@/lib/seo";
import { drillHome, getVariant, MERGED, mergedInto } from "@/poker/variants/registry";
import type { DrillId } from "@/poker/variants/spec";

export const dynamicParams = false;

// Both segments come from here (bottom-up). Drills shared between games, and those merged into the showdown, keep their old pages, which forward.
export function generateStaticParams() {
  return [...drillPairs(), ...MERGED.flatMap((m) => m.variants.map((variant) => ({ variant, drill: m.drill })))];
}

type Props = { params: Promise<{ variant: string; drill: DrillId }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { variant, drill } = await params;
  const merged = mergedInto(variant, drill);
  if (merged) {
    const { title, path } = drillMeta(getVariant(variant), merged);
    return movedMetadata(title, path);
  }
  const home = drillHome(variant, drill);
  const meta = drillMeta(getVariant(home), drill);
  return home === variant ? pageMetadata(meta) : movedMetadata(meta.title, meta.path);
}

export default async function Page({ params }: Props) {
  const { variant, drill } = await params;
  const merged = mergedInto(variant, drill);
  // Without the query: a seed or player count of the old practice means nothing to the new one.
  if (merged) return <Moved to={`/games/${variant}/${merged}/`} body="movedMerged" query={false} />;
  const home = drillHome(variant, drill);
  if (home !== variant) return <Moved to={`/games/${home}/${drill}/`} body="movedShared" />;
  return <DrillRunner variant={variant} drill={drill} />;
}
