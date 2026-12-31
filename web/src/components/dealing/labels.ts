import { CARD, stackSpot, type TableLayout } from "@/dealing/layout";
import type { Vec } from "@/dealing/pitch";

/** A label wider than usual (the name of a hand) stays whole at the edge of the screen. */
const half = (el: HTMLElement) => Math.max(46, el.offsetWidth / 2 + 4);
const inside = (v: number, edge: number, size: number) => Math.min(Math.max(v, edge), size - edge);

/** Where the name of a seat goes, off its cards and chips. `grows`: more lines go up (-1) or down (1) from there, so that they cover neither. */
function besideSeat(l: TableLayout, n: number): Vec & { grows: 0 | 1 | -1 } {
  const [out, seat, stack] = [l.out[n], l.seats[n], stackSpot(l, n)];
  const { tall } = l;
  const beside = seat.z > 20;
  const side = Math.sign(out.x);
  // Over the row of a stud hand; under it next to the dealer, off the pot and the muck.
  if (l.stud && Math.abs(out.x) > 0.6 && (tall || !beside)) return beside ? { x: seat.x, z: seat.z + 7.4, grows: 1 } : { x: seat.x, z: seat.z - (tall ? 7.4 : 8.4), grows: -1 };
  // Under the chips; on a wide table on the outer side of them, where the screen ends below.
  if (beside) return tall ? { x: stack.x, z: stack.z + 9, grows: 1 } : { x: stack.x + side * 13, z: stack.z - 2, grows: 0 };
  // At the sides there is no room behind the seats.
  if (Math.abs(out.x) > 0.6) return tall ? { x: seat.x + out.x * 4, z: Math.min(seat.z - 10.5, stack.z - 7), grows: -1 } : { x: stack.x, z: stack.z - 11, grows: -1 };
  return { x: stack.x + out.x * 9, z: stack.z + out.z * 9, grows: -1 };
}

/** A box on the screen (px): its middle, half its width and half its height. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  /** It may only move this way: the names of the far seats go up, off their cards. */
  way?: 1 | -1;
}
const GAP = 2;
/** Half the height of a label of one line (px). */
const LINE = 10;
/** A name is not taken further than this (px) from its place onto the cards. */
const FAR = 90;
const overlap = (a: Box, b: Box) => Math.abs(a.x - b.x) < a.w + b.w && Math.abs(a.y - b.y) < a.h + b.h;

/**
 * Labels that would lie under the text and the buttons, or on one another, move up or down until they are free; those named first stay.
 * `fixed`: what they keep off. `height`: of the screen.
 */
export function apart(labels: readonly Box[], fixed: readonly Box[], height: number): Box[] {
  const done: Box[] = [];
  const onScreen = (b: Box) => b.y - b.h >= 0 && b.y + b.h <= height;
  /** Off everything in the way, first this way (0: the short one). */
  const free = (label: Box, first: number): Box => {
    let at = label;
    let way = first;
    for (let i = 0; i < 12; i++) {
      const wall = fixed.find((o) => overlap(at, o));
      const other = wall ?? done.find((o) => overlap(at, o));
      if (!other) break;
      // Away from the edge a wall stands at; from another label the short way. Once under way it does not turn back.
      way ||= (wall ? wall.y < height / 2 : at.y >= other.y) ? 1 : -1;
      at = { ...at, y: other.y + way * (other.h + at.h + GAP) };
    }
    return at;
  };
  for (const label of labels) {
    const at = free(label, label.way ?? 0);
    // No room over the cards: then on them, a little below what is written there.
    const other = !onScreen(at) && label.way ? free(label, -label.way) : at;
    // Nowhere: better covered than off the screen, or far from its seat.
    done.push(onScreen(at) ? at : onScreen(other) && Math.abs(other.y - label.y) <= FAR ? other : label);
  }
  return done;
}

/** Pots keep their places before the hands and shares, and those before the seats. */
const ORDER = ["pot", "low", "second", "muck", "apart", "hand", "share", "seat"];

/** Names and amounts stay over their seats ("seat:2"), shown hands ("hand:2"), pots ("pot:0"), the low half ("low:0"), the bottom board's part ("second:0"), the muck and the discards as the camera moves. `close`: only the shown hands are in sight, or only the chips in front of the dealer; those have labels of their own (`ChipStage`). `over`: the text and the buttons over the table. */
export function placeLabels(box: HTMLElement, l: TableLayout, onScreen: (v: Vec) => { x: number; y: number }, hand: (seat: number) => Vec, close: "hands" | "chips" | null, share: (seat: number) => Vec | null, over: Iterable<Element>) {
  const { clientWidth: w, clientHeight: h } = box;
  const labels: { el: HTMLElement; kind: string; hidden: boolean; at: Box }[] = [];
  for (const el of box.children as HTMLCollectionOf<HTMLElement>) {
    const [kind, id] = (el.dataset.at ?? "").split(":");
    const n = Number(id);
    if (!ORDER.includes(kind)) continue;
    const hidden = close === "chips" || (close !== null && kind === "seat");
    const size = { w: el.offsetWidth / 2, h: el.offsetHeight / 2 };
    if (kind === "hand") {
      // On the far edge of its cards, off their numbers.
      const { x, z } = hand(n);
      const p = onScreen({ x, z: z - CARD.h / 2 });
      labels.push({ el, kind, hidden, at: { ...size, x: inside(p.x * w, half(el), w), y: p.y * h - 1 - size.h } });
      continue;
    }
    const seat = kind === "seat" ? besideSeat(l, n) : null;
    const p = onScreen(seat ? seat : kind === "share" ? (share(n) ?? l.work) : kind === "muck" || kind === "apart" ? { x: l[kind].x, z: l[kind].z - 6 } : kind === "low" ? { x: l.low.x, z: l.low.z - 6 } : kind === "second" ? { x: l.second.x, z: l.second.z - 6 } : { x: l.pots[n].x, z: l.pots[n].z + (n === 2 ? 6 : -6) });
    labels.push({ el, kind, hidden, at: { ...size, x: inside(p.x * w, half(el), w), y: inside(p.y * h + (seat?.grows ?? 0) * Math.max(size.h - LINE, 0), Math.max(size.h, 20), h), ...(kind === "seat" && l.out[n].z < -0.9 && { way: -1 as const }) } });
  }
  const { left, top } = box.getBoundingClientRect();
  const fixed = [...over].map((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x - left + r.width / 2, y: r.y - top + r.height / 2, w: r.width / 2, h: r.height / 2 };
  });
  const seen = labels.filter((x) => !x.hidden).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
  const free = apart(seen.map((x) => x.at), fixed.filter((o) => o.w > 0), h);
  for (const { el, hidden } of labels) el.style.visibility = hidden ? "hidden" : "";
  seen.forEach(({ el }, i) => (el.style.transform = `translate(${free[i].x.toFixed(1)}px, ${free[i].y.toFixed(1)}px) translate(-50%, -50%)`));
  // A name that had to move up keeps a line down to its seat.
  seen.forEach(({ el, at }, i) => el.style.setProperty("--stem", `${at.way ? Math.max(at.y - free[i].y, 0).toFixed(1) : 0}px`));
}
