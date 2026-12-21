import assert from "node:assert/strict";
import dc from "node:diagnostics_channel";
import test from "node:test";

import { createUIMessageStreamResponse, streamText, toUIMessageStream, wrapLanguageModel } from "ai";
import { MockLanguageModelV4 } from "ai/test";

import { endOnBreak } from "./stream-guard.ts";

// Sentry's invoke_agent span opens and closes with the AI SDK's "streamText" operation on
// this channel, so an operation that never ends here is an agent span that never closes.
const ended = [];
dc.tracingChannel("ai:telemetry").subscribe({ asyncEnd: ({ type }) => ended.push(type) });

const timeout = () => new DOMException("The operation was aborted due to timeout", "TimeoutError");
const usage = { inputTokens: { total: 1, noCache: 1 }, outputTokens: { total: 1, text: 1 } };
const start = (c) => {
  c.enqueue({ type: "stream-start", warnings: [] });
  c.enqueue({ type: "text-start", id: "1" });
  c.enqueue({ type: "text-delta", id: "1", delta: "Tushar has" });
};

// A fake provider that sends its first tokens, then times out (as the 55 s deadline does).
const breaksMidStream = () => new ReadableStream({ start(c) { start(c); setTimeout(() => c.error(timeout()), 10); } });
const finishes = () =>
  new ReadableStream({
    start(c) {
      start(c);
      c.enqueue({ type: "text-end", id: "1" });
      c.enqueue({ type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage });
      c.close();
    },
  });

// Runs the agent the way app/api/chat/route.ts does, with the guard where lib/agent/fallback.ts puts it.
async function runAgent(makeStream, guarded) {
  ended.length = 0;
  const calls = { ends: [], broke: [] };
  const fake = new MockLanguageModelV4({ doStream: async () => ({ stream: makeStream() }) });
  const model = wrapLanguageModel({
    model: fake,
    middleware: {
      specificationVersion: "v4",
      wrapStream: async ({ doStream }) => {
        const { stream, ...rest } = await doStream();
        if (!guarded) return { stream, ...rest };
        return {
          ...rest,
          stream: endOnBreak(stream, {
            broke: (error) => (calls.broke.push(error.name), { type: "error", error }),
            end: (how) => calls.ends.push(how),
          }),
        };
      },
    },
  });
  const result = streamText({ model, prompt: "What has Tushar built?", maxRetries: 0, onError: () => {} });
  const response = createUIMessageStreamResponse({ stream: toUIMessageStream({ stream: result.stream }) });
  let body = "";
  let readError;
  try {
    body = await response.text();
  } catch (error) {
    readError = error.name;
  }
  await new Promise((resolve) => setTimeout(resolve, 50));
  return { ...calls, body, readError, agentEnded: ended.includes("streamText") };
}

test("without the guard, a stream that breaks mid-answer leaves the agent run open", async () => {
  const run = await runAgent(breaksMidStream, false);
  assert.equal(run.agentEnded, false);
  assert.equal(run.readError, "TimeoutError");
});

test("with the guard, the agent run ends and the visitor gets an error part", async () => {
  const run = await runAgent(breaksMidStream, true);
  assert.equal(run.agentEnded, true);
  assert.equal(run.readError, undefined);
  assert.match(run.body, /"type":"error"/);
  assert.deepEqual(run.broke, ["TimeoutError"]);
  assert.deepEqual(run.ends, ["broke"]);
});

test("with the guard, a normal answer is unchanged", async () => {
  const run = await runAgent(finishes, true);
  assert.equal(run.agentEnded, true);
  assert.match(run.body, /Tushar has/);
  assert.doesNotMatch(run.body, /"type":"error"/);
  assert.deepEqual(run.broke, []);
  assert.deepEqual(run.ends, ["done"]);
});

test("cancelling ends the guard once", async () => {
  const ends = [];
  const guarded = endOnBreak(breaksMidStream(), { broke: (e) => e, end: (how) => ends.push(how) });
  const reader = guarded.getReader();
  await reader.read();
  await reader.cancel();
  await new Promise((resolve) => setTimeout(resolve, 30));
  assert.deepEqual(ends, ["cancel"]);
});
