"use client";

import { useSettings } from "@/stores/settings";

/** Short synthesized sound effects (no audio files to download). */
export type SoundName = "correct" | "wrong" | "pot" | "tick" | "chip" | "combo" | "fanfare";

let ctx: AudioContext | null = null;

const patterns: Record<SoundName, [freq: number, start: number, dur: number][]> = {
  correct: [
    [660, 0, 0.09],
    [880, 0.09, 0.14],
  ],
  wrong: [
    [220, 0, 0.12],
    [165, 0.12, 0.18],
  ],
  pot: [
    [523, 0, 0.07],
    [659, 0.07, 0.07],
    [784, 0.14, 0.12],
  ],
  tick: [[1000, 0, 0.03]],
  // Clay chips clacking: a few high, very short, out-of-tune notes.
  chip: [
    [3100, 0, 0.025],
    [4650, 0.006, 0.02],
    [2450, 0.035, 0.03],
  ],
  // A streak milestone (3, 5, 10 … right in a row).
  combo: [
    [784, 0, 0.07],
    [988, 0.07, 0.07],
    [1175, 0.14, 0.07],
    [1568, 0.21, 0.16],
  ],
  // Results with a new best, a rank up or a new badge.
  fanfare: [
    [523, 0, 0.1],
    [659, 0.1, 0.1],
    [784, 0.2, 0.1],
    [1047, 0.3, 0.28],
  ],
};

export function playSound(name: SoundName) {
  if (typeof window === "undefined" || !useSettings.getState().sound) return;
  try {
    ctx ??= new AudioContext();
    const now = ctx.currentTime;
    for (const [freq, start, dur] of patterns[name]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(0.15, now + start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    }
  } catch {
    // Audio is optional; ignore browsers that block it.
  }
}
