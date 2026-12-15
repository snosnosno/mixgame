// Runs after `next build`, before build-sw: on Windows the export writes the router's prefetch files
// (__next.games.$d$variant.__PAGE__.txt) as folders (__next.games\$d$variant\__PAGE__.txt), because
// Next joins the segment path with the platform separator and only turns "/" into ".". The client asks
// for the dotted name, so those pages 404. This gives them the names a Linux build writes; elsewhere it
// finds nothing to do.
// shortcut: works around Next 16.5 on Windows; drop it once `next build` there writes no __next.* folders.
// Usage: node scripts/fix-segment-names.mjs [outDir]
import { existsSync } from "node:fs";
import { readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";

const out = process.argv[2] ?? join(import.meta.dirname, "..", "out");

/** Files under dir, as their path parts below it. */
async function* files(dir, parts = []) {
  for (const entry of await readdir(join(dir, ...parts), { withFileTypes: true })) {
    if (entry.isDirectory()) yield* files(dir, [...parts, entry.name]);
    else yield [...parts, entry.name];
  }
}

async function fix(dir) {
  let moved = 0;
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const path = join(dir, entry.name);
    if (!entry.name.startsWith("__next.")) {
      moved += await fix(path);
      continue;
    }
    for await (const parts of files(path)) {
      const to = join(dir, [entry.name, ...parts].join("."));
      // Never two files for one name: stop rather than keep either one silently.
      if (existsSync(to)) throw new Error(`fix-segment-names: ${to} is already there`);
      await rename(join(path, ...parts), to);
      moved += 1;
    }
    await rm(path, { recursive: true });
  }
  return moved;
}

const moved = await fix(out);
if (moved > 0) console.log(`segment files: ${moved} renamed to their dotted names`);
