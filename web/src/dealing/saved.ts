import { getVariant } from "@/poker/variants/registry";
import { ROUND, type CountNote } from "./chipWork";
import { expectedAction, NOTHING_LEFT, type DealState } from "./deal";
import { isDealt, type Dealt } from "./games";
import type { Note } from "./report";
import { playOut } from "./scenario";
import { PREP } from "./shuffle";

/** The hand on the table, kept on the device after every move: it was paid for, so a reload or a closed tab must not lose it (user decision 2026-12-30). */
export interface SavedHand {
  game: Dealt;
  /** Which kind of hand was asked for. */
  kind: string;
  state: DealState;
  notes: readonly Note[];
  /** How long it has been dealt. */
  ms: number;
}
/** A round of counting chips; the stack being counted is drawn again. */
export interface SavedCount {
  counted: readonly CountNote[];
}
export type Saved = SavedHand | SavedCount;

export const SAVED_KEY = "dealing-hand";
/** Another one whenever `DealState` changes: hands of an older app are let go. */
const VERSION = 1;

/** The game itself is not saved, only its name. */
export function pack(saved: Saved): string {
  return JSON.stringify({ v: VERSION, ...("state" in saved ? { ...saved, state: { ...saved.state, spec: undefined } } : saved) });
}

/** What was saved, or null when it is of an older app, broken, or already over. */
export function unpack(text: string | null): Saved | null {
  try {
    const raw = JSON.parse(text ?? "null");
    if (raw?.v !== VERSION) return null;
    if (Array.isArray(raw.counted)) return raw.counted.length <= ROUND ? { counted: raw.counted } : null;
    if (!isDealt(raw.game) || !Array.isArray(raw.notes) || typeof raw.ms !== "number") return null;
    let state: DealState = { ...NOTHING_LEFT, ...raw.state, spec: getVariant(raw.game) };
    // How washed cards lay is not kept: they are washed again.
    if (PREP[state.prep] === "gather") state = { ...state, prep: state.prep - 1, step: PREP[state.prep - 1] };
    // Whatever happened to it on the device, it has to come to an end.
    if (!expectedAction(state) || playOut(state).step !== "done") return null;
    return { game: raw.game, kind: String(raw.kind), state, notes: raw.notes, ms: raw.ms };
  } catch {
    return null;
  }
}

export function loadHand(): Saved | null {
  try {
    return unpack(localStorage.getItem(SAVED_KEY));
  } catch {
    return null;
  }
}
/** Null: it is over. */
export function saveHand(saved: Saved | null) {
  try {
    if (saved) localStorage.setItem(SAVED_KEY, pack(saved));
    else localStorage.removeItem(SAVED_KEY);
  } catch {
    // Storage is full or blocked: the hand goes on, it is only not kept.
  }
}
