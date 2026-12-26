import { Group, type Object3D } from "three";
import { type DealAction, type DealState } from "@/dealing/deal";
import { buttonSeat, buttonSpot, CARD, type TableLayout } from "@/dealing/layout";
import { distance, type Vec } from "@/dealing/pitch";
import type { Card3D } from "./card";
import { playCardSound } from "./cardSound";
import { smooth } from "./ease";
import type { Stage } from "./sceneTypes";

interface Options {
  layout: TableLayout;
  /** The cards lying on the table now. */
  cards: () => Card3D[];
  button: () => Object3D;
  state: () => DealState;
  move: (ms: number, step: (u: number) => void, end?: () => void) => void;
  /** Tells the hand what was done; true when it was the right move. */
  perform: (a: DealAction) => boolean;
  /** Card `n` of a sweep goes onto the deck. */
  home: (card: Card3D, n: number) => void;
}
interface Hold {
  pointer: number;
  cards: Card3D[];
  /** The dealer button is in the hand instead of cards. */
  button: boolean;
  start: Vec;
  at: Vec;
}

/** The hand takes along every card its path comes this near to (cm). */
const REACH = 5.5;
const DROP = 13;
const LIFT = 1.2;

function toPath(p: Vec, a: Vec, b: Vec): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const u = Math.min(Math.max(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0), 1);
  return distance(p, { x: a.x + dx * u, z: a.z + dz * u });
}

/** After the last pot: every card is swept back to the deck, and the button goes to the next seat. */
export class CleanupStage extends Group implements Stage {
  private l: TableLayout;
  private held: Hold | null = null;

  constructor(private readonly opt: Options) {
    super();
    this.l = opt.layout;
  }

  place(l: TableLayout) {
    this.l = l;
    if (this.held) this.drop(this.held.cards);
    this.held = null;
  }

  press(pointer: number, p: Vec): boolean {
    if (this.held) return false;
    // On a narrow table the button touches the next player's cards: those go first.
    const button = !this.opt.cards().some((c) => distance(c.position, p) < REACH);
    if (button && distance(this.opt.button().position, p) >= 4) return false;
    this.held = { pointer, cards: [], button, start: p, at: p };
    playCardSound("pick");
    this.carry(p);
    return true;
  }

  drag(pointer: number, p: Vec) {
    if (this.held?.pointer === pointer) this.carry(p);
  }

  private carry(p: Vec) {
    const h = this.held!;
    const last = h.at;
    h.at = p;
    if (h.button) return void this.opt.button().position.set(p.x, LIFT, p.z);
    const more = this.opt.cards().filter((c) => !h.cards.includes(c) && toPath(c.position, last, p) < REACH);
    if (more.length > 0) playCardSound("rub");
    h.cards = [...h.cards, ...more];
    h.cards.forEach((c, i) => c.position.set(p.x + ((i * 5) % 7) * 0.3 - 0.9, LIFT + i * CARD.t * 1.3, p.z + ((i * 3) % 5) * 0.3 - 0.6));
  }

  release(pointer: number) {
    const h = this.held;
    if (!h || h.pointer !== pointer) return;
    this.held = null;
    if (h.button) return this.setButton(h);
    if (distance(h.at, this.l.deck) < DROP) return this.sweep(h.cards);
    // Dropped short: they lie there until they are swept up again.
    this.drop(h.cards);
  }

  private drop(cards: Card3D[]) {
    cards.forEach((c, i) => c.position.setY(CARD.t * (0.7 + i * 1.3)));
  }

  private sweep(cards: Card3D[]) {
    if (!this.opt.perform({ type: "sweep", cards: cards.map((c) => c.code) })) return;
    playCardSound("square");
    cards.forEach(this.opt.home);
  }

  private setButton(h: Hold) {
    const s = this.opt.state();
    const seat = buttonSeat(this.l, h.at, (s.button + 1) % s.players);
    // Picked up and put down again, or let go in the open: not an answer.
    if (distance(h.start, h.at) < 4 || seat === null) return this.slideButton(s.button);
    this.moveButton(seat);
  }

  private moveButton(seat: number) {
    const from = this.opt.state().button;
    this.slideButton(this.opt.perform({ type: "button", seat }) ? seat : from);
  }

  private slideButton(seat: number) {
    const button = this.opt.button();
    const [from, to] = [button.position.clone(), buttonSpot(this.l, seat)];
    this.opt.move(
      320,
      (u) => button.position.set(from.x + (to.x - from.x) * smooth(u), from.y + (0.4 - from.y) * smooth(u), from.z + (to.z - from.z) * smooth(u)),
      () => playCardSound("land"),
    );
  }

  auto(a: DealAction) {
    if (this.held) return false;
    if (a.type === "sweep") this.sweep(this.opt.cards());
    else if (a.type === "button") this.moveButton(a.seat);
    return true;
  }

  guide(): { from: Vec; to: Vec } | null {
    const s = this.opt.state();
    if (s.step === "button") return { from: this.opt.button().position, to: buttonSpot(this.l, (s.button + 1) % s.players) };
    const card = this.opt.cards()[0];
    return card ? { from: card.position, to: this.l.deck } : null;
  }

  /** Nothing here is its own: the cards and the button belong to the table. */
  dispose() {}
}
