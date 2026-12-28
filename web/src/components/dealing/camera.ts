import { PerspectiveCamera, Vector3 } from "three";
import { CARD, type TableLayout } from "@/dealing/layout";
import type { Vec } from "@/dealing/pitch";
import { prepSpots } from "@/dealing/shuffle";

export interface View {
  position: Vector3;
  target: Vector3;
}

const FOV = 36;
/** Share of the screen the table may fill; the rest is for the text above and the buttons below. */
const FILL = { x: 0.95, y: 0.8 };

/** The closest dealer's-eye view (looking down at `angle`) that still shows all `spots`. */
export function fit(spots: readonly Vec[], aspect: number, angle: number): View {
  const cam = new PerspectiveCamera(FOV, aspect, 1, 900);
  const dir = new Vector3(0, Math.sin(angle), Math.cos(angle));
  const corners = spots.flatMap((s) => [-1, 1].flatMap((a) => [-1, 1].map((b) => new Vector3(s.x + a * CARD.w * 0.7, 0, s.z + b * CARD.h * 0.6))));
  const target = new Vector3();
  let dist = 160;
  for (let i = 0; i < 40; i++) {
    cam.position.copy(target).addScaledVector(dir, dist);
    cam.lookAt(target);
    cam.updateMatrixWorld();
    const seen = corners.map((c) => c.clone().project(cam));
    const top = Math.max(...seen.map((p) => p.y));
    const bottom = Math.min(...seen.map((p) => p.y));
    const [left, right] = [Math.min(...seen.map((p) => p.x)), Math.max(...seen.map((p) => p.x))];
    const need = Math.max((right - left) / 2 / FILL.x, (top - bottom) / 2 / FILL.y);
    target.x += ((left + right) / 2) * dist * 0.25 * aspect;
    target.z -= ((top + bottom) / 2) * dist * 0.25;
    dist *= 1 + (need - 1) * 0.6;
  }
  return { position: target.clone().addScaledVector(dir, dist), target };
}

export type Views = Record<"table" | "board" | "prep" | "hands", View>;

/** `hands`: what has to be seen to read the shown hands and push the pots. */
export function buildViews(l: TableLayout, aspect: number, tall: boolean, hands: readonly Vec[]): Views {
  const angle = tall ? 0.98 : 0.8;
  const s = prepSpots(l);
  const prep = fit([{ x: -s.arc.r - 2, z: s.arc.z }, { x: s.arc.r + 2, z: s.arc.z }, { x: 0, z: s.arc.z - s.arc.r }, s.cut, s.base], aspect, angle + 0.05);
  // A phone on its side has buttons in the upper corners: the hands stay under them.
  const under = aspect > 1.7 && hands.length > 0 ? [{ x: 0, z: Math.min(...hands.map((h) => h.z)) - 4 }] : [];
  return { prep, hands: fit([...l.board, ...l.board2, ...hands, ...under], aspect, angle + 0.12), table: fit([...l.seats.map((s, i) => ({ x: s.x + l.out[i].x * 7, z: s.z + l.out[i].z * 7 })), l.deck], aspect, angle), board: fit([...l.board, ...l.board2, l.pots[0], l.muck, l.burn, l.deck], aspect, angle + 0.08) };
}

export const newCamera = () => new PerspectiveCamera(FOV, 1, 5, 900);
