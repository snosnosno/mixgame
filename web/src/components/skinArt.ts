import type { SkinId } from "@/credits/catalog";

/** A skin's picture (public/skins, made for this app: plan/2027-01-01-skin-shop-design.md says with what). */
export const skinArt = (id: SkinId) => `/skins/${id}.webp`;
