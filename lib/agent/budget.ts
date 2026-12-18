// What Groq last said about each model's daily requests, from its rate-limit headers.
// Groq counts per model and gives requests back evenly through the day (one every
// 24 h / limit), so the count is topped up by the time since it was seen.
// ponytail: in memory, so each server instance has its own view and starts from
// "unknown" (treated as plenty). Groq's own 429 still backs it up.
const DAY_MS = 86_400_000;

type Seen = { remaining: number; limit: number; at: number };
const seen = new Map<string, Seen>();

type Headers = Record<string, string | undefined> | undefined;

export function noteLimits(modelId: string, headers: Headers, now = Date.now()) {
  const remaining = Number(headers?.["x-ratelimit-remaining-requests"]);
  const limit = Number(headers?.["x-ratelimit-limit-requests"]);
  if (!Number.isFinite(remaining) || !(limit > 0)) return undefined;
  seen.set(modelId, { remaining, limit, at: now });
  return remaining;
}

export function requestsLeft(modelId: string, now = Date.now()) {
  const s = seen.get(modelId);
  if (!s) return Infinity;
  return Math.min(s.limit, s.remaining + ((now - s.at) * s.limit) / DAY_MS);
}

export type BudgetMode = "normal" | "saving" | "resting";

// Drop links with fewer than their reserve of requests left today. With none left,
// the assistant rests instead of failing.
export function withBudget<L extends { model: { modelId: string }; reserve?: number }>(
  chain: L[],
  now = Date.now()
) {
  const open = chain.filter((l) => !l.reserve || requestsLeft(l.model.modelId, now) >= l.reserve);
  const mode: BudgetMode =
    open.length === 0 ? "resting" : open.length < chain.length ? "saving" : "normal";
  return { mode, chain: open };
}
