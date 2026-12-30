import { Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from "three";
import { CHIP, extraSpot, stackSpot, type TableLayout } from "@/dealing/layout";
import { distance, type Vec } from "@/dealing/pitch";
import { reachable, type DealState } from "@/dealing/deal";
import { betPlace, inMiddle } from "@/dealing/handSpots";
import { lowPile, secondPile, uncalled, type PotPile } from "@/dealing/showdown";
import { handful } from "@/dealing/chipWork";
import { standing } from "@/dealing/cut";
import { CHIP_KINDS, chipLook, chipShape } from "./chipKinds";

/** The table plays with the four small ones; a big pot may be cut in 25,000 chips. */
const KINDS = CHIP_KINDS.slice(0, 4);
/** The burn cards slide under the pot, so its chips stand a card's breadth above the cloth. */
const POT_LIFT = 0.16;
const GAP = 4.05;
/** Columns of a pile stand close together, the first in the middle. */
const CLUSTER: readonly Vec[] = [[0, 0], [1, 0], [0.5, -0.87], [-0.5, -0.87], [-1, 0], [-0.5, 0.87], [0.5, 0.87], [1.5, -0.87]].map(([x, z]) => ({ x: x * GAP, z: z * GAP }));
const UP = new Vector3(0, 1, 0);

type Column = { at: Vec; kinds: number[] };
const repeat = (kind: number, n: number) => Array.from({ length: n }, () => kind);

/** The fewest chips, biggest first (the bottom of a stack). */
function fewest(amount: number): number[] {
  let left = amount;
  return [3, 2, 1, 0].flatMap((k) => {
    const n = Math.floor(left / KINDS[k].value);
    left -= n * KINDS[k].value;
    return repeat(k, n);
  });
}

const cut = (kinds: number[], high: number) => Array.from({ length: Math.ceil(kinds.length / high) }, (_, i) => kinds.slice(i * high, (i + 1) * high));
const cluster = (columns: number[][]): Column[] => columns.map((kinds, i) => ({ kinds, at: CLUSTER[i % CLUSTER.length] }));
const betColumns = (amount: number) => cluster(cut(fewest(amount), 14));
/** An all-in: all the player's small change with it, the same chips that lie on the desk when it is counted. */
const allInColumns = (amount: number) => cluster(cut(handful(amount).flatMap((c) => repeat(KINDS.findIndex((k) => k.value === c.value), c.count)), 14));
const potColumns = (amount: number) => cluster([3, 2, 1, 0].flatMap((k) => cut(fewest(amount).filter((x) => x === k), 12)));

/** A player's stack keeps some small change: one column of each kind, side by side, or two by two where the seats are close together. */
function stackColumns(amount: number, out: Vec, tall: boolean): Column[] {
  let left = amount;
  return KINDS.map(({ value }, k) => {
    const next = KINDS[k + 1]?.value;
    const odd = next ? (left % next) / value : left / value;
    const n = next && left - odd * value >= next ? odd + next / value : odd;
    left -= n * value;
    const side = tall ? ((k % 2) - 0.5) * 4.2 : (k - 1.5) * 4.2;
    const back = tall ? (Math.floor(k / 2) - 0.5) * 4.1 : 0;
    return { kinds: repeat(k, n), at: { x: -out.z * side + out.x * back, z: out.x * side + out.z * back } };
  });
}

/** `share`: a winner's pile of a pot that was cut, by seat. */
type Kind = "stack" | "bet" | "extra" | "share" | PotPile;
type Key = `${Kind}:${number}`;
export type MoveFn = (ms: number, step: (u: number) => void, end?: () => void) => void;

class Pile extends Group {
  constructor(
    readonly amount: number,
    meshes: InstancedMesh[],
  ) {
    super();
    if (meshes.length > 0) this.add(...meshes);
  }
  dispose() {
    this.removeFromParent();
    for (const m of this.children) (m as InstancedMesh).dispose();
  }
}

/** A pot comes apart, or its next part to the middle, slowly enough to follow. */
const APART_MS = 650;

/** Every chip on the table. At rest it shows the hand's amounts; chips on the way are extra piles. */
export class ChipBank extends Group {
  private readonly shape = chipShape();
  private readonly looks = CHIP_KINDS.map(chipLook);
  private piles = new Map<Key, Pile>();
  /** Places whose chips are still on their way: they change when those arrive. */
  private waiting: Key[] = [];
  private landed: { pile: Pile; to: Key }[] = [];
  private held: { pile: Pile; key: Key }[] = [];
  /** The pot whose chips are being worked with in front of the dealer. */
  private away: Key | null = null;
  /** The big chip change is given for lies in front of the dealer. */
  private paid: { key: Key; at: Vec } | null = null;

  constructor(
    private readonly move: MoveFn,
    private l: TableLayout,
    private s: DealState,
  ) {
    super();
    this.show(s);
  }

  /** The table changed shape: everything goes to its new place. */
  place(l: TableLayout, paid?: Vec) {
    this.l = l;
    if (this.paid && paid) this.paid = { ...this.paid, at: paid };
    this.held = [];
    this.piles.forEach((p) => p.dispose());
    this.piles = new Map();
    this.show(this.s);
  }

  private make(columns: Column[], amount: number): Pile {
    const meshes = CHIP_KINDS.flatMap((_, k) => {
      const spots = columns.flatMap(({ at, kinds }) => kinds.flatMap((kind, i) => (kind === k ? [{ at, i }] : [])));
      if (spots.length === 0) return [];
      const mesh = new InstancedMesh(this.shape, this.looks[k], spots.length);
      spots.forEach(({ at, i }, n) => {
        // Uneven like chips put down by hand, but the same every time it is drawn.
        const wobble = (m: number) => (((i * 37 + k * 11 + m) % 9) / 9 - 0.5) * 0.16;
        mesh.setMatrixAt(n, new Matrix4().compose(new Vector3(at.x + wobble(1), CHIP.h * (i + 0.5), at.z + wobble(5)), new Quaternion().setFromAxisAngle(UP, i * 1.7 + k), new Vector3(1, 1, 1)));
      });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      return [mesh];
    });
    return new Pile(amount, meshes);
  }

  private home(key: Key): Vector3 {
    const [kind, n] = [key.split(":")[0], Number(key.split(":")[1])];
    if (this.paid?.key === key) return new Vector3(this.paid.at.x, 0, this.paid.at.z);
    // The columns of a share have their places already.
    if (kind === "share") return new Vector3();
    const p = kind === "stack" ? stackSpot(this.l, n) : kind === "bet" ? betPlace(this.l, this.s, n) : kind === "extra" ? extraSpot(this.l, n) : kind === "low" ? this.l.low : kind === "second" ? this.l.second : this.l.pots[n];
    return new Vector3(p.x, kind === "pot" ? POT_LIFT : 0, p.z);
  }

  private amounts(): [Key, number][] {
    const s = this.s;
    const extra = s.step === "return" ? uncalled(s) : null;
    // Beside the bet: what nobody called, or what is over the pot being made.
    const aside = (i: number) => (extra?.seat === i ? extra.amount : s.front[i] - reachable(s, i));
    // One big chip lies there for a smaller bet until the change is given.
    const more = (i: number) => (s.over?.seat === i ? s.over.chip - s.front[i] : 0);
    // Put off: that chip went into the pot with the bet, and the uncalled chips are still out.
    const owed = (i: number) => (s.late?.seat === i ? s.late.chip - s.late.bet : 0);
    const back = (i: number) => (s.back?.seat === i ? s.back.amount : 0);
    const inPot = s.late && s.front[s.late.seat] === 0 ? owed(s.late.seat) : 0;
    // The pot being pushed may lie in two: the high half in its place, the low half beside it; or in one part for each board.
    const now = s.payouts.at(-1)?.pot;
    const low = (k: number) => (k === now ? lowPile(s) : 0);
    const second = (k: number) => (k === now ? secondPile(s) : 0);
    const shares = standing(s, this.l);
    const cut = (k: number) => (k === now ? shares.reduce((n, p) => n + p.amount, 0) : 0);
    const all: [Key, number][] = [
      ...s.stacks.map((n, i): [Key, number] => [`stack:${i}`, n - more(i) - owed(i) - back(i)]),
      ...s.front.map((n, i): [Key, number] => [`bet:${i}`, n + more(i) - aside(i) + (n > 0 ? owed(i) : 0)]),
      ...s.front.map((_, i): [Key, number] => [`extra:${i}`, aside(i) + back(i)]),
      ...this.l.pots.map((_, k): [Key, number] => [`pot:${k}`, (s.pots[k] ?? 0) - low(k) - second(k) - cut(k) + (k === Math.max(s.pots.length - 1, 0) ? inPot : 0)]),
      ...this.l.pots.map((_, k): [Key, number] => [`low:${k}`, low(k)]),
      ...this.l.pots.map((_, k): [Key, number] => [`second:${k}`, second(k)]),
      ...s.stacks.map((_, i): [Key, number] => [`share:${i}`, shares.find((p) => p.seat === i)?.amount ?? 0]),
    ];
    return all.map(([key, amount]) => [key, key === this.away ? 0 : amount]);
  }

  /** Bring every pile that is not waiting for chips in line with the hand. */
  show(s: DealState, from: Partial<Record<Kind, Vec>> = {}) {
    const opened = s.shown.flatMap((_, i) => (inMiddle(s, i) && !inMiddle(this.s, i) ? [i] : []));
    this.s = s;
    const before = new Set(this.piles.keys());
    for (const [key, amount] of this.amounts()) {
      const old = this.piles.get(key);
      if (this.waiting.includes(key) || (key.startsWith("extra") && this.waiting.includes(`bet:${Number(key.slice(6))}`)) || (old?.amount ?? 0) === amount) continue;
      old?.dispose();
      this.piles.delete(key);
      if (amount === 0) continue;
      const pile = this.make(this.columns(key, amount), amount);
      pile.position.copy(this.home(key));
      this.piles.set(key, pile);
      this.add(pile);
      // A bet is cut, or what was beside it is the bet now: the chips slide over.
      const [kind, seat] = key.split(":") as [Kind, string];
      const beside: Key = `${kind === "extra" ? "bet" : "extra"}:${Number(seat)}`;
      if ((kind === "extra" || kind === "bet") && !old && before.has(beside)) this.slide(pile, this.home(beside), this.home(key));
      const start = from[kind];
      if (start) {
        this.slide(pile, new Vector3(start.x, 0, start.z), this.home(key), APART_MS);
        continue;
      }
      // Cut by the app: the winners' piles come out of the pot.
      if (kind === "share" && !old && before.has(`pot:${s.payouts.at(-1)!.pot}`)) {
        const own = standing(s, this.l).find((p) => p.seat === Number(seat))!;
        const pot = this.home(`pot:${s.payouts.at(-1)!.pot}`);
        this.slide(pile, new Vector3(pot.x - own.x, 0, pot.z - own.stacks[0].z), this.home(key), APART_MS);
      }
      // The top board is paid: the bottom one's part comes to the middle to be cut.
      if (kind === "pot" && s.step === "halve" && s.boardOn === 2 && before.has(`second:${Number(seat)}`)) this.slide(pile, this.home(`second:${Number(seat)}`), this.home(key), APART_MS);
      // A pot was cut: the part beside it comes out of it.
      if ((kind === "low" || kind === "second") && !old && before.has(`pot:${Number(seat)}`)) this.slide(pile, this.home(`pot:${Number(seat)}`), this.home(key), APART_MS);
    }
    for (const seat of opened) this.makeRoom(seat);
  }

  private columns(key: Key, amount: number): Column[] {
    const [kind, id] = key.split(":");
    const n = Number(id);
    if (kind === "stack") return stackColumns(amount, this.l.out[n], this.l.tall);
    if (kind === "bet" || kind === "extra") return this.betLook(n, amount);
    if (kind !== "share") return potColumns(amount);
    const own = standing(this.s, this.l).find((p) => p.seat === n)!;
    return own.stacks.map(({ value, count, z }) => ({ at: { x: own.x, z }, kinds: repeat(CHIP_KINDS.findIndex((k) => k.value === value), count) }));
  }

  /** The chips of a pot are taken in front of the dealer, to be cut there. */
  take(what: PotPile, n: number) {
    this.away = `${what}:${n}`;
    this.show(this.s);
  }

  /** The big chip of `seat` is taken in front of the dealer. */
  takePaid(seat: number, at: Vec) {
    const key: Key = `bet:${seat}`;
    const from = this.home(key);
    this.paid = { key, at };
    const pile = this.piles.get(key);
    if (pile) this.slide(pile, from, this.home(key), 420);
  }

  /** The work in front of the dealer is over: its chips go on from the places in `from`. */
  put(s: DealState, from: Partial<Record<Kind, Vec>>) {
    this.away = null;
    const paid = this.paid?.at;
    this.paid = null;
    this.show(s, { ...from, ...(paid && { bet: paid }) });
  }

  /** The change is pushed to the player. */
  change(s: DealState, seat: number, amount: number, from: Vec) {
    const pile = this.make(potColumns(amount), amount);
    pile.position.set(from.x, 0, from.z);
    this.send(pile, `stack:${seat}`, 520);
    this.put(s, {});
  }

  /** The cards of a seat were shown: its bet makes room for them. */
  private makeRoom(seat: number) {
    const pile = this.piles.get(`bet:${seat}`);
    if (!pile) return;
    const [from, to] = [pile.position.clone(), this.home(`bet:${seat}`)];
    if (from.distanceTo(to) > 0.1) this.slide(pile, from, to);
  }

  private slide(pile: Pile, from: Vector3, to: Vector3, ms = 280) {
    pile.position.copy(from);
    this.move(ms, (u) => {
      // Picked up on the way: it follows the hand.
      if (!this.held.some((h) => h.pile === pile)) pile.position.lerpVectors(from, to, 1 - (1 - u) ** 2);
    });
  }

  /** Slide a pile that no longer belongs to a place to `to`; what lies there changes when it arrives. */
  private send(pile: Pile, to: Key, ms: number, landed?: () => void) {
    this.add(pile);
    const from = pile.position.clone();
    const goal = this.home(to);
    this.waiting = [...this.waiting, to];
    this.move(
      ms,
      (u) => pile.position.lerpVectors(from, goal, 1 - (1 - u) ** 2.2),
      () => {
        this.landed = [...this.landed, { pile, to }];
        this.arrive([to]);
        landed?.();
      },
    );
  }

  /** One load has reached each of `keys`. Chips that landed stay in sight until the last load is there. */
  private arrive(keys: readonly Key[]) {
    for (const key of keys) this.waiting = this.waiting.filter((_, i) => i !== this.waiting.indexOf(key));
    const done = this.landed.filter(({ to }) => !this.waiting.includes(to));
    this.landed = this.landed.filter((x) => !done.includes(x));
    for (const { pile } of done) pile.dispose();
    this.show(this.s);
  }

  private betLook = (seat: number, amount: number) => (this.s.table.seats[seat].allIn ? allInColumns(amount) : betColumns(amount));

  /** The player puts `amount` more in front. */
  bet(s: DealState, seat: number, amount: number, landed: () => void) {
    this.s = s;
    const pile = this.make(this.betLook(seat, amount), amount);
    pile.position.copy(this.home(`stack:${seat}`));
    this.send(pile, `bet:${seat}`, 380, landed);
    this.show(s);
  }

  /** The seat whose bet lies at `p`, if it is not still on its way. */
  betAt(p: Vec): number | null {
    const near = this.s.front.flatMap((f, i) => {
      const spots = this.piles.has(`extra:${i}`) ? [betPlace(this.l, this.s, i), extraSpot(this.l, i)] : [betPlace(this.l, this.s, i)];
      const d = Math.min(...spots.map((q) => distance(p, q)));
      return ((f > 0 && reachable(this.s, i) > 0) || this.s.back?.seat === i) && d < 4.6 && !this.waiting.includes(`bet:${i}`) ? [{ i, d }] : [];
    });
    return near.length > 0 ? near.reduce((a, b) => (a.d <= b.d ? a : b)).i : null;
  }

  /** The chips beside the bet of `seat` are nearer to `p` than the bet. */
  extraAt = (p: Vec, seat: number) => this.piles.has(`extra:${seat}`) && (!this.piles.has(`bet:${seat}`) || distance(p, extraSpot(this.l, seat)) < distance(p, betPlace(this.l, this.s, seat)));

  /** The pot, or a part of one, at `p`; `share`: the winner whose pile it is. */
  potAt(p: Vec): { what: PotPile; n: number; share?: number } | null {
    const own = standing(this.s, this.l).find((o) => Math.abs(p.x - o.x) < CHIP.r + 0.5 && o.stacks.some((c) => p.z < c.z + CHIP.r + 0.5 && p.z > c.z - CHIP.r - c.count * CHIP.h));
    if (own) return { what: "pot", n: this.s.payouts.at(-1)!.pot, share: own.seat };
    const near = (["pot", "low", "second"] as const).flatMap((what) =>
      this.l.pots.flatMap((q, n) => {
        const d = distance(p, what === "pot" ? q : this.l[what]);
        return this.piles.has(`${what}:${n}`) && !this.waiting.includes(`${what}:${n}`) && d < 6.5 ? [{ what, n, d }] : [];
      }),
    );
    if (near.length === 0) return null;
    const { what, n } = near.reduce((a, b) => (b.d < a.d ? b : a));
    return { what, n };
  }

  /** Chips under the hand: they follow it until they are sent somewhere or put back. */
  lift(kind: Exclude<Kind, "stack">, n: number) {
    const key: Key = `${kind}:${n}`;
    const pile = this.piles.get(key);
    if (pile && !this.held.some((h) => h.key === key)) this.held = [...this.held, { pile, key }];
  }

  /** What nobody called is in the hand. */
  holdsExtra = () => this.held.some((h) => h.key.startsWith("extra"));

  /** The seats whose bets are in the hand. */
  lifted = () => this.held.map((h) => Number(h.key.split(":")[1]));

  carry(at: Vec) {
    this.held.forEach(({ pile, key }, i) => {
      const c = this.off(key) ?? CLUSTER[i % CLUSTER.length];
      pile.position.x += (at.x + c.x - pile.position.x) * 0.4;
      pile.position.z += (at.z + c.z - pile.position.z) * 0.4;
    });
  }

  /** From a winner's pile, which is held in its middle, to where its columns are counted from. */
  private off(key: Key): Vec | null {
    const own = key.startsWith("share") ? standing(this.s, this.l).find((p) => key === `share:${p.seat}`) : null;
    return own ? { x: -own.x, z: -(own.stacks[0].z + own.stacks[own.stacks.length - 1].z) / 2 } : null;
  }

  putBack() {
    const back = this.held.map(({ pile, key }) => ({ pile, from: pile.position.clone(), to: this.home(key) }));
    this.held = [];
    this.move(240, (u) => back.forEach(({ pile, from, to }) => pile.position.lerpVectors(from, to, 1 - (1 - u) ** 2)));
  }

  /** Let go of the held chips; from here on they are only a sight on the way to `to`. */
  private release(to: Key, ms: number) {
    const gone = this.held;
    this.held = [];
    for (const { pile, key } of gone) {
      this.piles.delete(key);
      this.send(pile, to, ms);
    }
  }

  /** The held bets go into pot `into`. A new side pot is made when they are there. */
  collect(s: DealState, into: number) {
    const pots = this.l.pots.map((_, k): Key => `pot:${k}`);
    this.waiting = [...this.waiting, ...pots];
    this.release(`pot:${into}`, 320);
    this.show(s);
    this.move(330, () => {}, () => this.arrive(pots));
  }

  /** The held chips go to the player: an uncalled bet, or what they won. */
  giveBack(s: DealState, seat: number) {
    this.release(`stack:${seat}`, 320);
    this.show(s);
  }

  /** `amount` of the held pot goes to the winner; the rest slides back. */
  pay(s: DealState, seat: number, amount: number) {
    const key = this.held[0]?.key;
    const at = this.held[0]?.pile.position.clone();
    const own = key && this.off(key);
    // The chips leave from under the hand.
    const start = at && own ? new Vector3(at.x - own.x, 0, at.z - own.z) : at;
    const share = this.make(potColumns(amount), amount);
    if (start) share.position.copy(start);
    this.held = [];
    this.send(share, `stack:${seat}`, 520);
    this.show(s);
    const rest = key && this.piles.get(key);
    // The bottom board's part is on its way there already (`show`).
    if (!rest || !at || s.step === "halve") return;
    const to = this.home(key);
    this.move(320, (u) => rest.position.lerpVectors(at, to, 1 - (1 - u) ** 2));
  }
}
