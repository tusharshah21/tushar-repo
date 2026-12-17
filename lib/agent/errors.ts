export type ErrorType = "rate_limit" | "overloaded" | "other";

// Provider errors carry the HTTP status. Network and setup errors have none.
export const statusOf = (error: unknown) =>
  (error as { statusCode?: number } | null | undefined)?.statusCode;

export function errorType(error: unknown): ErrorType {
  const status = statusOf(error);
  if (status === 429) return "rate_limit";
  if (status === 503 || status === 529) return "overloaded";
  return "other";
}
