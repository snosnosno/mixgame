import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { configuredDatabaseId, deployedUrl, findDatabaseId, secretNames, withDatabaseId } from "./setup.mjs";

const config = readFileSync(new URL("./wrangler.jsonc", import.meta.url), "utf8");
const ID = "0f4c7a8e-1b2d-4e3f-9a6b-5c7d8e9f0a1b";

describe("server setup helpers", () => {
  it("treats the placeholder as not configured and writes the real id in place", () => {
    const patched = withDatabaseId(config.replace(/("database_id"\s*:\s*")[^"]*/, "$1REPLACE_WITH_D1_DATABASE_ID"), ID);
    expect(configuredDatabaseId(patched)).toBe(ID);
    // Only the id changes: comments and other settings stay.
    expect(patched.replace(ID, "")).toBe(config.replace(/("database_id"\s*:\s*")[^"]*/, "$1"));
    expect(configuredDatabaseId(patched.replace(ID, "REPLACE_WITH_D1_DATABASE_ID"))).toBeNull();
  });

  it("refuses something that is not a D1 id", () => {
    expect(() => withDatabaseId(config, "abc")).toThrow();
  });

  it("finds the database in wrangler's list", () => {
    const list = JSON.stringify([{ uuid: "x", name: "other" }, { uuid: ID, name: "dealer-master-credits" }]);
    expect(findDatabaseId(list)).toBe(ID);
    expect(findDatabaseId("[]")).toBeNull();
  });

  it("reads the deployed address and the secret names", () => {
    expect(deployedUrl("Uploaded\n  https://dealer-master-credits.sno.workers.dev\nCurrent Version ID")).toBe(
      "https://dealer-master-credits.sno.workers.dev",
    );
    expect(deployedUrl("nothing")).toBeNull();
    expect(secretNames('[{"name":"ADMIN_TOKEN","type":"secret_text"}]').has("ADMIN_TOKEN")).toBe(true);
    expect(secretNames("not json").size).toBe(0);
  });
});
