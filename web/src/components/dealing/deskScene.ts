import { AmbientLight, BoxGeometry, Color, DirectionalLight, Euler, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, Scene, Vector3, type WebGLRenderer } from "three";
import { giveOdd, groupOf, lay, MAX_PILES, nextPile, notch, oddLeft, pull, rounds, share, undo, undoFrom, type Row } from "@/dealing/chipWork";
import { CHIP } from "@/dealing/layout";
import { fit, newCamera } from "./camera";
import { playCardSound } from "./cardSound";
import { CHIP_KINDS, chipLook, chipShape } from "./chipKinds";
import { dispose } from "./dispose";
import { clamp } from "./ease";
import { closeRenderer, FrameTuner, newRenderer, ROOM_COLOR } from "./renderer";
import { grain } from "./textures";

interface Options {
  canvas: HTMLCanvasElement;
  /** Its children are kept over the stack ("row:0") or the pile ("pile:1") named in `data-at`. */
  labels: HTMLElement;
  rows: readonly Row[];
  /** A pile for each winner, instead of a row of even piles. */
  split: boolean;
  /** Counting: the piles are cut by themselves at the right number, and the last one lies spread. */
  count: boolean;
  reduced: boolean;
  /** `row`: the one that changed. */
  onRows: (rows: readonly Row[], row: number) => void;
  /** The stack picked and how many of its chips are in the hand now, for a screen reader. */
  onHand: (rows: readonly Row[], row: number, n: number) => void;
}
interface Chip {
  at: Vector3;
  goal: Vector3;
  /** It stays where it is until then (ms): the chips of a split leave the stack one after another. */
  start: number;
  /** Where it waits. */
  rest: Vector3;
  /** Its landing is still to be heard: the last of a round makes the piles level. */
  due: "chip" | "level" | null;
  /** How high it is carried over the others. */
  up: number;
  tilt: number;
  lean: number;
}

/** Rows stand further apart where there is room, so a tall stack hides less of the one behind it. */
const ROW = { wide: 7.4, tall: 10.4 };
/** Looking down at the chips (radians): low enough to count the edges in a stack. */
const ANGLE = 0.76;
const STACK_X = -8.5;
const PILE_X = -3.6;
/** A split: the first winner's pile, and the room all of them share (cm). */
const SHARE = { x: -2.5, wide: 10 };
/** Counting: the first pile stays where the stack stood, the others follow this far apart (cm). */
const COUNT_GAP = 4.9;
/** The rest of the stack holds on to a pile for this much of the way, then snaps off to the next place. */
const HOLD = 0.6;
/** The hand moves this far (cm on the cloth, but never less than a finger can feel) for each chip. */
const STEP = { cm: 1.5, px: 15 };
/** A split: one chip for every winner in this time, however fast the hand is (user decision 2026-12-28). */
const ROUND_MS = 180;
/** How slowly a chip closes in on its place (ms), the same on every screen: some draw twice as often as others. */
const GLIDE = { split: 90, other: 43 };
/** The line over the winners' piles: gold when they have come level with it, faint while chips are still on their way. */
const LINE = { color: "#f2cf7a", thick: 0.16, level: 1, rising: 0.4 };
/** A finger this near (px) to a stack or pile means it. */
const NEAR = 36;

/** The dealer's chips seen up close: a stack is pulled sideways and chips slip off it one by one, for a split onto every winner's pile at once; letting go cuts them. */
export class DeskScene {
  private readonly renderer: WebGLRenderer;
  private readonly tuner: FrameTuner;
  private readonly scene = new Scene();
  private readonly camera = newCamera();
  private readonly shape = chipShape();
  private readonly observer: ResizeObserver;
  private rows: readonly Row[];
  private meshes: InstancedMesh[] = [];
  private chips: Chip[][] = [];
  /** `n`: chips in the hand, or for a split what each winner gets. `slide`: how far, in piles, the stack has come off the next pile (counting). `to`: the winner an odd chip is held over (split). */
  private hand: { row: number; n: number; slide: number; to?: number } | null = null;
  private held: { pointer: number; x: number; y: number; row: number; pile: number | null } | null = null;
  /** How high the hand has pulled the piles of a split, in chips; it stays after the hand lets go until they are level. */
  private pulled: { row: number; high: number; held: boolean } | null = null;
  private readonly line = new Mesh(new BoxGeometry(1, LINE.thick, LINE.thick), new MeshBasicMaterial({ color: LINE.color, transparent: true, opacity: 0 }));
  /** A pile spread by a tap (counting). */
  private open: { row: number; pile: number } | null = null;
  /** The stack the keyboard works on. */
  private picked = 0;
  private gap = ROW.wide;
  private frame = 0;
  /** When the last frame was drawn; 0 at rest. */
  private drawn = 0;
  private dead = false;

  constructor(private readonly opt: Options) {
    this.rows = opt.rows;
    this.renderer = newRenderer(opt.canvas, () => this.wake());
    this.tuner = new FrameTuner(this.renderer);
    this.scene.background = new Color(ROOM_COLOR);
    const cloth = new Mesh(new PlaneGeometry(260, 260), new MeshStandardMaterial({ color: "#14533a", bumpMap: grain("cloth", 40), bumpScale: 0.8, roughness: 1 }));
    cloth.rotation.x = -Math.PI / 2;
    cloth.receiveShadow = true;
    const lamp = new DirectionalLight("#ffe6c4", 2.6);
    lamp.position.set(-14, 46, 6);
    lamp.castShadow = true;
    lamp.shadow.mapSize.set(1024, 1024);
    Object.assign(lamp.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 5, far: 100 });
    lamp.shadow.normalBias = 0.03;
    // The light of the room, without the table's reflections (`darkRoom`): cloth and chips are dull, and working
    // those out froze the page for seconds on a machine without a fast GPU, before the first chip was seen.
    const room = new HemisphereLight("#ffffff", "#a0a0a0", 0.8);
    this.line.visible = false;
    this.scene.add(cloth, lamp, new AmbientLight("#a9bcd8", 0.5), room, this.line);
    this.build();

    const c = opt.canvas;
    c.addEventListener("pointerdown", this.onDown);
    c.addEventListener("pointermove", this.onMove);
    c.addEventListener("pointerup", this.onUp);
    c.addEventListener("pointercancel", this.onCancel);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(c.parentElement ?? c);
    this.resize();
  }

  /** Other stacks to work on. */
  set(rows: readonly Row[]) {
    this.rows = rows;
    this.hand = this.held = this.open = this.pulled = null;
    this.picked = 0;
    this.build();
    this.resize();
  }

  private build() {
    for (const m of this.meshes) {
      m.removeFromParent();
      m.dispose();
      for (const x of m.material as MeshStandardMaterial[]) {
        x.map?.dispose();
        x.dispose();
      }
    }
    this.meshes = this.rows.map((r) => {
      const kind = CHIP_KINDS.find((k) => k.value === r.value)!;
      const m = new InstancedMesh(this.shape, chipLook(kind), r.left + r.piles.reduce((a, b) => a + b, 0));
      m.castShadow = m.receiveShadow = true;
      // Chips move away from where the mesh was first measured.
      m.frustumCulled = false;
      this.scene.add(m);
      return m;
    });
    this.chips = this.goals().map((row) => row.map(({ at, lean }) => ({ at: at.clone(), goal: at, start: 0, rest: at, due: null, up: 0, tilt: lean, lean })));
  }

  /** The chips of a split leave one after another, a pile at a time, so that each round comes level. */
  private get paced() {
    return this.opt.split && !this.opt.reduced;
  }
  private rowZ = (i: number) => (i - (this.rows.length - 1) / 2) * this.gap;
  private get piles() {
    return this.opt.split ? this.rows[0].piles.length : MAX_PILES;
  }
  private pileX(k: number) {
    if (this.opt.count) return STACK_X + k * COUNT_GAP;
    return this.opt.split ? SHARE.x + k * clamp(SHARE.wide / (this.piles - 1), 4.4, 7) : PILE_X + k * 4.2;
  }

  private fanGap = (pile: number, n: number) => clamp((this.pileX(this.piles - 1) + 3 - this.pileX(pile)) / Math.max(n, 1), 0.55, 1.15);
  /** Counting ends with the last pile spread; any other is spread by a tap, to check it. */
  private spread = (row: Row, i: number, pile: number) => this.opt.count && ((row.left === 0 && pile === row.piles.length - 1) || (this.open?.row === i && this.open.pile === pile));
  /** Where the piles of row `i` lie and then the rest of its stack: piles after a spread one make room for it. */
  private places(row: Row, i: number): { xs: number[]; gap: number } {
    if (!this.opt.count) return { xs: [...row.piles.map((_, k) => this.pileX(k)), STACK_X], gap: 0 };
    const extra = row.piles.map((n, k) => (this.spread(row, i, k) ? n - 1 : 0));
    const end = this.pileX(row.piles.length - (row.left > 0 ? 0 : 1));
    // Chips still to be cut need room to be pulled further.
    const gap = clamp((this.pileX(MAX_PILES - 1) + (row.left > 0 ? 0 : 2.9) - end) / Math.max(extra.reduce((a, b) => a + b, 0), 1), 0.55, 1.7);
    return { xs: Array.from({ length: row.piles.length + 1 }, (_, k) => this.pileX(k) + gap * extra.slice(0, k).reduce((a, b) => a + b, 0)), gap };
  }

  /** Where every chip belongs: the stack from the bottom, then what was taken from its top. */
  private goals(): { at: Vector3; lean: number }[][] {
    return this.rows.map((row, i) => {
      const z = this.rowZ(i);
      const out = this.hand?.row === i ? this.hand.n : 0;
      const wobble = (h: number, m: number) => (((h * 37 + i * 11 + m) % 9) / 9 - 0.5) * 0.14;
      const column = (x: number, n: number, lift = 0) => Array.from({ length: n }, (_, h) => ({ at: new Vector3(x + wobble(h, 1), CHIP.h * (h + 0.5) + lift, z + wobble(h, 5)), lean: 0 }));
      // Pushed over to the right so that every chip shows: the bottom one lies flat, each of the others leans on the one to its left.
      const fan = (x: number, n: number, gap: number, up = 0) => {
        const lean = Math.asin(CHIP.h / gap);
        return Array.from({ length: n }, (_, h) => ({ at: new Vector3(x + h * gap, (h && CHIP.r * Math.sin(lean)) + CHIP.h / 2 + up, z), lean: h && -lean }));
      };
      if (this.opt.count) {
        const laid = lay(row, out);
        const { xs, gap } = this.places(laid, i);
        const piles = laid.piles.map((n, k) => (this.spread(laid, i, k) ? fan(xs[k], n, gap) : column(xs[k], n)));
        const x = xs[laid.piles.length];
        const slide = this.hand?.row === i ? this.hand.slide : 0;
        const group = groupOf(row.value);
        // The next pile stays where it is while the rest slides off it; the last chips only lean over, until they spread.
        const rest = laid.left > group ? [...column(x, group), ...column(x + slide * COUNT_GAP, laid.left - group, group * CHIP.h)] : column(x, laid.left).map((c, h) => ({ ...c, at: c.at.setX(c.at.x + h * slide * 0.4) }));
        return [...piles.flat(), ...rest];
      }
      if (this.opt.split) {
        const to = this.hand?.row === i ? this.hand.to : undefined;
        const { left, piles } = to === undefined ? share(row, out) : giveOdd(row, to);
        const each = piles.map((n, k) => column(this.pileX(k), n));
        // The first chip off the stack stays the first one on a pile; odd chips are the last.
        const even = Math.min(...piles);
        const given = [...Array.from({ length: even * piles.length }, (_, m) => each[m % piles.length][Math.floor(m / piles.length)]), ...each.flatMap((pile) => pile.slice(even))];
        return [...column(STACK_X, left), ...given.reverse()];
      }
      const to = nextPile(row);
      // Over the piles where one lies there.
      const up = (row.piles[to] ?? 0) * CHIP.h;
      return [...column(STACK_X, row.left - out), ...fan(this.pileX(to), out, this.fanGap(to, out), up), ...[...row.piles.keys()].reverse().flatMap((k) => column(this.pileX(k), row.piles[k]))];
    });
  }

  private arrange() {
    this.goals().forEach((row, i) => {
      if (this.paced) this.queue(this.chips[i], row.map(({ at }) => at));
      row.forEach(({ at, lean }, j) => {
        this.chips[i][j].goal = at;
        this.chips[i][j].lean = lean;
      });
    });
    this.wake();
  }

  /** Chips that leave the stack wait for those before them; the top one is the last of its row and goes first. */
  private queue(chips: readonly Chip[], goals: readonly Vector3[]) {
    const off = (at: Vector3) => at.x > (STACK_X + SHARE.x) / 2;
    const leaving = chips.filter((c, j) => off(goals[j]) && !off(c.goal)).reverse();
    const beat = ROUND_MS / this.piles;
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
      c.due = (k + 1) % this.piles === 0 ? "level" : "chip";
    });
  }

  // ── The hand ────────────────────────────────────────────────────────────

  /** Chips slip off the stack, or back onto it, as the hand moves. */
  private slip(row: number, n: number) {
    const now = clamp(n, 0, this.opt.split ? rounds(this.rows[row]) : this.rows[row].left);
    if (this.hand?.row === row && this.hand.n === now) return;
    if (now > 0 || this.hand) {
      // A split is heard and felt as its chips land.
      if (!this.paced) {
        playCardSound("chip");
        navigator.vibrate?.(4);
      }
    }
    this.hand = { row, n: now, slide: 0 };
    // What each winner has is said when they are let go.
    if (!this.opt.split) this.opt.onHand(this.rows, row, now);
    this.arrange();
  }

  /** A split: the line goes up with the hand and the piles follow it. */
  private raise(row: number, way: number) {
    const now = this.rows[row];
    const n = clamp(way, 0, rounds(now));
    this.pulled = { row, high: Math.min(...now.piles) + notch(n), held: true };
    this.slip(row, Math.floor(n));
    this.wake();
  }

  /** An odd chip goes to the winner whose pile the hand is over, or stays on the stack. */
  private offer(row: number, x: number) {
    const at = (k: number) => this.screen(this.pileX(k), 0, this.rowZ(row)).x;
    const room = (at(1) - at(0)) / 2;
    const k = this.rows[row].piles.findIndex((_, i) => Math.abs(x - at(i)) <= room);
    const to = k >= 0 && giveOdd(this.rows[row], k) !== this.rows[row] ? k : undefined;
    if (this.hand?.row === row && this.hand.to === to) return;
    if (to !== undefined) {
      if (!this.paced) playCardSound("chip");
      navigator.vibrate?.(4);
    }
    this.hand = { row, n: 0, slide: 0, to };
    this.arrange();
  }

  /** Counting: the stack goes to the right with the hand, `way` piles far, and leaves a pile behind at each place. */
  private leave(row: number, way: number) {
    const { left, value } = this.rows[row];
    const group = groupOf(value);
    const piles = clamp(Math.floor(way + 1 - HOLD), 0, Math.ceil(left / group));
    const n = Math.min(piles * group, left);
    if (n !== (this.hand?.row === row ? this.hand.n : 0)) {
      playCardSound("cut");
      navigator.vibrate?.(18);
    }
    this.open = null;
    this.hand = { row, n, slide: n === left ? 0 : clamp(way - piles, 0, HOLD) };
    this.arrange();
  }

  private cut() {
    const h = this.hand;
    this.hand = null;
    const high = Math.floor(this.pulled?.high ?? 0);
    this.pulled = this.pulled && high > 0 ? { ...this.pulled, high, held: false } : null;
    if (h?.to !== undefined) return this.change(h.row, giveOdd(this.rows[h.row], h.to));
    if (!h || h.n === 0) return this.arrange();
    const row = this.rows[h.row];
    this.change(h.row, this.opt.count ? lay(row, h.n) : this.opt.split ? share(row, h.n) : pull(row, h.n), !this.opt.count && !this.paced);
  }

  private giveBack(row: number, pile: number) {
    const now = this.rows[row];
    this.pulled = null;
    if (now.piles[pile] > 0) this.change(row, this.opt.count ? undoFrom(now, pile) : this.opt.split ? share(now, -Math.max(...now.piles)) : undo(now, pile));
  }

  /** A pile is spread to be checked, one at a time, or squared up again. */
  private toggle(row: number, pile: number) {
    const same = this.open?.row === row && this.open.pile === pile;
    this.open = same || pile >= this.rows[row].piles.length ? null : { row, pile };
    playCardSound("chips");
    this.arrange();
  }

  private change(row: number, next: Row, sound = true) {
    this.rows = this.rows.map((r, i) => (i === row ? next : r));
    this.open = null;
    if (sound) playCardSound("chips");
    this.arrange();
    this.opt.onRows(this.rows, row);
  }

  private screen(x: number, y: number, z: number) {
    const box = this.opt.canvas.getBoundingClientRect();
    const s = new Vector3(x, y, z).project(this.camera);
    return { x: ((s.x + 1) / 2) * box.width, y: ((1 - s.y) / 2) * box.height };
  }

  private local(e: PointerEvent) {
    const box = this.opt.canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  }

  /** The stack or pile under the finger: the nearest to its middle line from the cloth to the top chip. Where they overlap, the one in front. */
  private find(p: { x: number; y: number }) {
    const all = this.rows.flatMap((r, row) => {
      const { xs, gap } = this.places(r, row);
      return [
      ...(r.left > 0 ? [{ row, pile: null as number | null, x: xs[r.piles.length], n: r.left, wide: 0 }] : []),
      ...r.piles.flatMap((n, pile) => (n > 0 ? [{ row, pile: pile as number | null, x: xs[pile], n: this.spread(r, row, pile) ? 1 : n, wide: this.spread(r, row, pile) ? (n - 1) * gap : 0 }] : [])),
      ];
    });
    const seen = all.map((c) => {
      const [low, high] = [this.screen(c.x, 0, this.rowZ(c.row)), this.screen(c.x, c.n * CHIP.h, this.rowZ(c.row))];
      const right = this.screen(c.x + c.wide, 0, this.rowZ(c.row)).x;
      return { ...c, d: Math.hypot(p.x - clamp(p.x, low.x, right), p.y - clamp(p.y, high.y, low.y)) };
    });
    const best = seen.reduce<(typeof seen)[number] | null>((a, b) => (a && a.d < b.d ? a : b), null);
    return best && best.d < NEAR ? best : null;
  }

  /** Screen pixels the hand moves for one chip. */
  private get perChip() {
    return Math.max(STEP.px, this.screen(STEP.cm, 0, 0).x - this.screen(0, 0, 0).x);
  }

  /** The same for a split, where the last pile is far enough to share out the whole stack. */
  private perRound(row: number) {
    const x = (at: number) => this.screen(at, 0, this.rowZ(row)).x;
    return Math.min(this.perChip, (x(this.pileX(this.piles - 1)) - x(STACK_X)) / Math.max(rounds(this.rows[row]), 1));
  }

  private perPile = (row: number) => this.screen(COUNT_GAP, 0, this.rowZ(row)).x - this.screen(0, 0, this.rowZ(row)).x;

  private onDown = (e: PointerEvent) => {
    if (this.held || e.button !== 0) return;
    const p = this.local(e);
    const hit = this.find(p);
    if (!hit) return;
    // A spread pile had pushed the stack to the side: it goes back with the pull, so the pull is that much shorter.
    const pushed = this.opt.count && hit.pile === null && this.open?.row === hit.row ? this.perPile(hit.row) * 0.3 : 0;
    this.held = { pointer: e.pointerId, x: p.x - pushed, y: p.y, row: hit.row, pile: hit.pile };
    this.picked = hit.row;
    try {
      this.opt.canvas.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone.
    }
    if (hit.pile === null && !this.opt.count) this.slip(hit.row, 0);
  };

  private onMove = (e: PointerEvent) => {
    const h = this.held;
    if (!h || h.pointer !== e.pointerId) return;
    // The release was missed.
    if (e.buttons === 0) return this.onCancel(e);
    if (h.pile !== null) return;
    const p = this.local(e);
    if (this.opt.count) return this.leave(h.row, (p.x - h.x) / this.perPile(h.row));
    if (this.opt.split && oddLeft(this.rows[h.row])) return this.offer(h.row, p.x);
    if (this.opt.split) return this.raise(h.row, (p.x - h.x) / this.perRound(h.row));
    this.slip(h.row, Math.floor(Math.hypot(p.x - h.x, p.y - h.y) / this.perChip));
  };

  private onUp = (e: PointerEvent) => {
    const h = this.held;
    if (!h || h.pointer !== e.pointerId) return;
    this.held = null;
    if (h.pile === null) return this.cut();
    const p = this.local(e);
    const tap = Math.hypot(p.x - h.x, p.y - h.y) < 12;
    // Counting: a tap spreads the pile, and it is pulled back to the left. Elsewhere a tap puts it back.
    if (!this.opt.count) return tap ? this.giveBack(h.row, h.pile) : undefined;
    if (tap) this.toggle(h.row, h.pile);
    else if (h.x - p.x > this.perPile(h.row) * 0.4) this.giveBack(h.row, h.pile);
  };

  private onCancel = (e: PointerEvent) => {
    if (this.held?.pointer !== e.pointerId) return;
    this.held = this.hand = this.pulled = null;
    this.arrange();
  };

  /** Up and down pick a stack, right takes one more chip, left puts one (or the last pile) back, space cuts. A split: right and left give every winner one more or one less. */
  key(name: string): boolean {
    if (this.held) return false;
    const row = this.rows[this.picked];
    const n = this.hand?.row === this.picked ? this.hand.n : 0;
    if (name === "ArrowUp" || name === "ArrowDown") {
      this.hand = null;
      this.picked = clamp(this.picked + (name === "ArrowUp" ? -1 : 1), 0, this.rows.length - 1);
      this.opt.onHand(this.rows, this.picked, 0);
      this.arrange();
    } else if (this.opt.count && (name === "ArrowRight" || name === " ")) {
      if (row.left > 0) {
        this.leave(this.picked, 1);
        this.cut();
      } else if (name === " ") this.toggle(this.picked, this.open?.row === this.picked ? this.open.pile + 1 : 0);
    } else if (this.opt.split && (name === "ArrowRight" || name === "ArrowLeft")) {
      const next = share(row, name === "ArrowRight" ? 1 : -1);
      this.pulled = null;
      if (next.left !== row.left) this.change(this.picked, next, !this.paced || next.left > row.left);
    } else if (name === "ArrowRight") this.slip(this.picked, n + 1);
    else if (name === "ArrowLeft" && n > 0) this.slip(this.picked, n - 1);
    else if (name === "ArrowLeft") {
      const last = row.piles.findLastIndex((p) => p > 0);
      if (last >= 0) this.giveBack(this.picked, last);
    } else if (name === " ") this.cut();
    else return false;
    return true;
  }

  // ── Frames ──────────────────────────────────────────────────────────────

  private resize() {
    const box = (this.opt.canvas.parentElement ?? this.opt.canvas).getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return;
    this.renderer.setSize(box.width, box.height, false);
    this.camera.aspect = box.width / box.height;
    this.camera.updateProjectionMatrix();
    this.gap = this.camera.aspect < 1.3 ? ROW.tall : ROW.wide;
    const [top, low] = [this.rowZ(0) - 3, this.rowZ(this.rows.length - 1) - (this.opt.split ? 0 : 2)];
    // `fit` leaves half a card around each spot. The amounts stand left of the stacks; tall stacks need room at the back and the winners' names at the front.
    const wide = Math.max(this.pileX(this.piles - 1) - 2, -STACK_X + 2);
    const view = fit([-wide, wide].flatMap((x) => [{ x, z: top }, { x, z: low }]), this.camera.aspect, ANGLE);
    this.camera.position.copy(view.position);
    this.camera.lookAt(view.target);
    this.camera.updateMatrixWorld();
    this.arrange();
  }

  private wake() {
    // Until it is drawn, what `tell` said is out of date.
    this.opt.canvas.dataset.busy = "true";
    if (!this.frame && !this.dead) this.frame = requestAnimationFrame(this.draw);
  }

  private draw = (now: number) => {
    this.frame = 0;
    if (this.dead) return;
    this.tuner.frame(now);
    const ms = this.drawn ? now - this.drawn : 1000 / 60;
    this.drawn = now;
    const share = this.opt.reduced ? 1 : 1 - Math.exp(-ms / (this.opt.split ? GLIDE.split : GLIDE.other));
    let far = 0;
    let lands: Chip["due"] = null;
    this.chips.forEach((row, i) => {
      row.forEach((c, j) => {
        const waits = c.start > now;
        c.at.lerp(waits ? c.rest : c.goal, share);
        c.tilt += (c.lean - c.tilt) * share;
        const d = c.at.distanceTo(c.goal);
        // Carried over the other chips, not through them.
        c.up += ((waits ? 0 : Math.min(d, 6) * 0.35) - c.up) * share;
        if (c.due && !waits && d < CHIP.h * 2) {
          if (lands !== "level") lands = c.due;
          c.due = null;
        }
        far = Math.max(far, d, c.up);
        const at = c.at.clone().setY(c.at.y + c.up);
        const turn = new Quaternion().setFromEuler(new Euler(0, 0, c.tilt)).multiply(new Quaternion().setFromEuler(new Euler(0, c.lean ? 0 : j * 1.7, 0)));
        this.meshes[i].setMatrixAt(j, new Matrix4().compose(at, turn, new Vector3(1, 1, 1)));
      });
      this.meshes[i].instanceMatrix.needsUpdate = true;
    });
    if (lands) playCardSound(lands);
    if (lands === "level") navigator.vibrate?.(14);
    far = Math.max(far, this.drawLine(share));
    this.placeLabels();
    this.renderer.render(this.scene, this.camera);
    this.tell(far > 0.02);
    if (far > 0.02) this.wake();
    else {
      this.drawn = 0;
      this.tuner.rest();
    }
  };

  /** The line lies against the front of the piles, over their top chips. How far it still is from rest. */
  private drawLine(share: number) {
    const look = this.line.material;
    const p = this.pulled;
    const level = !p || (p.high % 1 < 0.1 && this.chips[p.row].every((c) => !c.due));
    if (p && !p.held && level && look.opacity > LINE.level - 0.05) this.pulled = null;
    const goal = p && p.high > 0 ? (level ? LINE.level : LINE.rising) : 0;
    look.opacity += (goal - look.opacity) * share;
    this.line.visible = look.opacity > 0.02;
    if (!p) return look.opacity;
    const [left, right] = [this.pileX(0) - CHIP.r, this.pileX(this.piles - 1) + CHIP.r];
    this.line.scale.x = right - left;
    this.line.position.set((left + right) / 2, p.high * CHIP.h, this.rowZ(p.row) + CHIP.r);
    return p.held ? Math.abs(goal - look.opacity) : 1;
  }

  private placeLabels() {
    for (const el of this.opt.labels.children as HTMLCollectionOf<HTMLElement>) {
      const [kind, id] = (el.dataset.at ?? "").split(":");
      const n = Number(id);
      const p = kind === "row" ? this.screen(STACK_X - 2.4, 0, this.rowZ(n)) : this.screen(this.pileX(n), 0, this.rowZ(this.rows.length - 1) + 4);
      el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(${kind === "row" ? -100 : -50}%, -50%)`;
    }
  }

  /** Where the stacks are on screen, for tests that cut with a real pointer. */
  private tell(moving: boolean) {
    const data = this.opt.canvas.dataset;
    data.stacks = this.rows.map((r, i) => Object.values(this.screen(this.places(r, i).xs[r.piles.length], (r.left * CHIP.h) / 2, this.rowZ(i))).map((v) => v.toFixed(1)).join()).join(";");
    data.chip = (this.opt.count ? this.perPile(0) / 5 : this.perChip).toFixed(1);
    data.left = this.rows.map((r) => r.left).join();
    data.open = this.open ? `${this.open.row},${this.open.pile}` : "";
    data.line = this.pulled ? this.pulled.high.toFixed(2) : "";
    data.busy = String(moving);
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    const c = this.opt.canvas;
    c.removeEventListener("pointerdown", this.onDown);
    c.removeEventListener("pointermove", this.onMove);
    c.removeEventListener("pointerup", this.onUp);
    c.removeEventListener("pointercancel", this.onCancel);
    dispose(this.scene);
    closeRenderer(this.renderer);
  }
}
