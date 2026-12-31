import { Plane, Vector2, Vector3 } from "three";
import { inMiddle, readSpot } from "@/dealing/handSpots";
import { toRead } from "@/dealing/announce";
import { live } from "@/dealing/betting";
import { cardsOn, isBoard, lastBoard, nextBoard, type BoardPlace } from "@/dealing/boards";
import { cutOff } from "@/dealing/chipWork";
import { standing, workRows } from "@/dealing/cut";
import { changing, expectedAction, maySweep, nextSeat, perform, takesAllSoon, tapCounts, type DealAction, type DealOutcome, type DealState, type DealStep, type Place } from "@/dealing/deal";
import { apartTarget, betSpot, boardTarget, burnTarget, CARD, FRONT_RADIUS, muckTarget, outness, potTarget, seatAt, seatTargets, stackSpot } from "@/dealing/layout";
import { secondPile, sideOf, type PotPile } from "@/dealing/showdown";
import { PREP } from "@/dealing/shuffle";
import { faceUp } from "@/dealing/stud";
import { aimAt, distance, PITCH_SPEED, pitchAt, placeAt, releaseVelocity, type Landing, type Target, type Vec } from "@/dealing/pitch";
import type { Card3D } from "./card";
import { FLIP, SPREAD, turnPile } from "./cardMoves";
import { CardScene } from "./cardScene";
import { playCardSound } from "./cardSound";
import { BetStage } from "./betStage";
import { ChipStage } from "./chipStage";
import { clamp, rollLift, smooth } from "./ease";
import type { Bunch, Held, Options } from "./sceneTypes";

const HOLD_HEIGHT = 2.6;
/** The turn and river roll over while the hand moves this far from the deck (cm). */
const ROLL = { from: 4, to: 12 };
/** A tap is short and stays where it was. */
const TAP = { ms: 350, cm: 2 };
/** A shown card held still this long brings the whole hand along (user decision 2026-12-28). */
const HOLD_MS = 380;
/** A frame counts for no more than this: after a slow one the finger may have moved long ago. */
const STILL_MS = 50;
/** The big chip is seen arriving before its change is made. */
const CHANGE_MS = 700;
const isBunch = (what: Held["what"]): what is Bunch => ["loose", "laid", "apart", "burns", "muck"].includes(what);
const isPot = (what: Held["what"]): what is PotPile => what === "pot" || what === "low" || what === "second";

/** The 3D table: shows the hand and turns finger movements into the dealer's moves. */
export class DealingScene extends CardScene {
  constructor(opt: Options) {
    super(opt);
    if (opt.resumed) this.restore();
    else if (this.state.surprise?.kind === "flash") this.loadBoard();
    if (this.state.prep < PREP.length) this.openStage();
    if (this.state.step === "change") this.after(CHANGE_MS, () => this.workOn(true));
    this.preload();
    const c = opt.canvas;
    const { signal } = this.listening;
    c.addEventListener("pointerdown", this.onDown, { signal });
    c.addEventListener("pointermove", this.onMove, { signal });
    c.addEventListener("pointerup", this.onUp, { signal });
    c.addEventListener("pointercancel", this.onCancel, { signal });
    // Holding a card still is a move of the dealer's, not a call for the browser's menu.
    c.addEventListener("contextmenu", (e) => e.preventDefault(), { signal });
  }

  /** Tells the hand what the dealer did, and leans the camera where the next work is. */
  protected run(a: DealAction): DealOutcome {
    const from = this.sight;
    const { step } = this.state;
    const r = this.opt.perform(a);
    this.state = r.state;
    if (!toRead(r.state)) this.leaveBet();
    this.clearButton();
    if (r.state.step === "change" && step !== "change") this.after(CHANGE_MS, () => this.workOn(true));
    if (this.sight !== from) this.move(800, this.eye.lean(this.view()));
    if ((r.state.step === "sweep" || r.state.step === "redo") && !this.stage) this.openCleanup();
    if (this.layout.stud) this.loadNext(step);
    this.preload();
    return r;
  }

  // ── A bet to be read out ────────────────────────────────────────────────

  /** The chips of the bet come into the dealer's hands. */
  private takeBet(): BetStage {
    if (this.bet) return this.bet;
    // They may still be on their way.
    this.finishMotions();
    const bet = new BetStage({
      layout: this.layout,
      state: this.state,
      reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      screen: (v) => this.pixel(v),
      onLay: (lay) => {
        this.opt.onLay(lay);
        this.move(400, this.eye.lean(this.view()));
      },
      wake: () => this.wake(),
    });
    this.bet = bet;
    this.scene.add(bet);
    this.bank.read(toRead(this.state)!.seat);
    return bet;
  }

  private leaveBet() {
    if (!this.bet) return;
    this.bet.dispose();
    this.bet = null;
    delete this.opt.canvas.dataset.lay;
    this.bank.read(null);
    this.opt.onLay(null);
  }

  /** Cuts or spreads the bet to be read out, or puts it together again. */
  layBet(what: "cut" | "spread") {
    if (toRead(this.state) && !this.held) this.takeBet().toggle(what);
  }

  /** The hands that are shown now, or as soon as the chores are put off. */
  private preload() {
    if (live(this.state.table).some((seat) => !this.state.shown[seat] && !perform(this.state, { type: "show", seat }).mistake)) this.faces.load(live(this.state.table).flatMap((i) => this.state.hands[i]));
  }

  /** The dealer goes on without the chore they are at: it can be done later. */
  pass() {
    this.act({ type: "pass" });
  }

  /** Stud: the faces of the cards dealt face up next. */
  private loadNext(before: DealStep) {
    const { step, stub, players, table } = this.state;
    if (step === before) return;
    if (step === "deal") this.faces.load(stub.slice(2 * players, 3 * players));
    if (step === "cards") this.faces.load(stub.slice(0, live(table).length));
  }

  // ── Hands ───────────────────────────────────────────────────────────────

  private onTable(e: PointerEvent, height = 0): Vec | null {
    const box = this.opt.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new Vector2(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2), this.camera);
    const hit = this.ray.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -height), new Vector3());
    return hit && { x: hit.x, z: hit.z };
  }

  /** The deck is put together to be shuffled again: nothing can be done until it is there. */
  private get waiting() {
    return this.state.prep < PREP.length && !this.stage;
  }

  private near = (p: Vec, at: Vec) => Math.abs(p.x - at.x) < 7 && Math.abs(p.z - at.z) < 8;

  private onDown = (e: PointerEvent) => {
    if (this.held || this.touch || e.button !== 0 || this.state.step === "done" || this.waiting) return;
    // The stub lies spread: a touch anywhere puts it together.
    if (this.stub.length > 0) return this.gatherStub();
    const p = this.onTable(e);
    if (this.working) {
      if (this.work?.press(e.pointerId, this.inCanvas(e), p)) this.capture(e);
      return this.wake();
    }
    const read = toRead(this.state);
    if (read && !this.stage) {
      if (this.takeBet().press(e.pointerId, this.inCanvas(e))) return this.capture(e);
      // Beside the chips: not a word to the player who has just bet.
      if (p && seatAt(this.layout, p) === read.seat) return;
    }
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
    this.held = { pointer: e.pointerId, samples: [{ ...p, t: e.timeStamp }], what: what ?? loose!.what, n: loose?.n ?? 0, share: loose?.share, card, home: loose?.card?.position.clone(), all: loose?.cards?.map((c) => ({ card: c, home: c.position.clone(), dx: 0 })), still: { ms: 0, at: performance.now() }, from: this.pileAt, start: { ...p, t: e.timeStamp }, at: p, moved: false };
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
  private grab(p: Vec): { what: "open" | "flashed" | "hand" | "chips" | Bunch | PotPile; n: number; card?: Card3D; cards?: Card3D[]; share?: number } | null {
    if (this.state.step === "swap") {
      const card = this.flashed;
      return card && distance(card.position, p) < 5 ? { what: "flashed", n: 0, card } : null;
    }
    // A new bet may lie on discards that were left there.
    const bunch = !this.drawing && this.bank.betAt(p) !== null ? null : this.bunchAt(p);
    if (bunch || this.dealing) return bunch;
    const all = takesAllSoon(this.state);
    const pot = this.state.step === "push" || this.state.step === "kill" || all !== null ? this.bank.potAt(p) : null;
    if (pot?.share !== undefined) this.bank.lift("share", pot.share);
    else if (pot) this.bank.lift(pot.what, pot.n);
    if (pot) return pot;
    // Bets may lie by the shown hands: the chips are on top.
    const won = this.state.sole === null ? null : this.bank.betAt(p);
    const card = won !== null ? [] : this.openCards().filter((c) => Math.abs(c.position.x - p.x) < CARD.w / 2 && Math.abs(c.position.z - p.z) < CARD.h / 2);
    if (card.length > 0) return { what: "open", n: 0, card: card.reduce((a, b) => (b.position.y > a.position.y ? b : a)) };
    const bet = this.bank.betAt(p);
    if (bet !== null) {
      this.bank.lift(this.loose === bet && (this.state.step === "return" || this.bank.extraAt(p, bet)) ? "extra" : "bet", bet);
      return { what: "chips", n: bet };
    }
    const hand = this.layout.seats.findIndex((s, i) => !this.state.shown[i] && this.cardsAt(i).length > 0 && (distance(s, p) < 6 || (this.layout.stud && seatAt(this.layout, p) === i && Math.abs(s.z - p.z) < CARD.h / 2)));
    return hand < 0 ? null : { what: "hand", n: hand };
  }

  /** The card that turned over on the deal, while it lies at its player. */
  private get flashed(): Card3D | null {
    return [...this.placed].find(([c, p]) => typeof p === "number" && this.state.exposed.includes(c.code))?.[0] ?? null;
  }

  /** The seat whose bet was not fully called, while those chips are still in front of it. */
  private get loose(): number | null {
    if (this.state.back) return this.state.back.seat;
    const a = this.state.step === "return" ? expectedAction(this.state) : null;
    return a?.type === "return" ? a.seat : null;
  }

  private inCanvas(e: PointerEvent) {
    const box = this.opt.canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  }

  private onMove = (e: PointerEvent) => {
    if (this.bet && !this.held) {
      if (e.buttons === 0) this.bet.release(e.pointerId, true);
      else this.bet.drag(e.pointerId, this.inCanvas(e));
    }
    // What was picked up before the chips came stays in the hand.
    if (this.working && !this.held) return e.buttons === 0 ? this.work?.release(e.pointerId, true) : this.work?.drag(e.pointerId, this.inCanvas(e), this.onTable(e));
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
    h.moved ||= h.samples.some((q) => distance(h.start, q) >= TAP.cm);
    if (h.what === "pile") this.turnPile(this.reach(h));
    // Not before the bets are cut: the shortest all-in goes in alone.
    const alone = this.bank.holdsExtra() || (this.state.step === "pots" && !this.state.cut);
    if (h.what === "chips" && !alone) this.sweep(h);
    this.wake();
  };

  /** The hand takes every bet it passes over along with it. */
  private sweep(h: Held) {
    const { step, table } = this.state;
    // While the others are still betting only folded chips come in.
    const folded = step === "bet" || step === "take" || (step === "muck" && !maySweep(this.state));
    for (const p of h.samples) {
      const seat = this.bank.betAt(p);
      // The winner's own chips stay, unless they are what was picked up.
      if (seat !== null && seat !== this.state.sole && (!folded || table.seats[seat].folded)) this.bank.lift("bet", seat);
    }
  }

  private dragged = (h: Held) => distance(h.start, h.at) >= TAP.cm;
  private tapped = (h: Held, e: PointerEvent) => !h.moved && e.timeStamp - h.start.t < TAP.ms;

  /** How far the pile is turned: the hand moves sideways or away from the dealer. */
  private reach(h: Held) {
    const d = Math.max(Math.abs(h.at.x - h.start.x), h.start.z - h.at.z);
    return clamp(h.from + d, this.state.step === "flip" ? 0 : FLIP, FLIP + SPREAD);
  }

  private onUp = (e: PointerEvent) => {
    this.stage?.release(e.pointerId);
    this.work?.release(e.pointerId);
    this.bet?.release(e.pointerId);
    if (this.touch?.pointer === e.pointerId) return this.endTouch(e);
    const h = this.held;
    if (!h || e.pointerId !== h.pointer) return;
    this.held = null;
    const v = releaseVelocity(h.samples, e.timeStamp);
    if (h.what === "pile") this.finishPile(this.reach(h) + Math.hypot(v.x, v.z) * 0.06);
    else if (h.what === "front") this.finishFront(h.card!, v);
    else if (h.what === "card") this.letGo(h.card!, v, this.tapped(h, e));
    else if (h.what === "open") this.dropOpen(h, v);
    else if (this.dragged(h)) this.dropLoose(h, v);
    else {
      this.putBack(h);
      const seat = !isBunch(h.what) ? h.n : this.state.step === "draw" ? seatAt(this.layout, h.at) : null;
      if (seat !== null && !isPot(h.what) && this.tapped(h, e)) this.tapSeat(seat, h.what === "chips");
    }
  };

  private onCancel = (e: PointerEvent) => {
    this.stage?.release(e.pointerId, true);
    this.work?.release(e.pointerId, true);
    this.bet?.release(e.pointerId, true);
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
    if (isBunch(h.what))
      // Where they belong now: they may have been caught on the way, or the phone was turned.
      for (const { card } of h.all!) {
        const place = this.placed.get(card)!;
        const k = this.cardsAt(place).indexOf(card);
        const p = this.spot(place, k);
        card.position.set(p.x, CARD.t * (0.7 + k * 1.3), p.z);
      }
    else if (h.all) for (const { card, home } of h.all) card.position.copy(home);
    else if (h.what === "open" || h.what === "flashed") h.card!.position.copy(h.home!);
    else if (h.what === "hand") this.settleHand(h.n);
    else this.bank.putBack();
  }

  /** Open cards lie where they are put, over the others; off the cloth they go back. */
  private dropOpen(h: Held, v: Vec) {
    const { x, z } = h.card!.position;
    const seat = this.placed.get(h.card!);
    // A real table: one card of a hand taken to the muck brings the others along.
    if (typeof seat === "number" && this.judged && this.dragged(h) && (placeAt(h.at, [muckTarget(this.layout)]) || (Math.hypot(v.x, v.z) >= PITCH_SPEED && aimAt(h.at, v, [muckTarget(this.layout)])))) return this.muck(seat);
    if (!this.dragged(h) || outness(this.layout, { x, z }) > 0.9) return this.putBack(h);
    const cards = h.all?.map((c) => c.card) ?? [h.card!];
    const top = Math.max(0, ...this.openCards().flatMap((c) => (cards.includes(c) ? [] : [c.position.y])));
    cards.forEach((c, k) => c.position.setY(top + CARD.t * 1.3 * (k + 1)));
    playCardSound("land");
  }

  /** The hands are open and compared: from now on those that lost are mucked. */
  private get judged() {
    return this.state.real && ["read", "kill", "halve", "split", "push"].includes(this.state.step);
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
    if (h.what === "flashed" && lands([burnTarget(this.layout)])) return this.tuck(h.card!);
    if (h.what === "laid") {
      const to = lands(seatTargets(this.layout));
      if (to && this.give(to.place as number)) return;
    }
    if (h.what === "loose") {
      const to = lands<"muck" | "apart">([muckTarget(this.layout), apartTarget(this.layout)]);
      if (to && this.takeIn(h.n, to.place === "muck")) return;
    }
    if (h.what === "apart" && lands([muckTarget(this.layout)]) && this.merge()) return;
    if ((h.what === "burns" || h.what === "muck") && lands([{ ...this.layout.deck, place: "deck", radius: 12 }]) && this.scoop(h.what)) return;
    if (h.what === "chips") {
      if (this.loose === h.n && this.bank.holdsExtra() && (distance(h.at, this.layout.seats[h.n]) < 9 || lands([{ ...stackSpot(this.layout, h.n), place: h.n, radius: 9 }]) !== null)) return this.giveBack(h.n);
      const all = takesAllSoon(this.state);
      const seats = this.bank.lifted();
      // Dropped at a player: only when somebody gets everything, and not their own chips.
      const winners = all === null || seats.every((i) => i === all) ? [] : [...this.openHands(), ...seatTargets(this.layout)];
      // A side pot stands beside the main pot: anywhere there is meant for the one being made.
      const sides = this.layout.pots.slice(1, this.state.pots.length).map((q) => ({ ...q, place: "pot" as const, radius: 8 }));
      const to = lands<Place | "pot">([potTarget(this.layout), ...sides, ...winners]);
      if (to?.place === "pot") {
        if (this.bank.holdsExtra() && this.loose === h.n) this.run({ type: "collect", seats, uncalled: true });
        else return this.collect(seats);
      } else if (to) return this.award(seats, to.place as number);
    }
    const pile = isPot(h.what) ? h.what : null;
    const to = pile ? (lands(this.openHands()) ?? lands(seatTargets(this.layout))) : null;
    // Equal piles are as good as each other; one with an odd chip is for its winner.
    const due = (seat: number) => standing(this.state, this.layout).find((p) => p.seat === seat)?.amount;
    const swapped = to && h.share !== undefined && due(to.place as number) !== undefined && due(to.place as number) !== due(h.share);
    if (to && pile && !swapped) return this.push({ type: "push", pot: h.n, seat: to.place as number, ...sideOf(this.state, h.n, pile) });
    this.putBack(h);
  }

  /** A pot is pushed to the hand that wins it. */
  private openHands = () => this.state.shown.flatMap((_, place) => (inMiddle(this.state, place) ? [{ ...readSpot(this.layout, this.state, place), place, radius: 8 }] : []));

  // ── Players, bets and pots ──────────────────────────────────────────────

  /** `chips`: it was the bet that was touched. */
  private tapSeat(seat: number, chips = false) {
    // With the bets still out the right hand is shown; anybody else is pointed at.
    if (this.state.step === "show" || (!chips && !perform(this.state, { type: "show", seat }).mistake)) return this.reveal(seat);
    // Once cut, only the right next all-in: a touch beside the chips is no answer.
    if (this.state.step === "pots") return this.state.cut && perform(this.state, { type: "match", seat }).mistake ? undefined : this.match(seat);
    this.answer({ type: "point", seat });
  }

  /** The player does something: when pointed at, or once the size of a pot bet was said. */
  private answer(a: Extract<DealAction, { seat: number }>) {
    const { seat } = a;
    const { step } = this.state;
    const before = this.state.front[seat];
    const { state, mistake } = this.run(a);
    if (mistake || state.step === "potSize" || state.step === "early") return;
    if (state.surprise?.kind === "silent" && state.step === "rule") return this.bank.bet(state, seat, state.surprise.put, () => playCardSound("chips"));
    // What was put out without a word is made up to what it counts as.
    if (a.type === "rule") {
      playCardSound("chips");
      return this.bank.show(state);
    }
    if (step === "draw") return this.throwOut(seat);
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
    // The last stud hand is open: all of them go to the middle.
    if (this.layout.stud && inMiddle(state, seat)) state.shown.forEach((on, i) => on && this.settleHand(i, 420));
    else this.settleHand(seat, 420);
  }

  private collect(seats: readonly number[]) {
    for (const seat of seats) this.bank.lift("bet", seat);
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
    this.bank.lift("extra", seat);
    const { state, mistake } = this.run({ type: "return", seat });
    if (mistake) return this.bank.putBack();
    playCardSound("chips");
    this.bank.giveBack(state, seat);
  }

  private push(a: DealAction & { type: "push" }) {
    this.liftPot(a);
    const { pot, seat, half, board } = a;
    const before = this.state;
    const amount = before.payouts.find((p) => p.pot === pot && p.seat === seat && p.half === half && p.board === board)?.amount ?? before.pots[pot];
    const { state, mistake } = this.run(a);
    if (mistake) return this.bank.putBack();
    playCardSound("chips");
    this.bank.pay(state, seat, amount);
    this.moveDeck();
    this.ownChips(before, seat);
  }

  /** Bets of the losers, straight to the winner. */
  private award(seats: readonly number[], seat: number) {
    for (const i of seats) this.bank.lift("bet", i);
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

  private endTouch(e: PointerEvent) {
    const from = this.touch!;
    this.touch = null;
    const p = this.onTable(e);
    const toCut = this.state.step === "halve" || this.state.step === "split";
    if (p && toCut && distance(p, from) < TAP.cm && (this.bank.potAt(p) || (this.work && Math.abs(p.x) < 13 && p.z > this.layout.work.z - 5))) return this.opt.onCut();
    if (p && e.timeStamp - from.t < TAP.ms && distance(p, from) < TAP.cm) {
      const seat = this.dealing ? null : seatAt(this.layout, p);
      if (seat === null) this.knock(p);
      else this.tapSeat(seat);
    }
  }

  /** The dealer's tap on the table: the next cards are coming. */
  private knock(p: Vec) {
    playCardSound("knock");
    navigator.vibrate?.(12);
    this.ring(p);
    if (this.state.step === "tap" || tapCounts(this.state)) this.run({ type: "tap" });
  }

  /** Cards are on their way to the players: a finger on the table is about the deck. */
  private get dealing() {
    return this.state.step === "deal" || this.state.step === "swap" || this.state.step === "cards";
  }

  private targets(): Target<Place>[] {
    if (this.layout.bare) return [...seatTargets(this.layout), burnTarget(this.layout)];
    const other = nextBoard(this.state) === "board2" ? "board" : "board2";
    return [...seatTargets(this.layout), ...this.middle(), ...(this.layout.board2.length > 0 ? [this.boardAim(other)] : [])];
  }

  /** Set down between two seats, a card goes to the one it is due at. */
  private dueSeat = () => seatTargets(this.layout).filter((t) => t.place === nextSeat(this.state)).map((t) => ({ ...t, radius: 8.5 }));

  private boardAim = (place: BoardPlace) => boardTarget(this.layout, cardsOn(this.state, place).length, place);

  private middle(): Target<Place>[] {
    // No board: a card flicked at a player too early is that mistake, not a card let go by accident.
    if (this.layout.bare) return this.state.step === "burn" ? [burnTarget(this.layout)] : this.targets();
    // Two boards lie one behind the other: a flick goes to the one that is next.
    return [burnTarget(this.layout), this.boardAim(nextBoard(this.state) ?? "board")];
  }

  /** Turn and river: opened by the hand that brings them. */
  private get opening() {
    return this.state.step === "turn" || this.state.step === "river";
  }

  private letGo(card: Card3D, v: Vec, tapped: boolean) {
    const from = { x: card.position.x, z: card.position.z };
    if (this.drawing && tapped && this.state.step === "burn") {
      this.scene.remove(card);
      card.dispose();
      this.stackDeck();
      return this.spreadStub();
    }
    // On a draw the deck is tapped once for each new card, or the card is put down in front of the dealer.
    if (this.drawing && (tapped || distance(from, this.layout.front) <= FRONT_RADIUS)) return this.lay(card);
    const speed = Math.hypot(v.x, v.z);
    // A flick goes to seats while hole cards are out, then to the burn pile or the board; a card set down goes where it lies.
    const thrown = this.dealing ? seatTargets(this.layout) : this.middle();
    const target = speed >= PITCH_SPEED ? (placeAt(from, thrown) ?? (this.dealing ? null : (aimAt(from, v, thrown) ?? (this.layout.bare ? aimAt(from, v, this.targets()) : null)))) : placeAt(from, this.targets());
    if (target) return this.play(card, (this.dealing ? placeAt(from, this.dueSeat())?.place : undefined) ?? target.place, speed);
    // Thrown from afar, not set down: how hard and how straight is said, and the card finds its seat. A hand on its way back to the deck has thought better of it.
    const { deck } = this.layout;
    const back = distance(from, deck) > CARD.h / 2 && v.x * (deck.x - from.x) + v.z * (deck.z - from.z) > 0;
    if (this.dealing && speed >= PITCH_SPEED && !back) {
      const due = nextSeat(this.state);
      const p = pitchAt(from, v, seatTargets(this.layout), due, this.tall);
      if ("landing" in p) return this.play(card, p.place, speed, false, p.landing);
      this.run({ type: "card", to: due ?? 0, wild: true });
    }
    if (this.opening && speed < PITCH_SPEED && distance(from, this.layout.front) <= FRONT_RADIUS) return this.play(card, nextBoard(this.state)!, speed, true);
    this.takeBack(card);
  }

  /** The hand's move is judged when the card leaves the fingers; where it slides is only for the eye. */
  private play(card: Card3D, place: Place, speed: number, front = false, stop?: Landing) {
    const k = [...this.placed.values()].filter((p) => p === place).length;
    const { opening } = this;
    const { mistake } = this.run({ type: "card", to: place, front, landing: stop });
    const seated = !mistake && typeof place === "number";
    const open = isBoard(place) ? opening : seated && faceUp(this.state, place, k);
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
    this.pitch(card, place, { to, level: open && isBoard(place) ? 0 : k, open }, speed, () => {
      if (mistake) this.after(160, () => this.takeBack(card));
      // Stud cards are laid in a neat row: they have to be read.
      else if (seated && this.layout.stud && this.placed.get(card) === place) this.settle(card, place, k, 180);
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

  /** The deck is needed at once: nobody waits for the cards to come together. */
  private tidyStub() {
    if (this.stub.length === 0) return;
    this.gatherStub();
    this.finishMotions();
  }

  /** The app makes the right move for the dealer; false while it has to wait. */
  auto(): boolean {
    const a = expectedAction(this.state);
    this.tidyStub();
    if (!a || this.held || (!this.stage && !["card", "tap", "point"].includes(a.type) && this.motions.length > 0)) return false;
    if (this.stage) return this.stage.auto(a);
    this.make(a);
    return true;
  }

  /** The dealer's move from the keyboard, right or wrong. */
  act(a: DealAction) {
    if (this.held || this.waiting) return;
    this.tidyStub();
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
    if (a.type === "potSize" || a.type === "rule" || a.type === "early") return this.answer(a);
    if (a.type === "muck") return this.muck(a.seat);
    if (a.type === "tuck") return void (this.flashed && this.tuck(this.flashed));
    if (a.type === "lay") return this.lay(this.takeTop());
    if (a.type === "give") return void this.give(a.seat);
    if (a.type === "apart") return void this.takeIn(a.seat, a.muck ?? false);
    if (a.type === "merge") return void this.merge();
    if (a.type === "scoop") return void this.scoop(a.from);
    if (a.type === "return") return this.giveBack(a.seat);
    if (a.type === "collect") return this.collect(a.seats);
    if (a.type === "award") return this.award(a.seats, a.seat);
    if (a.type === "push") return this.push(a);
    if (a.type === "announce" || a.type === "read" || a.type === "flash") return void this.run(a);
    if (a.type === "pass" || a.type === "count" || a.type === "change" || a.type === "halve" || a.type === "split") {
      playCardSound("chips");
      return this.endWork(a);
    }
    this.finishPile(a.type === "flip" ? FLIP : FLIP + SPREAD);
  }

  /** The pile that is pushed, if it is not in the hand yet. */
  private liftPot(a: DealAction & { type: "push" }) {
    if (this.bank.lifted().length > 0) return;
    if (standing(this.state, this.layout).length > 0) this.bank.lift("share", a.seat);
    else this.bank.lift(a.half === "low" ? "low" : a.board === 2 && secondPile(this.state) > 0 ? "second" : "pot", a.pot);
  }

  // ── Chips in front of the dealer ────────────────────────────────────────

  /** The dealer turns to the chips to be cut or changed, or looks up at the cards again. */
  workOn(on: boolean) {
    // Change that was put off is cut as it was when it was due.
    const s = changing(this.state);
    const { step, payouts, half, boardOn, over } = s;
    if (step !== "halve" && step !== "split" && step !== "change") return;
    if (on && !this.work) {
      const what = half === "low" ? "low" : step === "split" && boardOn === 2 && secondPile(this.state) > 0 ? "second" : "pot";
      const pot = payouts.at(-1)?.pot ?? 0;
      const { x, z } = this.layout.work;
      this.work = new ChipStage({
        layout: this.layout,
        rows: workRows(s),
        change: step === "change",
        // Change comes from the dealer's own chips, a pot from where it lay.
        from: step === "change" ? { x, z: z + 30 } : what === "pot" ? this.layout.pots[pot] : this.layout[what],
        // As it is set now: it may have been changed since the table was opened.
        reduced: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        screen: (v) => this.pixel(v),
        onRows: (rows, row) => this.opt.onChips(rows, row),
        onGive: () => this.act({ type: "change", seat: over!.seat, amount: cutOff(this.work!.now) }),
        wake: () => this.wake(),
      });
      this.scene.add(this.work);
      if (step === "change") this.bank.takePaid(over!.seat, this.work.paid);
      else this.bank.take(what, pot);
      playCardSound("chips");
      this.moveDeck();
      this.opt.onChips(this.work.now, 0);
    }
    this.turnTo(on);
  }

  /** A key pressed on the chips; false when it is not for them. */
  workKey(name: string): boolean {
    return this.working && this.work!.key(name);
  }

  private turnTo(on: boolean) {
    if (this.working === on) return;
    this.working = on;
    this.move(600, this.eye.lean(this.view()));
  }

  /** The chips are counted, cut or changed: those in front of the dealer go on from there. */
  private endWork(a: DealAction) {
    const before = this.state;
    const [first, second] = [0, 1].map((k) => this.work?.pileAt(k));
    this.work?.dispose();
    this.work = null;
    this.working = false;
    delete this.opt.canvas.dataset.left;
    const { state } = this.run(a);
    this.move(600, this.eye.lean(this.view()));
    this.moveDeck();
    if (a.type === "change") return this.bank.change(state, a.seat, a.amount, first ?? this.layout.work);
    this.bank.put(state, !first || a.type === "pass" ? {} : a.type === "halve" ? { pot: first, low: second, second } : before.half || before.boardOn ? { pot: first, low: first, second: first } : {});
  }

  setHint(on: boolean) {
    this.hint = on;
    this.wake();
  }

  // ── In the hand ─────────────────────────────────────────────────────────

  /** The card in the fingers follows at once; its tail trails behind the movement. */
  protected carry(h: Held) {
    if (h.what === "chips" || isPot(h.what)) return void (this.dragged(h) && this.bank.carry(h.at));
    if (isBunch(h.what)) return this.carryBunch(h);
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
    if (h.what === "flashed") return void c.position.set(h.home!.x + h.at.x - h.start.x, 1, h.home!.z + h.at.z - h.start.z);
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
}
