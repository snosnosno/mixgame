import type { AvatarId } from "@/credits/catalog";
import { skinArt } from "./skinArt";

const RING: Record<AvatarId, string> = { "midnight-owl": "#b9aef0", "royal-fox": "#e9c873", "dancheong-tiger": "#e0a93e", "neon-cat": "#3fe0f0", "blossom-rabbit": "#f2b8c6", "ocean-penguin": "#e3c272" };

/** The player's picture. Decorative: the rank beside it says who it is. */
export function Avatar({ id, className = "" }: { id: AvatarId; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static export: no image server
    <img src={skinArt(id)} alt="" width={384} height={384} decoding="async" data-avatar={id} className={`shrink-0 rounded-full border-2 object-cover ${className}`} style={{ borderColor: RING[id] }} />
  );
}
