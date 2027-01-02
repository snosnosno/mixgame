/**
 * An unfinished round, kept on the device: it was paid for, so going back, a reload or a closed tab must not
 * lose it (the same rule as for a hand being dealt). Only the seed and the answers are kept: the questions
 * are dealt again from the seed.
 */
export interface SavedAnswer {
  a: unknown;
  /** How it was judged: a question that is judged otherwise now is not the one that was answered. */
  right: boolean;
}

export interface RoundSetup {
  players: number;
  bigBlind: number | null;
  /** Short deck house rules (encodeShortDeck), unless the default ones. */
  sd?: string;
  /** Without the clock: a fixed number of questions. */
  untimed: boolean;
  /** The type of question practised more (drills/focus.ts). */
  focus?: string;
  /** Seconds left on the clock. */
  remaining: number;
}

export interface SavedRound {
  seed: string;
  answers: readonly SavedAnswer[];
  /** When it was played last (ms). */
  at: number;
  /** Today's mix: the time taken so far. */
  ms?: number;
  /** An exam and the mix have none: the seed says it all. */
  setup?: RoundSetup;
}

/** Another one whenever questions are dealt otherwise from the same seed. */
const VERSION = 1;
export const KEPT_MS = 7 * 86_400_000;
const MOST_ANSWERS = 500;

export const roundKey = (name: string) => `mixgame-round:${name}`;

const isCount = (n: unknown, most: number): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= most;

export const pack = (r: SavedRound) => JSON.stringify({ v: VERSION, ...r });

/** What was saved, or null when it is broken, of an older app, or too old. */
export function unpack(text: string | null, now: number): SavedRound | null {
  try {
    const raw = JSON.parse(text ?? "null");
    if (raw?.v !== VERSION || typeof raw.seed !== "string" || typeof raw.at !== "number" || !(now - raw.at < KEPT_MS)) return null;
    if (!Array.isArray(raw.answers) || raw.answers.length > MOST_ANSWERS || !raw.answers.every((x: SavedAnswer) => typeof x?.right === "boolean")) return null;
    const round: SavedRound = { seed: raw.seed, at: raw.at, answers: raw.answers.map(({ a, right }: SavedAnswer) => ({ a, right })), ...(isCount(raw.ms, KEPT_MS) && { ms: raw.ms }) };
    if (raw.setup === undefined) return round;
    const s = raw.setup;
    if (!isCount(s?.players, 10) || !(s.bigBlind === null || isCount(s.bigBlind, 1e9)) || !isCount(s.remaining, 3600) || typeof s.untimed !== "boolean") return null;
    return { ...round, setup: { players: s.players, bigBlind: s.bigBlind, untimed: s.untimed, remaining: s.remaining, ...(typeof s.sd === "string" ? { sd: s.sd } : {}), ...(typeof s.focus === "string" ? { focus: s.focus } : {}) } };
  } catch {
    return null;
  }
}

/** Deals every answered question again and gives it its answer; null when one is not judged as it was. */
export function replay<P extends { a: unknown }>(answers: readonly SavedAnswer[], deal: (i: number) => P, judge: (p: P) => boolean | null): P[] | null {
  try {
    const log = answers.map(({ a }, i) => ({ ...deal(i), a }));
    return log.every((p, i) => judge(p) === answers[i].right) ? log : null;
  } catch {
    return null;
  }
}

export function loadRound(name: string): SavedRound | null {
  try {
    return unpack(localStorage.getItem(roundKey(name)), Date.now());
  } catch {
    return null;
  }
}

/** Null: it is over. */
export function saveRound(name: string, r: Omit<SavedRound, "at"> | null) {
  try {
    if (r) localStorage.setItem(roundKey(name), pack({ ...r, at: Date.now() }));
    else localStorage.removeItem(roundKey(name));
  } catch {
    // Storage is full or blocked: the round goes on, it is only not kept.
  }
}
