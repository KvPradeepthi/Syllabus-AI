import { describe, expect, it } from "vitest";
import { checkRateLimit, extractClientIp, resetRateLimitStoreForTests } from "@/lib/rate-limit";

describe("rate-limit helper", () => {
  it("enforces sliding window limits, returns Retry-After, and resets once window elapses", () => {
    resetRateLimitStoreForTests();
    const t0 = 1_700_000_000_000;

    expect(checkRateLimit("203.0.113.10", t0, 2, 60_000)).toEqual({
      allowed: true,
      remaining: 1,
      retryAfterSeconds: 0,
    });
    expect(checkRateLimit("203.0.113.10", t0 + 1000, 2, 60_000)).toEqual({
      allowed: true,
      remaining: 0,
      retryAfterSeconds: 0,
    });

    const blocked = checkRateLimit("203.0.113.10", t0 + 2000, 2, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(58);

    // Different IP stays unaffected
    expect(checkRateLimit("203.0.113.11", t0 + 2000, 2, 60_000).allowed).toBe(true);

    // Once window slides past first request, request succeeds again
    expect(checkRateLimit("203.0.113.10", t0 + 60_001, 2, 60_000).allowed).toBe(true);
  });

  it("extracts client IP only from trusted proxy environments and ignores spoofed headers outside Vercel", () => {
    const spoofedHeaders = new Headers({
      "x-vercel-forwarded-for": "203.0.113.5",
      "x-real-ip": "198.51.100.8",
      "x-forwarded-for": "198.51.100.99",
    });

    // Outside Vercel without TRUST_PROXY: spoofed headers are ignored
    expect(
      extractClientIp(spoofedHeaders, { trustVercelHeaders: false, trustProxyHeaders: false })
    ).toBe("anonymous");

    // Non-Vercel trusted reverse proxy: ignores x-vercel-forwarded-for, uses x-real-ip / x-forwarded-for
    expect(
      extractClientIp(spoofedHeaders, { trustVercelHeaders: false, trustProxyHeaders: true })
    ).toBe("198.51.100.8");
    expect(
      extractClientIp(new Headers({ "x-forwarded-for": "198.51.100.7, 10.0.0.1" }), {
        trustVercelHeaders: false,
        trustProxyHeaders: true,
      })
    ).toBe("198.51.100.7");

    // Inside Vercel: prefers edge-set x-vercel-forwarded-for first
    expect(
      extractClientIp(spoofedHeaders, { trustVercelHeaders: true, trustProxyHeaders: false })
    ).toBe("203.0.113.5");

    expect(extractClientIp(new Headers())).toBe("anonymous");
  });
});
