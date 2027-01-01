import { describe, expect, it } from "vitest";
import { addCspSource, addCspSources, GPT_CSP, originOf, PORTONE_CSP } from "./csp";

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
  it("selling through PortOne allows its script, window and form", () => {
    const h = addCspSources("/*\n  Content-Security-Policy: default-src 'self'; script-src 'self'; frame-src https://a.example; form-action 'self'\n", PORTONE_CSP);
    expect(h).toContain("script-src 'self' https://cdn.portone.io;");
    expect(h).toContain("frame-src https://a.example https://*.portone.io https://*.iamport.co https://*.easypay.co.kr https://*.inicis.com https://*.kakaopay.com https://*.kakao.com https://*.toss.im;");
    expect(h).toContain("form-action 'self' https://*.portone.io");
    expect(h).toContain("connect-src 'self' https://*.portone.io");
  });
  it("rewarded ads add the GPT hosts to each directive, wildcards included", () => {
    const h = addCspSources(H, GPT_CSP);
    expect(h).toContain("connect-src 'self' https://a.example https://*.doubleclick.net");
    expect(h).toMatch(/script-src 'self' https:\/\/securepubads\.g\.doubleclick\.net/);
    expect(h).toContain("frame-src 'self' https://*.doubleclick.net");
    expect(addCspSource(H, "img-src", ["https://*"])).toBe(H);
  });
});
