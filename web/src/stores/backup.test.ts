import { describe, expect, it } from "vitest";
import { NOTE_MAX, type NoteEntry } from "@/drills/notes/notes";
import { isEmptyBackup, mergeBackup, packBackup, readBackup, type Backup } from "./backup";
import type { DailyRecord, DrillRecord, ExamRecord } from "./records";

const at = (day: number) => `2027-01-0${day}T10:00:00.000Z`;
const rec = (r: Partial<DrillRecord>): DrillRecord => ({ best: {}, plays: 1, correct: 1, total: 2, lastPlayed: at(1), ...r });
const day = (d: Partial<DailyRecord>): DailyRecord => ({ date: "2027-01-01", mix: "dealersChoice", score: 10, total: 21, ms: 60_000, plays: 1, at: at(1), ...d });
const note = (n: Partial<NoteEntry>): NoteEntry => ({ variant: "plo", drill: "showdown", seed: "a:1", players: 4, at: at(1), misses: 1, ...n });
const exam = (e: Partial<ExamRecord>): ExamRecord => ({ seed: "K7MQ2XRA", right: 17, questions: 20, at: at(1), ...e });
const empty: Backup = { records: {}, daily: {}, exams: [], notes: [] };

const phone: Backup = {
  records: {
    "plo/showdown": rec({ best: { 4: 12, 6: 3 }, plays: 9, correct: 80, total: 90, tags: { kicker: { seen: 5, wrong: 2 } }, bestStreak: 7 }),
    "nlhe/noLimit": rec({}),
  },
  daily: { "2027-01-01/dealersChoice": day({}) },
  exams: [exam({})],
  notes: [note({}), note({ seed: "b:2", at: at(2) })],
};

describe("records file", () => {
  it("comes back as it was saved", () => {
    const back = readBackup(packBackup(phone, new Date(at(3))));
    expect(back).toEqual(phone);
    expect(mergeBackup(empty, back!)).toEqual(phone);
  });

  it("changes nothing when loaded onto the device it came from, however often", () => {
    const once = mergeBackup(phone, phone);
    expect(once).toEqual(phone);
    expect(mergeBackup(once, phone)).toEqual(phone);
  });

  it("keeps the fuller record of a drill and the best of both", () => {
    const pc: Backup = { ...empty, records: { "plo/showdown": rec({ best: { 4: 15 }, plays: 3, correct: 20, total: 30, lastPlayed: at(4), perfects: 1 }), "razz/showdown": rec({}) } };
    for (const merged of [mergeBackup(phone, pc), mergeBackup(pc, phone)]) {
      expect(merged.records["plo/showdown"]).toEqual({ best: { 4: 15, 6: 3 }, plays: 9, correct: 80, total: 90, tags: { kicker: { seen: 5, wrong: 2 } }, lastPlayed: at(4), bestStreak: 7, perfects: 1 });
      expect(Object.keys(merged.records).sort()).toEqual(["nlhe/noLimit", "plo/showdown", "razz/showdown"]);
    }
  });

  it("joins the exams: the first result of a number stands", () => {
    const pc: Backup = { ...empty, exams: [exam({ seed: "AAAA2222", at: at(2) }), exam({ right: 20, at: at(3) })] };
    for (const merged of [mergeBackup(phone, pc), mergeBackup(pc, phone)]) expect(merged.exams).toEqual([exam({}), exam({ seed: "AAAA2222", at: at(2) })]);
  });

  it("keeps the better daily run", () => {
    const pc: Backup = { ...empty, daily: { "2027-01-01/dealersChoice": day({ score: 12, ms: 90_000, plays: 3, at: at(2) }) } };
    for (const merged of [mergeBackup(phone, pc), mergeBackup(pc, phone)]) expect(merged.daily["2027-01-01/dealersChoice"]).toEqual(day({ score: 12, ms: 90_000, plays: 3, at: at(2) }));
  });

  it("joins the notebooks without doubles, newest kept", () => {
    const pc: Backup = { ...empty, notes: [note({ at: at(3), misses: 4 }), ...Array.from({ length: NOTE_MAX }, (_, i) => note({ seed: `c:${i}`, at: at(2) }))] };
    const { notes } = mergeBackup(phone, pc);
    expect(notes).toHaveLength(NOTE_MAX);
    expect(notes.at(-1)).toEqual(note({ at: at(3), misses: 4 }));
  });

  it("keeps the review days of the later miss, or the further one after the same miss", () => {
    const rested = note({ step: 1, due: "2027-01-05" });
    const further = note({ step: 2, due: "2027-01-08" });
    const missed = note({ at: at(4), misses: 2 });
    const join = (a: NoteEntry, b: NoteEntry) => mergeBackup({ ...empty, notes: [a] }, { ...empty, notes: [b] }).notes;
    for (const [a, b, want] of [[rested, further, further], [further, missed, missed]] as const) {
      expect(join(a, b)).toEqual([want]);
      expect(join(b, a)).toEqual([want]);
    }
  });

  it("refuses files that are not ours and drops damaged parts", () => {
    for (const text of ["", "hello", "null", "[]", "{}", JSON.stringify({ state: { records: {} }, version: 2 }), packBackup(phone, new Date()).replace('"version":1', '"version":2')]) expect(readBackup(text)).toBeNull();
    const bad = readBackup(JSON.stringify({ app: "dealer-master-records", version: 1, records: { "plo/showdown": { plays: "x" }, __proto__x: 1 }, daily: 3, notes: [{ variant: "nope" }] }))!;
    expect(isEmptyBackup(bad)).toBe(true);
    expect(readBackup("\uFEFF" + packBackup(phone, new Date()))).toEqual(phone);
  });
});
