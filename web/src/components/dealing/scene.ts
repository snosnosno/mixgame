import { Group, Plane, Raycaster, Scene, Vector2, Vector3, type Mesh, type MeshBasicMaterial, type RingGeometry, type WebGLRenderer } from "three";
import { betPlace, handSpot, readSpot } from "@/dealing/handSpots";
import { deckFor } from "@/poker/core/cards";
import { live } from "@/dealing/betting";
import { boardCards, cardsOn, isBoard, lastBoard, nextBoard, type BoardPlace } from "@/dealing/boards";
import { expectedAction, mayShow, owing, perform, reachable, takesAll, type DealAction, type DealOutcome, type DealState, type DealStep, type Place } from "@/dealing/deal";
import { guide } from "@/dealing/guide";
import { betSpot, boardSpot, boardTarget, burnSpot, burnTarget, CARD, FRONT_RADIUS, muckTarget, potTarget, seatAt, seatTargets, stackSpot, tableLayout, type TableLayout } from "@/dealing/layout";
import { lowPile, secondPile, sideOf, type PotPile } from "@/dealing/showdown";
import { PREP } from "@/dealing/shuffle";
import { aimAt, distance, landing, PITCH_SPEED, placeAt, releaseVelocity, type Landing, type Target, type Vec } from "@/dealing/pitch";
import { onCloth } from "@/dealing/ribbon";
import { buildViews, newCamera, type View, type Views } from "./camera";
import { Card3D, cardMaterial } from "./card";
import { FLIP, glide, pitch, SPREAD, takeBack, turnPile, type Rest } from "./cardMoves";
import { playCardSound } from "./cardSound";
import { ChipBank } from "./chips";
import { CleanupStage } from "./cleanupStage";
import { dispose } from "./dispose";
import { clamp, rollLift, smooth } from "./ease";
import { between, Eye, slide } from "./eye";
import { Faces } from "./faces";
import { buildButton, buildDeck, buildLights, buildTable } from "./furniture";
import { placeLabels } from "./labels";
import { closeRenderer, darkRoom, FrameTuner, newRenderer, ring, rippling } from "./renderer";
import type { Held, Motion, Options, Stage } from "./sceneTypes";
import { ShuffleStage } from "./shuffleStage";
import { cardBack } from "./textures";

const HOLD_HEIGHT = 2.6;
/** The turn and river roll over while the hand moves this far from the deck (cm). */
const ROLL = { from: 4, to: 12 };
/** A tap is short and stays where it was. */
const TAP = { ms: 350, cm: 2 };
/** A shown card held still this long brings the whole hand along (user decision 2026-12-28). */
const HOLD_MS = 380;
/** A frame counts for no more than this: after a slow one the finger may have moved long ago. */
const STILL_MS = 50;
/** Steps where the dealer works in the middle of the table: the camera leans in. */
const CLOSE: readonly DealStep[] = ["tap", "burn", "flop", "flip", "spread", "turn", "river", "place"];

const isPot = (what: Held["what"]): what is PotPile => what === "pot" || what === "low" || what === "second";

/** The 3D table: shows the hand and turns finger movements into the dealer's moves. */
export class DealingScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = newCamera();
  private readonly ray = new Raycaster();
  private readonly back = cardMaterial(cardBack());
  private readonly faces = new Faces((code, face) => {
    [...this.placed.keys(), this.held?.card].find((c) => c?.code === code)?.setFace(face);
    this.wake();
  });
  private readonly deck = buildDeck();
  private readonly deckTop: Card3D;
  private readonly glow: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly observer: ResizeObserver;
  private readonly ripple: Mesh<RingGeometry, MeshBasicMaterial>;
  private readonly listening = new AbortController();
  private furniture = new Group();
  private readonly bank: ChipBank;
  private layout: TableLayout;
  private views!: Views;
  private readonly eye = new Eye();
  /** Getting the deck ready before the hand, or clearing the table after it. */
  private stage: Stage | null = null;
  private button!: Mesh;
  private tall = false;
  private state: DealState;
  private held: Held | null = null;
  /** A finger on the bare cloth: maybe a tap. */
  private touch: (Vec & { pointer: number; t: number }) | null = null;
  /** The turn or river, opened in front of the dealer and not yet in line. */
  private front: Card3D | null = null;
  /** The flop cards last laid down, and on which board. */
  private pile: Card3D[] = [];
  private pileOn: BoardPlace = "board";
  private pileAt = 0;
  private placed = new Map<Card3D, Place | "muck">();
  private motions: Motion[] = [];
  private hint = false;
  /** The move picked with the keyboard: its place is lit. */
  private pointed: DealAction | null = null;
  private frame = 0;
  private dead = false;
  private readonly tuner: FrameTuner;

  constructor(private readonly opt: Options) {
    this.state = opt.state;
    this.layout = this.layFor(false);
    this.renderer = newRenderer(opt.canvas, () => this.wake());
    this.tuner = new FrameTuner(this.renderer);
    darkRoom(this.scene, this.renderer);

    this.deckTop = new Card3D("", this.back, this.back);
    this.glow = ring(5.6, 6.3, "#ffd873");
    this.ripple = ring(0.86, 1, "#fff3d0");
    this.bank = new ChipBank((ms, step, end) => this.move(ms, step, end), this.layout, this.state);
    this.scene.add(this.deck, this.deckTop, this.glow, this.ripple, this.furniture, this.bank);
    this.faces.load([...boardCards(this.state), ...boardCards(this.state, "board2")]);
    if (this.state.prep < PREP.length) this.openStage();

    const c = opt.canvas;
    const { signal } = this.listening;
    c.addEventListener("pointerdown", this.onDown, { signal });
    c.addEventListener("pointermove", this.onMove, { signal });
    c.addEventListener("pointerup", this.onUp, { signal });
    c.addEventListener("pointercancel", this.onCancel, { signal });
    // Holding a card still is a move of the dealer's, not a call for the browser's menu.
    c.addEventListener("contextmenu", (e) => e.preventDefault(), { signal });
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(c.parentElement ?? c);
    this.resize();
  }

  private layFor = (tall: boolean) => tableLayout(this.state.players, tall, this.state.button, this.state.spec.boards);

  private resize() {
    const box = (this.opt.canvas.parentElement ?? this.opt.canvas).getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return;
    const aspect = box.width / box.height;
    const tall = aspect < 0.95;
    this.renderer.setSize(box.width, box.height, false);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    if (tall !== this.tall || this.furniture.children.length === 0) {
      this.finishMotions();
      // Chips and open cards are put back where they belong; the hand is empty.
      if (this.held && ["chips", "pot", "low", "second", "open"].includes(this.held.what)) this.held = null;
      this.tall = tall;
      this.layout = this.layFor(tall);
      this.scene.remove(this.furniture);
      dispose(this.furniture);
      this.furniture = new Group().add(buildTable(this.layout), buildLights(this.layout), (this.button = buildButton(this.layout, this.state.button)));
      this.bank.place(this.layout);
      this.stage?.place(this.layout);
      this.scene.add(this.furniture);
      this.relay();
      this.clearButton(0);
    }
    this.eye.set(this.view());
    this.wake();
  }

  /** The table changed shape (the phone was turned): cards on it go to their new places. */
  private relay() {
    const count = new Map<Place | "muck", number>();
    for (const [card, place] of this.placed) {
      const k = count.get(place) ?? 0;
      count.set(place, k + 1);
      // The first flop of a double board is spread already.
      const p = place === "board" && this.pileOn === "board2" && k < 3 ? this.layout.board[2 - k] : this.spot(place, k);
      card.position.set(p.x, card.position.y, p.z);
    }
    this.front?.position.set(this.layout.front.x, this.front.position.y, this.layout.front.z);
    if (this.pile.length === 3) this.turnPile(this.pileAt);
    this.deck.position.set(this.layout.deck.x, 0, this.layout.deck.z);
    this.stackDeck();
  }

  private stackDeck() {
    const height = Math.max(this.state.stub.length + this.state.swept.length - (this.held?.what === "card" ? 1 : 0), 1) * CARD.t;
    this.deck.scale.y = height;
    this.deckTop.position.set(this.layout.deck.x, height + CARD.t / 2, this.layout.deck.z);
  }

  private spot(place: Place | "muck", k: number): Vec {
    if (place === "muck") return { x: this.layout.muck.x + ((k * 5) % 7) * 0.35 - 1, z: this.layout.muck.z + ((k * 3) % 5) * 0.4 - 0.8 };
    if (place === "burn") return burnSpot(this.layout, k);
    if (isBoard(place)) return boardSpot(this.layout, k, place);
    return handSpot(this.layout, place, k, this.look(place));
  }

  private look = (seat: number) => ({ cards: this.state.spec.holeCards, shown: this.state.shown[seat] ? readSpot(this.layout, this.state, seat) : null, folded: this.state.table.seats[seat].folded });

  private cardsAt = (place: Place | "muck") => [...this.placed].flatMap(([card, p]) => (p === place ? [card] : []));

  /** Tells the hand what the dealer did, and leans the camera where the next work is. */
  private run(a: DealAction): DealOutcome {
    const from = this.sight;
    const r = this.opt.perform(a);
    this.state = r.state;
    this.clearButton();
    if (this.sight !== from) this.move(800, this.eye.lean(this.view()));
    if (r.state.step === "sweep" && !this.stage) this.openCleanup();
    if (mayShow(r.state)) this.faces.load(live(r.state.table).flatMap((i) => r.state.hands[i]));
    return r;
  }

  /** The button lies where its seat's cards were, off the shown hands. */
  private clearButton(ms = 280) {
    const { shown, button } = this.state;
    if (this.stage || !shown.some(Boolean) || (!shown[button] && this.cardsAt(button).length > 0)) return;
    this.move(ms, slide(this.button, this.layout.seats[button]));
  }

  /** What the dealer looks at now. */
  private get sight(): keyof Views {
    const { prep, step, shown } = this.state;
    if (prep < PREP.length) return "prep";
    if (CLOSE.includes(step)) return "board";
    if (step === "potSize") return "pad";
    return (step === "push" || step === "halve" || step === "split") && shown.some(Boolean) ? "hands" : "table";
  }

  private view(): View {
    const { shown, pots, spec } = this.state;
    const hands = shown.flatMap((on, seat) => (on ? [0, spec.holeCards - 1].map((k) => this.spot(seat, k)) : []));
    // Bets the winner still gets have to be in sight too.
    const bets = this.state.sole === null ? [] : owing(this.state).map((i) => betPlace(this.layout, this.state, i));
    this.views = buildViews(this.layout, this.camera.aspect, this.opt.canvas.clientHeight, this.tall, [...hands, ...bets, ...this.layout.pots.filter((_, k) => pots[k] > 0), ...(lowPile(this.state) > 0 ? [this.layout.low] : []), ...(secondPile(this.state) > 0 ? [this.layout.second] : [])]);
    return this.sight === "board" ? between(this.views.table, this.views.board, 0.5) : this.views[this.sight];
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
    if (this.stage) {
      if (this.stage.press(e.pointerId, p)) this.capture(e);
      return this.wake();
    }
    const turning = this.state.step === "flip" || this.state.step === "spread";
    const what = this.front && this.near(p, this.layout.front) ? "front" : turning && this.near(p, this.layout[this.pileOn][0]) ? "pile" : this.near(p, this.layout.deck) ? "card" : null;
    const loose = what ? null : this.grab(p);
    this.capture(e);
    if (!what && !loose) {
      this.touch = { ...p, pointer: e.pointerId, t: e.timeStamp };
      return;
    }
    const card = what === "front" ? this.front : what === "card" ? this.takeTop() : (loose?.card ?? null);
    this.held = { pointer: e.pointerId, samples: [{ ...p, t: e.timeStamp }], what: what ?? loose!.what, n: loose?.n ?? 0, card, home: loose?.card?.position.clone(), still: { ms: 0, at: performance.now() }, from: this.pileAt, start: p, at: p };
    this.stackDeck();
    playCardSound("pick");
    this.wake();
  };

  private capture(e: PointerEvent) {
    try {
      this.opt.canvas.setPointerCapture(e.pointerId);
    } catch {
      // The pointer is already gone; the card falls back when the release is missed.
    }
  }

  /** Chips or a player's cards under the finger, once the cards are dealt. */
  private grab(p: Vec): { what: "open" | "hand" | "chips" | PotPile; n: number; card?: Card3D } | null {
    if (this.state.step === "deal") return null;
    const all = takesAll(this.state);
    const pot = this.state.step === "push" || all !== null ? this.bank.potAt(p) : null;
    if (pot) this.bank.lift(pot.what, pot.n);
    if (pot) return pot;
    // Bets may lie by the shown hands: the chips are on top.
    const won = this.state.sole === null ? null : this.bank.betAt(p);
    const card = won !== null ? [] : this.openCards().filter((c) => Math.abs(c.position.x - p.x) < CARD.w / 2 && Math.abs(c.position.z - p.z) < CARD.h / 2);
    if (card.length > 0) return { what: "open", n: 0, card: card.reduce((a, b) => (b.position.y > a.position.y ? b : a)) };
    const bet = this.bank.betAt(p);
    if (bet !== null) {
      this.bank.lift(this.loose === bet ? "extra" : "bet", bet);
      return { what: "chips", n: bet };
    }
    const hand = this.layout.seats.findIndex((s, i) => !this.state.shown[i] && this.cardsAt(i).length === this.state.spec.holeCards && distance(s, p) < 6);
    return hand < 0 ? null : { what: "hand", n: hand };
  }

  /** Cards the dealer may move aside to read the hands: the shown ones, and the board once it is out. */
  private openCards = () => [...this.placed].flatMap(([card, p]) => ((typeof p === "number" && this.state.shown[p]) || (isBoard(p) && this.sight === "hands") ? [card] : []));

  /** The seat whose bet was not fully called, while those chips are still in front of it. */
  private get loose(): number | null {
    const a = this.state.step === "return" ? expectedAction(this.state) : null;
    return a?.type === "return" ? a.seat : null;
  }

  private onMove = (e: PointerEvent) => {
    if (this.stage) {
      if (e.buttons === 0) return this.stage.release(e.pointerId);
      for (const ev of e.getCoalescedEvents?.() ?? [e]) {
        const p = this.onTable(ev);
        if (p) this.stage?.drag(e.pointerId, p);
      }
      return this.wake();
    }
    const h = this.held;
    if (!h || e.pointerId !== h.pointer) return;
    if (e.buttons === 0) return this.onCancel(e);
    for (const ev of e.getCoalescedEvents?.() ?? [e]) {
      const p = this.onTable(ev);
      if (p) h.samples = [...h.samples.slice(-24), { ...p, t: ev.timeStamp }];
    }
    h.at = h.samples[h.samples.length - 1];
    if (h.what === "pile") this.turnPile(this.reach(h));
    // Not before the bets are cut: the shortest all-in goes in alone.
    const alone = this.loose === h.n || this.state.step === "take" || this.state.step === "muck" || (this.state.step === "pots" && !this.state.cut);
    if (h.what === "chips" && !alone) this.sweep(h);
    this.wake();
  };

  /** The hand takes every bet it passes over along with it. */
  private sweep(h: Held) {
    for (const p of h.samples) {
      const seat = this.bank.betAt(p);
      // The winner's own chips stay, unless they are what was picked up.
      if (seat !== null && seat !== this.state.sole) this.bank.lift("bet", seat);
    }
  }

  private dragged = (h: Held) => distance(h.start, h.at) >= TAP.cm;

  /** How far the pile is turned: the hand moves sideways or away from the dealer. */
  private reach(h: Held) {
    const d = Math.max(Math.abs(h.at.x - h.start.x), h.start.z - h.at.z);
    return clamp(h.from + d, this.state.step === "flip" ? 0 : FLIP, FLIP + SPREAD);
  }

  private onUp = (e: PointerEvent) => {
    this.stage?.release(e.pointerId);
    if (this.touch?.pointer === e.pointerId) return this.endTouch(e);
    const h = this.held;
    if (!h || e.pointerId !== h.pointer) return;
    this.held = null;
    const v = releaseVelocity(h.samples, e.timeStamp);
    if (h.what === "pile") this.finishPile(this.reach(h) + Math.hypot(v.x, v.z) * 0.06);
    else if (h.what === "front") this.finishFront(h.card!, v);
    else if (h.what === "card") this.letGo(h.card!, v);
    else if (h.what === "open") this.dropOpen(h);
    else if (this.dragged(h)) this.dropLoose(h, v);
    else {
      this.putBack(h);
      if (!isPot(h.what) && e.timeStamp - h.samples[0].t < TAP.ms) this.tapSeat(h.n, h.what === "chips");
    }
  };

  private onCancel = (e: PointerEvent) => {
    this.stage?.release(e.pointerId, true);
    if (this.touch?.pointer === e.pointerId) this.touch = null;
    const h = this.held;
    if (!h || e.pointerId !== h.pointer) return;
    this.held = null;
    if (h.what === "pile") this.finishPile(0);
    else if (h.what === "front") this.settleFront(h.card!, this.layout.front, 0);
    else if (h.what === "card") this.takeBack(h.card!);
    else this.putBack(h);
  };

  private putBack(h: Held) {
    if (h.all) for (const { card, home } of h.all) card.position.copy(home);
    else if (h.what === "open") h.card!.position.copy(h.home!);
    else if (h.what === "hand") this.settleHand(h.n);
    else this.bank.putBack();
  }

  /** Open cards lie where they are put, over the others; off the cloth they go back. */
  private dropOpen(h: Held) {
    const { x, z } = h.card!.position;
    if (!this.dragged(h) || Math.hypot(x / this.layout.rx, z / this.layout.rz) > 0.85) return this.putBack(h);
    const cards = h.all?.map((c) => c.card) ?? [h.card!];
    const top = Math.max(0, ...this.openCards().flatMap((c) => (cards.includes(c) ? [] : [c.position.y])));
    cards.forEach((c, k) => c.position.setY(top + CARD.t * 1.3 * (k + 1)));
    playCardSound("land");
  }

  /** The finger stays on a shown card: the rest of that hand comes along, side by side as it was shown. */
  private liftHand(h: Held) {
    const seat = this.placed.get(h.card!);
    if (h.all || typeof seat !== "number" || this.dragged(h)) return;
    const now = performance.now();
    h.still = { ms: h.still.ms + Math.min(now - h.still.at, STILL_MS), at: now };
    if (h.still.ms < HOLD_MS) return;
    const cards = this.cardsAt(seat);
    const mine = this.spot(seat, cards.indexOf(h.card!)).x;
    h.all = cards.map((card, k) => ({ card, home: card === h.card ? h.home! : card.position.clone(), dx: this.spot(seat, k).x - mine }));
    playCardSound("spread");
    navigator.vibrate?.(18);
  }

  /** Cards, bets or a pot let go: they go where they were dropped or flicked, or back. */
  private dropLoose(h: Held, v: Vec) {
    const flicked = Math.hypot(v.x, v.z) >= PITCH_SPEED;
    const lands = <P>(targets: readonly Target<P>[]) => placeAt(h.at, targets) ?? (flicked ? aimAt(h.at, v, targets) : null);
    if (h.what === "hand" && lands([muckTarget(this.layout)])) return this.muck(h.n);
    if (h.what === "chips") {
      if (this.loose === h.n && (distance(h.at, this.layout.seats[h.n]) < 9 || lands([{ ...stackSpot(this.layout, h.n), place: h.n, radius: 9 }]) !== null)) return this.giveBack(h.n);
      const all = takesAll(this.state);
      const seats = this.bank.lifted();
      // Dropped at a player: only when somebody gets everything, and not their own chips.
      const winners = all === null || seats.every((i) => i === all) ? [] : [...this.openHands(), ...seatTargets(this.layout)];
      // A side pot stands beside the main pot: anywhere there is meant for the one being made.
      const sides = this.layout.pots.slice(1, this.state.pots.length).map((q) => ({ ...q, place: "pot" as const, radius: 8 }));
      const to = lands<Place | "pot">([potTarget(this.layout), ...sides, ...winners]);
      if (to?.place === "pot") return this.collect(seats);
      if (to) return this.award(seats, to.place as number);
    }
    const pile = isPot(h.what) ? h.what : null;
    const to = pile ? (lands(this.openHands()) ?? lands(seatTargets(this.layout))) : null;
    if (to && pile) return this.push({ type: "push", pot: h.n, seat: to.place as number, ...sideOf(this.state, h.n, pile) });
    this.putBack(h);
  }

  /** A pot is pushed to the hand that wins it. */
  private openHands = () => this.state.shown.flatMap((on, place) => (on ? [{ ...readSpot(this.layout, this.state, place), place, radius: 8 }] : []));

  // ── Players, bets and pots ──────────────────────────────────────────────

  /** `chips`: it was the bet that was touched. */
  private tapSeat(seat: number, chips = false) {
    // With the bets still out the right hand is shown; anybody else is pointed at.
    if (this.state.step === "show" || (!chips && mayShow(this.state) && !perform(this.state, { type: "show", seat }).mistake)) return this.reveal(seat);
    if (this.state.step === "pots") return this.state.cut ? undefined : this.match(seat);
    this.answer({ type: "point", seat });
  }

  /** The player does something: when pointed at, or once the size of a pot bet was said. */
  private answer(a: Extract<DealAction, { seat: number }>) {
    const { seat } = a;
    const before = this.state.front[seat];
    const { state, mistake } = this.run(a);
    if (mistake || state.step === "potSize") return;
    // One big chip for a smaller bet is put down whole.
    const put = (state.over?.seat === seat ? state.over.chip : state.front[seat]) - before;
    if (put > 0) return this.bank.bet(state, seat, put, () => playCardSound("chips"));
    this.bank.show(state);
    if (state.table.seats[seat].folded) {
      playCardSound("pitch");
      return this.settleHand(seat);
    }
    playCardSound("knock");
    this.ring(betSpot(this.layout, seat));
  }

  /** The bets are cut to the size of this one. */
  private match(seat: number) {
    const { state, mistake } = this.run({ type: "match", seat });
    if (mistake) return;
    playCardSound("cut");
    this.bank.show(state);
  }

  private reveal(seat: number) {
    if (this.state.shown[seat]) return;
    const { state, mistake } = this.run({ type: "show", seat });
    if (mistake) return;
    this.bank.show(state);
    playCardSound("flip");
    this.settleHand(seat, 420);
  }

  private muck(seat: number) {
    const { state, mistake } = this.run({ type: "muck", seat });
    if (mistake) return this.settleHand(seat);
    playCardSound("spread");
    for (const card of this.cardsAt(seat)) {
      const k = this.cardsAt("muck").length;
      this.placed.set(card, "muck");
      this.glide(card, { to: this.spot("muck", k), y: CARD.t * (0.7 + k * 1.3), yaw: ((k * 7) % 11) * 0.28, roll: Math.PI }, 300);
    }
    this.bank.show(state);
  }

  private collect(seats: readonly number[]) {
    const into = Math.max(this.state.pots.length - 1, 0);
    const { state, mistake } = this.run({ type: "collect", seats });
    if (mistake) return this.bank.putBack();
    playCardSound("chips");
    this.bank.collect(state, into);
  }

  /** The pots as they were worked out: all bets go in at once. */
  private allPots(a: DealAction & { type: "pots" }) {
    const into = this.state.pots.length - 1;
    this.state.front.forEach((_, i) => {
      this.bank.lift("bet", i);
      this.bank.lift("extra", i);
    });
    playCardSound("chips");
    this.bank.collect(this.run(a).state, into);
  }

  private giveBack(seat: number) {
    const { state, mistake } = this.run({ type: "return", seat });
    if (mistake) return this.bank.putBack();
    playCardSound("chips");
    this.bank.giveBack(state, seat);
  }

  private push(a: DealAction & { type: "push" }) {
    const { pot, seat, half, board } = a;
    const before = this.state;
    const amount = before.payouts.find((p) => p.pot === pot && p.seat === seat && p.half === half && p.board === board)?.amount ?? before.pots[pot];
    const { state, mistake } = this.run(a);
    if (mistake) return this.bank.putBack();
    playCardSound("chips");
    this.bank.pay(state, seat, amount);
    this.ownChips(before, seat);
  }

  /** Bets of the losers, straight to the winner. */
  private award(seats: readonly number[], seat: number) {
    const before = this.state;
    const { state, mistake } = this.run({ type: "award", seats, seat });
    if (mistake) return this.bank.putBack();
    playCardSound("chips");
    this.bank.giveBack(state, seat);
    this.ownChips(before, seat);
  }

  /** All is given: the winner takes in what they had bet themselves. */
  private ownChips(before: DealState, seat: number) {
    if (this.state.step !== "sweep" || before.front[seat] === 0) return;
    this.bank.lift("bet", seat);
    this.bank.lift("extra", seat);
    this.bank.giveBack(this.state, seat);
  }

  /** A player's cards go to where they lie now: dealt, folded or shown. */
  private settleHand(seat: number, ms = 280) {
    this.cardsAt(seat).forEach((card, k) => this.settle(card, seat, k, ms));
  }

  private settle(card: Card3D, seat: number, k: number, ms: number) {
    const shown = this.state.shown[seat];
    const face = this.faces.of(card.code);
    if (shown && face) card.setFace(face);
    const { y, yaw, ...to } = handSpot(this.layout, seat, k, this.look(seat));
    this.glide(card, { to, y, yaw, roll: shown ? 0 : Math.PI }, ms);
  }

  private glide(card: Card3D, to: Rest, ms: number) {
    const m = glide(card, to, ms);
    this.move(m.ms, m.step);
  }

  private endTouch(e: PointerEvent) {
    const from = this.touch!;
    this.touch = null;
    const p = this.onTable(e);
    const toCut = this.state.step === "halve" || this.state.step === "split";
    if (p && toCut && distance(p, from) < TAP.cm && this.bank.potAt(p)) return this.opt.onCut();
    if (p && e.timeStamp - from.t < TAP.ms && distance(p, from) < TAP.cm) {
      const seat = this.state.step === "deal" ? null : seatAt(this.layout, p);
      if (seat === null) this.knock(p);
      else this.tapSeat(seat);
    }
  }

  /** The dealer's tap on the table: the next cards are coming. */
  private knock(p: Vec) {
    playCardSound("knock");
    navigator.vibrate?.(12);
    this.ring(p);
    if (this.state.step === "tap") this.run({ type: "tap" });
  }

  private ring(p: Vec) {
    this.move(420, rippling(this.ripple, p));
  }

  private targets(): Target<Place>[] {
    const other = nextBoard(this.state) === "board2" ? "board" : "board2";
    return [...seatTargets(this.layout), ...this.middle(), ...(this.layout.board2.length > 0 ? [this.boardAim(other)] : [])];
  }

  private boardAim = (place: BoardPlace) => boardTarget(this.layout, cardsOn(this.state, place).length, place);

  private middle(): Target<Place>[] {
    // Two boards lie one behind the other: a flick goes to the one that is next.
    return [burnTarget(this.layout), this.boardAim(nextBoard(this.state) ?? "board")];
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
    // Thrown from afar, not set down: how hard and how straight decides where it stops.
    const thrownAt = speed >= PITCH_SPEED && typeof target?.place === "number" && !placeAt(from, thrown) ? landing(from, v, target, this.tall) : undefined;
    if (target) return this.play(card, target.place, speed, false, thrownAt);
    if (this.opening && speed < PITCH_SPEED && distance(from, this.layout.front) <= FRONT_RADIUS) return this.play(card, nextBoard(this.state)!, speed, true);
    this.takeBack(card);
  }

  /** The hand's move is judged when the card leaves the fingers; where it slides is only for the eye. */
  private play(card: Card3D, place: Place, speed: number, front = false, stop?: Landing) {
    const k = [...this.placed.values()].filter((p) => p === place).length;
    const open = this.opening && isBoard(place);
    const { mistake } = this.run({ type: "card", to: place, front, landing: stop });
    if (!mistake) {
      this.placed.set(card, place);
      if (isBoard(place) && k < 3) {
        this.pile = k === 0 ? [card] : [...this.pile, card];
        this.pileOn = place;
        this.pileAt = 0;
      }
      if (front) this.front = card;
    }
    this.stackDeck();
    const to = front ? this.layout.front : this.spot(place, k);
    const missed = !mistake && stop && stop.how !== "good";
    this.pitch(card, place, { to: missed ? onCloth(this.layout, stop) : to, level: open ? 0 : k, open }, speed, () => {
      if (mistake) this.after(160, () => this.takeBack(card));
      // The player reaches out for it.
      else if (missed) this.after(260, () => this.placed.get(card) === place && this.settle(card, place as number, k, 280));
    });
  }

  private finishFront(card: Card3D, v: Vec) {
    const from = { x: card.position.x, z: card.position.z };
    const place = lastBoard(this.state);
    const goal = boardTarget(this.layout, cardsOn(this.state, place).length - 1, place);
    const speed = Math.hypot(v.x, v.z);
    if (!placeAt(from, [goal]) && !(speed >= PITCH_SPEED && aimAt(from, v, [goal]))) return this.settleFront(card, this.layout.front, 0);
    this.slideIn(card, speed);
  }

  private slideIn(card: Card3D, speed: number) {
    const place = lastBoard(this.state);
    const to = this.spot(place, cardsOn(this.state, place).length - 1);
    this.run({ type: "place" });
    this.front = null;
    this.settleFront(card, to, speed);
  }

  private settleFront(card: Card3D, to: Vec, speed: number) {
    this.pitch(card, "board", { to, level: 0, open: true }, speed, () => {});
  }

  // ── Card movements ──────────────────────────────────────────────────────

  private takeTop(): Card3D {
    const code = this.state.stub[0];
    const card = new Card3D(code, this.faces.of(code) ?? this.back, this.back);
    card.position.copy(this.deckTop.position);
    this.scene.add(card);
    return card;
  }

  private pitch(card: Card3D, place: Place, at: { to: Vec; level: number; open: boolean }, speed: number, end: () => void) {
    const seat = typeof place === "number";
    const m = pitch(card, { ...at, out: seat ? this.layout.out[place] : null }, speed);
    playCardSound("pitch");
    this.move(m.ms, m.step, () => {
      playCardSound("land");
      if (seat || place === "burn" || at.open) navigator.vibrate?.(6);
      end();
    });
  }

  private takeBack(card: Card3D) {
    const m = takeBack(card, this.deckTop.position);
    this.move(m.ms, m.step, () => {
      this.scene.remove(card);
      card.dispose();
      this.stackDeck();
    });
  }

  private turnPile(at: number) {
    this.pileAt = at;
    turnPile(this.pile, at, this.layout[this.pileOn][0]);
  }

  private finishPile(reached: number) {
    const [start, pile, on] = [this.pileAt, this.pile, this.pileOn];
    if (this.state.step === "flip" && reached > FLIP * 0.45) {
      this.run({ type: "flip" });
      playCardSound("flip");
    }
    if (this.state.step === "spread" && reached > FLIP + SPREAD * 0.4) {
      this.run({ type: "spread" });
      playCardSound("spread");
    }
    const goal = this.state.step === "flip" ? 0 : this.state.step === "spread" ? FLIP : FLIP + SPREAD;
    this.move(140 + Math.abs(goal - start) * 13, (u) => {
      const at = start + (goal - start) * (1 - (1 - u) ** 2.4);
      // The other board's flop may have begun: these cards still go where they belong.
      if (this.pile === pile) this.turnPile(at);
      else turnPile(pile, at, this.layout[on][0]);
    });
  }

  // ── Getting the deck ready ──────────────────────────────────────────────

  private openStage() {
    this.stage = new ShuffleStage({
      layout: this.layout,
      back: this.back.map!,
      deck: deckFor(this.state.spec.deck),
      at: this.state.prep,
      move: (ms, step, end, real) => this.move(ms, step, end, real),
      perform: (move, spread) => this.run({ type: "prep", move, spread }).mistake === null,
      ready: () => this.closeStage(),
    });
    this.scene.add(this.stage);
    this.deck.visible = this.deckTop.visible = false;
  }

  private openCleanup() {
    this.stage = new CleanupStage({
      layout: this.layout,
      cards: () => [...this.placed.keys()],
      button: () => this.button,
      state: () => this.state,
      move: (ms, step, end) => this.move(ms, step, end),
      perform: (a) => this.run(a).mistake === null,
      home: (card, n) => {
        this.placed.delete(card);
        this.pile = this.pile.filter((c) => c !== card);
        this.after(n * 14, () => this.takeBack(card));
      },
    });
    this.scene.add(this.stage);
  }

  private closeStage() {
    if (!this.stage) return;
    this.scene.remove(this.stage);
    this.stage.dispose();
    this.stage = null;
    this.deck.visible = this.deckTop.visible = true;
    this.stackDeck();
  }

  /** Straight to the deal. */
  skipPrep() {
    if (!this.stage) return;
    this.run({ type: "prep", move: "skip" });
    this.closeStage();
  }

  /** The app makes the right move for the dealer; false while it has to wait. */
  auto(): boolean {
    const a = expectedAction(this.state);
    if (!a || this.held || (!this.stage && !["card", "tap", "point"].includes(a.type) && this.motions.length > 0)) return false;
    if (this.stage) return this.stage.auto(a);
    this.make(a);
    return true;
  }

  /** The dealer's move from the keyboard, right or wrong. */
  act(a: DealAction) {
    if (this.held) return;
    // Nobody has to wait for cards still on their way; the shuffle keeps its own time.
    if (this.state.prep === PREP.length) this.finishMotions();
    // A card in the wrong place is seen coming back; anything else only gets its answer.
    if (perform(this.state, a).mistake && (this.stage || a.type !== "card") && a.type !== "button") this.run(a);
    else if (this.stage) this.stage.auto(a);
    else this.make(a);
  }

  /** Lights the place of a move, or nothing; new labels are put over their places. */
  point(a: DealAction | null) {
    this.pointed = a;
    this.wake();
  }

  private make(a: DealAction) {
    if (a.type === "card") return this.play(this.takeTop(), a.to, 230);
    if (a.type === "tap") return this.knock(this.layout.front);
    if (a.type === "place") return this.slideIn(this.front!, 130);
    if (a.type === "point" || a.type === "show") return this.tapSeat(a.seat);
    if (a.type === "match") return this.match(a.seat);
    if (a.type === "pots") return this.allPots(a);
    if (a.type === "potSize") return this.answer(a);
    if (a.type === "muck") return this.muck(a.seat);
    if (a.type === "return") {
      this.bank.lift("extra", a.seat);
      return this.giveBack(a.seat);
    }
    if (a.type === "collect") {
      for (const seat of a.seats) this.bank.lift("bet", seat);
      return this.collect(a.seats);
    }
    if (a.type === "award") {
      for (const seat of a.seats) this.bank.lift("bet", seat);
      return this.award(a.seats, a.seat);
    }
    if (a.type === "push") {
      this.bank.lift(a.half === "low" ? "low" : a.board === 2 && secondPile(this.state) > 0 ? "second" : "pot", a.pot);
      return this.push(a);
    }
    if (a.type === "count" || a.type === "change" || a.type === "halve" || a.type === "split") {
      playCardSound("chips");
      return this.bank.show(this.run(a).state);
    }
    this.finishPile(a.type === "flip" ? FLIP : FLIP + SPREAD);
  }

  setHint(on: boolean) {
    this.hint = on;
    this.wake();
  }

  // ── Frames ──────────────────────────────────────────────────────────────

  private finishMotions() {
    while (this.motions.length > 0) {
      const all = this.motions;
      this.motions = [];
      for (const m of all) {
        m.step(1);
        m.end?.();
      }
    }
  }

  private after(ms: number, end: () => void) {
    this.move(ms, () => {}, end);
  }

  /** `real`: takes its time even when motion is reduced. */
  private move(ms: number, step: (u: number) => void, end?: () => void, real = false) {
    this.motions = [...this.motions, { start: performance.now(), ms: this.opt.reduced && !real ? 0 : ms, step, end }];
    this.wake();
  }

  private wake() {
    if (!this.frame && !this.dead) this.frame = requestAnimationFrame(this.draw);
  }

  /** The card in the fingers follows at once; its tail trails behind the movement. */
  private carry(h: Held) {
    if (h.what === "chips" || isPot(h.what)) return void (this.dragged(h) && this.bank.carry(h.at));
    if (h.what === "hand" && this.dragged(h))
      this.cardsAt(h.n).forEach((card, k) => {
        const p = this.spot(h.n, k);
        card.position.lerp(new Vector3(p.x + h.at.x - h.start.x, 1 + k * 0.05, p.z + h.at.z - h.start.z), 0.4);
      });
    if (!h.card) return;
    const c = h.card;
    if (h.what === "open") {
      this.liftHand(h);
      const [x, z] = [h.home!.x + h.at.x - h.start.x, h.home!.z + h.at.z - h.start.z];
      if (!h.all) return void c.position.set(x, 1, z);
      return h.all.forEach(({ card, dx }, k) => card.position.lerp(new Vector3(x + dx, 1.6 + k * 0.05, z), card === c ? 1 : 0.4));
    }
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
    this.tuner.frame(now);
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
    this.eye.look(this.camera);
    this.drawHint(now);
    placeLabels(this.opt.labels, this.layout, (v) => this.onScreen(v), (seat) => readSpot(this.layout, this.state, seat), this.sight === "hands");
    this.renderer.render(this.scene, this.camera);
    if (this.motions.length > 0 || this.held || this.glow.visible) this.wake();
    else this.tuner.rest();
  };

  /** A spot on the table as shares of the canvas. */
  private onScreen(v: Vec) {
    const s = new Vector3(v.x, 0, v.z).project(this.camera);
    return { x: (s.x + 1) / 2, y: (1 - s.y) / 2 };
  }

  private drawHint(now: number) {
    const g = this.stage ? this.stage.guide() : guide(this.state, this.layout, (place, k) => this.spot(place, k));
    const lit = (this.pointed && guide(this.state, this.layout, (place, k) => this.spot(place, k), this.pointed)) ?? (this.hint ? g : null);
    this.glow.visible = lit !== null;
    if (lit) this.glow.position.set(lit.to.x, 0.12, lit.to.z);
    this.glow.material.opacity = this.opt.reduced ? 0.8 : 0.55 + 0.35 * Math.sin(now / 220);
    // Where things are on screen, for tests that deal with a real pointer.
    const at = (v: Vec) => {
      const { x, y } = this.onScreen(v);
      return `${x.toFixed(4)},${y.toFixed(4)}`;
    };
    Object.assign(this.opt.canvas.dataset, { deck: at(this.layout.deck), front: at(this.layout.front), grab: g ? at(g.from) : "", aim: g ? at(g.to) : "", moving: String(this.motions.length), lifted: String(this.held?.all?.length ?? 0), open: this.openCards().map((c) => at(c.position)).join(" "), bets: this.state.front.flatMap((_, i) => (reachable(this.state, i) > 0 ? [`${i}:${at(betPlace(this.layout, this.state, i))}`] : [])).join(" "), pots: this.layout.pots.map(at).join(" "), seats: this.layout.seats.map((v, i) => at(this.state.shown[i] ? readSpot(this.layout, this.state, i) : v)).join(" ") });
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.listening.abort();
    this.closeStage();
    dispose(this.scene);
    this.scene.environment?.dispose();
    this.faces.dispose();
    closeRenderer(this.renderer);
  }
}
