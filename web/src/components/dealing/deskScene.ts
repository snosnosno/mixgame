import { AmbientLight, Color, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, PlaneGeometry, Scene, Vector3, type WebGLRenderer } from "three";
import { groupOf, lay, MAX_PILES, undoFrom, type Row } from "@/dealing/chipWork";
import { STACK_X } from "@/dealing/cut";
import { CHIP } from "@/dealing/layout";
import { fit, newCamera } from "./camera";
import { playCardSound } from "./cardSound";
import { ChipSet, column, type Goal } from "./chipSet";
import { dispose } from "./dispose";
import { clamp } from "./ease";
import { closeRenderer, FrameTuner, newRenderer, ROOM_COLOR } from "./renderer";
import { clothColours, grain } from "./textures";

interface Options {
  canvas: HTMLCanvasElement;
  /** Its children are kept beside the stack named in `data-at` ("row:0"). */
  labels: HTMLElement;
  rows: readonly Row[];
  reduced: boolean;
  /** `row`: the one that changed. */
  onRows: (rows: readonly Row[], row: number) => void;
  /** The stack picked and how many of its chips are in the hand now, for a screen reader. */
  onHand: (rows: readonly Row[], row: number, n: number) => void;
}

/** Rows stand further apart where there is room, so a tall stack hides less of the one behind it. */
const ROW = { wide: 7.4, tall: 10.4 };
/** Looking down at the chips (radians): low enough to count the edges in a stack. */
const ANGLE = 0.76;
/** The first pile stays where the stack stood, the others follow this far apart (cm). */
const COUNT_GAP = 4.9;
/** The rest of the stack holds on to a pile for this much of the way, then snaps off to the next place. */
const HOLD = 0.6;
/** How slowly a chip closes in on its place (ms), the same on every screen: some draw twice as often as others. */
const GLIDE = 43;
/** A finger this near (px) to a stack or pile means it. */
const NEAR = 36;

/** What a spread pile may take of the room right of the last place (cm). */
const SPARE = 2.9;

const pileX = (k: number) => STACK_X + k * COUNT_GAP;

/** The dealer's chips seen up close, to be counted: a stack is pulled sideways and leaves even piles behind; the last one lies spread. */
export class DeskScene {
  private readonly renderer: WebGLRenderer;
  private readonly tuner: FrameTuner;
  private readonly scene = new Scene();
  private readonly camera = newCamera();
  private readonly stacks = new ChipSet();
  private readonly observer: ResizeObserver;
  private rows: readonly Row[];
  /** `n`: chips in the hand. `slide`: how far, in piles, the stack has come off the next pile. */
  private hand: { row: number; n: number; slide: number } | null = null;
  private held: { pointer: number; x: number; y: number; row: number; pile: number | null } | null = null;
  /** The piles spread by hand to be checked, any number of them. */
  private open: readonly { row: number; pile: number }[] = [];
  /** The pile being spread now, and how far (0 to 1). */
  private pulled: { row: number; pile: number; far: number } | null = null;
  /** The stack the keyboard works on. */
  private picked = 0;
  private gap = ROW.wide;
  /** Where the camera goes, and what it looks at now: further back while spread piles need the room. */
  private view = { position: new Vector3(), target: new Vector3() };
  private readonly sight = new Vector3();
  private frame = 0;
  /** When the last frame was drawn; 0 at rest. */
  private drawn = 0;
  private dead = false;

  constructor(private readonly opt: Options) {
    this.rows = opt.rows;
    this.renderer = newRenderer(opt.canvas, () => this.wake());
    this.tuner = new FrameTuner(this.renderer);
    this.scene.background = new Color(ROOM_COLOR);
    const cloth = new Mesh(new PlaneGeometry(260, 260), new MeshStandardMaterial({ color: clothColours().desk, bumpMap: grain("cloth", 40), bumpScale: 0.8, roughness: 1 }));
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
    this.scene.add(cloth, lamp, new AmbientLight("#a9bcd8", 0.5), room, this.stacks);
    this.stacks.build(this.rows, this.goals());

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
    this.hand = this.held = this.pulled = null;
    this.open = [];
    this.picked = 0;
    this.stacks.build(rows, this.goals());
    this.resize();
  }

  private rowZ = (i: number) => (i - (this.rows.length - 1) / 2) * this.gap;
  private isOpen = (row: number, pile: number) => this.open.some((o) => o.row === row && o.pile === pile);
  private closeRow = (row: number) => (this.open = this.open.filter((o) => o.row !== row));
  /** How far a pile is spread, 0 to 1. Counting ends with the last one spread; the others are pulled apart or tapped, to check them. */
  private spread(row: Row, i: number, pile: number): number {
    if ((row.left === 0 && pile === row.piles.length - 1) || this.isOpen(i, pile)) return 1;
    return this.pulled?.row === i && this.pulled.pile === pile ? this.pulled.far : 0;
  }
  /** Where the piles of row `i` lie and then the rest of its stack: piles after a spread one make room for it. `end`: the middle of the last chip. */
  private places(row: Row, i: number): { xs: number[]; gap: number; end: number } {
    const extra = row.piles.map((n, k) => (n - 1) * this.spread(row, i, k));
    const all = extra.reduce((a, b) => a + b, 0);
    const end = pileX(row.piles.length - (row.left > 0 ? 0 : 1));
    // Chips still to be cut need room to be pulled further.
    const gap = clamp((pileX(MAX_PILES - 1) + (row.left > 0 ? 0 : SPARE) - end) / Math.max(all, 1), 0.55, 1.7);
    return { xs: Array.from({ length: row.piles.length + 1 }, (_, k) => pileX(k) + gap * extra.slice(0, k).reduce((a, b) => a + b, 0)), gap, end: end + gap * all };
  }

  /** Where every chip belongs: the stack from the bottom, then what was taken from its top. */
  private goals(): Goal[][] {
    return this.rows.map((row, i) => {
      const z = this.rowZ(i);
      const mine = this.hand?.row === i ? this.hand : null;
      // Pushed over to the right so that every chip shows: the bottom one lies flat, each of the others leans on the one to its left.
      const fan = (x: number, n: number, gap: number): Goal[] => {
        // Only just pulled: a slanting stack.
        if (gap < 1.2 * CHIP.h) return column(x, z, n, i).map((c, h) => ({ ...c, at: c.at.setX(x + h * gap) }));
        const lean = Math.asin(CHIP.h / gap);
        return Array.from({ length: n }, (_, h) => ({ at: new Vector3(x + h * gap, (h && CHIP.r * Math.sin(lean)) + CHIP.h / 2, z), lean: h && -lean }));
      };
      const laid = lay(row, mine?.n ?? 0);
      const { xs, gap } = this.places(laid, i);
      const piles = laid.piles.map((n, k) => (this.spread(laid, i, k) > 0 ? fan(xs[k], n, gap * this.spread(laid, i, k)) : column(xs[k], z, n, i)));
      const x = xs[laid.piles.length];
      const slide = mine?.slide ?? 0;
      const group = groupOf(row.value);
      // The next pile stays where it is while the rest slides off it; the last chips only lean over, until they spread.
      const rest = laid.left > group ? [...column(x, z, group, i), ...column(x + slide * COUNT_GAP, z, laid.left - group, i, group * CHIP.h)] : column(x, z, laid.left, i).map((c, h) => ({ ...c, at: c.at.setX(c.at.x + h * slide * 0.4) }));
      return [...piles.flat(), ...rest];
    });
  }

  private arrange() {
    this.stacks.aim(this.goals());
    // Not under the finger.
    if (!this.held) this.look();
    this.wake();
  }

  // ── The hand ────────────────────────────────────────────────────────────

  /** The stack goes to the right with the hand, `way` piles far, and leaves a pile behind at each place. */
  private leave(row: number, way: number) {
    const { left, value } = this.rows[row];
    const group = groupOf(value);
    const piles = clamp(Math.floor(way + 1 - HOLD), 0, Math.ceil(left / group));
    const n = Math.min(piles * group, left);
    if (n !== (this.hand?.row === row ? this.hand.n : 0)) {
      playCardSound("cut");
      navigator.vibrate?.(18);
    }
    this.closeRow(row);
    this.hand = { row, n, slide: n === left ? 0 : clamp(way - piles, 0, HOLD) };
    this.arrange();
  }

  private cut() {
    const h = this.hand;
    this.hand = null;
    if (!h || h.n === 0) return this.arrange();
    this.change(h.row, lay(this.rows[h.row], h.n));
  }

  private giveBack(row: number, pile: number) {
    if (this.rows[row].piles[pile] > 0) this.change(row, undoFrom(this.rows[row], pile));
  }

  /** A pile is spread to be checked, or squared up again. */
  private toggle(row: number, pile: number) {
    if (pile >= this.rows[row].piles.length) this.closeRow(row);
    else this.open = this.isOpen(row, pile) ? this.open.filter((o) => o.row !== row || o.pile !== pile) : [...this.open, { row, pile }];
    playCardSound("chips");
    this.arrange();
  }

  private change(row: number, next: Row) {
    this.rows = this.rows.map((r, i) => (i === row ? next : r));
    this.closeRow(row);
    playCardSound("chips");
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
        ...r.piles.flatMap((n, pile) => (n > 0 ? [{ row, pile: pile as number | null, x: xs[pile], n: this.spread(r, row, pile) === 1 ? 1 : n, wide: (n - 1) * gap * this.spread(r, row, pile) }] : [])),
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

  private perPile = (row: number) => this.screen(COUNT_GAP, 0, this.rowZ(row)).x - this.screen(0, 0, this.rowZ(row)).x;

  private onDown = (e: PointerEvent) => {
    if (this.held || e.button !== 0) return;
    const p = this.local(e);
    const hit = this.find(p);
    if (!hit) return;
    // A spread pile had pushed the stack to the side: it goes back with the pull, so the pull is that much shorter.
    const pushed = hit.pile === null && this.open.some((o) => o.row === hit.row) ? this.perPile(hit.row) * 0.3 : 0;
    this.held = { pointer: e.pointerId, x: p.x - pushed, y: p.y, row: hit.row, pile: hit.pile };
    this.picked = hit.row;
    try {
      this.opt.canvas.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone.
    }
  };

  private onMove = (e: PointerEvent) => {
    const h = this.held;
    if (!h || h.pointer !== e.pointerId) return;
    // The release was missed.
    if (e.buttons === 0) return this.onCancel(e);
    const way = (this.local(e).x - h.x) / this.perPile(h.row);
    if (h.pile === null) return this.leave(h.row, way);
    // The chips of a pile come apart with the hand.
    if (this.spread(this.rows[h.row], h.row, h.pile) === 1 && !this.pulled) return;
    this.pulled = { row: h.row, pile: h.pile, far: clamp(way / 0.8, 0, 0.99) };
    this.arrange();
  };

  private onUp = (e: PointerEvent) => {
    const h = this.held;
    if (!h || h.pointer !== e.pointerId) return;
    this.held = null;
    if (h.pile === null) return this.cut();
    const p = this.local(e);
    const pulled = this.pulled;
    this.pulled = null;
    // A tap or a pull to the right spreads the pile; to the left it is squared up, and then goes back onto the stack.
    if (Math.hypot(p.x - h.x, p.y - h.y) < 12 || (pulled && pulled.far > 0.3)) this.toggle(h.row, h.pile);
    else if (h.x - p.x > this.perPile(h.row) * 0.4) {
      if (this.isOpen(h.row, h.pile)) this.toggle(h.row, h.pile);
      else this.giveBack(h.row, h.pile);
    } else this.arrange();
  };

  private onCancel = (e: PointerEvent) => {
    if (this.held?.pointer !== e.pointerId) return;
    this.held = this.hand = this.pulled = null;
    this.arrange();
  };

  /** Up and down pick a stack, right or space cuts a pile, left puts the last one back. */
  key(name: string): boolean {
    if (this.held) return false;
    const row = this.rows[this.picked];
    if (name === "ArrowUp" || name === "ArrowDown") {
      this.hand = null;
      this.picked = clamp(this.picked + (name === "ArrowUp" ? -1 : 1), 0, this.rows.length - 1);
      this.opt.onHand(this.rows, this.picked, 0);
      this.arrange();
    } else if (name === "ArrowRight" || name === " ") {
      if (row.left > 0) {
        this.leave(this.picked, 1);
        this.cut();
      } else if (name === " ") {
        // The last pile lies spread already.
        const next = row.piles.findIndex((_, k) => k < row.piles.length - 1 && !this.isOpen(this.picked, k));
        this.toggle(this.picked, next < 0 ? row.piles.length : next);
      }
    } else if (name === "ArrowLeft") {
      const last = row.piles.findLastIndex((p) => p > 0);
      if (last >= 0) this.giveBack(this.picked, last);
    } else return false;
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
    this.look();
    this.follow(1);
    this.arrange();
  }

  /** Back far enough for every spread pile. */
  private look() {
    const [top, low] = [this.rowZ(0) - 3, this.rowZ(this.rows.length - 1) - 2];
    // `fit` leaves half a card around each spot. The amounts stand left of the stacks; tall stacks need room at the back.
    const wide = Math.max(pileX(MAX_PILES - 1) - 2, -STACK_X + 2);
    const right = Math.max(wide, ...this.rows.map((r, i) => this.places(r, i).end - SPARE - 2));
    this.view = fit([-wide, right].flatMap((x) => [{ x, z: top }, { x, z: low }]), this.camera.aspect, ANGLE);
  }
  /** Moves the camera `part` of the way; how far it still has to go. */
  private follow(part: number): number {
    this.camera.position.lerp(this.view.position, part);
    this.camera.lookAt(this.sight.lerp(this.view.target, part));
    this.camera.updateMatrixWorld();
    return this.camera.position.distanceTo(this.view.position);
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
    const part = this.opt.reduced ? 1 : 1 - Math.exp(-ms / GLIDE);
    const far = Math.max(this.stacks.step(now, part).far, this.follow(part));
    this.placeLabels();
    this.renderer.render(this.scene, this.camera);
    this.tell(far > 0.02);
    if (far > 0.02) this.wake();
    else {
      this.drawn = 0;
      this.tuner.rest(() => this.renderer.render(this.scene, this.camera));
    }
  };

  private placeLabels() {
    for (const el of this.opt.labels.children as HTMLCollectionOf<HTMLElement>) {
      const p = this.screen(STACK_X - 2.4, 0, this.rowZ(Number((el.dataset.at ?? "").split(":")[1])));
      el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-100%, -50%)`;
    }
  }

  /** Where the stacks are on screen, for tests that cut with a real pointer. */
  private tell(moving: boolean) {
    const data = this.opt.canvas.dataset;
    data.stacks = this.rows.map((r, i) => Object.values(this.screen(this.places(r, i).xs[r.piles.length], (r.left * CHIP.h) / 2, this.rowZ(i))).map((v) => v.toFixed(1)).join()).join(";");
    data.chip = (this.perPile(0) / 5).toFixed(1);
    data.left = this.rows.map((r) => r.left).join();
    data.open = this.open.map((o) => `${o.row},${o.pile}`).join(";");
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
    this.stacks.dispose();
    dispose(this.scene);
    closeRenderer(this.renderer);
  }
}
