import { describe, expect, it } from "vitest";
import { createRelayLimiter, visitorKey } from "./relay-limit";

describe("relay request limit", () => {
  it("allows the burst, then refuses with a wait time", () => {
    const l = createRelayLimiter(3, 1);
    expect(l.take("a", 0).ok).toBe(true);
    expect(l.take("a", 0).ok).toBe(true);
    expect(l.take("a", 0).ok).toBe(true);
    expect(l.take("a", 0)).toEqual({ ok: false, retryAfterSec: 1 });
  });

  it("lets a visitor back in as time passes", () => {
    const l = createRelayLimiter(2, 1);
    l.take("a", 0);
    l.take("a", 0);
    expect(l.take("a", 500).ok).toBe(false);
    expect(l.take("a", 1500).ok).toBe(true);
  });

  it("counts each visitor separately", () => {
    const l = createRelayLimiter(1, 1);
    expect(l.take("a", 0).ok).toBe(true);
    expect(l.take("a", 0).ok).toBe(false);
    expect(l.take("b", 0).ok).toBe(true);
  });

  it("keeps memory bounded", () => {
    const l = createRelayLimiter(1, 1, 10);
    for (let i = 0; i < 100; i++) l.take(`v${i}`, 0);
    expect(l.size()).toBeLessThanOrEqual(10);
  });

  it("identifies the visitor from the edge header", () => {
    const r = new Request("https://x.test/", { headers: { "cf-connecting-ip": "203.0.113.7" } });
    expect(visitorKey(r)).toBe("203.0.113.7");
    expect(visitorKey(new Request("https://x.test/"))).toBe("unknown");
  });
});
