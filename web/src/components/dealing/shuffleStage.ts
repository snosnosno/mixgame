import { BoxGeometry, Group, Mesh, MeshStandardMaterial, type Texture } from "three";
import { CARD, type TableLayout } from "@/dealing/layout";
import { distance, type Vec } from "@/dealing/pitch";
import { ACROSS, cutPose, FULL, pilePose, PREP, prepSpots, riffled, rifflePose, rub, stripped, stripSpot, washed, type Pose, type PrepMove, type PrepSpots } from "@/dealing/shuffle";
import { arcPath, along, draw, evenGap, follow, judge, layingGap, movePath, onCloth, ribbonPose, SHORTEST, startPath, type Path, type Spread } from "@/dealing/ribbon";
import { playCardSound } from "./cardSound";
import { DeckCards } from "./deckCards";
import { clamp, smooth } from "./ease";
import type { Stage } from "./sceneTypes";

interface Options {
  layout: TableLayout;
  /** Every card of the game's deck, or what is shuffled again. */
  deck: readonly string[];
  back: Texture;
  /** The first step still to do. */
  at: number;
  /** In the middle of a hand: what lies on the table stays there. */
  again: boolean;
  /** `real`: the time is the hand's own, not a motion that may be left out. */
  move: (ms: number, step: (u: number) => void, end?: () => void, real?: boolean) => void;
  /** Tells the hand what was done; true when it was the right move. */
  perform: (move: PrepMove, spread?: Spread) => boolean;
  /** The deck is ready and lies where it is dealt from. */
  ready: () => void;
}
interface Touch {
  start: Vec;
  at: Vec;
  /** What the hand turned out to be doing; "dead" does nothing until it is lifted. */
  use: "fan" | "turnover" | "wash" | "gather" | "half" | "hold" | "strip" | "cut" | "dead" | null;
}

/** Held down this long, every card has fallen (user decision 2026-12-28). */
const RIFFLE_MS = 600;
/** The hand has shown what it is up to after this far (cm). */
const CLEAR = 2.5;
const SPLIT = CARD.h + 2;
const mix = (a: number, b: number, u: number) => a + (b - a) * u;
const mixPose = (a: Pose, b: Pose, u: number): Pose => ({ x: mix(a.x, b.x, u), y: mix(a.y, b.y, u), z: mix(a.z, b.z, u), yaw: mix(a.yaw, b.yaw, u), pitch: mix(a.pitch, b.pitch, u), roll: mix(a.roll, b.roll, u) });

/** The deck before the deal: loose cards that are spread, washed, riffled, stripped and cut by hand. */
export class ShuffleStage extends Group implements Stage {
  private readonly cards: DeckCards;
  private readonly ids: readonly number[];
  /** Falling cards overlap a little: after this many every card is down. */
  private readonly allDown: number;
  private readonly cutCard = new Mesh(new BoxGeometry(CARD.h, 0.05, CARD.w), new MeshStandardMaterial({ color: "#d9a514", roughness: 0.5 }));
  private spots: PrepSpots;
  private l: TableLayout;
  private at: number;
  private poses: Pose[] = [];
  /** Bottom card first. */
  private order: readonly number[];
  /** The line the deck is spread along, how far apart the cards are on it, and where on it they turn over. */
  private path: Path;
  private gap = 0;
  private wave = 0;
  private moved: number[];
  private rubbed = 0;
  private scatter: Pose[] = [];
  private gathered: number[] = [];
  private topSide: 1 | -1 = 1;
  private split = false;
  private fallen = 0;
  private packets: (readonly number[])[] = [];
  private lifted: readonly number[] = [];
  /** The side the packets of a strip go to: the first one says. */
  private stripTo: 1 | -1 = 1;
  private busy = 0;
  private gone = false;
  private touches = new Map<number, Touch>();

  constructor(private readonly opt: Options) {
    super();
    this.ids = opt.deck.map((_, i) => i);
    this.order = this.ids;
    this.moved = this.ids.map(() => 0);
    this.allDown = this.ids.length + 2;
    this.at = opt.at;
    this.l = opt.layout;
    this.spots = prepSpots(opt.layout, opt.again);
    this.path = startPath(this.start);
    this.cards = new DeckCards(opt.back, opt.deck);
    this.cutCard.receiveShadow = true;
    this.add(this.cards, this.cutCard);
    if (this.now === "fan") void this.cards.loadFaces(() => opt.move(0, () => {}));
    this.enter();
  }

  private get now(): PrepMove {
    return PREP[Math.min(this.at, PREP.length - 1)];
  }
  private get start(): Vec {
    return { x: this.spots.arc.x - this.spots.arc.r, z: this.spots.arc.z };
  }
  /** Cards still in the pile the hand works from. */
  private get rest(): readonly number[] {
    return this.order.slice(0, this.ids.length - this.packets.flat().length);
  }

  /** The table changed shape: the step starts again on the new one; washed cards stay as mixed as they were. */
  place(layout: TableLayout) {
    const { wash: old, arc } = this.spots;
    this.spots = prepSpots(layout, this.opt.again);
    this.path = movePath(this.path, arc, this.spots.arc, layout);
    this.l = layout;
    const w = this.spots.wash;
    this.touches.clear();
    const washing = this.now === "gather" || (this.now === "wash" && this.rubbed > 0);
    if (!washing) return this.enter();
    this.poses = this.poses.map((p) => ({ ...p, x: w.x + ((p.x - old.x) / old.rx) * w.rx, z: w.z + ((p.z - old.z) / old.rz) * w.rz }));
    if (this.now === "gather") this.startGather();
    this.show();
  }

  // ── Steps ───────────────────────────────────────────────────────────────

  private enter() {
    const { cut } = this.spots;
    this.cutCard.position.set(cut.x, 0.025, cut.z);
    this.cutCard.visible = ["riffle", "strip", "cut"].includes(this.now);
    this.split = false;
    this.fallen = 0;
    this.packets = [];
    this.lifted = [];
    if (this.now === "gather") return this.startGather();
    if (this.now === "fan" || this.now === "turnover" || this.now === "wash") {
      if (this.now === "fan") this.path = startPath(this.start);
      this.gap = evenGap(this.path, this.ids.length);
      this.wave = this.now === "wash" ? this.path.length + 5 : -5;
      this.moved = this.ids.map(() => 0);
      return this.ribbon();
    }
    this.pile(this.order, this.spots.base);
  }

  private startGather() {
    this.scatter = this.poses;
    this.gathered = this.ids.map(() => 0);
  }

  /** The step is finished. */
  private done(spread?: Spread) {
    const ok = this.opt.perform(this.now, spread);
    if (!ok) return;
    this.at += 1;
    if (this.at < PREP.length) this.enter();
    else this.opt.ready();
  }

  /** The hand did something else than the step asks for. */
  private wrong(t: Touch, move: PrepMove) {
    t.use = "dead";
    this.opt.perform(move);
  }

  /** The table cannot take a motion back: once the stage is gone, what was still running does nothing. */
  private move(ms: number, step: (u: number) => void, end: () => void, real = false) {
    this.opt.move(
      ms,
      (u) => !this.gone && step(u),
      () => !this.gone && end(),
      real,
    );
  }

  private play(ms: number, step: (u: number) => void, end?: () => void) {
    this.busy += 1;
    this.move(ms, step, () => {
      this.busy -= 1;
      end?.();
    });
  }

  /** Cards slide from where they are to `to`. */
  private glide(to: readonly (readonly [number, Pose])[], ms: number, end?: () => void) {
    const from = this.poses;
    this.play(
      ms,
      (u) => {
        for (const [id, p] of to) this.poses[id] = mixPose(from[id], p, smooth(u));
        this.show();
      },
      end,
    );
    this.poses = [...from];
  }

  private show() {
    this.poses.forEach((p, id) => this.cards.setPose(id, p));
  }
  private set(ids: readonly number[], pose: (k: number) => Pose) {
    const next = [...this.poses];
    ids.forEach((id, k) => (next[id] = pose(k)));
    this.poses = next;
    this.show();
  }
  private pile = (ids: readonly number[], at: Vec, lift = 0) => this.set(ids, (k) => pilePose(at, k, lift));

  private ribbon() {
    this.set(this.ids, (i) => ribbonPose(this.path, i, this.gap, this.wave));
  }

  // ── Hands ───────────────────────────────────────────────────────────────

  press(id: number, p: Vec): boolean {
    if (this.busy > 0 || (this.touches.size > 0 && this.now !== "wash")) return false;
    const t: Touch = { start: p, at: p, use: null };
    if (this.now === "fan" || this.now === "turnover") {
      if (distance(p, this.now === "fan" ? this.start : along(this.path, this.wave + 5)) > 9) return false;
      t.use = this.now;
    } else if (this.now === "wash" || this.now === "gather") t.use = this.now;
    else if (distance(p, this.spots.base) > (this.split ? 12 : 8)) return false;
    this.touches.set(id, t);
    playCardSound("pick");
    if (this.split) this.hold(t);
    return true;
  }

  drag(id: number, p: Vec) {
    const t = this.touches.get(id);
    if (!t) return;
    const last = t.at;
    t.at = p;
    if (t.use === "fan") return this.spread(t);
    if (t.use === "turnover") return this.turn(t);
    if (t.use === "wash" && this.now === "wash") return this.rubTo(last, p);
    if (t.use === "gather" && this.now === "gather") return this.pull(last, p);
    if (t.use === null && distance(t.start, p) > CLEAR) this.read(t);
    if (t.use === "half") this.halves(t);
    if (t.use === "strip" || t.use === "cut") this.pile(this.lifted, this.under(t), this.height() + 0.8);
  }

  release(id: number, cancelled = false) {
    const t = this.touches.get(id);
    this.touches.delete(id);
    if (!t) return;
    if (t.use === "fan") this.spreadOut(cancelled);
    if (t.use === "half") this.parted(t);
    if (t.use === "strip" || t.use === "cut") this.dropPacket(t);
    // As long as a hand is on the cards they are washed (user decision 2026-12-30).
    if (t.use === "wash" && this.now === "wash" && !cancelled && this.touches.size === 0 && washed(this.moved)) this.done();
  }

  /** What the hand is doing with the squared deck: sideways a riffle, or packet by packet a strip; away a cut. Towards the dealer is neither. */
  private read(t: Touch) {
    const [dx, dz] = [t.at.x - t.start.x, t.at.z - t.start.z];
    const second = this.now === "cut" && this.packets.length > 0;
    const doing: PrepMove = second ? "cut" : Math.abs(dx) > Math.abs(dz) ? (this.now === "strip" ? "strip" : "riffle") : dz < 0 ? "cut" : this.now === "strip" ? "riffle" : "strip";
    if (doing !== this.now) return this.wrong(t, doing);
    if (doing === "riffle") {
      t.use = "half";
      this.topSide = dx > 0 ? 1 : -1;
      return;
    }
    t.use = doing === "strip" ? "strip" : "cut";
    if (doing === "strip" && this.packets.length === 0) this.stripTo = dx > 0 ? 1 : -1;
    this.lift();
  }

  // Ribbon

  /** The cards go down along the way of the finger, whatever shape it draws. */
  private spread({ at, start }: Touch) {
    const before = this.path.length;
    this.path = draw(this.path, onCloth(this.l, { x: this.start.x + at.x - start.x, z: this.start.z + at.z - start.z }));
    this.gap = layingGap(this.path, this.ids.length);
    if (Math.floor(before / 4) !== Math.floor(this.path.length / 4)) playCardSound("rub");
    this.ribbon();
  }

  /** Let go: the cards share the line out evenly, or slide back when there is hardly any or the system took the finger away. */
  private spreadOut(cancelled: boolean) {
    if (cancelled || this.path.length < SHORTEST) {
      this.path = startPath(this.start);
      this.gap = 0;
      return this.glide(this.ids.map((i) => [i, ribbonPose(this.path, i, 0, this.wave)] as const), 200);
    }
    const [from, to] = [this.gap, evenGap(this.path, this.ids.length)];
    this.play(
      220,
      (u) => {
        this.gap = mix(from, to, smooth(u));
        this.ribbon();
      },
      () => this.done(judge(this.path, this.ids.length)),
    );
  }

  /** The cards turn over one after another where the hand goes along them. */
  private turn(t: Touch) {
    const x = follow(this.path, t.at, this.wave + 5) - 5;
    if (Math.floor(x / 4) !== Math.floor(this.wave / 4)) playCardSound("rub");
    this.wave = x;
    this.ribbon();
    if (x < this.path.length - 7) return;
    t.use = "dead";
    this.turnRest(140);
  }

  private turnRest(ms: number) {
    const [from, to] = [this.wave, this.path.length + 5];
    this.play(
      ms,
      (u) => {
        this.wave = mix(from, to, u);
        this.ribbon();
      },
      () => this.done(),
    );
  }

  // Wash

  private rubTo(a: Vec, b: Vec) {
    const r = rub(this.poses, this.spots.wash, a, b, Math.random);
    this.poses = r.poses;
    this.moved = this.moved.map((d, i) => d + r.pushed[i]);
    const before = this.rubbed;
    this.rubbed += distance(a, b);
    if (Math.floor(before / 14) !== Math.floor(this.rubbed / 14)) playCardSound("rub");
    this.show();
  }

  /** Cards near the hands come in first, the rest follow. */
  private pull(a: Vec, b: Vec) {
    const d = distance(a, b) / 25;
    const { base } = this.spots;
    this.gathered = this.gathered.map((g, i) => Math.min(g + d * (0.6 + Math.max(1 - distance(this.poses[i], b) / 12, 0)), 1));
    this.set(this.ids, (i) => {
      const s = this.scatter[i];
      // The back looks the same upside down: turn to the nearer way round.
      return mixPose(s, { ...pilePose(base, i), yaw: ACROSS + Math.round((s.yaw - ACROSS) / Math.PI) * Math.PI }, smooth(this.gathered[i]));
    });
    if (this.gathered.some((g) => g < 1)) return;
    playCardSound("square");
    this.done();
  }

  // Riffle

  private halves(t: Touch, u = clamp(Math.abs(t.at.x - t.start.x) / SPLIT)) {
    const { base } = this.spots;
    this.set(this.order, (rank) => {
      const [a, b] = [pilePose(base, rank), rifflePose(base, rank, this.topSide, 0, 0, this.ids.length)];
      // The top half stays up until it is clear of the rest.
      return { ...mixPose(a, b, u), y: mix(a.y, b.y, clamp((u - 0.88) / 0.12)) };
    });
  }

  private parted(t: Touch) {
    const u = clamp(Math.abs(t.at.x - t.start.x) / SPLIT);
    if (u < 0.5) return this.glide(this.order.map((id, k) => [id, pilePose(this.spots.base, k)] as const), 140);
    this.raise(t, u);
  }

  private raise(t: Touch, from: number, then?: () => void) {
    this.play(
      120,
      (u) => this.halves(t, mix(from, 1, u)),
      () => {
        playCardSound("land");
        this.play(
          180,
          (u) => this.fall(0, smooth(u)),
          () => {
            this.split = true;
            then?.();
          },
        );
      },
    );
  }

  private fall(fallen: number, raised = 1) {
    this.fallen = fallen;
    this.set(this.order, (rank) => rifflePose(this.spots.base, rank, this.topSide, raised, fallen, this.ids.length));
  }

  /** Cards run off both thumbs for as long as the finger is down. */
  private hold(t: Touch | null, then?: () => void) {
    if (t) t.use = "hold";
    const from = this.fallen;
    const held = () => !t || [...this.touches.values()].includes(t);
    this.move(
      (1 - from / this.allDown) * RIFFLE_MS,
      (u) => {
        if (!held() || !this.split) return;
        if (Math.floor(this.fallen / 2) !== Math.floor(mix(from, this.allDown, u) / 2)) playCardSound("riffle");
        this.fall(mix(from, this.allDown, u));
      },
      () => {
        if (!held() || !this.split) return;
        if (t) t.use = "dead";
        this.split = false;
        this.order = riffled(this.order);
        playCardSound("square");
        this.glide(this.order.map((id, k) => [id, pilePose(this.spots.base, k)] as const), 260, () => {
          this.done();
          then?.();
        });
      },
      t !== null,
    );
  }

  // Strip and cut

  private height = () => this.rest.length * CARD.t;
  private under = (t: Touch): Vec => ({ x: this.spots.base.x + t.at.x - t.start.x, z: this.spots.base.z + t.at.z - t.start.z });

  /** Takes a packet off the top: about a fifth for a strip, about half for the cut. */
  private lift() {
    const of = (n: number) => Math.max(Math.round((n * this.ids.length) / FULL), 1);
    const left = this.rest.length;
    const strip = this.now === "strip";
    const n = strip ? of(9 + Math.floor(Math.random() * 5)) : of(23 + Math.floor(Math.random() * 7));
    const all = strip ? left <= of(13) : left < this.ids.length;
    this.lifted = this.rest.slice(all ? 0 : left - n);
  }

  private dropPacket(t: Touch) {
    const away = this.now === "strip" ? (t.at.x - t.start.x) * this.stripTo : t.start.z - t.at.z;
    if (away >= 5) return this.lay();
    const first = this.rest.length - this.lifted.length;
    this.glide(this.lifted.map((id, k) => [id, pilePose(this.spots.base, first + k)] as const), 140);
    this.lifted = [];
  }

  private lay(then?: () => void) {
    const strip = this.now === "strip";
    const under = this.packets.flat().length;
    const packet = this.lifted;
    this.lifted = [];
    this.packets = [...this.packets, packet];
    this.glide(
      packet.map((id, k) => [id, strip ? pilePose(stripSpot(this.spots, this.stripTo), under + k) : cutPose(this.spots, under + k)] as const),
      130,
      () => {
        playCardSound("land");
        if (this.rest.length > 0) return then?.();
        this.order = stripped(this.packets);
        // Stripped: back to the middle. Cut: turned to be dealt, where it is dealt from.
        const pose = (k: number) => (strip ? pilePose(this.spots.base, k) : pilePose(this.l.deck, k, 0, 0));
        this.glide(this.order.map((id, k) => [id, pose(k)] as const), 280, () => {
          playCardSound("square");
          this.done();
        });
      },
    );
  }

  // ── For the dealer ──────────────────────────────────────────────────────

  /** The app does the whole step. */
  auto(): boolean {
    if (this.busy > 0 || this.touches.size > 0) return false;
    this.work();
    return true;
  }

  private work() {
    const { wash } = this.spots;
    if (this.now === "fan" || this.now === "turnover") {
      playCardSound("spread");
      if (this.now === "turnover") return this.turnRest(900);
      this.gap = 0;
      return this.play(
        900,
        (u) => {
          this.path = arcPath(this.spots, Math.max(smooth(u), 0.01));
          this.gap = layingGap(this.path, this.ids.length);
          this.ribbon();
        },
        () => this.done(),
      );
    }
    if (this.now === "wash") {
      let k = 0;
      const hand = (n: number): Vec => ({ x: wash.x + Math.sin(n / 9) * wash.rx * 0.9, z: wash.z + Math.sin(n / 2.3) * wash.rz * 0.75 });
      const until = (n: number) => {
        for (; k < n && (k < 110 || !washed(this.moved)); k++) this.rubTo(hand(k), hand(k + 1));
      };
      // The last step makes sure of it, however few frames there were.
      return this.play(
        1500,
        (u) => until(u < 1 ? u * 110 : 1000),
        () => this.done(),
      );
    }
    if (this.now === "gather") {
      let last = 0;
      const { base } = this.spots;
      return this.play(600, (u) => {
        if (this.now === "gather") this.pull({ x: base.x, z: base.z - (u - last) * 45 }, base);
        last = u;
      });
    }
    if (this.now === "riffle") {
      if (this.split) return this.hold(null);
      this.topSide = 1;
      return this.raise({ start: this.spots.base, at: this.spots.base, use: null }, 0, () => this.hold(null));
    }
    const step = this.at;
    this.lift();
    this.lay(() => this.at === step && this.auto());
  }

  /** Where the next stroke starts and ends. */
  guide(): { from: Vec; to: Vec } {
    const { arc, wash, base, cut } = this.spots;
    const off = (x: number, z: number) => ({ from: base, to: { x: base.x + x, z: base.z + z } });
    switch (this.now) {
      case "fan":
        return { from: this.start, to: { x: arc.x + arc.r, z: arc.z } };
      case "turnover":
        return { from: along(this.path, this.wave + 5), to: along(this.path, this.path.length) };
      case "wash":
        return { from: { x: wash.x - wash.rx * 0.8, z: wash.z }, to: { x: wash.x + wash.rx * 0.8, z: wash.z } };
      case "gather":
        return { from: { x: wash.x - wash.rx * 0.8, z: wash.z }, to: base };
      case "riffle":
        return this.split ? off(0, 0) : off(SPLIT + 1, 0);
      case "strip":
        return { from: base, to: stripSpot(this.spots, this.stripTo) };
      case "cut":
        return { from: base, to: cut };
    }
  }

  dispose() {
    this.gone = true;
    this.cards.dispose();
    this.cutCard.geometry.dispose();
    this.cutCard.material.dispose();
  }
}
