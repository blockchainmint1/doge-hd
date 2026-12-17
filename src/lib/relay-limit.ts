// Best-effort per-visitor request limit for the public relay. Counters live in
// this server instance's memory only, so the limit is rough: it resets when the
// instance recycles and each instance counts separately. It slows casual abuse
// of the paid node key; it is not a hard guarantee.

/** Requests a visitor may make in one burst. */
export const RELAY_BURST = 600;
/** Requests added back per second once the burst is used up. */
export const RELAY_REFILL_PER_SEC = 5;
const MAX_VISITORS = 5000;

type Bucket = { tokens: number; at: number };

export type LimitResult = { ok: true } | { ok: false; retryAfterSec: number };

export function createRelayLimiter(
  burst = RELAY_BURST,
  refillPerSec = RELAY_REFILL_PER_SEC,
  maxVisitors = MAX_VISITORS,
) {
  const buckets = new Map<string, Bucket>();
  return {
    take(visitor: string, nowMs: number): LimitResult {
      let b = buckets.get(visitor);
      if (!b) {
        if (buckets.size >= maxVisitors) {
          // Drop the oldest entries so memory stays bounded.
          let drop = Math.ceil(maxVisitors / 10);
          for (const k of buckets.keys()) {
            buckets.delete(k);
            if (--drop <= 0) break;
          }
        }
        b = { tokens: burst, at: nowMs };
        buckets.set(visitor, b);
      } else {
        const elapsed = Math.max(0, nowMs - b.at) / 1000;
        b.tokens = Math.min(burst, b.tokens + elapsed * refillPerSec);
        b.at = nowMs;
      }
      if (b.tokens >= 1) {
        b.tokens -= 1;
        return { ok: true };
      }
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil((1 - b.tokens) / refillPerSec)) };
    },
    size: () => buckets.size,
  };
}

/** Who is calling: the address the hosting edge reports, else one shared bucket. */
export function visitorKey(request: Request): string {
  const direct = request.headers.get("cf-connecting-ip");
  if (direct) return direct.trim().slice(0, 64);
  const fwd = request.headers.get("x-forwarded-for");
  const first = fwd?.split(",")[0]?.trim();
  return first ? first.slice(0, 64) : "unknown";
}
