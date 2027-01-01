import type { SkinId, TableSkinId } from "@/credits/catalog";

/** A skin's picture (public/skins, made for this app: plan/2027-01-01-skin-shop-design.md says with what). */
export const skinArt = (id: SkinId) => `/skins/${id}.webp`;
/** What is printed in the middle of a table skin's cloth, on a clear ground. */
export const feltArt = (id: TableSkinId) => `/skins/${id}-felt.webp`;

const loaded = new Map<string, HTMLImageElement>();
/**
 * A picture to draw on a canvas: there at once when it was asked for before. Otherwise null, and `then` is called when
 * it has come (never, without a connection: the next one to ask tries again).
 */
export function picture(src: string, then: (img: HTMLImageElement) => void): HTMLImageElement | null {
  const there = loaded.get(src);
  if (there) return there;
  const img = new Image();
  img.src = src;
  img.decode().then(
    () => {
      loaded.set(src, img);
      then(img);
    },
    (e: unknown) => console.warn(`No picture ${src}:`, e),
  );
  return null;
}
