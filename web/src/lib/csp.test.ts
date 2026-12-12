import { describe, expect, it } from "vitest";
import { addCspSource, originOf } from "./csp";

const H = "/*\n  Content-Security-Policy: default-src 'self'; connect-src 'self' https://a.example; img-src 'self'\n  X-Content-Type-Options: nosniff\n";

describe("CSP at build time", () => {
  it("adds the API origin to connect-src once", () => {
    const once = addCspSource(H, "connect-src", ["https://api.example"]);
    expect(once).toContain("connect-src 'self' https://a.example https://api.example; img-src 'self'");
    expect(addCspSource(once, "connect-src", ["https://api.example"])).toBe(once);
    expect(once).toContain("X-Content-Type-Options: nosniff");
  });
  it("ignores anything that is not a bare origin", () => {
    expect(addCspSource(H, "connect-src", ["https://x.example; script-src *", "javascript:alert(1)"])).toBe(H);
  });
  it("origin of the API address, https or local only", () => {
    expect(originOf("https://credits.example.workers.dev/v1/")).toBe("https://credits.example.workers.dev");
    expect(originOf("http://localhost:8787")).toBe("http://localhost:8787");
    expect(originOf("http://evil.example")).toBeNull();
    expect(originOf("not a url")).toBeNull();
  });
});
