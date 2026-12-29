import { Vector3 } from "three";
import { muckCards, type Scoop } from "@/dealing/draw";
import type { DealAction, DealOutcome, Place } from "@/dealing/deal";
import { handSpot } from "@/dealing/handSpots";
import { CARD } from "@/dealing/layout";
import { distance, type Vec } from "@/dealing/pitch";
import { PREP } from "@/dealing/shuffle";
import { faceUp } from "@/dealing/stud";
import { deckFor } from "@/poker/core/cards";
import { Card3D } from "./card";
import { glide, pitch, takeBack, type Rest } from "./cardMoves";
import { playCardSound } from "./cardSound";
import { CleanupStage } from "./cleanupStage";
import { rippling } from "./renderer";
import type { Held } from "./sceneTypes";
import { ShuffleStage } from "./shuffleStage";
import { TableScene } from "./tableScene";

/** Cards swept back onto the deck follow one another this closely, and the last one is down after `HOME_MS`. */
const NEXT_MS = 14;
const HOME_MS = 420;

/** How cards get from one place to another: dealt, thrown in, mucked, swept up and shuffled. Whose move it is, is decided in scene.ts. */
export abstract class CardScene extends TableScene {
  /** Tells the hand what the dealer did. */
  protected abstract run(a: DealAction): DealOutcome;

  protected takeTop(): Card3D {
    const code = this.state.stub[0];
    const card = new Card3D(code, this.faces.of(code) ?? this.back, this.back);
    card.position.copy(this.deckTop.position);
    this.scene.add(card);
    return card;
  }

  protected pitch(card: Card3D, place: Place, at: { to: Vec; level: number; open: boolean }, speed: number, end: () => void) {
    const seat = typeof place === "number";
    const m = pitch(card, { ...at, out: !seat ? null : this.layout.stud ? { x: 0, z: -1 } : this.layout.out[place] }, speed);
    playCardSound("pitch");
    this.move(m.ms, m.step, () => {
      playCardSound("land");
      if (seat || place === "burn" || at.open) navigator.vibrate?.(6);
      end();
    });
  }

  protected takeBack(card: Card3D) {
    const m = takeBack(card, this.deckTop.position);
    this.move(m.ms, m.step, () => {
      this.scene.remove(card);
      card.dispose();
      this.stackDeck();
    });
  }

  /** Card `n` of several goes from the table onto the deck. */
  private home(card: Card3D, n: number) {
    this.placed.delete(card);
    this.pile = this.pile.filter((c) => c !== card);
    this.after(n * NEXT_MS, () => this.takeBack(card));
  }

  /** A player's cards go to where they lie now: dealt, folded or shown. */
  protected settleHand(seat: number, ms = 280) {
    this.cardsAt(seat).forEach((card, k) => this.settle(card, seat, k, ms));
  }

  protected settle(card: Card3D, seat: number, k: number, ms: number) {
    const up = faceUp(this.state, seat, k);
    const face = this.faces.of(card.code);
    if (up && face) card.setFace(face);
    const { y, yaw, ...to } = handSpot(this.layout, seat, k, this.look(seat));
    this.glide(card, { to, y, yaw, roll: up ? 0 : Math.PI }, ms);
  }

  protected glide(card: Card3D, to: Rest, ms: number) {
    const m = glide(card, to, ms);
    this.move(m.ms, m.step);
  }

  protected ring(p: Vec) {
    this.move(420, rippling(this.ripple, p));
  }

  private toMuck(cards: readonly Card3D[]) {
    playCardSound("spread");
    for (const card of cards) {
      const k = this.cardsAt("muck").length;
      this.placed.set(card, "muck");
      this.glide(card, { to: this.spot("muck", k), y: CARD.t * (0.7 + k * 1.3), yaw: ((k * 7) % 11) * 0.28, roll: Math.PI }, 300);
    }
  }

  /** A folded hand is cleared away. */
  protected muck(seat: number) {
    const { state, mistake } = this.run({ type: "muck", seat, hand: true });
    if (mistake) return this.settleHand(seat);
    this.toMuck(this.cardsAt(seat));
    this.bank.show(state);
  }

  // ── Draw games ──────────────────────────────────────────────────────────

  /** The player asked throws in the cards they do not want, face down, or knocks to keep them all. */
  protected throwOut(seat: number) {
    const { loose } = this.state.draw!;
    const out = this.cardsAt(seat).filter((c) => loose.includes(c.code));
    if (out.length === 0) {
      playCardSound("knock");
      return this.ring(this.layout.seats[seat]);
    }
    playCardSound("pitch");
    for (const card of out) this.placed.set(card, "loose");
    out.forEach((card, k) => this.glide(card, { to: this.spot("loose", k), y: CARD.t * (0.7 + k * 1.3), yaw: card.rotation.y + (k - 1) * 0.08, roll: Math.PI }, 300));
    this.settleHand(seat);
  }

  /** What was thrown in goes into the muck; false when it is not time for that. */
  protected clearLoose(): boolean {
    const cards = this.cardsAt("loose");
    if (this.run({ type: "muck", seat: this.state.turn! }).mistake) return false;
    this.toMuck(cards);
    return true;
  }

  /** The cards that can be shuffled in from there. What was thrown in on this draw stays in the muck. */
  private spare(from: Scoop): Card3D[] {
    const codes = from === "burns" ? this.state.burns : muckCards(this.state);
    return this.cardsAt(from === "burns" ? "burn" : "muck").filter((c) => codes.includes(c.code));
  }

  /** Draw games: cards under the finger that are picked up together. */
  protected bunchAt(p: Vec): { what: "loose" | Scoop; cards: Card3D[] } | null {
    const { step, draw } = this.state;
    const near = (cards: readonly Card3D[]) => cards.some((c) => distance(c.position, p) < 5.5);
    const bunches = step === "discard" ? [{ what: "loose" as const, cards: this.cardsAt("loose") }] : draw && step === "burn" ? (["burns", "muck"] as const).map((what) => ({ what, cards: this.spare(what) })) : [];
    return bunches.find((b) => near(b.cards)) ?? null;
  }

  protected carryBunch(h: Held) {
    h.all!.forEach(({ card, home }, k) => card.position.lerp(new Vector3(home.x + h.at.x - h.start.x, 1 + k * 0.05, home.z + h.at.z - h.start.z), 0.4));
  }

  /** The burns or the muck go onto the deck; once there are enough cards it is shuffled again. False when it is not time for that. */
  protected scoop(from: Scoop): boolean {
    const cards = this.spare(from);
    const { state, mistake } = this.run({ type: "scoop", from });
    if (mistake) return false;
    playCardSound("square");
    cards.forEach((card, n) => this.home(card, n));
    if (state.prep < PREP.length) this.after(cards.length * NEXT_MS + HOME_MS, () => this.openStage());
    return true;
  }

  // ── Before the deal and after the hand ──────────────────────────────────

  protected openStage() {
    const again = this.reshuffle;
    this.stage = new ShuffleStage({
      layout: this.layout,
      back: this.back.map!,
      deck: again ? this.state.stub : deckFor(this.state.spec.deck),
      at: this.state.prep,
      again,
      move: (ms, step, end, real) => this.move(ms, step, end, real),
      perform: (move, spread) => this.run({ type: "prep", move, spread }).mistake === null,
      ready: () => this.closeStage(),
    });
    this.scene.add(this.stage);
    this.deck.visible = this.deckTop.visible = false;
  }

  protected openCleanup() {
    this.stage = new CleanupStage({
      layout: this.layout,
      cards: () => [...this.placed.keys()],
      button: () => this.button,
      state: () => this.state,
      move: (ms, step, end) => this.move(ms, step, end),
      perform: (a) => this.run(a).mistake === null,
      home: (card, n) => this.home(card, n),
    });
    this.scene.add(this.stage);
  }

  /** Straight to the deal. */
  skipPrep() {
    if (!this.stage) return;
    this.run({ type: "prep", move: "skip" });
    this.closeStage();
  }
}
