import { useSettings } from "@/stores/settings";

/** Paper, chips and a knuckle on felt, made from filtered noise (no audio files): each sound is a list of short brushes. */
export type CardSound = "pick" | "pitch" | "land" | "flip" | "spread" | "knock" | "chip" | "chips" | "level" | "cut" | "rub" | "riffle" | "square";

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

interface Brush {
  at: number;
  dur: number;
  from: number;
  to: number;
  gain: number;
}
const brushes: Record<CardSound, readonly Brush[]> = {
  pick: [{ at: 0, dur: 0.035, from: 5200, to: 3800, gain: 0.1 }],
  pitch: [
    { at: 0, dur: 0.03, from: 6500, to: 4200, gain: 0.26 },
    { at: 0.02, dur: 0.2, from: 3600, to: 1300, gain: 0.13 },
  ],
  land: [
    { at: 0, dur: 0.03, from: 1700, to: 800, gain: 0.2 },
    { at: 0.01, dur: 0.07, from: 2600, to: 1500, gain: 0.06 },
  ],
  flip: [
    { at: 0, dur: 0.05, from: 2500, to: 5200, gain: 0.16 },
    { at: 0.07, dur: 0.045, from: 2000, to: 900, gain: 0.32 },
  ],
  spread: [
    { at: 0, dur: 0.16, from: 3800, to: 2000, gain: 0.13 },
    { at: 0.09, dur: 0.12, from: 4200, to: 2200, gain: 0.1 },
  ],
  knock: [
    { at: 0, dur: 0.09, from: 190, to: 90, gain: 1 },
    { at: 0, dur: 0.02, from: 900, to: 500, gain: 0.25 },
  ],
  rub: [{ at: 0, dur: 0.14, from: 2400, to: 1500, gain: 0.09 }],
  riffle: [{ at: 0, dur: 0.022, from: 3400, to: 1900, gain: 0.2 }],
  square: [
    { at: 0, dur: 0.12, from: 4200, to: 2000, gain: 0.14 },
    { at: 0.12, dur: 0.05, from: 1500, to: 700, gain: 0.3 },
  ],
  chip: [{ at: 0, dur: 0.03, from: 5600, to: 4300, gain: 0.18 }],
  // The last chip of a round makes the piles level: a fuller click.
  level: [
    { at: 0, dur: 0.03, from: 5000, to: 3600, gain: 0.3 },
    { at: 0.008, dur: 0.06, from: 760, to: 340, gain: 0.45 },
  ],
  // The rest of the stack drops off the pile: a click, then its weight on the felt.
  cut: [
    { at: 0, dur: 0.02, from: 6200, to: 4600, gain: 0.34 },
    { at: 0.028, dur: 0.03, from: 4300, to: 3000, gain: 0.26 },
    { at: 0.03, dur: 0.06, from: 420, to: 180, gain: 0.5 },
  ],
  chips: [0, 0.05, 0.09, 0.16, 0.21, 0.3].map((at) => ({ at, dur: 0.03, from: 5600, to: 4300, gain: 0.16 })),
};

export function playCardSound(name: CardSound) {
  if (!useSettings.getState().sound) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    // No two cards sound the same.
    const vary = 0.9 + Math.random() * 0.2;
    for (const b of brushes[name]) {
      const t = ctx.currentTime + b.at;
      const src = ctx.createBufferSource();
      src.buffer = noise;
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.Q.value = 0.8;
      band.frequency.setValueAtTime(b.from * vary, t);
      band.frequency.exponentialRampToValueAtTime(b.to * vary, t + b.dur);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(b.gain, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + b.dur);
      src.connect(band).connect(gain).connect(ctx.destination);
      src.start(t, Math.random() * 0.2, b.dur + 0.02);
    }
  } catch {
    // Audio is optional; ignore browsers that block it.
  }
}
