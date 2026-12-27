import { stackSpot, type TableLayout } from "@/dealing/layout";
import type { Vec } from "@/dealing/pitch";

/** A label wider than usual (the name of a hand) stays whole at the edge of the screen. */
const half = (el: HTMLElement) => Math.max(46, el.offsetWidth / 2 + 4);
const inside = (v: number, edge: number, size: number) => Math.min(Math.max(v, edge), size - edge);

/** Behind the chips; at the ends of the table, where that is off the screen, clear of the cards on the open side. */
function besideSeat(l: TableLayout, n: number): Vec {
  const [out, seat, stack] = [l.out[n], l.seats[n], stackSpot(l, n)];
  const tall = l.rz > l.rx;
  // On a wide table with many seats only the two next to the dealer have an open side.
  const open = tall || n === 0 || n === l.seats.length - 1;
  if (Math.abs(out.x) > 0.95 && open) return { x: seat.x + out.x * 4, z: seat.z + (tall ? -10 : 9.5) };
  const behind = tall ? 5 : 9;
  return { x: stack.x + out.x * behind, z: stack.z + out.z * behind };
}

/** Names and amounts stay over their seats ("seat:2") pots ("pot:0") and the muck as the camera moves. */
export function placeLabels(box: HTMLElement, l: TableLayout, onScreen: (v: Vec) => { x: number; y: number }) {
  const { clientWidth: w, clientHeight: h } = box;
  for (const el of box.children as HTMLCollectionOf<HTMLElement>) {
    const [kind, id] = (el.dataset.at ?? "").split(":");
    const n = Number(id);
    const p = onScreen(kind === "seat" ? besideSeat(l, n) : kind === "muck" ? { x: l.muck.x, z: l.muck.z - 6 } : { x: l.pots[n].x, z: l.pots[n].z + (n === 2 ? 6 : -6) });
    el.style.transform = `translate(${inside(p.x * w, half(el), w).toFixed(1)}px, ${inside(p.y * h, 20, h).toFixed(1)}px) translate(-50%, -50%)`;
  }
}
