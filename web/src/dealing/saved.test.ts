import { describe, expect, it } from "vitest";
import { getVariant } from "@/poker/variants/registry";
import { expectedAction, perform, withPrep, type DealState } from "./deal";
import { DEALT } from "./games";
import { pack, unpack, type SavedHand } from "./saved";
import { dealHand, playOut, SCENARIOS } from "./scenario";
import { PREP } from "./shuffle";

const back = (state: DealState, game: (typeof DEALT)[number]) => unpack(pack({ game, kind: "any", state, notes: [], ms: 5 })) as SavedHand | null;

describe("a saved hand", () => {
  it.each(DEALT)("%s: can be taken up again after any move, and ends the same", (game) => {
    for (const kind of SCENARIOS) {
      let s = withPrep(dealHand(getVariant(game), 4, kind, "saved"));
      const end = playOut(s);
      for (let a = expectedAction(s), k = 0; a; s = perform(s, a).state, a = expectedAction(s), k++) {
        if (PREP[s.prep] === "gather") expect(back(s, game)!.state).toEqual({ ...s, prep: s.prep - 1, step: "wash" });
        else if (k % 5 === 0) expect(back(s, game)!.state).toEqual(s);
      }
      expect(back(s, game)).toBeNull();
      expect(playOut(back(withPrep(dealHand(getVariant(game), 4, kind, "saved")), game)!.state)).toEqual(end);
    }
  });

  it("is let go when it is broken or of another version", () => {
    const hand = dealHand(getVariant("nlhe"), 4, "showdown", "saved");
    const text = pack({ game: "nlhe", kind: "any", state: hand, notes: [], ms: 0 });
    for (const bad of [null, "", "{", "3", text.replace('"v":1', '"v":0'), text.replace('"nlhe"', '"chess"'), text.replace(/"stub":\[[^\]]*\]/, '"stub":[]')]) expect(unpack(bad)).toBeNull();
    expect(unpack(text)).not.toBeNull();
  });

  it("keeps a round of counting chips", () => {
    const counted = [{ right: true, cut: false, ms: 900 }];
    expect(unpack(pack({ counted }))).toEqual({ counted });
    expect(unpack(pack({ counted: [] }))).toEqual({ counted: [] });
  });
});
