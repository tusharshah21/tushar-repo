import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { pathToFileURL } from "node:url";

import * as Sentry from "@sentry/nextjs";
import { MockLanguageModelV4 } from "ai/test";

// "@/..." is the app's path alias, which Next.js resolves and Node doesn't.
registerHooks({
  resolve: (specifier, context, next) =>
    next(specifier.startsWith("@/") ? pathToFileURL(`${process.cwd()}/${specifier.slice(2)}.ts`).href : specifier, context),
});
const { modelWithFallback } = await import("./fallback.ts");
const { failureHooks } = await import("./span-errors.ts");

Sentry.init({ tracesSampleRate: 1 }); // no DSN: spans are recorded, nothing is sent

const usage = { inputTokens: { total: 1, noCache: 1 }, outputTokens: { total: 1, text: 1 } };
const prompt = [{ role: "user", content: [{ type: "text", text: "hi" }] }];
const streamOf = (parts) => new ReadableStream({ start(c) { parts.forEach((p) => c.enqueue(p)); c.close(); } });
const finish = { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage };
const text = [{ type: "stream-start", warnings: [] }, { type: "text-start", id: "1" }, { type: "text-delta", id: "1", delta: "Here" }];

// One model call under an agent under a request, run through the hooks as the AI SDK would.
async function run(parts) {
  const model = modelWithFallback(
    [{ provider: "groq", model: new MockLanguageModelV4({ doStream: async () => ({ stream: streamOf(parts) }) }) }],
    Date.now() + 10_000,
    "normal"
  );
  return Sentry.startSpan({ name: "request" }, (request) =>
    Sentry.startSpan({ name: "agent" }, (agent) => {
      failureHooks.onSpanStart(agent, { type: "streamText", event: { callId: "c" } });
      return Sentry.startSpan({ name: "model call" }, async (call) => {
        const { stream } = await model.doStream({ prompt });
        const seen = [];
        for await (const part of stream) seen.push(part.type);
        failureHooks.onSpanEnd(call, { type: "languageModelCall", event: { callId: "c" } }, {});
        const status = (s) => [Sentry.spanToJSON(s).status ?? "ok", Sentry.spanToJSON(s).attributes["agent.error_type"]];
        return { seen, request: status(request), agent: status(agent), call: status(call) };
      });
    })
  );
}

test("an error part sent mid-stream marks the model call, agent and request spans", async () => {
  const r = await run([...text, { type: "error", error: { message: "Tool choice is none, but model called a tool" } }, finish]);
  assert.ok(r.seen.includes("error"), "the error part still reaches the SDK");
  for (const s of [r.call, r.agent, r.request]) {
    assert.deepEqual(s, ["error", "other"]);
  }
});

test("a stream without an error part leaves every span ok", async () => {
  const r = await run([...text, { type: "text-end", id: "1" }, finish]);
  for (const s of [r.call, r.agent, r.request]) assert.deepEqual(s, ["ok", undefined]);
});
