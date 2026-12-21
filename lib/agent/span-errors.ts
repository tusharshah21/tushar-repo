import * as Sentry from "@sentry/nextjs";

import { errorType } from "@/lib/agent/errors";

type Hooks = NonNullable<Parameters<typeof Sentry.vercelAIIntegration>[0]>;
type Span = Parameters<NonNullable<Hooks["onSpanStart"]>>[0];

const callIdOf = (event: unknown) => (event as { callId?: string }).callId ?? "";
const agentSpans = new Map<string, Span>();

// The error only reaches the model span. Without this, an agent run that fails after
// a tool call still looks "ok", and so does the request (HTTP 200, error mid-stream).
// The agent span also takes the model of its last call, which may be a fallback.
export const failureHooks: Pick<Hooks, "onSpanStart" | "onSpanEnd"> = {
  onSpanStart(span, { type, event }) {
    if (type === "streamText") agentSpans.set(callIdOf(event), span);
  },
  onSpanEnd(span, { type, event }, { error }) {
    const callId = callIdOf(event);
    if (type === "streamText") {
      agentSpans.delete(callId);
      return;
    }
    if (type !== "languageModelCall") return;

    const agentSpan = agentSpans.get(callId) ?? span;
    const attributes = Sentry.spanToJSON(span).attributes;
    const model = attributes["gen_ai.request.model"];
    if (typeof model === "string") agentSpan.setAttribute("gen_ai.request.model", model);

    // A stream that broke part-way ends without an error here; lib/agent/fallback.ts
    // marks the model span instead.
    const failure = error ? errorType(error) : attributes["agent.error_type"];
    if (typeof failure === "string") {
      const message =
        error instanceof Error ? error.message : String(attributes["agent.error_message"] ?? "model_error");
      for (const s of [span, agentSpan, Sentry.getRootSpan(agentSpan)]) {
        s.setAttribute("agent.error_type", failure);
        s.setStatus({ code: 2, message });
      }
    }
  },
};
