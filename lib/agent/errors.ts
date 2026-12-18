export type ErrorType = "auth" | "rate_limit" | "overloaded" | "timeout" | "other";

// Provider errors carry the HTTP status. Network and setup errors have none.
export const statusOf = (error: unknown) =>
  (error as { statusCode?: number } | null | undefined)?.statusCode;

export function errorType(error: unknown): ErrorType {
  if ((error as Error | null)?.name === "TimeoutError") return "timeout";
  const status = statusOf(error);
  if (status === 401 || status === 403) return "auth";
  if (status === 429) return "rate_limit";
  if (status === 503 || status === 529) return "overloaded";
  return "other";
}

// Is another provider worth trying? A bad request would fail everywhere, but a
// rejected key, a limit, an outage, a timeout or a network error is specific to one provider.
export function canFallBack(error: unknown) {
  const status = statusOf(error);
  return !status || [401, 403, 429].includes(status) || status >= 500;
}

// How long to wait before retrying the same provider, if it asked for under 3 seconds.
export function shortRetryMs(error: unknown) {
  const value = (error as { responseHeaders?: Record<string, string> } | null)
    ?.responseHeaders?.["retry-after"];
  if (!value) return undefined;
  const seconds = Number(value);
  const ms = Number.isNaN(seconds) ? Date.parse(value) - Date.now() : seconds * 1000;
  return ms < 3000 ? Math.max(0, ms) : undefined;
}
