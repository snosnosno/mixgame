import { expect, it } from "vitest";
import { parseSeen } from "./seen";

it("reads the hints seen, and nothing from damaged storage", () => {
  expect(parseSeen('["showdown","payout"]')).toEqual(["showdown", "payout"]);
  expect(parseSeen('["showdown",3,null]')).toEqual(["showdown"]);
  for (const raw of [null, "", "{", '{"a":1}', "7"]) expect(parseSeen(raw)).toEqual([]);
});
