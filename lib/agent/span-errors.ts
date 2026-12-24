import * as Sentry from "@sentry/nextjs";

import { errorType } from "@/lib/agent/errors";

type Hooks = NonNullable<Parameters<typeof Sentry.vercelAIIntegration>[0]>;
type Span = Parameters<NonNullable<Hooks["onSpanStart"]>>[0];

const callIdOf = (event: unknown) => (event as { callId?: string }).callId ?? "";
// The Sentry setup and the route are separate bundles, each with its own copy of this
// module, so the map is kept on globalThis for markEmptyAnswer to see the hooks' spans.
const agentSpans = ((globalThis as { agentSpans?: Map<string, Span> }).agentSpans ??= new Map());

// A run that finished without writing any text (the visitor gets an apology instead, see
// lib/agent/empty-answer.ts). Called from the route's onEnd, before the agent span ends.
export function markEmptyAnswer(callId: string) {
  const message = "The agent finished without writing an answer";
  const agentSpan = agentSpans.get(callId);
  for (const s of agentSpan ? [agentSpan, Sentry.getRootSpan(agentSpan)] : []) {
    s.setAttribute("agent.error_type", "empty_answer");
    s.setStatus({ code: 2, message });
  }
  Sentry.captureException(new Error(message), { tags: { error_type: "empty_answer" } });
}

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
