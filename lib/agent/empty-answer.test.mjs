import assert from "node:assert/strict";
import test from "node:test";

import { isStepCount, streamText, tool, toUIMessageStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { z } from "zod";

import { apologizeIfEmpty, EMPTY_ANSWER, MAX_STEPS, stepSettings, wroteText } from "./empty-answer.ts";

const usage = { inputTokens: { total: 1, noCache: 1 }, outputTokens: { total: 1, text: 1 } };
const read = async (stream) => {
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return chunks;
};
const fromChunks = (chunks) => new ReadableStream({ start: (c) => { chunks.forEach((x) => c.enqueue(x)); c.close(); } });
const textOf = (chunks) => chunks.filter((c) => c.type === "text-delta").map((c) => c.delta).join("");

test("only the last step loses its tools, and the dev first-step choice still works", () => {
  assert.deepEqual(stepSettings(MAX_STEPS - 1), { activeTools: [] });
  assert.deepEqual(stepSettings(MAX_STEPS - 1, "required"), { activeTools: [] });
  assert.deepEqual(stepSettings(0, "required"), { toolChoice: "required" });
  assert.equal(stepSettings(0), undefined);
  assert.equal(stepSettings(2, "required"), undefined);
});

test("wroteText looks for visible text in any step", () => {
  assert.equal(wroteText([]), false);
  assert.equal(wroteText([{ type: "tool-call" }, { type: "text", text: "  \n" }]), false);
  assert.equal(wroteText([{ type: "text", text: "Hi" }, { type: "tool-call" }]), true);
});

test("an empty finished run gets the apology just before finish", async () => {
  const out = await read(apologizeIfEmpty(fromChunks([{ type: "start" }, { type: "tool-input-available", toolCallId: "1", toolName: "x", input: {} }, { type: "text-start", id: "a" }, { type: "text-delta", id: "a", delta: " " }, { type: "text-end", id: "a" }, { type: "finish" }])));
  assert.equal(textOf(out), " " + EMPTY_ANSWER);
  assert.equal(out.at(-1).type, "finish");
  assert.equal(out.at(-2).type, "text-end");
});

test("no apology when there was text, an error or an abort", async () => {
  for (const middle of [{ type: "text-delta", id: "a", delta: "Hello" }, { type: "error", errorText: "An error occurred." }, { type: "abort" }]) {
    const out = await read(apologizeIfEmpty(fromChunks([{ type: "start" }, middle, { type: "finish" }])));
    assert.ok(!textOf(out).includes(EMPTY_ANSWER), middle.type);
  }
});

// A model that calls a tool on every step and, when it has no tools, writes nothing at all.
test("a run that only calls tools: the last step gets no tools, and the visitor gets the apology", async () => {
  const toolCounts = [];
  const model = new MockLanguageModelV4({
    doStream: async ({ tools }) => {
      toolCounts.push(tools?.length ?? 0);
      const parts = !tools?.length
        ? []
        : [{ type: "tool-call", toolCallId: String(toolCounts.length), toolName: "get_projects", input: "{}" }];
      return {
        stream: fromChunks([{ type: "stream-start", warnings: [] }, ...parts, { type: "finish", finishReason: { unified: parts.length ? "tool-calls" : "stop", raw: "x" }, usage }]),
      };
    },
  });
  let ended;
  const result = streamText({
    model,
    prompt: "Describe his AI resume builder.",
    tools: { get_projects: tool({ inputSchema: z.object({}), execute: async () => [] }) },
    stopWhen: isStepCount(MAX_STEPS),
    prepareStep: ({ stepNumber }) => stepSettings(stepNumber),
    onEnd: (event) => (ended = event),
  });
  const out = await read(apologizeIfEmpty(toUIMessageStream({ stream: result.stream })));
  assert.deepEqual(toolCounts, [1, 1, 1, 1, 0]);
  assert.equal(textOf(out), EMPTY_ANSWER);
  assert.equal(wroteText(ended.content), false);
  assert.notEqual(ended.finishReason, "error");
});
