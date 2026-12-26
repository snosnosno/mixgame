import { ACESFilmicToneMapping, Color, Fog, Group, Mesh, MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Raycaster, RingGeometry, Scene, Vector2, Vector3, WebGLRenderer, Plane, type Material, type Texture } from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { prettyCard } from "@/poker/core/cards";
import { expectedAction, type DealAction, type DealOutcome, type FirstBoard, type Place } from "@/dealing/firstBoard";
import { BOARD_STEP, boardTarget, burnTarget, CARD, seatTargets, tableLayout, type TableLayout } from "@/dealing/layout";
import { aimAt, distance, PITCH_SPEED, placeAt, releaseVelocity, slide, slideTime, type Sample, type Target, type Vec } from "@/dealing/pitch";
import { buildViews, newCamera, type View } from "./camera";
import { Card3D, cardMaterial } from "./card";
import { playCardSound } from "./cardSound";
import { buildChips, buildDeck, buildLights, buildTable } from "./furniture";
import { cardBack, cardFace, plainFace } from "./textures";

interface Options {
  canvas: HTMLCanvasElement;
  state: FirstBoard;
  /** Applies the dealer's move to the hand; the scene shows what came of it. */
  perform: (a: DealAction) => DealOutcome;
  reduced: boolean;
}
interface Motion {
  start: number;
  ms: number;
  step: (u: number) => void;
  end?: () => void;
}
interface Held {
  pointer: number;
  samples: Sample[];
  /** A card between the fingers, or the flop pile being turned from `from`. */
  card: Card3D | null;
  from: number;
  start: Vec;
  at: Vec;
}

/** How far the hand moves to turn the pile over, and then to spread it (cm). */
const FLIP = 9;
const SPREAD = BOARD_STEP * 2;
const HOLD_HEIGHT = 2.6;
const clamp = (v: number, lo = 0, hi = 1) => Math.min(Math.max(v, lo), hi);
const smooth = (u: number) => u * u * (3 - 2 * u);
const jitter = (n: number) => (Math.random() - 0.5) * 2 * n;

/** The 3D table: shows the hand and turns finger movements into the dealer's moves. */
export class DealingScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = newCamera();
  private readonly ray = new Raycaster();
  private readonly back = cardMaterial(cardBack());
  private readonly faces = new Map<string, Texture>();
  private readonly deck = buildDeck();
  private readonly deckTop: Card3D;
  private readonly glow: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly observer: ResizeObserver;
  private furniture = new Group();
  private layout: TableLayout;
  private views!: { table: View; board: View };
  private tall = false;
  private zoom = 0;
  private state: FirstBoard;
  private held: Held | null = null;
  private pile: Card3D[] = [];
  private pileAt = 0;
  private placed = new Map<Card3D, Place>();
  private motions: Motion[] = [];
  private hint = false;
  private frame = 0;
  private dead = false;
  private slow = 0;
  private lastFrame = 0;

  constructor(private readonly opt: Options) {
    this.state = opt.state;
    this.layout = tableLayout(this.state.players, false);
    this.renderer = new WebGLRenderer({ canvas: opt.canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.scene.background = new Color("#0a0605");
    this.scene.fog = new Fog("#0a0605", 230, 480);
    const room = new RoomEnvironment();
    const pmrem = new PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    this.scene.environmentIntensity = 0.16;
    room.dispose();
    pmrem.dispose();

    this.deckTop = new Card3D("", this.back, this.back);
    this.glow = new Mesh(new RingGeometry(5.6, 6.3, 64), new MeshBasicMaterial({ color: "#ffd873", transparent: true, depthWrite: false }));
    this.glow.rotation.x = -Math.PI / 2;
    this.glow.visible = false;
    this.scene.add(this.deck, this.deckTop, this.glow, this.furniture);
    this.loadBoard();

    const c = opt.canvas;
    c.addEventListener("pointerdown", this.onDown);
    c.addEventListener("pointermove", this.onMove);
    c.addEventListener("pointerup", this.onUp);
    c.addEventListener("pointercancel", this.onCancel);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(c.parentElement ?? c);
    this.resize();
  }

  /** The three flop faces, ready before they are turned over. */
  private loadBoard() {
    const first = this.state.players * 2 + 1;
    for (const code of this.state.stub.slice(first, first + 3))
      void cardFace(code)
        .catch(() => plainFace(prettyCard(code)))
        .then((map) => {
          if (this.dead) return map.dispose();
          this.faces.set(code, map);
          this.pile.find((p) => p.code === code)?.setFace(cardMaterial(map));
          this.wake();
        });
  }

  private resize() {
    const box = (this.opt.canvas.parentElement ?? this.opt.canvas).getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return;
    const aspect = box.width / box.height;
    const tall = aspect < 0.95;
    this.renderer.setSize(box.width, box.height, false);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    if (tall !== this.tall || this.furniture.children.length === 0) {
      this.tall = tall;
      this.layout = tableLayout(this.state.players, tall);
      this.scene.remove(this.furniture);
      dispose(this.furniture);
      this.furniture = new Group().add(buildTable(this.layout), buildLights(this.layout), buildChips(this.layout, this.state.button));
      this.scene.add(this.furniture);
      this.relay();
    }
    this.views = buildViews(this.layout, aspect, tall);
    this.wake();
  }

  /** The table changed shape (the phone was turned): cards on it go to their new places. */
  private relay() {
    const count = new Map<Place, number>();
    for (const [card, place] of this.placed) {
      const k = count.get(place) ?? 0;
      count.set(place, k + 1);
      const p = this.spot(place, k);
      card.position.set(p.x, card.position.y, p.z);
    }
    if (this.pile.length === 3) this.turnPile(this.pileAt);
    const { x, z } = this.layout.deck;
    this.deck.position.set(x, 0, z);
    this.stackDeck();
  }

  private stackDeck() {
    const height = Math.max(this.state.stub.length - (this.held?.card ? 1 : 0), 1) * CARD.t;
    this.deck.scale.y = height;
    this.deckTop.position.set(this.layout.deck.x, height + CARD.t / 2, this.layout.deck.z);
  }

  private spot(place: Place, k: number): Vec {
    if (place === "burn") return this.layout.burn;
    if (place === "board") return this.layout.board[0];
    const out = this.layout.out[place];
    return { x: this.layout.seats[place].x - out.z * k * 2.4, z: this.layout.seats[place].z + out.x * k * 2.4 };
  }

  // ── Hands ───────────────────────────────────────────────────────────────

  private onTable(e: PointerEvent, height = 0): Vec | null {
    const box = this.opt.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), this.camera);
    const hit = this.ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -height), new Vector3());
    return hit && { x: hit.x, z: hit.z };
  }

  private onDown = (e: PointerEvent) => {
    if (this.held || e.button !== 0) return;
    const p = this.onTable(e);
    if (!p) return;
    const pile = this.layout.board[0];
    const onPile = this.pile.length === 3 && this.state.step !== "done" && Math.abs(p.x - pile.x) < 7 && Math.abs(p.z - pile.z) < 8;
    const onDeck = Math.abs(p.x - this.layout.deck.x) < 7 && Math.abs(p.z - this.layout.deck.z) < 8;
    if ((!onPile && !onDeck) || this.state.step === "done") return;
    try {
      this.opt.canvas.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone; the card falls back when the release is missed.
    }
    this.held = { pointer: e.pointerId, samples: [{ ...p, t: e.timeStamp }], card: onPile ? null : this.takeTop(), from: this.pileAt, start: p, at: p };
    this.stackDeck();
    playCardSound("pick");
    this.wake();
  };

  private onMove = (e: PointerEvent) => {
    const h = this.held;
    if (!h || e.pointerId !== h.pointer) return;
    if (e.buttons === 0) return this.onCancel(e);
    for (const ev of e.getCoalescedEvents?.() ?? [e]) {
      const p = this.onTable(ev);
      if (p) h.samples = [...h.samples.slice(-24), { ...p, t: ev.timeStamp }];
    }
    h.at = h.samples[h.samples.length - 1];
    if (!h.card) this.turnPile(this.reach(h));
    this.wake();
  };

  /** How far the pile is turned: the hand moves sideways or away from the dealer. */
  private reach(h: Held) {
    const d = Math.max(Math.abs(h.at.x - h.start.x), h.start.z - h.at.z);
    return clamp(h.from + d, this.state.step === "flip" ? 0 : FLIP, FLIP + SPREAD);
  }

  private onUp = (e: PointerEvent) => {
    const h = this.held;
    if (!h || e.pointerId !== h.pointer) return;
    this.held = null;
    const v = releaseVelocity(h.samples, e.timeStamp);
    if (h.card) this.letGo(h.card, v);
    else this.finishPile(this.reach(h) + Math.hypot(v.x, v.z) * 0.06);
  };

  private onCancel = (e: PointerEvent) => {
    const h = this.held;
    if (!h || e.pointerId !== h.pointer) return;
    this.held = null;
    if (h.card) this.takeBack(h.card);
    else this.finishPile(0);
  };

  private targets(): Target<Place>[] {
    return [...seatTargets(this.layout), burnTarget(this.layout), boardTarget(this.layout)];
  }

  private letGo(card: Card3D, v: Vec) {
    const from = { x: card.position.x, z: card.position.z };
    const speed = Math.hypot(v.x, v.z);
    // A flick goes to seats while hole cards are out, then to the burn pile or the board; a card set down goes where it lies.
    const thrown = this.state.step === "deal" ? seatTargets(this.layout) : [burnTarget(this.layout), boardTarget(this.layout)];
    const target = speed >= PITCH_SPEED ? (placeAt(from, thrown) ?? aimAt(from, v, thrown)) : placeAt(from, this.targets());
    if (!target) return this.takeBack(card);
    this.play(card, target.place, speed);
  }

  /** The hand's move is judged when the card leaves the fingers; where it slides is only for the eye. */
  private play(card: Card3D, place: Place, speed: number) {
    const k = [...this.placed.values()].filter((p) => p === place).length;
    const { state, mistake } = this.opt.perform({ type: "card", to: place });
    this.state = state;
    if (!mistake) {
      this.placed.set(card, place);
      if (place === "board") this.pile = [...this.pile, card];
    }
    this.stackDeck();
    this.pitch(card, place, k, speed, () => mistake && this.after(160, () => this.takeBack(card)));
    if (!mistake && state.step === "burn") this.lookAt(0.5);
  }

  // ── Card movements ──────────────────────────────────────────────────────

  private takeTop(): Card3D {
    const code = this.state.stub[0];
    const face = this.faces.get(code);
    const card = new Card3D(code, face ? cardMaterial(face) : this.back, this.back);
    card.position.copy(this.deckTop.position);
    this.scene.add(card);
    return card;
  }

  private pitch(card: Card3D, place: Place, k: number, speed: number, end: () => void) {
    const to = this.spot(place, k);
    const from = card.position.clone();
    const seat = typeof place === "number";
    const loose = seat ? 1 : 0.15;
    const goal = { x: to.x + jitter(0.9 * loose), z: to.z + jitter(0.9 * loose), y: CARD.t * (0.7 + k * 1.3) };
    const out = seat ? this.layout.out[place] : { x: 0, z: -1 };
    const d = distance(from, goal);
    const turns = seat ? Math.round(clamp(d / 30, 1, 3)) * (Math.random() < 0.85 ? 1 : 2) : 0;
    const yaw = { from: card.rotation.y, to: Math.atan2(-out.x, -out.z) + jitter(0.16 * loose) - turns * Math.PI };
    const tilt = { x: card.rotation.x, z: card.rotation.z - Math.PI };
    const flutter = jitter(0.05);
    playCardSound("pitch");
    this.move(
      slideTime(d, speed) * 1000,
      (u) => {
        const s = slide(u);
        // Skims just above the cloth, touches down well before it stops, then slides.
        const air = clamp(1 - u / 0.5);
        card.position.set(from.x + (goal.x - from.x) * s, goal.y + (from.y - goal.y) * air * air, from.z + (goal.z - from.z) * s);
        card.rotation.set(tilt.x * air + flutter * Math.sin(u * 34) * air, yaw.from + (yaw.to - yaw.from) * s, Math.PI + tilt.z * air + flutter * Math.cos(u * 29) * air);
        card.flex(0.42 * air * Math.cos(u * 22));
      },
      () => {
        playCardSound("land");
        if (seat || place === "burn") navigator.vibrate?.(6);
        end();
      },
    );
  }

  private takeBack(card: Card3D) {
    const from = card.position.clone();
    const yaw = Math.atan2(Math.sin(card.rotation.y), Math.cos(card.rotation.y));
    this.move(
      260,
      (u) => {
        const s = smooth(u);
        card.position.lerpVectors(from, this.deckTop.position, s).setY(from.y + (this.deckTop.position.y + 0.1 - from.y) * s + Math.sin(u * Math.PI) * 1.5);
        card.rotation.set(card.rotation.x * (1 - s), yaw * (1 - s), Math.PI);
        card.flex(0);
      },
      () => {
        this.scene.remove(card);
        card.dispose();
        this.stackDeck();
      },
    );
  }

  /** Show the pile turned by `at`: 0 face down, FLIP face up, FLIP + SPREAD three cards side by side. */
  private turnPile(at: number) {
    this.pileAt = at;
    const p = smooth(clamp(at / FLIP));
    const s = clamp((at - FLIP) / SPREAD);
    const base = this.layout.board[0];
    const angle = Math.PI * (1 - p);
    const lift = Math.sin(angle);
    this.pile.forEach((card, j) => {
      const layer = (1 - j) * CARD.t * 1.3;
      card.position.set(base.x - lift * layer + (2 - j) * BOARD_STEP * s, CARD.t * 2.2 + lift * CARD.w * 0.47 + Math.cos(angle) * layer * (1 - s * 0.6), base.z);
      card.rotation.set(0, card.rotation.y * (1 - Math.max(p, s) * 0.5), angle);
      card.flex(0, -0.7 * lift, 1);
    });
  }

  private finishPile(reached: number) {
    const start = this.pileAt;
    if (this.state.step === "flip" && reached > FLIP * 0.45) {
      this.state = this.opt.perform({ type: "flip" }).state;
      playCardSound("flip");
    }
    if (this.state.step === "spread" && reached > FLIP + SPREAD * 0.4) {
      this.state = this.opt.perform({ type: "spread" }).state;
      playCardSound("spread");
    }
    const goal = this.state.step === "flip" ? 0 : this.state.step === "spread" ? FLIP : FLIP + SPREAD;
    this.move(140 + Math.abs(goal - start) * 13, (u) => this.turnPile(start + (goal - start) * (1 - (1 - u) ** 2.4)));
  }

  /** The app makes the right move for the dealer. */
  auto() {
    const a = expectedAction(this.state);
    if (!a || this.held || (a.type !== "card" && this.motions.length > 0)) return;
    if (a.type === "card") return this.play(this.takeTop(), a.to, 230);
    this.finishPile(a.type === "flip" ? FLIP : FLIP + SPREAD);
  }

  setHint(on: boolean) {
    this.hint = on;
    this.wake();
  }

  // ── Frames ──────────────────────────────────────────────────────────────

  private lookAt(goal: number) {
    const from = this.zoom;
    this.move(900, (u) => (this.zoom = from + (goal - from) * smooth(u)));
  }

  private after(ms: number, end: () => void) {
    this.move(ms, () => {}, end);
  }

  private move(ms: number, step: (u: number) => void, end?: () => void) {
    this.motions = [...this.motions, { start: performance.now(), ms: this.opt.reduced ? 0 : ms, step, end }];
    this.wake();
  }

  private wake() {
    if (!this.frame && !this.dead) this.frame = requestAnimationFrame(this.draw);
  }

  /** The card in the fingers follows at once; its tail trails behind the movement. */
  private carry(h: Held) {
    if (!h.card) return;
    const c = h.card;
    const v = releaseVelocity(h.samples, performance.now());
    c.position.set(h.at.x, c.position.y + (HOLD_HEIGHT - c.position.y) * 0.35, h.at.z - 1.5);
    c.rotation.x += (clamp(v.z * 0.0011, -0.32, 0.32) - c.rotation.x) * 0.3;
    c.rotation.z += (Math.PI + clamp(-v.x * 0.0011, -0.32, 0.32) - c.rotation.z) * 0.3;
    c.flex(0.25 + clamp(Math.hypot(v.x, v.z) * 0.0016, 0, 0.55));
  }

  private draw = (now: number) => {
    this.frame = 0;
    if (this.dead) return;
    this.tune(now);
    const running = this.motions;
    this.motions = [];
    const ended: Motion[] = [];
    for (const m of running) {
      const u = m.ms === 0 ? 1 : clamp((now - m.start) / m.ms);
      m.step(u);
      if (u < 1) this.motions.push(m);
      else ended.push(m);
    }
    for (const m of ended) m.end?.();
    if (this.held) this.carry(this.held);
    const { table, board } = this.views;
    this.camera.position.lerpVectors(table.position, board.position, this.zoom);
    this.camera.lookAt(new Vector3().lerpVectors(table.target, board.target, this.zoom));
    this.camera.updateMatrixWorld();
    this.drawHint(now);
    this.renderer.render(this.scene, this.camera);
    if (this.motions.length > 0 || this.held || this.glow.visible) this.wake();
    else this.lastFrame = 0;
  };

  private drawHint(now: number) {
    const a = expectedAction(this.state);
    const p = !a ? null : a.type === "card" ? this.spot(a.to, 0) : this.layout.board[0];
    this.glow.visible = this.hint && p !== null;
    if (p) this.glow.position.set(p.x, 0.12, p.z);
    this.glow.material.opacity = this.opt.reduced ? 0.8 : 0.55 + 0.35 * Math.sin(now / 220);
    // Where the deck and the next place are on screen, for tests that deal with a real pointer.
    const at = (v: Vec) => {
      const s = new Vector3(v.x, 0, v.z).project(this.camera);
      return `${((s.x + 1) / 2).toFixed(4)},${((1 - s.y) / 2).toFixed(4)}`;
    };
    this.opt.canvas.dataset.deck = at(this.layout.deck);
    this.opt.canvas.dataset.aim = p ? at(p) : "";
    this.opt.canvas.dataset.moving = String(this.motions.length);
  }

  /** A phone that cannot keep up gets fewer pixels, once, instead of a stuttering card. */
  private tune(now: number) {
    const gap = now - this.lastFrame;
    if (this.lastFrame && gap < 200) this.slow = Math.max(0, this.slow + (gap > 26 ? 1 : -1));
    this.lastFrame = now;
    if (this.slow < 24 || this.renderer.getPixelRatio() <= 1.25) return;
    this.slow = 0;
    this.renderer.setPixelRatio(1.25);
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
    this.scene.environment?.dispose();
    this.faces.forEach((t) => t.dispose());
    this.renderer.dispose();
  }
}

/** Frees the graphics memory of everything under `root`. */
function dispose(root: Scene | Group) {
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    (o.geometry as PlaneGeometry).dispose();
    for (const m of ([] as Material[]).concat(o.material as Material | Material[])) {
      for (const v of Object.values(m)) if (v && typeof v === "object" && "isTexture" in v) (v as Texture).dispose();
      m.dispose();
    }
  });
}
