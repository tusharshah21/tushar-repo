const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const PER_MINUTE = 5;
const PER_DAY = 20;

const hits = new Map<string, number[]>();

// ponytail: in-memory, so each server instance counts separately. The Vercel WAF
// rule on /api/chat is the shared limit; use Redis if that stops being enough.
export function isRateLimited(ip: string, now = Date.now()): boolean {
  if (hits.size > 5000) hits.clear(); // bound memory

  const today = (hits.get(ip) ?? []).filter((t) => now - t < DAY_MS);
  const lastMinute = today.filter((t) => now - t < MINUTE_MS).length;
  const limited = lastMinute >= PER_MINUTE || today.length >= PER_DAY;
  if (!limited) today.push(now);
  hits.set(ip, today);
  return limited;
}
