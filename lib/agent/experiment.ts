// Dev-only switches for the edge experiment: the same agent on the UNO Q vs Groq,
// compared in Sentry. They only apply when NODE_ENV is "development" (next dev).
// next build, next start and Vercel run with NODE_ENV=production, so there these
// variables are ignored and the agent behaves the same whatever they are set to.
export function devOverrides(env: Record<string, string | undefined>) {
  if (env.NODE_ENV !== "development") return {};
  return {
    forceProvider: env.AGENT_FORCE_PROVIDER || undefined, // run on this provider only
    deadlineMs: Number(env.AGENT_DEADLINE_MS) || undefined, // replaces the route's ~55 s
    // Make the first step call a tool. Only "required" is accepted.
    firstStepToolChoice:
      env.AGENT_FIRST_STEP_TOOL_CHOICE === "required" ? ("required" as const) : undefined,
  };
}

export const DEV = devOverrides(process.env);
export const EXPERIMENT = Object.values(DEV).some((value) => value !== undefined);

// llama-server adds its own timings to a response: how much of the prompt it actually
// processed, and how much it reused from its cache. Kept as provider metadata under
// "edge", then copied onto the attempt span (lib/agent/fallback.ts). No key says
// "token": Sentry's default data scrubbing drops values of keys that look like secrets.
export function edgeMetadata(body: unknown) {
  const t = (body as { timings?: Record<string, unknown> } | null)?.timings;
  if (!t) return undefined;
  const pick = {
    prompt_processed: t.prompt_n,
    prompt_cached: t.cache_n,
    prompt_ms: t.prompt_ms,
    generated: t.predicted_n,
    generation_ms: t.predicted_ms,
  };
  const edge = Object.fromEntries(
    Object.entries(pick).filter((entry): entry is [string, number] => typeof entry[1] === "number")
  );
  return Object.keys(edge).length ? { edge } : undefined;
}
