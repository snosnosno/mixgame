import { AmbientLight, Color, DirectionalLight, Euler, HemisphereLight, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Plane, PlaneGeometry, Quaternion, Raycaster, Scene, Vector2, Vector3, type WebGLRenderer } from "three";
import { at as lotAt, carry, fits, lotsOf, rowOf, settle, type Lots, type Spot } from "@/dealing/chipLots";
import { groupOf, lay, MAX_PILES, nextPile, pull, share, undo, undoFrom, type Row } from "@/dealing/chipWork";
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
  /** Its children are kept over the stack ("row:0") or the pile ("pile:1") named in `data-at`; "held:0" says how many chips are held. */
  labels: HTMLElement;
  rows: readonly Row[];
  /** A pile for each winner, instead of a row of even piles. */
  split: boolean;
  /** Counting: the piles are cut by themselves at the right number, and the last one lies spread. */
  count: boolean;
  reduced: boolean;
  /** `row`: the one that changed. */
  onRows: (rows: readonly Row[], row: number) => void;
  /** The stack picked and how many of its chips are in the hand now (counting), for a screen reader. */
  onHand: (rows: readonly Row[], row: number, n: number) => void;
}
interface Chip {
  at: Vector3;
  goal: Vector3;
  /** It stays where it is until then (ms): chips put down land one after another. */
  start: number;
  /** Where it waits. */
  rest: Vector3;
  /** Its landing is still to be heard. */
  due: boolean;
  /** How high it is carried over the others. */
  up: number;
  tilt: number;
  lean: number;
  /** How far it lags behind its place (ms). */
  lag: number;
}
/** Chips in the hand over the cloth. */
interface Carry {
  row: number;
  from: Spot;
  n: number;
  /** Off the stack; until then the hand chooses how many. */
  lifted: boolean;
  /** How far they have been carried (cm). */
  x: number;
  z: number;
  /** What they are over, and how many of them would stay there. */
  over: Spot;
  fit: number;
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
/** How slowly a chip closes in on its place (ms), the same on every screen: some draw twice as often as others. In the hand, higher chips lag a little more, so that a stack sways. */
const GLIDE = { still: 43, back: 90, hand: 16, sway: 2.5, land: 34 };
/** Cutting a pot. Px to the side before chips come off the stack; px up or down for one chip less or more; cm over the pile below; ms between two chips landing. */
const CUT = { off: 14, chip: 11, dead: 6, lift: 1.5, over: 0.7, land: 38 };
/** Nobody stacks chips perfectly. */
const wobble = (row: number, h: number, m: number) => (((h * 37 + row * 11 + m) % 9) / 9 - 0.5) * 0.14;
/** A finger this near (px) to a stack or pile means it. */
const NEAR = 36;

/** The dealer's chips seen up close: a stack is pulled sideways and chips slip off it one by one; letting go cuts them. For a split the hand takes as many as it likes and stacks them for a winner. */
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
  /** `n`: chips in the hand. `slide`: how far, in piles, the stack has come off the next pile (counting). */
  private hand: { row: number; n: number; slide: number } | null = null;
  /** A pot being cut: which chips lie where, and those in the hand. */
  private lots: Lots[] = [];
  private carry: Carry | null = null;
  private held: { pointer: number; x: number; y: number; row: number; pile: number | null; n: number; at: number; since: number; last: { x: number; y: number }; from?: Vector3 } | null = null;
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
    this.scene.add(cloth, lamp, new AmbientLight("#a9bcd8", 0.5), room);
    this.build();

    const c = opt.canvas;
    c.addEventListener("pointerdown", this.onDown);
    c.addEventListener("pointermove", this.onMove);
    c.addEventListener("pointerup", this.onUp);
    c.addEventListener("pointercancel", this.onCancel);
    c.addEventListener("lostpointercapture", this.onCancel);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(c.parentElement ?? c);
    this.resize();
  }

  /** Other stacks to work on. */
  set(rows: readonly Row[]) {
    this.rows = rows;
    this.hand = this.held = this.open = this.carry = null;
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
    this.lots = this.opt.split ? this.rows.map(lotsOf) : [];
    this.chips = this.goals().map((row) => row.map(({ at, lean }) => ({ at: at.clone(), goal: at, start: 0, rest: at, due: false, up: 0, tilt: lean, lean, lag: GLIDE.still })));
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
    if (this.opt.split) return this.lots.map((lots, i) => this.cutGoals(lots, i));
    return this.rows.map((row, i) => {
      const z = this.rowZ(i);
      const out = this.hand?.row === i ? this.hand.n : 0;
      const column = (x: number, n: number, lift = 0) => Array.from({ length: n }, (_, h) => ({ at: new Vector3(x + wobble(i, h, 1), CHIP.h * (h + 0.5) + lift, z + wobble(i, h, 5)), lean: 0 }));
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
      const to = nextPile(row);
      // Over the piles where one lies there.
      const up = (row.piles[to] ?? 0) * CHIP.h;
      return [...column(STACK_X, row.left - out), ...fan(this.pileX(to), out, this.fanGap(to, out), up), ...[...row.piles.keys()].reverse().flatMap((k) => column(this.pileX(k), row.piles[k]))];
    });
  }

  /** A pot being cut: every chip where it lies or is held. */
  private cutGoals(lots: Lots, i: number): { at: Vector3; lean: number }[] {
    const goals: { at: Vector3; lean: number }[] = [];
    const z = this.rowZ(i);
    const column = (ids: readonly number[], x: number) => ids.forEach((id, h) => (goals[id] = { at: new Vector3(x + wobble(i, h, 1), CHIP.h * (h + 0.5), z + wobble(i, h, 5)), lean: 0 }));
    column(lots.stack, STACK_X);
    lots.piles.forEach((ids, k) => column(ids, this.pileX(k)));
    const c = this.carry;
    if (c?.row !== i) return goals;
    const held = lotAt(lots, c.from).slice(-c.n);
    if (!c.lifted) {
      // The hand has closed around them: they stand out from those that stay.
      for (const id of held) goals[id].at.add(new Vector3(0.35, 0.3, 0));
      return goals;
    }
    const under = lotAt(lots, c.over).length - (c.over === c.from ? c.n : 0);
    held.forEach((id, k) => {
      // Those that would stand over the pile beside it are held higher.
      goals[id].at.set(this.spotX(c.from) + c.x + wobble(i, k, 1), CHIP.h * (under + k + 0.5) + CUT.lift + (k < c.fit ? 0 : CUT.over), z + c.z + wobble(i, k, 5));
    });
    return goals;
  }

  private spotX = (spot: Spot) => (spot === null ? STACK_X : this.pileX(spot));

  private arrange() {
    this.goals().forEach((row, i) =>
      row.forEach(({ at, lean }, j) => {
        const c = this.chips[i][j];
        // On to another place before it has landed: it no longer waits.
        if (!this.carry && Math.abs(at.x - c.goal.x) > 0.5) Object.assign(c, { start: 0, due: false, lag: GLIDE.still });
        this.chips[i][j].goal = at;
        this.chips[i][j].lean = lean;
      }),
    );
    this.wake();
  }

  // ── The hand ────────────────────────────────────────────────────────────

  /** Chips slip off the stack, or back onto it, as the hand moves. */
  private slip(row: number, n: number) {
    const now = clamp(n, 0, this.rows[row].left);
    if (this.hand?.row === row && this.hand.n === now) return;
    if (now > 0 || this.hand) {
      playCardSound("chip");
      navigator.vibrate?.(4);
    }
    this.hand = { row, n: now, slide: 0 };
    this.opt.onHand(this.rows, row, now);
    this.arrange();
  }

  /** Cutting: the finger takes the chips from its height up; moved down it takes more, up fewer. To the side they come off. */
  private grip(e: PointerEvent) {
    const h = this.held!;
    const c = this.carry!;
    const p = this.local(e);
    if (!c.lifted) {
      const [dx, dy] = [p.x - h.x, p.y - h.y];
      // On its way to the side the hand keeps what it has.
      const aside = Math.abs(p.x - h.last.x) > Math.abs(p.y - h.last.y);
      h.last = p;
      if (Math.abs(dx) < CUT.off) return aside ? undefined : this.take(h.n + Math.trunc(Math.sign(dy) * Math.max(Math.abs(dy) - CUT.dead, 0) / CUT.chip));
      playCardSound("pick");
      navigator.vibrate?.(10);
      h.from = this.onCloth(p);
      lotAt(this.lots[c.row], c.from).slice(-c.n).forEach((id, k) => Object.assign(this.chips[c.row][id], { start: 0, due: false, lag: GLIDE.hand + k * GLIDE.sway }));
    }
    const now = this.onCloth(p);
    const [x, z] = [now.x - h.from!.x, now.z - h.from!.z];
    const over = this.under(c.row, this.spotX(c.from) + x);
    const fit = fits(this.rows[c.row], c.from, over, c.n);
    // Level with the pile beside it: felt in the fingers.
    if (fit < c.n && over !== c.over) navigator.vibrate?.(18);
    this.carry = { ...c, lifted: true, x, z, over, fit };
    this.arrange();
  }

  private take(n: number) {
    const c = this.carry!;
    const now = clamp(n, 1, lotAt(this.lots[c.row], c.from).length);
    if (now === c.n) return;
    playCardSound("chip");
    navigator.vibrate?.(4);
    this.carry = { ...c, n: now, fit: now };
    this.arrange();
  }

  /** The stack or pile nearest to `x`. */
  private under(row: number, x: number): Spot {
    const spots: Spot[] = [null, ...this.rows[row].piles.keys()];
    return spots.reduce((a, b) => (Math.abs(this.spotX(b) - x) < Math.abs(this.spotX(a) - x) ? b : a));
  }

  /** The chips are let go: they land one after another, the bottom one first, and what does not fit goes back. */
  private putDown() {
    const c = this.carry!;
    this.carry = null;
    if (!c.lifted) return this.arrange();
    const row = this.chips[c.row];
    const held = lotAt(this.lots[c.row], c.from).slice(-c.n);
    if (this.opt.reduced || c.over === c.from) playCardSound("chips");
    if (c.over === c.from) this.arrange();
    else {
      this.lots = this.lots.map((lots, i) => (i === c.row ? carry(this.rows[i].value, lots, c.from, c.over, c.n) : lots));
      this.change(c.row, rowOf(this.rows[c.row].value, this.lots[c.row]), false);
    }
    const now = performance.now();
    held.forEach((id, k) => {
      const chip = row[id];
      const stays = k < c.fit;
      chip.lag = stays ? GLIDE.land : GLIDE.back;
      if (this.opt.reduced || !stays) return;
      chip.rest = chip.at.clone();
      chip.start = now + k * CUT.land;
      chip.due = true;
    });
  }

  /** Counting: the stack goes to the right with the hand, `way` piles far, and lands a pile behind at each place. */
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
    if (!h || h.n === 0) return this.arrange();
    const row = this.rows[h.row];
    this.change(h.row, this.opt.count ? lay(row, h.n) : pull(row, h.n), !this.opt.count);
  }

  private giveBack(row: number, pile: number) {
    const now = this.rows[row];
    if (now.piles[pile] > 0) this.change(row, this.opt.count ? undoFrom(now, pile) : this.opt.split ? { ...now, left: now.left + now.piles[pile], piles: now.piles.map((p, k) => (k === pile ? 0 : p)) } : undo(now, pile));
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
    if (this.opt.split) this.lots = this.lots.map((lots, i) => (i === row ? settle(lots, next) : lots));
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
    if (!best) return null;
    // On a wide screen a chip is larger than a finger: its front edge still counts.
    const edge = this.screen(CHIP.r, 0, this.rowZ(best.row)).x - this.screen(0, 0, this.rowZ(best.row)).x;
    return best.d < (this.opt.split ? Math.max(NEAR, edge * 1.1) : NEAR) ? best : null;
  }

  /** Screen pixels the hand moves for one chip. */
  private get perChip() {
    return Math.max(STEP.px, this.screen(STEP.cm, 0, 0).x - this.screen(0, 0, 0).x);
  }

  /** Where the finger points, at the height it has hold of: the chips stay under it. */
  private onCloth(p: { x: number; y: number }): Vector3 {
    const box = this.opt.canvas.getBoundingClientRect();
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2((p.x / box.width) * 2 - 1, 1 - (p.y / box.height) * 2), this.camera);
    return ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -this.held!.at), new Vector3()) ?? new Vector3();
  }

  /** The chips from the finger up. */
  private above(row: number, spot: Spot, y: number): number {
    const n = lotAt(this.lots[row], spot).length;
    const [low, high] = [0, n * CHIP.h].map((h) => this.screen(this.spotX(spot), h, this.rowZ(row) + CHIP.r).y);
    return clamp(Math.ceil(((y - high) / (low - high)) * n), 1, n);
  }

  private perPile = (row: number) => this.screen(COUNT_GAP, 0, this.rowZ(row)).x - this.screen(0, 0, this.rowZ(row)).x;

  private onDown = (e: PointerEvent) => {
    if (this.held || e.button !== 0) return;
    const p = this.local(e);
    const hit = this.find(p);
    if (!hit) return;
    // A spread pile had pushed the stack to the side: it goes back with the pull, so the pull is that much shorter.
    const pushed = this.opt.count && hit.pile === null && this.open?.row === hit.row ? this.perPile(hit.row) * 0.3 : 0;
    this.held = { pointer: e.pointerId, x: p.x - pushed, y: p.y, row: hit.row, pile: hit.pile, n: 0, at: 0, since: e.timeStamp, last: p };
    if (this.opt.split) {
      const n = this.above(hit.row, hit.pile, p.y);
      this.held = { ...this.held, n, at: (lotAt(this.lots[hit.row], hit.pile).length - n + 0.5) * CHIP.h };
    }
    this.picked = hit.row;
    try {
      this.opt.canvas.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone.
    }
    if (this.opt.split) {
      this.hand = null;
      this.carry = { row: hit.row, from: hit.pile, n: this.held.n, lifted: false, x: 0, z: 0, over: hit.pile, fit: this.held.n };
      navigator.vibrate?.(4);
      return this.arrange();
    }
    if (hit.pile === null && !this.opt.count) this.slip(hit.row, 0);
  };

  private onMove = (e: PointerEvent) => {
    const h = this.held;
    if (!h || h.pointer !== e.pointerId) return;
    // The release was missed.
    if (e.buttons === 0) return this.onCancel(e);
    if (this.opt.split) return this.grip(e);
    if (h.pile !== null) return;
    const p = this.local(e);
    if (this.opt.count) return this.leave(h.row, (p.x - h.x) / this.perPile(h.row));
    this.slip(h.row, Math.floor(Math.hypot(p.x - h.x, p.y - h.y) / this.perChip));
  };

  private onUp = (e: PointerEvent) => {
    const h = this.held;
    if (!h || h.pointer !== e.pointerId) return;
    this.held = null;
    const p = this.local(e);
    const tap = Math.hypot(p.x - h.x, p.y - h.y) < 12;
    if (this.opt.split) {
      // Held on to, or another number chosen: that was no tap.
      const meant = this.carry!.lifted || this.carry!.n !== h.n || e.timeStamp - h.since > 400;
      this.putDown();
      if (tap && !meant && h.pile !== null) this.giveBack(h.row, h.pile);
      return;
    }
    if (h.pile === null) return this.cut();
    // Counting: a tap spreads the pile, and it is pulled back to the left. Elsewhere a tap puts it back.
    if (!this.opt.count) return tap ? this.giveBack(h.row, h.pile) : undefined;
    if (tap) this.toggle(h.row, h.pile);
    else if (h.x - p.x > this.perPile(h.row) * 0.4) this.giveBack(h.row, h.pile);
  };

  private onCancel = (e: PointerEvent) => {
    if (this.held?.pointer !== e.pointerId) return;
    this.held = this.hand = this.carry = null;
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
      if (next.left !== row.left) this.change(this.picked, next);
      else this.opt.onHand(this.rows, this.picked, 0);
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
    // Seen from elsewhere, the chips would jump out of the hand.
    if (this.carry) this.held = this.carry = null;
    this.renderer.setSize(box.width, box.height, false);
    this.camera.aspect = box.width / box.height;
    this.camera.updateProjectionMatrix();
    this.gap = this.camera.aspect < 1.3 ? ROW.tall : ROW.wide;
    const [top, low] = [this.rowZ(0) - 3, this.rowZ(this.rows.length - 1) - (this.opt.split ? 0 : 2)];
    // `fit` lands half a card around each spot. The amounts stand left of the stacks; tall stacks need room at the back and the winners' names at the front.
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
    let far = 0;
    let lands = false;
    this.chips.forEach((row, i) => {
      row.forEach((c, j) => {
        const share = this.opt.reduced ? 1 : 1 - Math.exp(-ms / c.lag);
        const waits = c.start > now;
        if (c.due && !waits) {
          c.due = false;
          lands = true;
        }
        c.at.lerp(waits ? c.rest : c.goal, share);
        c.tilt += (c.lean - c.tilt) * share;
        const d = c.at.distanceTo(c.goal);
        // Carried over the other chips, not through them.
        c.up += ((waits ? 0 : Math.min(this.opt.split ? Math.hypot(c.goal.x - c.at.x, c.goal.z - c.at.z) : d, 6) * 0.35) - c.up) * share;
        far = Math.max(far, d, c.up);
        const at = c.at.clone().setY(c.at.y + c.up);
        const turn = new Quaternion().setFromEuler(new Euler(0, 0, c.tilt)).multiply(new Quaternion().setFromEuler(new Euler(0, c.lean ? 0 : j * 1.7, 0)));
        this.meshes[i].setMatrixAt(j, new Matrix4().compose(at, turn, new Vector3(1, 1, 1)));
      });
      this.meshes[i].instanceMatrix.needsUpdate = true;
    });
    if (lands) playCardSound("chip");
    this.placeLabels();
    this.renderer.render(this.scene, this.camera);
    this.tell(far > 0.02);
    if (far > 0.02) this.wake();
    else {
      this.drawn = 0;
      this.tuner.rest();
    }
  };

  private placeLabels() {
    for (const el of this.opt.labels.children as HTMLCollectionOf<HTMLElement>) {
      const [kind, id] = (el.dataset.at ?? "").split(":");
      const n = Number(id);
      if (kind === "held") {
        this.placeHand(el);
        continue;
      }
      if (kind === "pile") el.toggleAttribute("data-on", this.carry?.lifted === true && this.carry.over === n);
      const p = kind === "row" ? this.screen(STACK_X - 2.4, 0, this.rowZ(n)) : this.screen(this.pileX(n), 0, this.rowZ(this.rows.length - 1) + 4);
      el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(${kind === "row" ? -100 : -50}%, -50%)`;
    }
  }

  /** How many chips are held, beside them: on a pile only those that stay. */
  private placeHand(el: HTMLElement) {
    const c = this.carry;
    el.hidden = !c;
    if (!c) return;
    const ids = lotAt(this.lots[c.row], c.from).slice(-c.n);
    const top = this.chips[c.row][ids[ids.length - 1]].at;
    const p = this.screen(top.x + CHIP.r, top.y, top.z);
    el.textContent = String(c.fit);
    el.style.transform = `translate(${(p.x + 6).toFixed(1)}px, ${p.y.toFixed(1)}px) translate(0, -100%)`;
  }

  /** Where the stacks are on screen, for tests that cut with a real pointer. */
  private tell(moving: boolean) {
    const data = this.opt.canvas.dataset;
    data.stacks = this.rows.map((r, i) => Object.values(this.screen(this.places(r, i).xs[r.piles.length], (r.left * CHIP.h) / 2, this.rowZ(i))).map((v) => v.toFixed(1)).join()).join(";");
    data.chip = (this.opt.count ? this.perPile(0) / 5 : this.perChip).toFixed(1);
    if (this.opt.split)
      data.spots = this.lots.map((lots, i) => [null, ...lots.piles.keys()].map((k) => [0, lotAt(lots, k).length * CHIP.h].map((h) => this.screen(this.spotX(k), h, this.rowZ(i) + CHIP.r)).flatMap(({ x, y }, j) => (j ? [y] : [x, y])).map((v) => v.toFixed(1)).join()).join(" ")).join(";");
    data.piles = this.rows.map((r) => r.piles.join()).join(";");
    data.left = this.rows.map((r) => r.left).join();
    data.open = this.open ? `${this.open.row},${this.open.pile}` : "";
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
    c.removeEventListener("lostpointercapture", this.onCancel);
    dispose(this.scene);
    closeRenderer(this.renderer);
  }
}
