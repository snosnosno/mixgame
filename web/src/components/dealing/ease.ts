import { CARD } from "@/dealing/layout";

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(Math.max(v, lo), hi);
export const smooth = (u: number) => u * u * (3 - 2 * u);
export const jitter = (n: number) => (Math.random() - 0.5) * 2 * n;
/** Half a standing card's width: a card turning over must not cut through the cloth. */
export const rollLift = (z: number) => Math.abs(Math.sin(z)) * (CARD.w / 2);
