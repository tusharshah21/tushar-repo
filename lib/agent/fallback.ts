import { setTimeout as sleep } from "node:timers/promises";

import * as Sentry from "@sentry/nextjs";
import { wrapLanguageModel } from "ai";

import { noteLimits, type BudgetMode } from "@/lib/agent/budget";
import { canFallBack, errorType, shortRetryMs, type ErrorType } from "@/lib/agent/errors";
import { endOnBreak } from "@/lib/agent/stream-guard";
import type { Link, ProviderName } from "@/lib/agent/providers";

type Model = Link["model"];
type StreamParams = Parameters<Model["doStream"]>[0];
type StreamPart =
  Awaited<ReturnType<Model["doStream"]>>["stream"] extends ReadableStream<infer P>
    ? P
    : never;
type Attempt = {
  number: number;
  kind: "first" | "retry" | "fallback";
  reason?: ErrorType; // why the previous attempt failed
  sticky?: string; // the link an earlier step fell back to, where this step starts
  budgetMode: BudgetMode;
};

// One model that tries each link of the chain in turn. A failed attempt is an errored
// child span, but the model call itself only fails when every link has. Each attempt
// gets its link's timeout, cut short so the request finishes by the deadline. Once a
// step falls back, later steps of the request start from the link that worked.
// ponytail: an error or timeout after the stream has started isn't retried, because
// the visitor may already have part of the answer.
export function modelWithFallback(chain: Link[], deadline: number, budgetMode: BudgetMode) {
  let start = 0;

  return wrapLanguageModel({
    model: chain[0].model,
    middleware: {
      specificationVersion: "v4",
      wrapStream: async ({ params }) => {
        const modelCallSpan = Sentry.getActiveSpan();
        const sticky = start > 0 ? `${chain[start].provider} ${chain[start].model.modelId}` : undefined;
        const attempt: Attempt = { number: 1, kind: "first", sticky, budgetMode };
        let lastError: unknown;

        for (let i = start; i < chain.length; i++) {
          const { provider, model, timeoutMs } = chain[i];
          let retryMs: number | undefined;
          do {
            if (retryMs !== undefined) {
              await sleep(retryMs, undefined, { signal: params.abortSignal });
            }
            const ms = Math.min(timeoutMs ?? Infinity, deadline - Date.now());
            if (ms <= 0) throw lastError ?? new DOMException("Out of time", "TimeoutError");
            try {
              const result = await streamAttempt(provider, model, params, attempt, ms, modelCallSpan);
              if (i > 0 && modelCallSpan) {
                creditFallback(modelCallSpan, provider, model);
              }
              start = i;
              return result;
            } catch (error) {
              if (params.abortSignal?.aborted || !canFallBack(error)) throw error;
              lastError = error;
              retryMs = attempt.kind === "retry" ? undefined : shortRetryMs(error);
              attempt.number++;
              attempt.kind = retryMs === undefined ? "fallback" : "retry";
              attempt.reason = errorType(error);
            }
          } while (retryMs !== undefined);
        }
        throw lastError;
      },
    },
  });
}

// Put the tokens down to the model that really answered, and make the request findable.
function creditFallback(
  modelCallSpan: NonNullable<ReturnType<typeof Sentry.getActiveSpan>>,
  provider: ProviderName,
  model: Model
) {
  Sentry.updateSpanName(modelCallSpan, `generate_content ${model.modelId}`);
  modelCallSpan.setAttributes({
    "gen_ai.provider.name": model.provider,
    "gen_ai.request.model": model.modelId,
    "vercel.ai.settings.context.provider": provider,
  });
  Sentry.getRootSpan(modelCallSpan).setAttribute("agent.fallback_used", true);
}

function streamAttempt(
  provider: ProviderName,
  model: Model,
  params: StreamParams,
  { number, kind, reason, sticky, budgetMode }: Attempt,
  timeoutMs: number,
  modelCallSpan: ReturnType<typeof Sentry.getActiveSpan>
) {
  return Sentry.startSpanManual(
    {
      name: `attempt ${number} (${kind}) ${provider} ${model.modelId}`,
      op: "ai.attempt",
      attributes: {
        "agent.provider": provider,
        "agent.model": model.modelId,
        "agent.attempt": number,
        "agent.attempt_kind": kind,
        "agent.fallback_reason": reason,
        "agent.timeout_ms": Math.round(timeoutMs),
        "agent.sticky_provider": sticky,
        "agent.budget_mode": budgetMode,
      },
    },
    async (span) => {
      const fail = (error: unknown) => {
        const type = errorType(error);
        span.setAttribute("agent.error_type", type);
        span.setStatus({ code: 2, message: error instanceof Error ? error.message : type });
        Sentry.captureException(error, { tags: { provider, error_type: type } });
      };
      // The SDK doesn't report an error part as a failed model call, so mark the model
      // span for lib/agent/span-errors.ts, which copies it up to the agent and request.
      const failCall = (error: unknown) => {
        fail(error);
        const message = (error as { message?: unknown } | null)?.message;
        modelCallSpan?.setAttributes({
          "agent.error_type": errorType(error),
          "agent.error_message": typeof message === "string" ? message : String(error),
        });
      };

      const timeout = AbortSignal.timeout(timeoutMs);
      const abortSignal = params.abortSignal
        ? (AbortSignal as unknown as { any(s: AbortSignal[]): AbortSignal }).any([params.abortSignal, timeout]) // in Node, missing from these DOM types
        : timeout;

      try {
        const { stream, ...rest } = await model.doStream({ ...params, abortSignal });
        const left = noteLimits(model.modelId, rest.response?.headers);
        if (left !== undefined) span.setAttribute("agent.requests_left", left);
        return {
          ...rest,
          stream: endOnBreak(stream, {
            chunk: (chunk) => {
              if (chunk.type === "error") failCall(chunk.error); // sent by the provider mid-stream
              // The UNO Q's own prompt and cache numbers (lib/agent/experiment.ts).
              if (chunk.type === "finish") {
                for (const [key, value] of Object.entries(chunk.providerMetadata?.edge ?? {})) {
                  if (typeof value === "number") span.setAttribute(`agent.edge.${key}`, value);
                }
              }
            },
            // Timed out or dropped after the first tokens.
            broke: (error) => {
              failCall(error);
              return { type: "error", error } as StreamPart;
            },
            end: (how) => {
              if (how === "cancel" && timeout.aborted) fail(timeout.reason);
              span.end();
            },
          }),
        };
      } catch (error) {
        noteLimits(model.modelId, (error as { responseHeaders?: Record<string, string> } | null)?.responseHeaders);
        if (!params.abortSignal?.aborted) fail(error);
        span.end();
        throw error;
      }
    }
  );
}
