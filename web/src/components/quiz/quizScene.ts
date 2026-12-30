import { Color, HemisphereLight, Scene, Vector3 } from "three";
import { CARD, tableLayout } from "@/dealing/layout";
import type { Vec } from "@/dealing/pitch";
import { spread, type QuizCards } from "@/dealing/quiz/spread";
import { fit, newCamera } from "../dealing/camera";
import { Card3D, cardMaterial } from "../dealing/card";
import { dispose } from "../dealing/dispose";
import { Faces } from "../dealing/faces";
import { buildLights, buildTable } from "../dealing/furniture";
import { closeRenderer, FrameTuner, newRenderer, ROOM_COLOR } from "../dealing/renderer";
import { cardBack } from "../dealing/textures";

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
}

/** Steeper than when dealing: the cards are there to be read. */
const ANGLE = 1.16;
/** Share of the canvas the cards fill, from the bottom to the top; the names of the far row go above them. */
const BAND = [-0.95, 0.9] as const;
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

/** The 3D table of a question: cards face up, read and picked, not dealt. It lasts from one question to the next. */
export class QuizScene {
  private readonly scene = new Scene();
  private readonly camera = newCamera();
  private readonly renderer;
  private readonly tuner;
  private readonly back = cardMaterial(cardBack());
  private readonly faces: Faces;
  private readonly observer = new ResizeObserver(() => this.resize());
  private cards: QuizCards | null = null;
  private placed: { card: Card3D; to: Vector3; seat: number }[] = [];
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
    const table = tableLayout(6, false);
    this.scene.add(buildTable(table, []), buildLights(table));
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

  /** New cards come to the table; the same ones stay where they are. */
  show(cards: QuizCards) {
    const key = (c: QuizCards) => JSON.stringify([c.hands, c.boards]);
    if (!this.cards || key(cards) !== key(this.cards)) {
      this.clear();
      this.cards = cards;
      this.lifted = [];
      this.lit = null;
      const codes = [...cards.hands, ...cards.boards].flat();
      this.faces.load(codes);
      const add = (row: readonly string[], seat: number) =>
        row.forEach((code) => {
          const card = new Card3D(code, this.faces.of(code) ?? this.back, this.back);
          card.rotation.z = 0;
          card.position.copy(FROM);
          this.scene.add(card);
          this.placed.push({ card, to: new Vector3(), seat });
        });
      cards.hands.forEach(add);
      cards.boards.forEach((b) => add(b, -1));
      this.resize(true);
    } else this.resize();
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
    for (const { card } of this.placed) {
      this.scene.remove(card);
      card.dispose();
    }
    this.placed = [];
  }

  /** The cards are laid out for this shape of screen, and the camera sees all of them. */
  private resize(fresh = false) {
    const box = this.canvas.parentElement?.getBoundingClientRect();
    if (!box || box.width === 0 || box.height === 0 || !this.cards) return;
    this.renderer.setSize(box.width, box.height, false);
    this.camera.aspect = box.width / box.height;
    this.camera.updateProjectionMatrix();
    const at = spread(this.cards, this.camera.aspect);
    const spots = [...at.hands.flat(), ...at.boards.flat()];
    // Each card lies on the one before it in its row.
    [...at.hands, ...at.boards].flatMap((row) => row.map((p, k) => new Vector3(p.x, CARD.t * (0.7 + k * 1.3), p.z))).forEach((p, i) => this.placed[i].to.copy(p));
    const view = fit(spots, this.camera.aspect, ANGLE, BAND);
    this.camera.position.copy(view.position);
    this.camera.lookAt(view.target);
    this.camera.updateMatrixWorld();
    const around = (row: readonly Vec[]): Box => {
      const px = [row[0], row[row.length - 1]].flatMap((p, k) =>
        [-1, 1].map((d) => {
          const v = new Vector3(p.x + (k === 0 ? -1 : 1) * (CARD.w / 2), 0, p.z + (d * CARD.h) / 2).project(this.camera);
          return { x: ((v.x + 1) / 2) * box.width, y: ((1 - v.y) / 2) * box.height };
        }),
      );
      const [left, top] = [Math.min(...px.map((p) => p.x)), Math.min(...px.map((p) => p.y))];
      return { left, top, width: Math.max(...px.map((p) => p.x)) - left, height: Math.max(...px.map((p) => p.y)) - top };
    };
    this.onBoxes({ hands: at.hands.map(around), boards: at.boards.map(around) });
    // Turned or resized: the cards are simply there.
    if (!fresh) this.settle(Infinity);
    this.wake();
  }

  /** Every card goes on towards its place; true when all are there. */
  private settle(ms: number): boolean {
    const u = this.reduced ? 1 : 1 - Math.exp(-ms / PACE);
    let there = true;
    for (const { card, to, seat } of this.placed) {
      const goal = to.clone();
      // Straight towards the eye: it grows, and its indexes stay clear of the name over it.
      if (this.lifted.includes(seat)) goal.add(new Vector3(0, LIFT, LIFT / Math.tan(ANGLE)));
      card.position.lerp(goal, u);
      if (card.position.distanceTo(goal) < 0.02) card.position.copy(goal);
      else there = false;
    }
    return there;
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
    dispose(this.scene);
    this.faces.dispose();
    this.back.map?.dispose();
    this.back.dispose();
    closeRenderer(this.renderer);
  }
}
