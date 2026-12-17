import { setTimeout as sleep } from "node:timers/promises";

import * as Sentry from "@sentry/nextjs";
import { wrapLanguageModel } from "ai";

import { canFallBack, errorType, shortRetryMs, type ErrorType } from "@/lib/agent/errors";
import { getModel, type ProviderName } from "@/lib/agent/providers";

type Model = ReturnType<typeof getModel>;
type StreamParams = Parameters<Model["doStream"]>[0];
type StreamPart =
  Awaited<ReturnType<Model["doStream"]>>["stream"] extends ReadableStream<infer P>
    ? P
    : never;
type Attempt = {
  number: number;
  kind: "first" | "retry" | "fallback";
  reason?: ErrorType; // why the previous attempt failed
};

// One model that tries each provider in turn. A failed attempt is an errored child
// span, but the model call itself only fails when every provider has.
// ponytail: an error after the stream has started isn't retried, because the visitor
// may already have part of the answer.
export function modelWithFallback(providers: ProviderName[]) {
  const models = providers.map((provider) => ({ provider, model: getModel(provider) }));

  return wrapLanguageModel({
    model: models[0].model,
    middleware: {
      specificationVersion: "v4",
      wrapStream: async ({ params }) => {
        const modelCallSpan = Sentry.getActiveSpan();
        const attempt: Attempt = { number: 1, kind: "first" };
        let lastError: unknown;

        for (const { provider, model } of models) {
          let retryMs: number | undefined;
          do {
            if (retryMs !== undefined) {
              await sleep(retryMs, undefined, { signal: params.abortSignal });
            }
            try {
              const result = await streamAttempt(provider, model, params, attempt);
              if (model !== models[0].model && modelCallSpan) {
                creditFallback(modelCallSpan, provider, model);
              }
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
  { number, kind, reason }: Attempt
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
      },
    },
    async (span) => {
      const fail = (error: unknown) => {
        const type = errorType(error);
        span.setAttribute("agent.error_type", type);
        span.setStatus({ code: 2, message: error instanceof Error ? error.message : type });
        Sentry.captureException(error, { tags: { provider, error_type: type } });
      };

      try {
        const { stream, ...rest } = await model.doStream(params);
        return {
          ...rest,
          stream: stream.pipeThrough(
            new TransformStream({
              transform(chunk, controller) {
                if (chunk.type === "error") fail(chunk.error);
                controller.enqueue(chunk);
              },
              flush: () => span.end(),
              cancel: () => span.end(), // the visitor left; missing from TypeScript's types
            } as Transformer<StreamPart, StreamPart>)
          ),
        };
      } catch (error) {
        if (!params.abortSignal?.aborted) fail(error);
        span.end();
        throw error;
      }
    }
  );
}
