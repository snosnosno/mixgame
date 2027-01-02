import { Color, Group, HemisphereLight, Scene, Vector3 } from "three";
import { CARD, type TableLayout } from "@/dealing/layout";
import { arrange, type Arrangement, type CardSpot } from "@/dealing/quiz/arrange";
import type { Area } from "@/dealing/quiz/lots";
import { DOWN, type QuizCards } from "@/dealing/quiz/spread";
import { fit, newCamera } from "../dealing/camera";
import { Card3D, cardMaterial } from "../dealing/card";
import { dispose } from "../dealing/dispose";
import { Faces } from "../dealing/faces";
import { buildButton, buildLights, buildTable } from "../dealing/furniture";
import { closeRenderer, FrameTuner, newRenderer, ROOM_COLOR } from "../dealing/renderer";
import { cardBack, cardSkin, chipSkin, clothTheme } from "../dealing/textures";
import { ChipFlock, type Held } from "./chipFlock";

/** A box on the canvas (px). */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
export interface Boxes {
  hands: Box[];
  boards: Box[];
  /** Round the table, where the name of each seat has room: off the table side of its cards, or over them at the ends, inwards from the edge of the screen. */
  names?: ("above" | "below" | "left" | "right")[];
  /** The piles in the middle, where there are any, and a point of open cloth between them. */
  stub?: Box;
  burns?: Box;
  muck?: Box;
  middle?: Box;
  /** The places of the chips ("bet:3", "pot", "s0"), also where none lie. */
  areas: Record<string, Box>;
}

/** Steeper than when dealing: the cards are there to be read. */
const ANGLE = 1.16;
/** Share of the canvas the cards fill, from the bottom to the top; the names of the far row go above them. */
const BAND = [-0.95, 0.9] as const;
/** Round the table: the far names go above the cards, the near ones under them. They take `name` px. Upright, steeper fills the height. */
const ROUND = { angle: { tall: 1.28, wide: 1.1, flat: 0.8 }, name: { usual: 34, flat: 42 } };
/** Without names the cards fill the view, but for a line of text under them (px). */
const PLAIN = { angle: 0.98, top: 8, bottom: 32 };
/** A phone on its side leaves less than this (px): the lower the view, the wider the table. */
const FLAT = 260;
/** The verdict changes the height of the table a little: a layout chosen for a shape is kept for shapes this close to it. */
const CLOSE = 0.08;
/** Seats that look this much away from the ends of the table are far or near ones. */
const AWAY = 0.5;
/** Cutting a pot: low enough to compare the heights of the stacks. The names beside the seats take `side` px. */
const CUT = { angle: 1.0, name: 38, side: 26 };
/** Chips to be read one by one: the words over each line take this much (px). */
const NEAR = { angle: 1.2, name: 24 };
/** The hand is seen above the fingertip (px). */
const TIP = 34;
/** Cards come from here, at the dealer. */
const FROM = new Vector3(0, 6, 44);
/** A picked hand is lifted this far (cm). */
const LIFT = 1.8;
/** Time in which a card goes two thirds of the way that is left (ms). */
const PACE = 70;
const UNLIT = 0.34;
const ROOM_LIGHT = 0.3;
/** A slow machine draws few frames: the cards then go further in each, up to this long at once (ms). */
const LONGEST = 400;

/** A card on the table: `place` says what it is part of ("3:1" the second card of seat 3), `code` which one it is. */
interface Wanted {
  place: string;
  code: string;
  spot: CardSpot;
  seat: number;
}
interface Placed extends Wanted {
  card: Card3D;
}

const wantedCards = (cards: QuizCards, at: Arrangement): Wanted[] => {
  const row = (name: string, spots: readonly CardSpot[], codes: readonly string[] | null, seat = -1) => spots.map((spot, k) => ({ place: `${name}:${k}`, code: codes?.[k] ?? DOWN, spot, seat }));
  return [
    ...at.hands.flatMap((h, seat) => row(String(seat), h, cards.hands[seat], seat)),
    ...at.boards.flatMap((b, i) => row(`board${i}`, b, cards.boards[i])),
    ...row("stub", at.stub, null),
    ...row("burn", at.burns, null),
    ...row("muck", at.muck, null),
  ];
};

/** The 3D table of a question: cards and chips to be read and picked, not dealt. It lasts from one question to the next. */
export class QuizScene {
  private readonly scene = new Scene();
  private readonly camera = newCamera();
  private readonly renderer;
  private readonly tuner;
  private readonly back = cardMaterial(cardBack(() => this.wake()));
  private readonly faces: Faces;
  private readonly observer = new ResizeObserver(() => this.lay());
  private cards: QuizCards | null = null;
  private placed: Placed[] = [];
  private chips: ChipFlock | null = null;
  private furniture = new Group();
  private table: TableLayout | null = null;
  private bare = false;
  private skin = cardSkin();
  private chipLook = chipSkin();
  private theme: ReturnType<typeof clothTheme> | null = null;
  private button: ReturnType<typeof buildButton> | null = null;
  private size = "";
  private looking: Arrangement["view"] = "rows";
  /** The shape of screen (width / height) the layout was chosen for. */
  private shape = 1;
  private lifted: readonly number[] = [];
  private lit: readonly string[] | null = null;
  private onBoxes: (b: Boxes) => void = () => {};
  private frame = 0;
  private last = 0;

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly stud: boolean,
    private readonly reduced: boolean,
  ) {
    this.faces = new Faces((code, face) => {
      this.placed.find(({ card }) => card.code === code)?.card.setFace(face);
      this.shade();
      this.wake();
    }, stud);
    this.renderer = newRenderer(canvas, () => this.wake());
    this.tuner = new FrameTuner(this.renderer);
    // Without the table's reflections (`darkRoom`): cards and cloth hardly show them, and working them out
    // stops the page for seconds on a machine without a fast GPU.
    this.scene.background = new Color(ROOM_COLOR);
    this.scene.add(new HemisphereLight("#ffffff", "#a0a0a0", ROOM_LIGHT));
  }

  /** The canvas goes into this box; `onBoxes` hears where the hands and boards lie in it. */
  enter(box: HTMLElement, onBoxes: (b: Boxes) => void) {
    this.onBoxes = onBoxes;
    this.observer.disconnect();
    box.prepend(this.canvas);
    this.observer.observe(box);
  }

  leave() {
    this.observer.disconnect();
    this.onBoxes = () => {};
    this.canvas.remove();
  }

  /** What is new comes to the table; the rest stays where it is. */
  show(cards: QuizCards) {
    this.cards = cards;
    this.faces.load([...cards.hands, ...cards.boards].flatMap((h) => (h ?? []).filter((c) => c !== DOWN)));
    this.lay();
    this.shade();
  }

  /** `lifted`: the seats picked. `lit`: the cards that count, the others go dark; null lights them all. */
  mark(lifted: readonly number[], lit: readonly string[] | null) {
    [this.lifted, this.lit] = [lifted, lit];
    this.shade();
    this.wake();
  }

  private shade() {
    for (const { card } of this.placed) this.faces.of(card.code)?.color.setScalar(!this.lit || this.lit.includes(card.code) ? 1 : UNLIT);
  }

  private clear() {
    for (const { card } of this.placed) this.drop(card);
    this.placed = [];
  }
  private drop(card: Card3D) {
    this.scene.remove(card);
    card.dispose();
  }

  /** The table of this shape, and the button at its seat. */
  private dress(at: Arrangement) {
    if (this.skin !== cardSkin()) {
      this.skin = cardSkin();
      this.back.map?.dispose();
      this.back.map = cardBack(() => this.wake());
    }
    if (this.chipLook !== chipSkin()) {
      this.chipLook = chipSkin();
      this.chips?.dispose();
      this.chips = null;
    }
    const theme = clothTheme();
    // Hands in rows lie all over the cloth, and its name would show between them.
    const bare = at.view === "rows";
    if (this.table?.rx !== at.table.rx || this.table.rz !== at.table.rz || this.theme !== theme || this.bare !== bare) {
      this.theme = theme;
      this.bare = bare;
      this.scene.remove(this.furniture);
      dispose(this.furniture);
      this.furniture = new Group().add(buildTable(at.table, () => this.wake(), [], bare), buildLights(at.table));
      this.scene.add(this.furniture);
    }
    const now = at.round?.button;
    if (this.button && (!now || this.table?.rx !== at.table.rx)) {
      this.scene.remove(this.button);
      dispose(new Group().add(this.button));
      this.button = null;
    }
    if (now && !this.button) this.scene.add((this.button = buildButton(at.table, 0)));
    if (now) this.button!.position.set(now.x, this.button!.position.y, now.z);
    this.table = at.table;
  }

  /**
   * The cards that should be there: one in its place stays, a face-down one that is no longer needed goes where
   * another is missing (a hand thrown in slides to the muck), the rest comes from the dealer.
   */
  private bring(wanted: readonly Wanted[], turned: boolean) {
    const old = new Map(this.placed.map((p) => [`${p.place}=${p.code}`, p]));
    const same = wanted.map((w) => {
      const p = old.get(`${w.place}=${w.code}`);
      if (p) old.delete(`${w.place}=${w.code}`);
      return p?.card;
    });
    const spare = [...old.values()].filter((p) => p.code === DOWN).map((p) => p.card);
    this.placed = wanted.map((w, i) => {
      const card = same[i] ?? (w.code === DOWN ? spare.shift() : undefined) ?? this.newCard(w.code);
      // Turned or resized: what was there is simply there.
      if (same[i] && turned) card.position.set(w.spot.x, w.spot.y, w.spot.z);
      card.rotation.y = w.spot.yaw;
      return { ...w, card };
    });
    for (const p of old.values()) if (p.code !== DOWN || spare.includes(p.card)) this.drop(p.card);
  }

  private newCard(code: string) {
    const card = new Card3D(code, this.faces.of(code) ?? this.back, this.back);
    card.rotation.z = code === DOWN ? Math.PI : 0;
    card.position.copy(FROM);
    this.scene.add(card);
    return card;
  }

  /** Chips in the hand, and the finger over the canvas (px of the page). */
  hold(held: Held | null, x = 0, y = 0) {
    const box = this.canvas.getBoundingClientRect();
    const ray = new Vector3(((x - box.left) / box.width) * 2 - 1, 1 - ((y - TIP - box.top) / box.height) * 2, 0.5).unproject(this.camera).sub(this.camera.position);
    const far = -this.camera.position.y / ray.y;
    this.chips?.hold(held, held ? { x: this.camera.position.x + ray.x * far, z: this.camera.position.z + ray.z * far } : undefined);
    this.wake();
  }

  /** The closest look that shows all there is to see, with room for the words round it. */
  private look(at: Arrangement, height: number, flat: boolean) {
    const { aspect } = this.camera;
    const room = (px: number): [number, number] => [(2 * px) / height - 1, 1 - (2 * px) / height];
    if (this.cards?.round?.plain) return fit(at.seats.flat(), aspect, at.table.tall ? ROUND.angle.tall : PLAIN.angle, [(2 * PLAIN.bottom) / height - 1, 1 - (2 * PLAIN.top) / height]);
    if (at.view === "round") return fit([...at.seats.flat(), ...at.stub], aspect, at.table.tall ? ROUND.angle.tall : flat ? ROUND.angle.flat : ROUND.angle.wide, room(ROUND.name[flat ? "flat" : "usual"]));
    if (at.view === "cut") {
      const out = Math.max(...at.seats.flat().map((s) => Math.abs(s.x)));
      const side = out / (1 - (2 * CUT.side) / (height * aspect)) - out;
      return fit(at.seats.flat().flatMap((s) => [-1, 1].map((k) => ({ x: s.x + k * side, z: s.z }))), aspect, CUT.angle, room(CUT.name));
    }
    if (at.view === "close") return fit(Object.values(at.areas).filter((a) => at.chips.some((l) => l.chips.some((c) => c.z === a.z))).flatMap((a) => [-1, 1].map((k) => ({ x: a.x + (k * a.w) / 2, z: a.z }))), aspect, NEAR.angle, room(NEAR.name));
    return fit([...at.seats.flat(), ...at.boards.flat()], aspect, ANGLE, BAND);
  }

  /** Everything is laid out for this shape of screen, and the camera sees all of it. */
  private lay() {
    const box = this.canvas.parentElement?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0 || !this.cards) return;
    const size = `${box.width}x${box.height}`;
    const turned = size !== this.size;
    if (turned) {
      this.size = size;
      this.renderer.setSize(box.width, box.height, false);
      this.camera.aspect = box.width / box.height;
      this.camera.updateProjectionMatrix();
    }
    if (Math.abs(this.camera.aspect / this.shape - 1) > CLOSE) this.shape = this.camera.aspect;
    const at = arrange(this.cards, this.shape);
    this.dress(at);
    this.bring(wantedCards(this.cards, at), turned);
    if (at.chips.some((l) => l.chips.length > 0) && !this.chips) this.scene.add((this.chips = new ChipFlock()));
    this.chips?.aim(at.chips, turned || at.view !== this.looking);
    this.looking = at.view;
    const flat = box.height < FLAT;
    const view = this.look(at, box.height, flat);
    this.camera.position.copy(view.position);
    this.camera.lookAt(view.target);
    this.camera.updateMatrixWorld();
    const pixel = (x: number, z: number, y = 0) => {
      const v = new Vector3(x, y, z).project(this.camera);
      return { x: ((v.x + 1) / 2) * box.width, y: ((1 - v.y) / 2) * box.height };
    };
    const round = (px: readonly { x: number; y: number }[]): Box => {
      const [left, top] = [Math.min(...px.map((p) => p.x)), Math.min(...px.map((p) => p.y))];
      return { left, top, width: Math.max(...px.map((p) => p.x)) - left, height: Math.max(...px.map((p) => p.y)) - top };
    };
    const over = (spots: readonly CardSpot[]): Box =>
      round(spots.flatMap(({ x, z, yaw }) =>
        [-1, 1].flatMap((a) => [-1, 1].map((b) => {
          const [u, v] = [(a * CARD.w) / 2, (b * CARD.h) / 2];
          return pixel(x + u * Math.cos(yaw) + v * Math.sin(yaw), z - u * Math.sin(yaw) + v * Math.cos(yaw));
        })),
      ));
    const area = (a: Area): Box => round([0, a.h].flatMap((y) => [-1, 1].flatMap((i) => [-1, 1].map((j) => pixel(a.x + (i * a.w) / 2, a.z + (j * a.d) / 2, y)))));
    const pile = (spots: readonly CardSpot[]) => (spots.length > 0 ? over(spots) : undefined);
    const mid = at.round && pixel(at.round.middle.x, at.round.middle.z);
    this.onBoxes({ hands: at.seats.map(over), boards: at.boards.map(over), names: at.table.out.map((o) => (o.z < -AWAY ? "above" : o.z > AWAY ? "below" : o.x < 0 ? "left" : "right")), stub: pile(at.stub), burns: pile(at.burns), muck: pile(at.muck), areas: Object.fromEntries(Object.entries(at.areas).map(([k, a]) => [k, area(a)])), middle: mid ? { left: mid.x, top: mid.y, width: 0, height: 0 } : undefined });
    this.wake();
  }

  /** Everything goes on towards its place; true when all is there. */
  private settle(ms: number): boolean {
    const u = this.reduced ? 1 : 1 - Math.exp(-ms / PACE);
    let there = true;
    const go = (o: Card3D, goal: Vector3) => {
      o.position.lerp(goal, u);
      if (o.position.distanceTo(goal) < 0.02) o.position.copy(goal);
      else there = false;
    };
    for (const { card, spot, seat } of this.placed) {
      const goal = new Vector3(spot.x, spot.y, spot.z);
      // Straight towards the eye: it grows, and its indexes stay clear of the name over it.
      if (this.lifted.includes(seat)) goal.add(new Vector3(0, LIFT, LIFT / Math.tan(ANGLE)));
      go(card, goal);
    }
    const chipsThere = this.chips?.step(u) ?? true;
    return there && chipsThere;
  }

  private wake() {
    if (!this.frame) this.frame = requestAnimationFrame(this.draw);
  }

  private draw = (now: number) => {
    this.frame = 0;
    this.tuner.frame(now);
    const there = this.settle(this.last ? Math.min(now - this.last, LONGEST) : 16);
    this.last = now;
    this.renderer.render(this.scene, this.camera);
    if (!there) return this.wake();
    this.last = 0;
    this.tuner.rest(() => this.renderer.render(this.scene, this.camera));
  };

  dispose() {
    cancelAnimationFrame(this.frame);
    this.leave();
    this.clear();
    this.chips?.dispose();
    dispose(this.scene);
    this.faces.dispose();
    this.back.map?.dispose();
    this.back.dispose();
    closeRenderer(this.renderer);
  }
}
