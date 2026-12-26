import { ACESFilmicToneMapping, Color, Fog, Group, Mesh, MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Raycaster, RingGeometry, Scene, Vector2, Vector3, WebGLRenderer, Plane, type Material, type Texture } from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { prettyCard } from "@/poker/core/cards";
import { boardCards, expectedAction, type DealAction, type DealOutcome, type DealState, type Place } from "@/dealing/deal";
import { BOARD_STEP, boardSpot, boardTarget, burnSpot, burnTarget, CARD, FRONT_RADIUS, seatTargets, tableLayout, type TableLayout } from "@/dealing/layout";
import { aimAt, distance, PITCH_SPEED, placeAt, releaseVelocity, slide, slideTime, type Sample, type Target, type Vec } from "@/dealing/pitch";
import { buildViews, newCamera, type View } from "./camera";
import { Card3D, cardMaterial } from "./card";
import { playCardSound } from "./cardSound";
import { buildBets, buildChips, buildDeck, buildLights, buildTable, type Bets } from "./furniture";
import { cardBack, cardFace, plainFace } from "./textures";

interface Options {
  canvas: HTMLCanvasElement;
  state: DealState;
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
  /** A card from the deck, the open card in front of the dealer, or the flop pile being turned from `from`. */
  what: "card" | "front" | "pile";
  card: Card3D | null;
  from: number;
  start: Vec;
  at: Vec;
}

/** How far the hand moves to turn the pile over, and then to spread it (cm). */
const FLIP = 9;
const SPREAD = BOARD_STEP * 2;
const HOLD_HEIGHT = 2.6;
/** The turn and river roll over while the hand moves this far from the deck (cm). */
const ROLL = { from: 4, to: 12 };
/** A tap is short and stays where it was. */
const TAP = { ms: 350, cm: 2 };
const clamp = (v: number, lo = 0, hi = 1) => Math.min(Math.max(v, lo), hi);
const smooth = (u: number) => u * u * (3 - 2 * u);
const jitter = (n: number) => (Math.random() - 0.5) * 2 * n;

/** Half a standing card's width: a card turning over must not cut through the cloth. */
const rollLift = (z: number) => Math.abs(Math.sin(z)) * (CARD.w / 2);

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
  private readonly ripple: Mesh<RingGeometry, MeshBasicMaterial>;
  private furniture = new Group();
  private bets!: Bets;
  private gathered = 0;
  private layout: TableLayout;
  private views!: { table: View; board: View };
  private tall = false;
  private zoom = 0;
  private state: DealState;
  private held: Held | null = null;
  /** A finger on the bare cloth: maybe a tap. */
  private touch: (Vec & { pointer: number; t: number }) | null = null;
  /** The turn or river, opened in front of the dealer and not yet in line. */
  private front: Card3D | null = null;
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
    this.ripple = new Mesh(new RingGeometry(0.86, 1, 48), new MeshBasicMaterial({ color: "#fff3d0", transparent: true, depthWrite: false }));
    this.ripple.rotation.x = -Math.PI / 2;
    this.ripple.visible = false;
    this.scene.add(this.deck, this.deckTop, this.glow, this.ripple, this.furniture);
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

  /** The five board faces, ready before they are turned over. */
  private loadBoard() {
    for (const code of boardCards(this.state))
      void cardFace(code)
        .catch(() => plainFace(prettyCard(code)))
        .then((map) => {
          if (this.dead) return map.dispose();
          this.faces.set(code, map);
          [...this.placed.keys(), this.held?.card].find((c) => c?.code === code)?.setFace(cardMaterial(map));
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
      this.bets = buildBets(this.layout, this.state.button);
      this.bets.gather(this.gathered);
      this.furniture = new Group().add(buildTable(this.layout), buildLights(this.layout), buildChips(this.layout, this.state.button), this.bets.mesh);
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
    this.front?.position.set(this.layout.front.x, this.front.position.y, this.layout.front.z);
    if (this.pile.length === 3) this.turnPile(this.pileAt);
    const { x, z } = this.layout.deck;
    this.deck.position.set(x, 0, z);
    this.stackDeck();
  }

  private stackDeck() {
    const height = Math.max(this.state.stub.length - (this.held?.what === "card" ? 1 : 0), 1) * CARD.t;
    this.deck.scale.y = height;
    this.deckTop.position.set(this.layout.deck.x, height + CARD.t / 2, this.layout.deck.z);
  }

  private spot(place: Place, k: number): Vec {
    if (place === "burn") return burnSpot(this.layout, k);
    if (place === "board") return boardSpot(this.layout, k);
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

  private near = (p: Vec, at: Vec) => Math.abs(p.x - at.x) < 7 && Math.abs(p.z - at.z) < 8;

  private onDown = (e: PointerEvent) => {
    if (this.held || this.touch || e.button !== 0 || this.state.step === "done") return;
    const p = this.onTable(e);
    if (!p) return;
    const turning = this.state.step === "flip" || this.state.step === "spread";
    const what = this.front && this.near(p, this.layout.front) ? "front" : turning && this.near(p, this.layout.board[0]) ? "pile" : this.near(p, this.layout.deck) ? "card" : null;
    try {
      this.opt.canvas.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone; the card falls back when the release is missed.
    }
    if (!what) {
      this.touch = { ...p, pointer: e.pointerId, t: e.timeStamp };
      return;
    }
    const card = what === "front" ? this.front : what === "card" ? this.takeTop() : null;
    this.held = { pointer: e.pointerId, samples: [{ ...p, t: e.timeStamp }], what, card, from: this.pileAt, start: p, at: p };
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
    if (this.touch?.pointer === e.pointerId) return this.endTouch(e);
    const h = this.held;
    if (!h || e.pointerId !== h.pointer) return;
    this.held = null;
    const v = releaseVelocity(h.samples, e.timeStamp);
    if (h.what === "pile") this.finishPile(this.reach(h) + Math.hypot(v.x, v.z) * 0.06);
    else if (h.what === "front") this.finishFront(h.card!, v);
    else this.letGo(h.card!, v);
  };

  private onCancel = (e: PointerEvent) => {
    if (this.touch?.pointer === e.pointerId) this.touch = null;
    const h = this.held;
    if (!h || e.pointerId !== h.pointer) return;
    this.held = null;
    if (h.what === "pile") this.finishPile(0);
    else if (h.what === "front") this.settleFront(h.card!, this.layout.front, 0);
    else this.takeBack(h.card!);
  };

  private endTouch(e: PointerEvent) {
    const from = this.touch!;
    this.touch = null;
    const p = this.onTable(e);
    if (p && e.timeStamp - from.t < TAP.ms && distance(p, from) < TAP.cm) this.knock(p);
  }

  /** The dealer's tap on the table: the next cards are coming. */
  private knock(p: Vec) {
    playCardSound("knock");
    navigator.vibrate?.(12);
    this.move(420, (u) => {
      this.ripple.visible = u < 1;
      this.ripple.position.set(p.x, 0.1, p.z);
      this.ripple.scale.setScalar(1.5 + u * 5);
      this.ripple.material.opacity = 0.7 * (1 - u);
    });
    if (this.state.step === "tap") this.state = this.opt.perform({ type: "tap" }).state;
  }

  private targets(): Target<Place>[] {
    return [...seatTargets(this.layout), ...this.middle()];
  }

  private middle(): Target<Place>[] {
    return [burnTarget(this.layout), boardTarget(this.layout, this.state.board.length)];
  }

  /** Turn and river: opened by the hand that brings them. */
  private get opening() {
    return this.state.step === "turn" || this.state.step === "river";
  }

  private letGo(card: Card3D, v: Vec) {
    const from = { x: card.position.x, z: card.position.z };
    const speed = Math.hypot(v.x, v.z);
    // A flick goes to seats while hole cards are out, then to the burn pile or the board; a card set down goes where it lies.
    const thrown = this.state.step === "deal" ? seatTargets(this.layout) : this.middle();
    const target = speed >= PITCH_SPEED ? (placeAt(from, thrown) ?? aimAt(from, v, thrown)) : placeAt(from, this.targets());
    if (target) return this.play(card, target.place, speed);
    if (this.opening && speed < PITCH_SPEED && distance(from, this.layout.front) <= FRONT_RADIUS) return this.play(card, "board", speed, true);
    this.takeBack(card);
  }

  /** The hand's move is judged when the card leaves the fingers; where it slides is only for the eye. */
  private play(card: Card3D, place: Place, speed: number, front = false) {
    const k = [...this.placed.values()].filter((p) => p === place).length;
    const open = this.opening && place === "board";
    const { state, mistake } = this.opt.perform({ type: "card", to: place, front });
    this.state = state;
    if (!mistake) {
      this.placed.set(card, place);
      if (place === "board" && this.pile.length < 3) this.pile = [...this.pile, card];
      if (front) this.front = card;
    }
    this.stackDeck();
    const to = front ? this.layout.front : this.spot(place, k);
    this.pitch(card, place, { to, level: open ? 0 : k, open }, speed, () => mistake && this.after(160, () => this.takeBack(card)));
    if (!mistake && state.step === "tap" && state.board.length === 0) this.gather();
  }

  /** Everybody has cards: the players call and the bets go into the pot. shortcut: automatic until betting is dealt by hand (design, step 3). */
  private gather() {
    this.lookAt(0.5);
    this.after(500, () => {
      this.move(1300, (u) => {
        if (this.gathered < 0.5 && u >= 0.5) playCardSound("chips");
        this.gathered = u;
        this.bets.gather(u);
      });
    });
  }

  private finishFront(card: Card3D, v: Vec) {
    const from = { x: card.position.x, z: card.position.z };
    const goal = boardTarget(this.layout, this.state.board.length - 1);
    const speed = Math.hypot(v.x, v.z);
    if (!placeAt(from, [goal]) && !(speed >= PITCH_SPEED && aimAt(from, v, [goal]))) return this.settleFront(card, this.layout.front, 0);
    this.slideIn(card, speed);
  }

  private slideIn(card: Card3D, speed: number) {
    const to = this.spot("board", this.state.board.length - 1);
    this.state = this.opt.perform({ type: "place" }).state;
    this.front = null;
    this.settleFront(card, to, speed);
  }

  private settleFront(card: Card3D, to: Vec, speed: number) {
    this.pitch(card, "board", { to, level: 0, open: true }, speed, () => {});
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

  private pitch(card: Card3D, place: Place, { to, level, open }: { to: Vec; level: number; open: boolean }, speed: number, end: () => void) {
    const from = card.position.clone();
    const seat = typeof place === "number";
    const loose = seat ? 1 : 0.15;
    const goal = { x: to.x + jitter(0.9 * loose), z: to.z + jitter(0.9 * loose), y: CARD.t * (0.7 + level * 1.3) };
    const out = seat ? this.layout.out[place] : { x: 0, z: -1 };
    const d = distance(from, goal);
    const turns = seat ? Math.round(clamp(d / 30, 1, 3)) * (Math.random() < 0.85 ? 1 : 2) : 0;
    const yaw = { from: card.rotation.y, to: Math.atan2(-out.x, -out.z) + jitter(0.16 * loose) - turns * Math.PI };
    const flat = open ? 0 : Math.PI;
    const tilt = { x: card.rotation.x, z: card.rotation.z - flat };
    // A card that still has to turn over needs the time for it.
    const ms = Math.max(slideTime(d, speed) * 1000, Math.abs(tilt.z) > 1 ? 380 : 0);
    const flutter = jitter(0.05);
    playCardSound("pitch");
    this.move(
      ms,
      (u) => {
        const s = slide(u);
        // Skims just above the cloth, touches down well before it stops, then slides.
        const air = clamp(1 - u / 0.5);
        const roll = flat + tilt.z * air + flutter * Math.cos(u * 29) * air;
        card.position.set(from.x + (goal.x - from.x) * s, Math.max(goal.y + (from.y - goal.y) * air * air, goal.y + rollLift(roll)), from.z + (goal.z - from.z) * s);
        card.rotation.set(tilt.x * air + flutter * Math.sin(u * 34) * air, yaw.from + (yaw.to - yaw.from) * s, roll);
        card.flex(0.42 * air * Math.cos(u * 22));
      },
      () => {
        playCardSound("land");
        if (seat || place === "burn" || open) navigator.vibrate?.(6);
        end();
      },
    );
  }

  private takeBack(card: Card3D) {
    const from = card.position.clone();
    const yaw = Math.atan2(Math.sin(card.rotation.y), Math.cos(card.rotation.y));
    const roll = card.rotation.z;
    this.move(
      260,
      (u) => {
        const s = smooth(u);
        card.position.lerpVectors(from, this.deckTop.position, s).setY(from.y + (this.deckTop.position.y + 0.1 - from.y) * s + Math.sin(u * Math.PI) * 1.5 + rollLift(roll + (Math.PI - roll) * s));
        card.rotation.set(card.rotation.x * (1 - s), yaw * (1 - s), roll + (Math.PI - roll) * s);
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
    if (!a || this.held || (a.type !== "card" && a.type !== "tap" && this.motions.length > 0)) return;
    if (a.type === "card") return this.play(this.takeTop(), a.to, 230);
    if (a.type === "tap") return this.knock(this.layout.front);
    if (a.type === "place") return this.slideIn(this.front!, 130);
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
    if (h.what === "front") {
      const { x, z } = this.layout.front;
      return void c.position.set(x + h.at.x - h.start.x, CARD.t * 2, z + h.at.z - h.start.z);
    }
    const v = releaseVelocity(h.samples, performance.now());
    // The turn and river roll over in the hand on their way to the board.
    const face = Math.PI * (this.opening ? 1 - smooth(clamp((h.start.z - h.at.z - ROLL.from) / (ROLL.to - ROLL.from))) : 1);
    c.position.set(h.at.x, c.position.y + (HOLD_HEIGHT + rollLift(c.rotation.z) * 0.6 - c.position.y) * 0.35, h.at.z - 1.5);
    c.rotation.x += (clamp(v.z * 0.0011, -0.32, 0.32) - c.rotation.x) * 0.3;
    c.rotation.z += (face + clamp(-v.x * 0.0011, -0.32, 0.32) - c.rotation.z) * 0.3;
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
    const out = this.state.board.length;
    const p = !a ? null : a.type === "tap" ? this.layout.front : a.type === "place" ? this.spot("board", out - 1) : a.type !== "card" ? this.layout.board[0] : this.spot(a.to, a.to === "board" ? out : 0);
    this.glow.visible = this.hint && p !== null;
    if (p) this.glow.position.set(p.x, 0.12, p.z);
    this.glow.material.opacity = this.opt.reduced ? 0.8 : 0.55 + 0.35 * Math.sin(now / 220);
    // Where the deck and the next place are on screen, for tests that deal with a real pointer.
    const at = (v: Vec) => {
      const s = new Vector3(v.x, 0, v.z).project(this.camera);
      return `${((s.x + 1) / 2).toFixed(4)},${((1 - s.y) / 2).toFixed(4)}`;
    };
    this.opt.canvas.dataset.deck = at(this.layout.deck);
    this.opt.canvas.dataset.front = at(this.layout.front);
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
