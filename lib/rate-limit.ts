const WINDOW_MS = 60_000;
const MAX_REQUESTS = 10;

const hits = new Map<string, number[]>();

// ponytail: in-memory, so each server instance counts separately. The Vercel WAF
// rule on /api/chat is the shared limit; use Redis if that stops being enough.
export function isRateLimited(ip: string, now = Date.now()): boolean {
  if (hits.size > 5000) hits.clear(); // bound memory

  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  const limited = recent.length >= MAX_REQUESTS;
  if (!limited) recent.push(now);
  hits.set(ip, recent);
  return limited;
}
