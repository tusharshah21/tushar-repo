// Dev-only switches for the edge experiment: the same agent on the UNO Q vs Groq,
// compared in Sentry. They only apply when NODE_ENV is "development" (next dev).
// next build, next start and Vercel run with NODE_ENV=production, so there these
// variables are ignored and the agent behaves the same whatever they are set to.
export function devOverrides(env: Record<string, string | undefined>) {
  if (env.NODE_ENV !== "development") return {};
  return {
    forceProvider: env.AGENT_FORCE_PROVIDER || undefined, // run on this provider only
    deadlineMs: Number(env.AGENT_DEADLINE_MS) || undefined, // replaces the route's ~55 s
  };
}

export const DEV = devOverrides(process.env);
export const EXPERIMENT = DEV.forceProvider !== undefined || DEV.deadlineMs !== undefined;
