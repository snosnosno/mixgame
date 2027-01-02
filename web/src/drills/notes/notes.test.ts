import { describe, expect, it } from "vitest";
import { createRng } from "@/poker/core/rng";
import { APT_HOUSE_RULES, resolveHouseRules } from "@/poker/rules/houseRules";
import { getVariant } from "@/poker/variants/registry";
import { drillFor } from "../registry";
import { examPlan } from "../exam/exam";
import { addMiss, capNotes, dealNote, dueNotes, isPlayableNote, nextDue, NOTE_MAX, noteSession, solveNote, sanitizeNotes, type NoteQuestion } from "./notes";

const now = new Date("2026-12-21T10:00:00Z");
const q = (seed: string, extra: Partial<NoteQuestion> = {}): NoteQuestion => ({ variant: "plo", drill: "showdown", seed, players: 4, ...extra });

describe("missed-question notebook", () => {
  it("deals the very question the practice dealt, house rule and blind included", () => {
    const plo = getVariant("plo");
    const asPlayed = drillFor(plo, "potLimit")!.generate(plo, createRng("abc:3"), { players: 5, rules: APT_HOUSE_RULES, bigBlind: 200 });
    expect(dealNote({ variant: "plo", drill: "potLimit", seed: "abc:3", players: 5, bb: 200 })).toEqual(asPlayed);

    const sd = getVariant("shortdeck");
    const rules = resolveHouseRules({ shortDeck: { flushBeatsFullHouse: false, tripsBeatStraight: false } });
    const asPlayedSd = drillFor(sd, "showdown")!.generate(sd, createRng("x:1"), { players: 6, rules });
    expect(dealNote({ variant: "shortdeck", drill: "showdown", seed: "x:1", players: 6, sd: "00" })).toEqual(asPlayedSd);
  });

  it("deals an exam question the same way the exam did", () => {
    const seg = examPlan("K7MQ2XRA").segments[0];
    const spec = getVariant(seg.variant);
    const asPlayed = drillFor(spec, seg.drill)!.generate(spec, createRng(`${seg.seed}:2`), { players: seg.players, rules: APT_HOUSE_RULES });
    expect(dealNote({ variant: seg.variant, drill: seg.drill, seed: `${seg.seed}:2`, players: seg.players })).toEqual(asPlayed);
  });

  it("a repeat miss counts again and moves to the back", () => {
    let notes = addMiss([], q("a:1"), now);
    notes = addMiss(notes, q("b:1"), now);
    notes = addMiss(notes, q("a:1"), new Date("2026-12-22T10:00:00Z"));
    expect(notes.map((n) => [n.seed, n.misses])).toEqual([
      ["b:1", 1],
      ["a:1", 2],
    ]);
    expect(notes[1].at).toBe("2026-12-22T10:00:00.000Z");
    // Same seed but another player count is another question.
    expect(addMiss(notes, q("a:1", { players: 5 }), now)).toHaveLength(3);
  });

  it("keeps the newest NOTE_MAX and reviews the oldest first", () => {
    let notes = Array.from({ length: NOTE_MAX + 5 }, (_, i) => q(`s${i}:1`)).reduce((n, x) => addMiss(n, x, now), [] as ReturnType<typeof addMiss>);
    expect(notes).toHaveLength(NOTE_MAX);
    expect(notes[0].seed).toBe("s5:1");
    notes = notes.slice(0, 12);
    expect(noteSession(notes, "2026-12-21").map((n) => n.seed)).toEqual(notes.slice(0, 10).map((n) => n.seed));
  });

  it("brings a right one back after 1 and 3 days and takes it out the third time", () => {
    let notes = addMiss(addMiss([], q("a:1"), now), q("b:1"), now);
    notes = solveNote(notes, q("a:1"), "2026-12-30");
    expect(notes[0]).toMatchObject({ seed: "a:1", step: 1, due: "2026-12-31" });
    expect(dueNotes(notes, "2026-12-30").map((n) => n.seed)).toEqual(["b:1"]);
    expect(nextDue(notes, "2026-12-30")).toBe("2026-12-31");
    // Ahead of its day a right answer changes nothing.
    expect(solveNote(notes, q("a:1"), "2026-12-30")).toEqual(notes);
    notes = solveNote(notes, q("a:1"), "2026-12-31");
    expect(notes[0]).toMatchObject({ step: 2, due: "2027-01-03" });
    expect(nextDue(notes, "2027-01-03")).toBeNull();
    // Later than its day is fine too.
    expect(solveNote(notes, q("a:1"), "2027-01-20").map((n) => n.seed)).toEqual(["b:1"]);
  });

  it("starts over on a miss", () => {
    const notes = addMiss(solveNote(addMiss([], q("a:1"), now), q("a:1"), "2026-12-21"), q("a:1"), now);
    expect(notes).toEqual([{ ...q("a:1"), at: now.toISOString(), misses: 2 }]);
  });

  it("with nothing due, practises ahead from the nearest day", () => {
    const rest = (seed: string, due: string) => ({ ...q(seed), at: now.toISOString(), misses: 1, step: 1, due });
    const notes = [rest("a:1", "2027-01-09"), rest("b:1", "2027-01-05")];
    expect(noteSession(notes, "2027-01-02").map((n) => n.seed)).toEqual(["b:1", "a:1"]);
    expect(noteSession(notes, "2027-01-05").map((n) => n.seed)).toEqual(["b:1"]);
  });

  it("when full, lets go of the ones known best first", () => {
    const full = Array.from({ length: NOTE_MAX + 1 }, (_, i) => ({ ...q(`s${i}:1`), at: now.toISOString(), misses: 1, ...(i === 50 && { step: 1, due: "2027-01-05" }) }));
    const kept = capNotes(full);
    expect(kept).toHaveLength(NOTE_MAX);
    expect(kept.some((n) => n.seed === "s50:1")).toBe(false);
    expect(kept[0].seed).toBe("s0:1");
  });

  it("drops entries a later version can't deal, and anything malformed", () => {
    expect(isPlayableNote(q("a:1"))).toBe(true);
    expect(isPlayableNote(q("a:1", { variant: "o8" }))).toBe(false);
    expect(isPlayableNote(q("a:1", { players: 1 }))).toBe(false);
    expect(isPlayableNote(q("a:1", { sd: "2x" }))).toBe(false);
    expect(isPlayableNote({ variant: "plo", drill: "potLimit", seed: "a:1", players: 4, bb: 7 })).toBe(false);
    expect(sanitizeNotes("nope")).toEqual([]);
    expect(sanitizeNotes([null, { variant: "plo" }, { ...q("a:1"), at: "x", misses: -2 }, { ...q("b:1"), at: now.toISOString(), misses: 3, extra: 1 }])).toEqual([
      { ...q("a:1"), at: new Date(0).toISOString(), misses: 1 },
      { ...q("b:1"), at: now.toISOString(), misses: 3 },
    ]);
    const saved = { ...q("c:1"), at: now.toISOString(), misses: 1 };
    expect(sanitizeNotes([{ ...saved, step: 2, due: "2027-01-03" }, { ...saved, step: 9, due: "2027-01-03" }, { ...saved, step: 1, due: "soon" }, { ...saved, due: "2027-01-03" }])).toEqual([{ ...saved, step: 2, due: "2027-01-03" }, saved, saved, saved]);
  });
});
