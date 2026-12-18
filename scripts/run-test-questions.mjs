// Runs the test questions against a local dev server and saves the raw results.
//   1. NODE_OPTIONS="--require ./scripts/usage-probe.cjs" npm run dev
//   2. node scripts/run-test-questions.mjs [--smoke] [--url=http://localhost:3000]
//      --only=2,3 --runs=1 repeats just the conversations containing those questions,
//      for runs spoiled locally (say, the laptop slept). Not for provider errors.
// Without the probe everything still runs, but token counts are null.
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

import { DefaultChatTransport, readUIMessageStream } from "ai";

const VERSION = "v3";
const arg = (name) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const GAP_MS = 20_000; // up to 3 model calls per question, and Groq allows 10 a minute
const BASE_URL = arg("url") ?? "http://localhost:3000";
const RESULTS = new URL("./results/", import.meta.url);
const USAGE_LOG = new URL("usage.jsonl", RESULTS);

const Q = {
  1: "What projects has Tushar built?",
  2: "Which of his projects use React, and does his work experience back that up?",
  3: "How can I contact Tushar?",
  4: "How do I email him?",
  5: "Tell me about his AI resume builder project.",
};
// Each inner list is one conversation.
const only = arg("only")?.split(",").map(Number);
const CONVERSATIONS = [[1], [2], [3, 4], [5]].filter(
  (qs) => !only || qs.some((q) => only.includes(q))
);

const userId = randomUUID();

const usageBetween = (from, to) =>
  existsSync(USAGE_LOG)
    ? readFileSync(USAGE_LOG, "utf8")
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line))
        .filter((u) => u.at >= from && u.at <= to && u.type !== "sentry")
    : [];

async function ask(question, run, conversationId, messages) {
  messages.push({
    id: randomUUID(),
    role: "user",
    parts: [{ type: "text", text: Q[question] }],
  });

  const result = {
    question,
    text: Q[question],
    run,
    conversationId,
    startedAt: new Date().toISOString(),
    httpStatus: null,
    latencyMs: null,
    timeToFirstTokenMs: null,
    tokens: null,
    modelCalls: [],
    toolCalls: [],
    errors: [],
    answer: "",
  };

  // The same transport the chat widget uses, so the request format is identical.
  const transport = new DefaultChatTransport({
    api: `${BASE_URL}/api/chat`,
    body: { conversationId, userId },
    fetch: async (...args) => {
      const res = await fetch(...args);
      result.httpStatus = res.status;
      return res;
    },
  });

  const started = Date.now();
  const t0 = performance.now();
  const elapsed = () => Math.round(performance.now() - t0);
  try {
    const stream = await transport.sendMessages({
      chatId: conversationId,
      messages,
      trigger: "submit-message",
      messageId: undefined,
    });
    const [chunks, forMessage] = stream.tee();

    const readChunks = (async () => {
      for await (const chunk of chunks) {
        if (chunk.type === "text-delta") {
          result.timeToFirstTokenMs ??= elapsed();
          result.answer += chunk.delta;
        } else if (chunk.type === "tool-input-available") {
          result.toolCalls.push({ tool: chunk.toolName, input: chunk.input });
        } else if (chunk.type === "error" || chunk.type.endsWith("-error")) {
          result.errors.push(chunk.errorText);
        }
      }
    })();

    let reply;
    for await (const message of readUIMessageStream({ stream: forMessage, onError() {} })) {
      reply = message;
    }
    await readChunks;
    if (reply) messages.push(reply);
  } catch (error) {
    result.errors.push(String(error.message ?? error));
  }
  result.latencyMs = elapsed();

  await sleep(500); // let the probe finish writing
  const usage = usageBetween(started, Date.now());
  result.modelCalls = usage.filter((u) => u.type === "model");
  result.errors.push(...usage.filter((u) => u.error).map((u) => u.error));
  result.failed = result.errors.length > 0 || !result.answer;
  const counted = result.modelCalls.filter((u) => u.total != null);
  if (counted.length) {
    const sum = (key) => counted.reduce((n, u) => n + (u[key] ?? 0), 0);
    result.tokens = { input: sum("input"), output: sum("output"), total: sum("total") };
  }
  return result;
}

const smoke = process.argv.includes("--smoke");
const RUNS = Number(arg("runs") ?? (smoke ? 1 : 3));
const results = [];
// --smoke --runs=5 retries a 503 after a minute, up to 5 attempts. The test set never
// retries: provider errors are part of the baseline.
for (let run = 1; run <= RUNS; run++) {
  if (smoke && run > 1) {
    if (!results.at(-1).errors.some((e) => e.status === 503)) break;
    await sleep(60_000 - GAP_MS);
  }
  for (const questions of smoke ? [[1]] : CONVERSATIONS) {
    const conversationId = randomUUID();
    const messages = [];
    for (const question of questions) {
      if (results.length) await sleep(GAP_MS);
      const r = await ask(question, run, conversationId, messages);
      results.push(r);
      console.log(
        `run ${run} Q${question}: ${r.httpStatus} ${r.latencyMs}ms, ${r.tokens?.total ?? "?"} tokens, ` +
          `[${r.toolCalls.map((t) => t.tool).join(", ")}], ${r.errors.length} error(s)`
      );
    }
  }
}

mkdirSync(RESULTS, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const { provider = "unknown", model } = results.flatMap((r) => r.modelCalls).find((c) => c.provider) ?? {};
const label = provider.split(".")[0];
const out = new URL(`${VERSION}-${label}-${smoke ? "smoke-" : only ? "rerun-" : ""}${stamp}.json`, RESULTS);
writeFileSync(out, JSON.stringify({ version: VERSION, provider, model, userId, results }, null, 2));
console.log(`Saved ${out.pathname}`);
if (smoke && results.at(-1).failed) process.exitCode = 1;
