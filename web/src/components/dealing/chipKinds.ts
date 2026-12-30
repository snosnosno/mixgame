import { CylinderGeometry, MeshStandardMaterial } from "three";
import { CHIP } from "@/dealing/layout";
import { chipEdge, chipFace } from "./textures";

export const CHIP_KINDS = [
  { value: 100, base: "#1d1d20", spot: "#e8e2d2", label: "100" },
  { value: 500, base: "#5b2a86", spot: "#f0d9ff", label: "500" },
  { value: 1000, base: "#c98a13", spot: "#fff3cf", label: "1K" },
  { value: 5000, base: "#a3222b", spot: "#ffe6dc", label: "5K" },
  { value: 25000, base: "#1c6b41", spot: "#d9ffe6", label: "25K" },
  { value: 100_000, base: "#1479b0", spot: "#e2f5ff", label: "100K" },
  { value: 500_000, base: "#b62a6b", spot: "#ffe1ee", label: "500K" },
] as const;

export const chipShape = () => new CylinderGeometry(CHIP.r, CHIP.r, CHIP.h * 0.97, 32);

/** Edge, top and bottom. */
export function chipLook({ base, spot, label }: (typeof CHIP_KINDS)[number]) {
  const face = new MeshStandardMaterial({ map: chipFace(base, spot, label), roughness: 0.62 });
  return [new MeshStandardMaterial({ map: chipEdge(base, spot), roughness: 0.62 }), face, face];
}
