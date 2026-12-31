import { Group, Vector3 } from "three";
import { betLayer, STACKED, type Lay } from "@/dealing/betLay";
import type { DealState } from "@/dealing/deal";
import { CHIP, type TableLayout } from "@/dealing/layout";
import type { Vec } from "@/dealing/pitch";
import { playCardSound } from "./cardSound";
import { ChipSet, type Goal } from "./chipSet";
import type { Pixel } from "./chipStage";
import { clamp } from "./ease";

interface Options {
  layout: TableLayout;
  state: DealState;
  reduced: boolean;
  /** Where a spot is on the canvas (px). */
  screen: (v: Vector3) => Pixel;
  /** The hand let go of the chips, or they were laid in another way. */
  onLay: (lay: Lay) => void;
  wake: () => void;
}

/** A finger this near (px) to a chip means the bet. */
const NEAR = 40;
/** A finger that moved less than this (px) has tapped. */
const TAP = 12;
/** The hand moves this far (px) to spread a bet out all the way. */
const REACH = 150;
/** Chips pulled apart less than this lie on each other again. */
const SHUT = 0.15;
/** How slowly a chip closes in on its place (ms). */
const GLIDE = 60;

/** The bet that is read out, in the dealer's hands: pulled sideways it is spread, tapped it is cut into piles of one kind. */
export class BetStage extends Group {
  private readonly set = new ChipSet();
  private layer: ReturnType<typeof betLayer>;
  private lay = STACKED;
  private held: { pointer: number; from: Pixel; far: number; moved: boolean } | null = null;
  private drawn = 0;

  constructor(private readonly opt: Options) {
    super();
    this.layer = betLayer(opt.layout, opt.state);
    this.add(this.set);
    this.build();
  }

  private build() {
    this.set.build(this.layer.stacks.map(({ value, count }) => ({ value, left: count, piles: [] })), this.goals());
  }

  /** The table changed shape. */
  place(l: TableLayout) {
    this.held = null;
    this.layer = betLayer(l, this.opt.state);
    this.build();
  }

  private goals = (): Goal[][] => this.layer.chips(this.lay).map((row) => row.map(({ x, y, z, lean }) => ({ at: new Vector3(x, y, z), lean })));

  /** What has to be in sight: both ends of the line. */
  spots = (): Vec[] => {
    const { x, z } = this.layer.middle(this.lay);
    const half = this.layer.width(this.lay) / 2;
    return [{ x: x - half, z }, { x: x + half, z }];
  };

  private arrange(lay: Lay) {
    this.lay = lay;
    this.set.aim(this.goals());
    this.opt.wake();
  }

  /** The buttons do the same as the fingers. */
  toggle(what: "cut" | "spread") {
    playCardSound(what === "cut" ? "cut" : "chips");
    navigator.vibrate?.(12);
    this.arrange(what === "cut" ? { cut: !this.lay.cut, far: 0 } : { ...this.lay, far: this.lay.far > 0 ? 0 : 1 });
    this.opt.onLay(this.lay);
  }

  press(pointer: number, p: Pixel): boolean {
    const near = this.goals().flat().some(({ at }) => {
      const c = this.opt.screen(at);
      return Math.hypot(c.x - p.x, c.y - p.y) < NEAR;
    });
    if (this.held || !near) return false;
    this.held = { pointer, from: p, far: this.lay.far, moved: false };
    return true;
  }

  drag(pointer: number, p: Pixel) {
    const h = this.held;
    if (!h || h.pointer !== pointer) return;
    const way = p.x - h.from.x;
    h.moved ||= Math.hypot(way, p.y - h.from.y) >= TAP;
    if (!h.moved) return;
    // A stack is spread to either side; what lies spread is pushed together to the left.
    this.arrange({ ...this.lay, far: clamp(h.far === 0 ? Math.abs(way) / REACH : h.far + way / REACH) });
  }

  release(pointer: number, cancelled = false) {
    const h = this.held;
    if (!h || h.pointer !== pointer) return;
    this.held = null;
    if (!h.moved && !cancelled) return this.toggle("cut");
    this.arrange({ ...this.lay, far: cancelled ? h.far : this.lay.far < SHUT ? 0 : this.lay.far });
    if (!cancelled) playCardSound("chips");
    this.opt.onLay(this.lay);
  }

  /** Whether anything still moves. */
  step(now: number): boolean {
    const ms = this.drawn ? now - this.drawn : 1000 / 60;
    this.drawn = now;
    const moving = this.set.step(now, this.opt.reduced ? 1 : 1 - Math.exp(-ms / GLIDE)).far > 0.02;
    if (!moving) this.drawn = 0;
    return moving;
  }

  /** For tests that use a real pointer: how the bet lies, and where its first chip is. */
  tell(data: DOMStringMap) {
    data.lay = `${this.lay.cut ? "cut" : "whole"},${this.lay.far.toFixed(2)}`;
    const p = this.opt.screen(this.goals()[0][0].at.clone().setY(CHIP.h));
    data.chipAt = `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  }

  dispose() {
    this.set.dispose();
    this.removeFromParent();
  }
}
