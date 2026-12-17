// Initializes Sentry on the server (Node runtime).
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";
import { dataCollection } from "@/lib/sentry-privacy";

Sentry.init({
  dsn: process.env.SENTRY_DSN,

  // Trace every request. Lower this if traffic grows.
  tracesSampleRate: 1,

  dataCollection,

  // Agent tracing: model calls, tool calls and token usage from the AI SDK.
  integrations: [
    Sentry.vercelAIIntegration({ recordInputs: true, recordOutputs: true }),
  ],
});
