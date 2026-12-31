import { Vector3 } from "three";
import { DRAWING, muckCards, type Scoop } from "@/dealing/draw";
import { undone, type DealAction, type DealOutcome, type Place } from "@/dealing/deal";
import { cardsForBoards, isBoard, lastBoard } from "@/dealing/boards";
import { handSpot } from "@/dealing/handSpots";
import { CARD, stubSpot } from "@/dealing/layout";
import { distance, type Vec } from "@/dealing/pitch";
import { PREP } from "@/dealing/shuffle";
import { faceUp } from "@/dealing/stud";
import { deckFor } from "@/poker/core/cards";
import { Card3D } from "./card";
import { FLIP, glide, pitch, SPREAD, takeBack, type Rest } from "./cardMoves";
import { playCardSound } from "./cardSound";
import { CleanupStage } from "./cleanupStage";
import { rippling } from "./renderer";
import type { Bunch, Held } from "./sceneTypes";
import { ShuffleStage } from "./shuffleStage";
import { TableScene, type Spot } from "./tableScene";

/** Cards swept back onto the deck follow one another this closely, and the last one is down after `HOME_MS`. */
const NEXT_MS = 14;
const HOME_MS = 420;

/** How cards get from one place to another: dealt, thrown in, mucked, swept up and shuffled. Whose move it is, is decided in scene.ts. */
export abstract class CardScene extends TableScene {
  /** Tells the hand what the dealer did. */
  protected abstract run(a: DealAction): DealOutcome;

  /** A hand taken up again: every card is put where it lay. */
  protected restore() {
    const s = this.state;
    const put = (codes: readonly string[], place: Spot, up = false) => {
      for (const code of codes.filter((c) => !s.swept.includes(c))) {
        const k = this.cardsAt(place).length;
        const open = up || s.exposed.includes(code) || (typeof place === "number" && faceUp(s, place, k));
        const card = new Card3D(code, this.back, this.back);
        const p = typeof place === "number" ? handSpot(this.layout, place, k, this.look(place)) : { ...this.spot(place, k), y: CARD.t * (0.7 + k * 1.3), yaw: place === "muck" || place === "apart" ? ((k * 7) % 11) * 0.28 : 0 };
        card.position.set(p.x, p.y, p.z);
        card.rotation.set(0, p.yaw, open ? 0 : Math.PI);
        this.scene.add(card);
        this.placed.set(card, place);
        if (open) this.faces.load([code]);
      }
    };
    // Folded cards may still lie in front of their players.
    const folding = s.step === "muck" ? s.street[s.street.length - 1].seat : null;
    const mucked = s.hands.map((_, i) => (s.table.seats[i].folded && i !== folding && !s.lying.includes(i)) || s.killed.includes(i));
    put(s.draw?.dead ?? [], "muck");
    s.hands.forEach((hand, i) => put(hand, mucked[i] ? "muck" : i));
    put(s.burns, "burn");
    s.draw?.loose.forEach((cards, i) => put(cards, `loose:${i}`));
    put(s.draw?.laid ?? [], "laid");
    put(s.draw?.out ?? [], "apart");
    if (s.spec.family === "board") {
      const flopping = s.step === "flop" || s.step === "flip" || s.step === "spread";
      this.pileOn = s.board2.length > 0 ? "board2" : "board";
      for (const place of ["board", "board2"] as const) put(s[place], place, !(flopping && s[place].length <= 3 && place === this.pileOn && (s.step !== "flop" || s[place].length < 3)));
      this.pile = this.cardsAt(this.pileOn).slice(0, 3);
      this.pileAt = s.step === "flop" || s.step === "flip" ? (this.pile.length === 3 && s.step === "flop" ? FLIP + SPREAD : 0) : s.step === "spread" ? FLIP : FLIP + SPREAD;
      if (s.step === "place" || s.unplaced) this.front = this.cardsAt(lastBoard(s)).at(-1)!;
      this.loadBoard();
      this.faces.load([...s.exposed, ...[...this.placed].flatMap(([c, p]) => (isBoard(p) ? [c.code] : []))]);
    } else this.faces.load(s.stub.slice(0, 3 * s.players));
    this.relay();
    this.clearButton(0);
    this.eye.set(this.view());
    if (s.prep === PREP.length && (s.step === "sweep" || s.step === "button")) this.openCleanup();
  }

  /** The cards still to come to the middle, once everybody has their hand, and those that turn over on the way there. */
  protected loadBoard() {
    const { spec, stub, players, hands, surprise } = this.state;
    const out = hands.reduce((n, h) => n + h.length, 0);
    const left = Math.max(players * spec.holeCards - out, 0);
    this.faces.load([...stub.slice(left, left + cardsForBoards(spec)), ...(surprise?.kind === "flash" ? surprise.cards.flatMap((i) => stub[i - out] ?? []) : [])]);
  }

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

  private toPile(cards: readonly Card3D[], pile: "muck" | "apart" = "muck") {
    playCardSound("spread");
    for (const card of cards) {
      const k = this.cardsAt(pile).length;
      this.placed.set(card, pile);
      this.glide(card, { to: this.spot(pile, k), y: CARD.t * (0.7 + k * 1.3), yaw: ((k * 7) % 11) * 0.28, roll: Math.PI }, 300);
    }
  }

  /** A folded hand is cleared away, or one that lost at the showdown. */
  protected muck(seat: number) {
    const { state, mistake } = this.run({ type: "muck", seat });
    if (mistake) return this.settleHand(seat);
    this.toPile(this.cardsAt(seat));
    this.bank.show(state);
  }

  /** The card that turned over on the deal becomes the burn, face up. */
  protected tuck(card: Card3D) {
    const seat = this.placed.get(card) as number;
    if (this.run({ type: "tuck" }).mistake) return this.settleHand(seat);
    this.placed.set(card, "burn");
    playCardSound("spread");
    this.glide(card, { to: this.spot("burn", 0), y: CARD.t * 0.7, yaw: 0, roll: 0 }, 300);
    this.settleHand(seat);
  }

  // ── Draw games ──────────────────────────────────────────────────────────

  /** The player asked throws in the cards they do not want, face down, or knocks to keep them all. */
  protected throwOut(seat: number) {
    const loose = this.state.draw!.loose[seat];
    const place = `loose:${seat}` as const;
    const out = this.cardsAt(seat).filter((c) => loose.includes(c.code));
    if (out.length === 0) {
      playCardSound("knock");
      return this.ring(this.layout.seats[seat]);
    }
    playCardSound("pitch");
    for (const card of out) this.placed.set(card, place);
    out.forEach((card, k) => this.glide(card, { to: this.spot(place, k), y: CARD.t * (0.7 + k * 1.3), yaw: card.rotation.y + (k - 1) * 0.08, roll: Math.PI }, 300));
    this.settleHand(seat);
  }

  /** A new card is laid down in front of the dealer; when it is not time for that, it goes back. */
  protected lay(card: Card3D) {
    const k = this.cardsAt("laid").length;
    if (this.run({ type: "lay" }).mistake) return this.takeBack(card);
    this.placed.set(card, "laid");
    this.stackDeck();
    playCardSound("pitch");
    navigator.vibrate?.(6);
    this.glide(card, { to: this.spot("laid", k), y: CARD.t * (0.7 + k * 1.3), yaw: 0, roll: Math.PI }, 220);
  }

  /** The cards laid down are pushed to a player; false when that is wrong. */
  protected give(seat: number): boolean {
    const cards = this.cardsAt("laid");
    if (this.run({ type: "give", seat }).mistake) return false;
    playCardSound("spread");
    for (const card of cards) this.placed.set(card, seat);
    this.settleHand(seat, 320);
    return true;
  }

  /** What a player threw in is taken in, beside the muck; false when that is wrong. */
  protected takeIn(seat: number, muck: boolean): boolean {
    const cards = this.cardsAt(`loose:${seat}`);
    const { state, mistake } = this.run({ type: "apart", seat, ...(muck && { muck }) });
    if (mistake) return false;
    // After the draw all of them may go into the muck at once.
    if (muck && state.draw!.out.length === 0) this.toPile([...this.cardsAt("apart"), ...cards]);
    else this.toPile(cards, "apart");
    return true;
  }

  /** The draw is over: its discards go into the muck. */
  protected merge(): boolean {
    const cards = this.cardsAt("apart");
    if (this.run({ type: "merge" }).mistake) return false;
    this.toPile(cards);
    return true;
  }

  /** The cards that can be shuffled in from there. */
  private spare(from: Scoop): Card3D[] {
    const codes = from === "burns" ? this.state.burns : muckCards(this.state);
    return this.cardsAt(from === "burns" ? "burn" : "muck").filter((c) => codes.includes(c.code));
  }

  /** Before the burn of a draw the stub is spread face down, to see whether there are enough cards. Nothing is dealt by it. */
  spreadStub() {
    const { draw, step, stub, prep } = this.state;
    if (!draw || step !== "burn" || prep < PREP.length || this.held || this.stub.length > 0) return;
    this.finishMotions();
    this.stub = stub.map(() => new Card3D("", this.back, this.back));
    this.stub.forEach((card, k) => {
      card.position.copy(this.deckTop.position);
      this.scene.add(card);
      this.glide(card, { to: stubSpot(this.layout, k, stub.length), y: CARD.t * (0.7 + k * 1.3), yaw: 0, roll: 0 }, 360);
    });
    this.deck.visible = this.deckTop.visible = false;
    playCardSound("spread");
    this.opt.onStub(true);
  }

  /** And put together again. */
  gatherStub() {
    const cards = this.stub;
    if (cards.length === 0) return;
    this.finishMotions();
    this.stub = [];
    for (const card of cards) this.glide(card, { to: this.deck.position, y: this.deckTop.position.y, yaw: 0, roll: 0 }, 240);
    this.after(240, () => {
      for (const card of cards) {
        this.scene.remove(card);
        card.dispose();
      }
    });
    this.deck.visible = this.deckTop.visible = true;
    playCardSound("square");
    this.opt.onStub(false);
  }

  /** A draw is on, from asking the players to clearing up. */
  protected get drawing() {
    return this.state.draw !== null && DRAWING.includes(this.state.step);
  }

  /** Draw games: the cards under the finger that are picked up together. `n`: the seat that threw them in. */
  protected bunchAt(p: Vec): { what: Bunch; n: number; cards: Card3D[] } | null {
    if (!this.drawing && !undone(this.state).some(({ chore }) => chore === "discard" || chore === "merge")) return null;
    const bunches = [
      ...(["laid", "apart"] as const).map((what) => ({ what, n: 0, cards: this.cardsAt(what) })),
      ...this.state.hands.map((_, n) => ({ what: "loose" as const, n, cards: this.cardsAt(`loose:${n}`) })),
      ...(this.state.step === "burn" ? (["burns", "muck"] as const).map((what) => ({ what, n: 0, cards: this.spare(what) })) : []),
    ].map((b) => ({ ...b, off: Math.min(...b.cards.map((c) => distance(c.position, p))) }));
    const near = bunches.reduce((a, b) => (b.off < a.off ? b : a));
    return near.off < 5.5 ? near : null;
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
      perform: (a) => {
        const { state, mistake } = this.run(a);
        // A misdeal: once the last card is on the deck it is shuffled.
        if (!mistake && state.prep < PREP.length) this.again();
        return mistake === null;
      },
      home: (card, n) => this.home(card, n),
    });
    this.scene.add(this.stage);
  }

  private again() {
    this.closeStage();
    this.loadBoard();
    this.after(this.placed.size * NEXT_MS + HOME_MS, () => this.openStage());
  }

  /** Straight to the deal. */
  skipPrep() {
    if (!this.stage) return;
    this.run({ type: "prep", move: "skip" });
    this.closeStage();
  }
}
