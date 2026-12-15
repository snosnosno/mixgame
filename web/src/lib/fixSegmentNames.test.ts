import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const script = join(__dirname, "..", "..", "scripts", "fix-segment-names.mjs");
let out = "";
afterEach(() => rmSync(out, { recursive: true, force: true }));

describe("fix-segment-names", () => {
  it("gives the prefetch files written as folders their dotted names", () => {
    out = mkdtempSync(join(tmpdir(), "segments-"));
    mkdirSync(join(out, "games", "__next.games", "$d$variant"), { recursive: true });
    writeFileSync(join(out, "games", "__next.games", "$d$variant", "__PAGE__.txt"), "page");
    writeFileSync(join(out, "games", "__next._tree.txt"), "tree");
    execFileSync(process.execPath, [script, out]);
    expect(readdirSync(join(out, "games")).sort()).toEqual(["__next._tree.txt", "__next.games.$d$variant.__PAGE__.txt"]);
  });

  it("stops rather than overwrite a file already there", () => {
    out = mkdtempSync(join(tmpdir(), "segments-"));
    mkdirSync(join(out, "__next.a"), { recursive: true });
    writeFileSync(join(out, "__next.a", "b.txt"), "new");
    writeFileSync(join(out, "__next.a.b.txt"), "old");
    expect(() => execFileSync(process.execPath, [script, out], { stdio: "pipe" })).toThrow();
  });
});
