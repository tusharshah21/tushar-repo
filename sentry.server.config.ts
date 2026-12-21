// Initializes Sentry on the server (Node runtime).
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";
import { EXPERIMENT } from "@/lib/agent/experiment";
import { failureHooks } from "@/lib/agent/span-errors";
import { dataCollection } from "@/lib/sentry-privacy";

Sentry.init({
  dsn: process.env.SENTRY_DSN,

  // Dev-only experiment runs get their own environment. Spreading false adds nothing,
  // so outside next dev the options are exactly as before.
  ...(EXPERIMENT && { environment: "edge-experiment" }),

  // Trace every request. Lower this if traffic grows.
  tracesSampleRate: 1,

  dataCollection,

  integrations: (defaults) => [
    // Dedupe drops an error identical to the previous one, which hides repeated
    // rate limits (v1: five Groq 429s became one event).
    ...defaults.filter(({ name }) => name !== "Dedupe"),
    // Agent tracing: model calls, tool calls and token usage from the AI SDK.
    Sentry.vercelAIIntegration({
      recordInputs: true,
      recordOutputs: true,
      ...failureHooks,
    }),
  ],
});
