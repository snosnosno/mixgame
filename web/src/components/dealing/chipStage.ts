import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from "three";
import { giveOdd, notch, oddLeft, rounds, share, type Row } from "@/dealing/chipWork";
import { pileX, rowZ, STACK_X } from "@/dealing/cut";
import { CHIP, type TableLayout } from "@/dealing/layout";
import type { Vec } from "@/dealing/pitch";
import { playCardSound } from "./cardSound";
import { ChipSet, column, type Goal } from "./chipSet";
import { clamp } from "./ease";

interface Options {
  layout: TableLayout;
  rows: readonly Row[];
  /** Change for a player: one pile, which is pushed away when it is right. Else a pot, with a pile for each winner. */
  change: boolean;
  /** Where the chips come from. */
  from: Vec;
  reduced: boolean;
  /** Where a spot is on the canvas (px). */
  screen: (v: Vector3) => Pixel;
  /** `row`: the one that changed. */
  onRows: (rows: readonly Row[], row: number) => void;
  /** The change is pushed over to the player. */
  onGive: () => void;
  /** Something is to be drawn. */
  wake: () => void;
}
export interface Pixel {
  x: number;
  y: number;
}

/** The hand moves this far (cm on the cloth, but never less than a finger can feel) for each chip. */
const STEP = { cm: 1.5, px: 15 };
/** One chip for every winner in this time, however fast the hand is (user decision 2026-12-28); change is only one pile. */
const ROUND_MS = { split: 180, change: 90 };
/** How slowly a chip closes in on its place (ms), the same on every screen; chips in the hand keep up with it. */
const GLIDE = { split: 90, carried: 25 };
/** The line over the winners' piles: gold when they have come level with it, faint while chips are still on their way. */
const LINE = { color: "#f2cf7a", thick: 0.16, level: 1, rising: 0.4 };
/** A finger this near (px) to a stack or pile means it. */
const NEAR = 36;
/** A finger that moved less than this (px) has tapped. */
const TAP = 12;
/** The change goes to the player when it is let go this far up the table (cm). */
const AWAY = 5;

/** The dealer's chips on the cloth: a stack is pulled sideways and chips leave it one by one, onto every winner's pile at once. */
export class ChipStage extends Group {
  private readonly chips = new ChipSet();
  private readonly line = new Mesh(new BoxGeometry(1, LINE.thick, LINE.thick), new MeshBasicMaterial({ color: LINE.color, transparent: true, opacity: 0 }));
  private l: TableLayout;
  private rows: readonly Row[];
  /** `n`: what each pile gets. `to`: the winner an odd chip is held over. */
  private hand: { row: number; n: number; to?: number } | null = null;
  /** `base`: where on the cloth the finger came down. */
  private held: { pointer: number; from: Pixel; base: Vec | null; row: number; pile: number | null; moved: boolean } | null = null;
  /** How far the change is off its place, in the hand. */
  private carried: Vec | null = null;
  /** How high the hand has pulled the piles, in chips; it stays after the hand lets go until they are level. */
  private pulled: { row: number; high: number; held: boolean } | null = null;
  /** The stack the keyboard works on. */
  private picked = 0;
  /** When the last frame was drawn; 0 at rest. */
  private drawn = 0;

  constructor(private readonly opt: Options) {
    super();
    this.l = opt.layout;
    this.rows = opt.rows;
    this.line.visible = false;
    this.add(this.chips, this.line);
    const off = new Vector3(opt.from.x - STACK_X, 0, opt.from.z - this.z(0));
    this.chips.build(this.rows, this.goals(), opt.reduced ? undefined : off);
  }

  /** The table changed shape. */
  place(l: TableLayout) {
    this.l = l;
    this.held = this.hand = this.pulled = this.carried = null;
    this.chips.build(this.rows, this.goals());
  }

  get now() {
    return this.rows;
  }

  private z = (i: number) => rowZ(this.l, this.rows.length, i);
  private get piles() {
    return this.rows[0].piles.length;
  }
  private x = (k: number) => pileX(this.piles, k);
  /** Where winner `k`'s pile begins, for the chips that go on from here. */
  pileAt = (k: number): Vec => ({ x: this.x(k), z: this.z(0) });
  /** What has to be in sight. */
  spots = (): Vec[] => {
    const wide = Math.max(this.x(this.piles - 1) - 2, -STACK_X + 2);
    return [-wide, wide].flatMap((x) => [{ x, z: this.opt.change ? this.paid.z : this.z(0) - 3 }, { x, z: this.z(this.rows.length - 1) }]);
  };

  /** Where every chip belongs: the stack from the bottom, then what was taken from its top. */
  private goals(): Goal[][] {
    return this.rows.map((row, i) => {
      const mine = this.hand?.row === i ? this.hand : null;
      const { left, piles } = mine?.to === undefined ? share(row, mine?.n ?? 0) : giveOdd(row, mine.to);
      const [dx, dz] = [this.carried?.x ?? 0, this.carried?.z ?? 0];
      const each = piles.map((n, k) => column(this.x(k) + dx, this.z(i) + dz, n, i, this.carried ? 1 : 0));
      // The first chip off the stack stays the first one on a pile; odd chips are the last.
      const even = Math.min(...piles);
      const given = [...Array.from({ length: even * piles.length }, (_, m) => each[m % piles.length][Math.floor(m / piles.length)]), ...each.flatMap((pile) => pile.slice(even))];
      return [...column(STACK_X, this.z(i), left, i), ...given.reverse()];
    });
  }

  private arrange() {
    const goals = this.goals();
    if (!this.opt.reduced && !this.carried) goals.forEach((row, i) => this.queue(i, row.map(({ at }) => at)));
    this.chips.aim(goals);
    this.opt.wake();
  }

  /** Chips that leave the stack wait for those before them; the top one is the last of its row and goes first. */
  private queue(row: number, goals: readonly Vector3[]) {
    const chips = this.chips.chips[row];
    const off = (at: Vector3) => at.x > STACK_X + 3;
    const leaving = chips.filter((c, j) => off(goals[j]) && !off(c.goal)).reverse();
    const beat = (this.opt.change ? ROUND_MS.change : ROUND_MS.split) / this.piles;
    const before = chips.filter((c, j) => off(goals[j]) && off(c.goal)).map((c) => c.start + beat);
    const first = Math.max(performance.now(), ...before);
    chips.forEach((c, j) => {
      if (off(goals[j])) return;
      c.start = 0;
      c.due = null;
    });
    leaving.forEach((c, k) => {
      c.start = first + k * beat;
      c.rest = c.goal;
      c.due = !this.opt.change && (k + 1) % this.piles === 0 ? "level" : "chip";
    });
  }

  // ── The hand ────────────────────────────────────────────────────────────

  /** The line goes up with the hand and the piles follow it. */
  private raise(row: number, way: number) {
    const now = this.rows[row];
    const high = clamp(way, 0, rounds(now));
    this.pulled = { row, high: Math.min(...now.piles) + notch(high), held: true };
    const n = Math.floor(high);
    if (this.hand?.row !== row || this.hand.n !== n) {
      // Without the chips' own time nothing is heard as they land.
      if (this.opt.reduced && (n > 0 || this.hand)) playCardSound("chip");
      this.hand = { row, n };
      this.arrange();
    }
    this.opt.wake();
  }

  /** An odd chip goes to the winner whose pile the hand is over, or stays on the stack. */
  private offer(row: number, x: number) {
    const at = (k: number) => this.seen(this.x(k), 0, this.z(row)).x;
    const room = (at(1) - at(0)) / 2;
    const k = this.rows[row].piles.findIndex((_, i) => Math.abs(x - at(i)) <= room);
    const to = k >= 0 && giveOdd(this.rows[row], k) !== this.rows[row] ? k : undefined;
    if (this.hand?.row === row && this.hand.to === to) return;
    if (to !== undefined) {
      if (this.opt.reduced) playCardSound("chip");
      navigator.vibrate?.(4);
    }
    this.hand = { row, n: 0, to };
    this.arrange();
  }

  private cut() {
    const h = this.hand;
    this.hand = null;
    const high = Math.floor(this.pulled?.high ?? 0);
    this.pulled = this.pulled && high > 0 ? { ...this.pulled, high, held: false } : null;
    if (h?.to !== undefined) return this.change(h.row, giveOdd(this.rows[h.row], h.to));
    if (!h || h.n === 0) return this.arrange();
    this.change(h.row, share(this.rows[h.row], h.n));
  }

  /** One more for every pile, or one less. */
  private one(row: number, n: 1 | -1) {
    const next = share(this.rows[row], n);
    this.pulled = null;
    if (next.left !== this.rows[row].left) this.change(row, next, this.opt.reduced || n < 0);
  }

  /** The row goes back onto its stack. */
  private undo(row: number) {
    this.pulled = null;
    this.change(row, share(this.rows[row], -Math.max(...this.rows[row].piles)), true);
  }

  private change(row: number, next: Row, sound = false) {
    this.rows = this.rows.map((r, i) => (i === row ? next : r));
    if (sound) playCardSound("chips");
    this.arrange();
    this.opt.onRows(this.rows, row);
  }

  private seen = (x: number, y: number, z: number) => this.opt.screen(new Vector3(x, y, z));

  /** The stack or pile under the finger: the nearest to its middle line from the cloth to the top chip. Where they overlap, the one in front. */
  private find(p: Pixel) {
    const all = this.rows.flatMap((r, row) => [
      ...(r.left > 0 ? [{ row, pile: null as number | null, x: STACK_X, n: r.left }] : []),
      ...r.piles.flatMap((n, pile) => (n > 0 ? [{ row, pile: pile as number | null, x: this.x(pile), n }] : [])),
    ]);
    const near = all.map((c) => {
      const [low, high] = [this.seen(c.x, 0, this.z(c.row)), this.seen(c.x, c.n * CHIP.h, this.z(c.row))];
      return { ...c, d: Math.hypot(p.x - low.x, p.y - clamp(p.y, high.y, low.y)) };
    });
    const best = near.reduce<(typeof near)[number] | null>((a, b) => (a && a.d < b.d ? a : b), null);
    return best && best.d < NEAR ? best : null;
  }

  /** Screen pixels the hand moves for one chip: the last pile is far enough to share out the whole stack. */
  private perRound(row: number) {
    const x = (at: number) => this.seen(at, 0, this.z(row)).x;
    return Math.min(Math.max(STEP.px, x(STEP.cm) - x(0)), (x(this.x(this.piles - 1)) - x(STACK_X)) / Math.max(rounds(this.rows[row]), 1));
  }

  /** `cloth`: where on the table the finger is. */
  press(pointer: number, p: Pixel, cloth: Vec | null): boolean {
    const hit = this.held ? null : this.find(p);
    if (!hit) return false;
    this.held = { pointer, from: p, base: cloth, row: hit.row, pile: hit.pile, moved: false };
    this.picked = hit.row;
    return true;
  }

  drag(pointer: number, p: Pixel, cloth: Vec | null) {
    const h = this.held;
    if (!h || h.pointer !== pointer) return;
    h.moved ||= Math.hypot(p.x - h.from.x, p.y - h.from.y) >= TAP;
    if (h.pile !== null) {
      if (!this.opt.change || !h.moved || !cloth || !h.base) return;
      this.carried = { x: cloth.x - h.base.x, z: cloth.z - h.base.z };
      return this.arrange();
    }
    if (oddLeft(this.rows[h.row])) this.offer(h.row, p.x);
    else this.raise(h.row, (p.x - h.from.x) / this.perRound(h.row));
  }

  release(pointer: number, cancelled = false) {
    const h = this.held;
    if (!h || h.pointer !== pointer) return;
    this.held = null;
    const given = this.carried;
    this.carried = null;
    if (cancelled) {
      this.hand = this.pulled = null;
      return this.arrange();
    }
    if (h.pile === null) {
      if (h.moved) return this.cut();
      this.hand = null;
      return this.one(h.row, 1);
    }
    if (!h.moved) return this.opt.change ? this.one(h.row, -1) : this.undo(h.row);
    this.arrange();
    if (given && given.z < -AWAY) this.opt.onGive();
  }

  /** Up and down pick a stack; right and left give every pile one more or one less. */
  key(name: string): boolean {
    if (this.held) return false;
    if (name === "ArrowUp" || name === "ArrowDown") {
      this.picked = clamp(this.picked + (name === "ArrowUp" ? -1 : 1), 0, this.rows.length - 1);
      this.opt.onRows(this.rows, this.picked);
    } else if (name === "ArrowRight" || name === "ArrowLeft") this.one(this.picked, name === "ArrowRight" ? 1 : -1);
    else return false;
    return true;
  }

  // ── Frames ──────────────────────────────────────────────────────────────

  /** Whether anything still moves. */
  step(now: number): boolean {
    const ms = this.drawn ? now - this.drawn : 1000 / 60;
    this.drawn = now;
    const share = this.opt.reduced ? 1 : 1 - Math.exp(-ms / (this.carried ? GLIDE.carried : GLIDE.split));
    const { far, lands } = this.chips.step(now, share);
    if (lands) playCardSound(lands);
    if (lands === "level") navigator.vibrate?.(14);
    const moving = Math.max(far, this.drawLine(share)) > 0.02;
    if (!moving) this.drawn = 0;
    return moving;
  }

  /** The line lies against the front of the piles, over their top chips. How far it still is from rest. */
  private drawLine(share: number) {
    const look = this.line.material;
    const p = this.pulled;
    const level = !p || (p.high % 1 < 0.1 && this.chips.chips[p.row].every((c) => !c.due));
    if (p && !p.held && level && look.opacity > LINE.level - 0.05) this.pulled = null;
    const goal = p && p.high > 0 ? (level ? LINE.level : LINE.rising) : 0;
    look.opacity += (goal - look.opacity) * share;
    this.line.visible = look.opacity > 0.02;
    if (!p) return look.opacity;
    const [left, right] = [this.x(0) - CHIP.r, this.x(this.piles - 1) + CHIP.r];
    this.line.scale.x = right - left;
    this.line.position.set((left + right) / 2, p.high * CHIP.h, this.z(p.row) + CHIP.r);
    return p.held ? Math.abs(goal - look.opacity) : 1;
  }

  /** Where the big chip lies that change is given for. */
  get paid(): Vec {
    return { x: CHIP.r + 1, z: this.z(0) - 7 };
  }

  /** Amounts beside the stacks ("row:0"), names in front of the piles ("pile:1") and beside the big chip ("paid"). */
  label(box: HTMLElement) {
    for (const el of box.children as HTMLCollectionOf<HTMLElement>) {
      const [kind, id] = (el.dataset.at ?? "").split(":");
      const n = Number(id);
      const at = kind === "row" ? { x: STACK_X - 2.4, z: this.z(n) } : kind === "pile" ? { x: this.x(n), z: this.z(this.rows.length - 1) + 4 } : kind === "paid" ? { x: this.paid.x + 2.6, z: this.paid.z } : null;
      if (!at) continue;
      const p = this.seen(at.x, 0, at.z);
      el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(${kind === "row" ? -100 : kind === "paid" ? 0 : -50}%, -50%)`;
    }
  }

  /** Where the stacks are on screen, for tests that cut with a real pointer. */
  tell(data: DOMStringMap, moving: boolean) {
    data.stacks = this.rows.map((r, i) => Object.values(this.seen(STACK_X, (r.left * CHIP.h) / 2, this.z(i))).map((v) => v.toFixed(1)).join()).join(";");
    data.chip = Math.max(STEP.px, this.seen(STEP.cm, 0, this.z(0)).x - this.seen(0, 0, this.z(0)).x).toFixed(1);
    data.left = this.rows.map((r) => r.left).join();
    data.line = this.pulled ? this.pulled.high.toFixed(2) : "";
    data.busy = String(moving);
  }

  dispose() {
    this.chips.dispose();
    this.line.geometry.dispose();
    this.line.material.dispose();
    this.removeFromParent();
  }
}
