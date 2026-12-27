import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { getVariant } from "@/poker/variants/registry";
import { expectedAction, perform, type DealState } from "./deal";
import { dealHand, SCENARIOS } from "./scenario";
import golden from "./holdem.golden.json";

const HOLDEM = getVariant("nlhe");

/** Everything that happens in a hand dealt without a mistake, as a short fingerprint. */
function fingerprint(start: DealState): string {
  const log: unknown[] = [start.button, start.stacks];
  let s = start;
  for (let a = expectedAction(s); a; a = expectedAction(s)) {
    s = perform(s, a).state;
    log.push(a, s.step, s.street.at(-1), s.front, s.pots);
  }
  log.push(s.hands, s.board, s.won, s.stacks);
  return createHash("sha1").update(JSON.stringify(log)).digest("hex").slice(0, 12);
}

describe("hold'em next to the other games", () => {
  // Made with the code from before other games could be dealt. Changed on purpose (players, blinds …)? Update the file with the new values.
  it("is dealt, bet and paid as it was when it was the only game", () => {
    const now = Object.fromEntries(
      SCENARIOS.flatMap((kind) => [2, 3, 4, 5, 6, 7, 8].flatMap((players) => [0, 1, 2].map((n) => [`${kind}:${players}:${n}`, fingerprint(dealHand(HOLDEM, players, kind, `golden:${n}`))]))),
    );
    expect(now).toEqual(golden);
  });
});
