import { capNotes, noteKey, sanitizeNotes, type NoteEntry } from "@/drills/notes/notes";
import { applyDaily, joinExams, pruneDaily, sanitizePersisted, type DailyRecord, type DrillRecord, type ExamRecord } from "./records";

/**
 * Practice records as a file, to keep or to move to another device (they are saved in this browser
 * only). Credits and settings are left out: credits move with the account or the recovery code.
 */
export interface Backup {
  records: Record<string, DrillRecord>;
  daily: Record<string, DailyRecord>;
  exams: ExamRecord[];
  notes: NoteEntry[];
}

const APP = "dealer-master-records";
const VERSION = 1;
/** Far above any real file; stops a wrong pick (a video …) from being read whole. */
export const BACKUP_MAX_BYTES = 2_000_000;

/** A .txt: phones share and open it from any app, which many refuse for .json. */
export const backupFileName = (date: string) => `dealer-master-records-${date}.txt`;

export const packBackup = ({ records, daily, exams, notes }: Backup, at: Date): string => JSON.stringify({ app: APP, version: VERSION, at: at.toISOString(), records, daily, exams, notes });

export const isEmptyBackup = (b: Backup) => Object.keys(b.records).length === 0 && Object.keys(b.daily).length === 0 && b.exams.length === 0 && b.notes.length === 0;

/** The records in a file, well-formed parts only; null when it is not one of ours or a later version's. */
export function readBackup(text: string): Backup | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    return null;
  }
  if (typeof raw !== "object" || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (r.app !== APP || r.version !== VERSION) return null;
  const { records = {}, daily = {}, exams = [] } = sanitizePersisted({ records: r.records, daily: r.daily, exams: r.exams });
  return { records, daily, exams, notes: sanitizeNotes(r.notes) };
}

/**
 * One drill's record on two devices. The one with more plays is kept rather than the sum: the file may
 * hold the very plays this device already has, and loading it twice must change nothing.
 */
function mergeRecord(a: DrillRecord, b: DrillRecord): DrillRecord {
  const more = b.plays > a.plays ? b : a;
  const best = { ...a.best };
  for (const [n, v] of Object.entries(b.best)) best[Number(n)] = Math.max(best[Number(n)] ?? 0, v);
  const bestStreak = Math.max(a.bestStreak ?? 0, b.bestStreak ?? 0);
  const perfects = Math.max(a.perfects ?? 0, b.perfects ?? 0);
  const last = [a.lastPlayed, b.lastPlayed].filter((x): x is string => !!x).sort().at(-1) ?? null;
  return { ...more, best, lastPlayed: last, ...(bestStreak > 0 && { bestStreak }), ...(perfects > 0 && { perfects }) };
}

const mergeDaily = (a: DailyRecord, b: DailyRecord): DailyRecord => ({
  ...applyDaily(a, { ...b, at: new Date(a.at > b.at ? a.at : b.at) }).record,
  plays: Math.max(a.plays, b.plays),
});

/** Union of two maps, `both` deciding the keys they share. */
function union<T>(a: Record<string, T>, b: Record<string, T>, both: (a: T, b: T) => T): Record<string, T> {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = Object.hasOwn(a, k) ? both(a[k], v) : v;
  return out;
}

/** The later miss of the two, or after the same miss the one answered right more often since. */
const fresher = (a: NoteEntry, b: NoteEntry) => (a.at !== b.at ? (a.at > b.at ? a : b) : (b.step ?? 0) > (a.step ?? 0) ? b : a);

/** Adds a file's records to this device's. Nothing here is lost or counted twice. */
export function mergeBackup(here: Backup, file: Backup): Backup {
  const notes = new Map(here.notes.map((n) => [noteKey(n), n]));
  for (const n of file.notes) {
    const old = notes.get(noteKey(n));
    notes.set(noteKey(n), old ? { ...fresher(old, n), misses: Math.max(old.misses, n.misses) } : n);
  }
  return {
    records: union(here.records, file.records, mergeRecord),
    daily: pruneDaily(union(here.daily, file.daily, mergeDaily)),
    exams: joinExams(here.exams, file.exams),
    notes: capNotes([...notes.values()].sort((a, b) => a.at.localeCompare(b.at))),
  };
}
