/**
 * Lightweight best-effort sliding-window in-memory rate limiter for `/api/generate`.
 *
 * Deployment caveat: In multi-instance or serverless platforms (e.g. Vercel), each warm
 * container maintains its own in-memory map and cold starts reset counters. For strict
 * global enforcement under adversarial traffic, enable Vercel WAF rate rules or back
 * this with a shared store such as Redis/Upstash.
 */

export const RATE_LIMIT_MAX_REQUESTS = 12;
export const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_TRACKED_KEYS = 2000;

const requestTimestampsByKey = new Map<string, number[]>();

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

export type ExtractClientIpOptions = {
  trustVercelHeaders?: boolean;
  trustProxyHeaders?: boolean;
};

/**
 * Extracts the client IP only from headers trusted in the active deployment environment:
 * - On Vercel (`VERCEL=1`), trusts Vercel's edge-overwritten `x-vercel-forwarded-for`,
 *   followed by `x-real-ip` / `x-forwarded-for`.
 * - Outside Vercel with explicit `TRUST_PROXY=1`/`true`, trusts `x-real-ip` / `x-forwarded-for`
 *   (but never `x-vercel-forwarded-for`).
 * - Otherwise (unproxied local / standalone server), ignores spoofable forwarding headers
 *   and falls back to `"anonymous"` so clients cannot bypass limits with forged headers.
 */
export function extractClientIp(
  headers: Headers,
  options?: ExtractClientIpOptions
): string {
  const trustVercel =
    options?.trustVercelHeaders ?? process.env.VERCEL === "1";
  const trustProxy =
    options?.trustProxyHeaders ??
    (process.env.TRUST_PROXY === "1" || process.env.TRUST_PROXY === "true");

  if (trustVercel) {
    const vercelForwarded = headers.get("x-vercel-forwarded-for");
    if (vercelForwarded) {
      const first = vercelForwarded.split(",")[0]?.trim();
      if (first) return first;
    }
  }

  if (trustVercel || trustProxy) {
    const realIp = headers.get("x-real-ip")?.trim();
    if (realIp) return realIp;
    const forwarded = headers.get("x-forwarded-for");
    if (forwarded) {
      const first = forwarded.split(",")[0]?.trim();
      if (first) return first;
    }
  }

  return "anonymous";
}

function pruneExpiredKeys(cutoffMs: number) {
  for (const [key, timestamps] of requestTimestampsByKey.entries()) {
    const recent = timestamps.filter((ts) => ts > cutoffMs);
    if (recent.length === 0) {
      requestTimestampsByKey.delete(key);
    } else if (recent.length !== timestamps.length) {
      requestTimestampsByKey.set(key, recent);
    }
  }
}

export function checkRateLimit(
  clientKey: string,
  nowMs: number = Date.now(),
  maxRequests: number = RATE_LIMIT_MAX_REQUESTS,
  windowMs: number = RATE_LIMIT_WINDOW_MS
): RateLimitResult {
  const cutoffMs = nowMs - windowMs;

  if (requestTimestampsByKey.size >= MAX_TRACKED_KEYS) {
    pruneExpiredKeys(cutoffMs);
    if (requestTimestampsByKey.size >= MAX_TRACKED_KEYS) {
      const oldestKey = requestTimestampsByKey.keys().next().value;
      if (oldestKey !== undefined) {
        requestTimestampsByKey.delete(oldestKey);
      }
    }
  }

  const existing = requestTimestampsByKey.get(clientKey) ?? [];
  const active = existing.filter((ts) => ts > cutoffMs);

  if (active.length >= maxRequests) {
    const oldestActive = active[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldestActive + windowMs - nowMs) / 1000));
    requestTimestampsByKey.set(clientKey, active);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  active.push(nowMs);
  requestTimestampsByKey.set(clientKey, active);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - active.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimitStoreForTests() {
  requestTimestampsByKey.clear();
}
