import { Fog, Group, Raycaster, Scene, Vector3, type Mesh, type MeshBasicMaterial, type RingGeometry, type WebGLRenderer } from "three";
import { betPlace, handSpot, inMiddle, readSpot } from "@/dealing/handSpots";
import { boardCards, isBoard, type BoardPlace } from "@/dealing/boards";
import { toRead } from "@/dealing/announce";
import { heldUp, owing, reachable, type DealAction, type DealState, type DealStep, type Place } from "@/dealing/deal";
import { isDraw } from "@/dealing/draw";
import { guide } from "@/dealing/guide";
import { standing } from "@/dealing/cut";
import { boardSpot, burnSpot, CARD, laidSpot, looseSpot, stubSpot, studLayout, tableLayout, type TableLayout } from "@/dealing/layout";
import { lowPile, secondPile } from "@/dealing/showdown";
import { PREP } from "@/dealing/shuffle";
import { isStud } from "@/dealing/stud";
import { distance, type Vec } from "@/dealing/pitch";
import { buildViews, newCamera, type View, type Views } from "./camera";
import { Card3D, cardMaterial } from "./card";
import { turnPile } from "./cardMoves";
import { ChipBank } from "./chips";
import type { BetStage } from "./betStage";
import type { ChipStage } from "./chipStage";
import { dispose } from "./dispose";
import { clamp, smooth } from "./ease";
import { between, Eye, slide } from "./eye";
import { Faces } from "./faces";
import { buildButton, buildDeck, buildLights, buildTable } from "./furniture";
import { placeLabels } from "./labels";
import { closeRenderer, darkRoom, FrameTuner, newRenderer, ring } from "./renderer";
import type { Held, Motion, Options, Stage } from "./sceneTypes";
import { cardBack } from "./textures";

/** Steps where the dealer works in the middle of the table: the camera leans in. */
const CLOSE: readonly DealStep[] = ["tap", "burn", "flop", "flip", "spread", "turn", "river", "place"];

/** Where a card can lie. Draw games: thrown in and still in front of a seat, laid down in front of the dealer for the next player, and the discards apart from the muck. */
export type Spot = Place | "muck" | `loose:${number}` | "laid" | "apart";

/** The table and what lies on it: the camera, the frames, and where everything is. The hands are in scene.ts. */
export abstract class TableScene {
  protected readonly renderer: WebGLRenderer;
  protected readonly scene = new Scene();
  protected readonly camera = newCamera();
  protected readonly ray = new Raycaster();
  protected readonly back = cardMaterial(cardBack(() => this.wake()));
  protected readonly faces: Faces;
  protected readonly deck = buildDeck();
  protected readonly deckTop: Card3D;
  protected readonly glow: Mesh<RingGeometry, MeshBasicMaterial>;
  protected readonly observer: ResizeObserver;
  protected readonly ripple: Mesh<RingGeometry, MeshBasicMaterial>;
  protected readonly listening = new AbortController();
  protected furniture = new Group();
  protected readonly bank: ChipBank;
  protected layout: TableLayout;
  protected views!: Views;
  protected readonly eye = new Eye();
  /** Getting the deck ready before the hand, or clearing the table after it. */
  protected stage: Stage | null = null;
  /** Chip work in front of the dealer; `working`: the dealer looks at it and has it in their hands. */
  protected work: ChipStage | null = null;
  protected working = false;
  /** The bet to be read out, once the dealer has touched its chips. */
  protected bet: BetStage | null = null;
  protected button!: Mesh;
  protected tall = false;
  protected state: DealState;
  protected held: Held | null = null;
  /** A finger on the bare cloth: maybe a tap. */
  protected touch: (Vec & { pointer: number; t: number }) | null = null;
  /** The turn or river, opened in front of the dealer and not yet in line. */
  protected front: Card3D | null = null;
  /** Draw games: the stub while it lies spread to be counted. */
  protected stub: Card3D[] = [];
  /** The flop cards last laid down, and on which board. */
  protected pile: Card3D[] = [];
  protected pileOn: BoardPlace = "board";
  protected pileAt = 0;
  protected placed = new Map<Card3D, Spot>();
  protected motions: Motion[] = [];
  protected hint = false;
  /** The move picked with the keyboard: its place is lit. */
  protected pointed: DealAction | null = null;
  protected frame = 0;
  protected dead = false;
  protected readonly tuner: FrameTuner;

  constructor(protected readonly opt: Options) {
    this.state = opt.state;
    this.faces = new Faces((code, face) => {
      [...this.placed.keys(), this.held?.card].find((c) => c?.code === code)?.setFace(face);
      this.wake();
    }, isStud(opt.state.spec));
    this.layout = this.layFor(false);
    this.renderer = newRenderer(opt.canvas, () => this.wake());
    this.tuner = new FrameTuner(this.renderer);
    darkRoom(this.scene, this.renderer);

    this.deckTop = new Card3D("", this.back, this.back);
    this.glow = ring(5.6, 6.3, "#ffd873");
    this.ripple = ring(0.86, 1, "#fff3d0");
    this.bank = new ChipBank((ms, step, end) => this.move(ms, step, end), this.layout, this.state);
    this.scene.add(this.deck, this.deckTop, this.glow, this.ripple, this.furniture, this.bank);
    this.faces.load([...boardCards(this.state), ...boardCards(this.state, "board2")].filter(Boolean));

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(opt.canvas.parentElement ?? opt.canvas);
    this.resize();
  }

  protected layFor = (tall: boolean) => isStud(this.state.spec) ? studLayout(this.state.players, tall) : tableLayout(this.state.players, tall, this.state.button, isDraw(this.state.spec) ? 0 : this.state.spec.boards);

  protected resize() {
    const box = (this.opt.canvas.parentElement ?? this.opt.canvas).getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return;
    const aspect = box.width / box.height;
    const tall = aspect < 0.95;
    this.renderer.setSize(box.width, box.height, false);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    // Upright the whole table is only in sight from further off: the haze begins behind it.
    if (this.scene.fog instanceof Fog) [this.scene.fog.near, this.scene.fog.far] = tall ? [430, 760] : [230, 480];
    if (tall !== this.tall || this.furniture.children.length === 0) {
      this.finishMotions();
      // Chips and open cards are put back where they belong; the hand is empty.
      if (this.held && ["chips", "pot", "low", "second", "open", "flashed"].includes(this.held.what)) this.held = null;
      this.tall = tall;
      this.layout = this.layFor(tall);
      this.scene.remove(this.furniture);
      dispose(this.furniture);
      this.furniture = new Group().add(buildTable(this.layout, () => this.wake()), buildLights(this.layout), (this.button = buildButton(this.layout, this.state.button)));
      this.button.visible = !this.layout.stud;
      this.work?.place(this.layout);
      this.bet?.place(this.layout);
      this.bank.place(this.layout, this.work?.paid);
      this.stage?.place(this.layout);
      this.scene.add(this.furniture);
      this.relay();
      this.clearButton(0);
    }
    this.eye.set(this.view());
    this.wake();
  }

  /** The table changed shape (the phone was turned): cards on it go to their new places. */
  protected relay() {
    const count = new Map<Spot, number>();
    for (const [card, place] of this.placed) {
      const k = count.get(place) ?? 0;
      count.set(place, k + 1);
      // The first flop of a double board is spread already.
      const p = place === "board" && this.pileOn === "board2" && k < 3 ? this.layout.board[2 - k] : this.spot(place, k);
      card.position.set(p.x, card.position.y, p.z);
    }
    this.front?.position.set(this.layout.front.x, this.front.position.y, this.layout.front.z);
    this.stub.forEach((card, k) => {
      const p = stubSpot(this.layout, k, this.stub.length);
      card.position.set(p.x, card.position.y, p.z);
    });
    if (this.pile.length === 3) this.turnPile(this.pileAt);
    this.deck.position.set(this.deckHome.x, 0, this.deckHome.z);
    this.stackDeck();
  }

  /** The deck makes room for chip work and for the piles that came of it. */
  private get deckHome(): Vec {
    return this.work || standing(this.state, this.layout).length > 0 ? this.layout.aside : this.layout.deck;
  }

  protected moveDeck() {
    const [from, to] = [this.deck.position.clone(), this.deckHome];
    if (distance(from, to) < 0.1) return;
    this.move(320, (u) => {
      this.deck.position.set(from.x + (to.x - from.x) * smooth(u), 0, from.z + (to.z - from.z) * smooth(u));
      this.stackDeck();
    });
  }

  protected stackDeck() {
    const height = Math.max(this.state.stub.length + this.state.swept.length - (this.held?.what === "card" ? 1 : 0), 1) * CARD.t;
    this.deck.scale.y = height;
    this.deckTop.position.set(this.deck.position.x, height + CARD.t / 2, this.deck.position.z);
  }

  protected spot(place: Spot, k: number): Vec {
    if (place === "muck" || place === "apart") return { x: this.layout[place].x + ((k * 5) % 7) * 0.35 - 1, z: this.layout[place].z + ((k * 3) % 5) * 0.4 - 0.8 };
    if (place === "laid") return laidSpot(this.layout, k);
    if (typeof place === "string" && place.startsWith("loose:")) return looseSpot(this.layout, Number(place.slice(6)), k);
    if (place === "burn") return burnSpot(this.layout, k);
    if (isBoard(place)) return boardSpot(this.layout, k, place);
    return handSpot(this.layout, place as number, k, this.look(place as number));
  }

  protected look = (seat: number) => ({ cards: this.state.spec.holeCards, shown: inMiddle(this.state, seat) ? readSpot(this.layout, this.state, seat) : null, open: this.state.shown[seat] || this.state.laidOpen, folded: this.state.table.seats[seat].folded });

  protected cardsAt = (place: Spot) => [...this.placed].flatMap(([card, p]) => (p === place ? [card] : []));

  /** The button lies where its seat's cards were, off the shown hands. */
  protected clearButton(ms = 280) {
    const { shown, button } = this.state;
    if (this.stage || this.layout.stud || !shown.some(Boolean) || (!shown[button] && this.cardsAt(button).length > 0)) return;
    this.move(ms, slide(this.button, this.layout.seats[button]));
  }

  /** Draw games: the deck ran short and is shuffled again in the middle of the hand. */
  protected get reshuffle() {
    return this.state.prep < PREP.length && this.state.draw !== null && this.state.draw.round > 0;
  }

  /** What the dealer looks at now. */
  protected get sight(): keyof Views {
    if (this.working) return "chips";
    const { prep, step, shown } = this.state;
    if (this.reshuffle) return "board";
    if (prep < PREP.length) return "prep";
    // Without a board there is nothing there: the players stay in sight. So do they while something of theirs is still to be done.
    if (CLOSE.includes(step) && !this.layout.bare && heldUp(this.state).length === 0) return "board";
    if (step === "potSize") return "pad";
    if (toRead(this.state)) return "bet";
    return (step === "read" || step === "kill" || step === "push" || step === "halve" || step === "split") && shown.some(Boolean) ? "hands" : "table";
  }

  protected view(): View {
    const { shown, pots, spec } = this.state;
    const read = toRead(this.state);
    const hands = shown.flatMap((on, seat) => (on && !this.state.killed.includes(seat) ? [0, spec.holeCards - 1].map((k) => this.spot(seat, k)) : []));
    // Bets the winner still gets have to be in sight too.
    const bets = this.state.sole === null ? [] : owing(this.state).map((i) => betPlace(this.layout, this.state, i));
    this.views = buildViews(this.layout, this.camera.aspect, this.opt.canvas.clientHeight, this.tall, [...hands, ...(this.state.beaten.length > 0 ? [this.layout.muck] : []), ...bets, ...this.layout.pots.filter((_, k) => pots[k] > 0), ...(lowPile(this.state) > 0 ? [this.layout.low] : []), ...(secondPile(this.state) > 0 ? [this.layout.second] : []), ...standing(this.state, this.layout).flatMap(({ x, stacks }) => stacks.map(({ z }) => ({ x, z })))], this.work?.spots() ?? [], read ? (this.bet?.spots() ?? [betPlace(this.layout, this.state, read.seat)]) : []);
    return this.sight === "board" ? between(this.views.table, this.views.board, 0.3) : this.views[this.sight];
  }

  /** Cards the dealer may move aside to read the hands: the shown ones, and the board once it is out. */
  protected openCards = () => [...this.placed].flatMap(([card, p]) => ((typeof p === "number" && this.state.shown[p]) || (isBoard(p) && this.sight === "hands") ? [card] : []));

  protected turnPile(at: number) {
    this.pileAt = at;
    turnPile(this.pile, at, this.layout[this.pileOn][0]);
  }

  protected closeStage() {
    if (!this.stage) return;
    this.scene.remove(this.stage);
    this.stage.dispose();
    this.stage = null;
    this.deck.visible = this.deckTop.visible = true;
    this.stackDeck();
  }

  /** What is in the hand follows the finger. */
  protected abstract carry(h: Held): void;

  protected finishMotions() {
    while (this.motions.length > 0) {
      const all = this.motions;
      this.motions = [];
      for (const m of all) {
        m.step(1);
        m.end?.();
      }
    }
  }

  protected after(ms: number, end: () => void) {
    this.move(ms, () => {}, end);
  }

  /** `real`: takes its time even when motion is reduced. */
  protected move(ms: number, step: (u: number) => void, end?: () => void, real = false) {
    this.motions = [...this.motions, { start: performance.now(), ms: this.opt.reduced && !real ? 0 : ms, step, end }];
    this.wake();
  }

  protected wake() {
    // Until it is drawn, what `tell` said is out of date.
    if (this.work) this.opt.canvas.dataset.busy = "true";
    if (!this.frame && !this.dead) this.frame = requestAnimationFrame(this.draw);
  }

  protected draw = (now: number) => {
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
    placeLabels(this.opt.labels, this.layout, (v) => this.onScreen(v), (seat) => readSpot(this.layout, this.state, seat), this.sight === "hands" || this.sight === "chips" ? this.sight : null, (seat) => {
      const own = standing(this.state, this.layout).find((p) => p.seat === seat);
      return own ? { x: own.x, z: own.stacks[own.stacks.length - 1].z + 4 } : null;
    }, this.opt.labels.parentElement!.querySelectorAll("[data-over]"));
    const reading = this.bet?.step(now) ?? false;
    this.bet?.tell(this.opt.canvas.dataset);
    const busy = this.work?.step(now) ?? false;
    this.work?.label(this.opt.labels);
    this.renderer.render(this.scene, this.camera);
    this.work?.tell(this.opt.canvas.dataset, busy || this.motions.length > 0);
    if (busy || reading || this.motions.length > 0 || this.held || this.glow.visible) this.wake();
    else this.tuner.rest(() => this.renderer.render(this.scene, this.camera));
  };

  /** Any point over the table on the canvas (px). */
  protected pixel(v: Vector3) {
    const s = v.clone().project(this.camera);
    return { x: ((s.x + 1) / 2) * this.opt.canvas.clientWidth, y: ((1 - s.y) / 2) * this.opt.canvas.clientHeight };
  }

  /** A spot on the table as shares of the canvas. */
  protected onScreen(v: Vec) {
    const s = new Vector3(v.x, 0, v.z).project(this.camera);
    return { x: (s.x + 1) / 2, y: (1 - s.y) / 2 };
  }

  protected drawHint(now: number) {
    const g = this.stage ? this.stage.guide() : guide(this.state, this.layout, (place, k) => this.spot(place, k));
    const lit = (this.pointed && guide(this.state, this.layout, (place, k) => this.spot(place, k), this.pointed)) ?? (this.hint && !this.work ? g : null);
    this.glow.visible = lit !== null;
    if (lit) this.glow.position.set(lit.to.x, 0.12, lit.to.z);
    this.glow.material.opacity = this.opt.reduced ? 0.8 : 0.55 + 0.35 * Math.sin(now / 220);
    // Where things are on screen, for tests that deal with a real pointer.
    const at = (v: Vec) => {
      const { x, y } = this.onScreen(v);
      return `${x.toFixed(4)},${y.toFixed(4)}`;
    };
    Object.assign(this.opt.canvas.dataset, { deck: at(this.deck.position), front: at(this.layout.front), grab: g ? at(g.from) : "", aim: g ? at(g.to) : "", moving: String(this.motions.length), stub: String(this.stub.length), lifted: String(this.held?.all?.length ?? 0), open: this.openCards().map((c) => at(c.position)).join(" "), bets: this.state.front.flatMap((_, i) => (reachable(this.state, i) > 0 ? [`${i}:${at(betPlace(this.layout, this.state, i))}`] : [])).join(" "), pots: this.layout.pots.map(at).join(" "), seats: this.layout.seats.map((v, i) => at(inMiddle(this.state, i) ? readSpot(this.layout, this.state, i) : v)).join(" ") });
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.listening.abort();
    this.closeStage();
    this.work?.dispose();
    this.bet?.dispose();
    dispose(this.scene);
    this.scene.environment?.dispose();
    this.faces.dispose();
    closeRenderer(this.renderer);
  }
}
