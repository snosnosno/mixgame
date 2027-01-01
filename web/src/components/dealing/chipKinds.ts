import { CylinderGeometry, MeshStandardMaterial } from "three";
import type { ChipSkinId } from "@/credits/catalog";
import { CHIP } from "@/dealing/layout";
import { chipEdge, chipFace, chipSkin } from "./textures";

export const CHIP_KINDS = [
  { value: 100, base: "#1d1d20", spot: "#e8e2d2", label: "100" },
  { value: 500, base: "#5b2a86", spot: "#f0d9ff", label: "500" },
  { value: 1000, base: "#c98a13", spot: "#fff3cf", label: "1K" },
  { value: 5000, base: "#a3222b", spot: "#ffe6dc", label: "5K" },
  { value: 25000, base: "#1c6b41", spot: "#d9ffe6", label: "25K" },
  { value: 100_000, base: "#1479b0", spot: "#e2f5ff", label: "100K" },
  { value: 500_000, base: "#b62a6b", spot: "#ffe1ee", label: "500K" },
] as const;

/** The edge spots and the print of a chip skin. */
const SKIN_METAL: Record<ChipSkinId, string> = { "midnight-chip": "#dcd9f5", "royal-chip": "#e9c873", "dancheong-chip": "#e8b04a", "neon-chip": "#4fe3f2", "blossom-chip": "#f8d3dc", "ocean-chip": "#e8cd86" };

export const chipShape = () => new CylinderGeometry(CHIP.r, CHIP.r, CHIP.h * 0.97, 32);

/** Edge, top and bottom, in the chip skin picked. The colour of the value stays whatever the skin: dealers read chips by it. */
export function chipLook({ base, spot, label }: (typeof CHIP_KINDS)[number]) {
  const skin = chipSkin();
  const spots = skin ? SKIN_METAL[skin] : spot;
  const shine = skin ? { roughness: 0.4, metalness: 0.15 } : { roughness: 0.62 };
  const face = new MeshStandardMaterial({ map: chipFace(base, spots, label, skin), ...shine });
  return [new MeshStandardMaterial({ map: chipEdge(base, spots), ...shine }), face, face];
}
