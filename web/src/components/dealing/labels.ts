import { CARD, stackSpot, type TableLayout } from "@/dealing/layout";
import type { Vec } from "@/dealing/pitch";

/** A label wider than usual (the name of a hand) stays whole at the edge of the screen. */
const half = (el: HTMLElement) => Math.max(46, el.offsetWidth / 2 + 4);
const inside = (v: number, edge: number, size: number) => Math.min(Math.max(v, edge), size - edge);

/** Behind the chips; at the ends of the table, where that is off the screen, clear of the cards on the open side. */
function besideSeat(l: TableLayout, n: number): Vec {
  const [out, seat, stack] = [l.out[n], l.seats[n], stackSpot(l, n)];
  const tall = l.rz > l.rx;
  // Over the row of a stud hand, off its cards and chips.
  if (l.stud && Math.abs(out.x) > 0.6) return { x: seat.x, z: seat.z - (tall ? 7.4 : 8.4) };
  // On a wide table with many seats only the two next to the dealer have an open side.
  const open = tall || n === 0 || n === l.seats.length - 1;
  if (Math.abs(out.x) > 0.95 && open) return { x: seat.x + out.x * 4, z: seat.z + (tall ? -10 : 9.5) };
  const behind = tall ? 5 : 9;
  return { x: stack.x + out.x * behind, z: stack.z + out.z * behind };
}

/** Names and amounts stay over their seats ("seat:2"), shown hands ("hand:2"), pots ("pot:0"), the low half ("low:0"), the bottom board's part ("second:0"), the muck and the discards as the camera moves. `close`: only the shown hands are in sight, or only the chips in front of the dealer; those have labels of their own (`ChipStage`). */
export function placeLabels(box: HTMLElement, l: TableLayout, onScreen: (v: Vec) => { x: number; y: number }, hand: (seat: number) => Vec, close: "hands" | "chips" | null, share: (seat: number) => Vec | null) {
  const { clientWidth: w, clientHeight: h } = box;
  for (const el of box.children as HTMLCollectionOf<HTMLElement>) {
    const [kind, id] = (el.dataset.at ?? "").split(":");
    const n = Number(id);
    if (kind === "row" || kind === "pile" || kind === "paid") continue;
    el.style.visibility = close === "chips" || (close && kind === "seat") ? "hidden" : "";
    if (kind === "hand") {
      // On the far edge of its cards, off their numbers.
      const { x, z } = hand(n);
      const p = onScreen({ x, z: z - CARD.h / 2 });
      el.style.transform = `translate(${inside(p.x * w, half(el), w).toFixed(1)}px, ${(p.y * h - 1).toFixed(1)}px) translate(-50%, -100%)`;
      continue;
    }
    const p = onScreen(kind === "share" ? (share(n) ?? l.work) : kind === "seat" ? besideSeat(l, n) : kind === "muck" || kind === "apart" ? { x: l[kind].x, z: l[kind].z - 6 } : kind === "low" ? { x: l.low.x, z: l.low.z - 6 } : kind === "second" ? { x: l.second.x, z: l.second.z - 6 } : { x: l.pots[n].x, z: l.pots[n].z + (n === 2 ? 6 : -6) });
    el.style.transform = `translate(${inside(p.x * w, half(el), w).toFixed(1)}px, ${inside(p.y * h, 20, h).toFixed(1)}px) translate(-50%, -50%)`;
  }
}
