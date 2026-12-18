// Records token usage and errors per model/tool call, plus Sentry upload statuses,
// to scripts/results/usage.jsonl. Observes only: the agent code is not involved.
// Load it with: NODE_OPTIONS="--require ./scripts/usage-probe.cjs" npm run dev
const { appendFileSync, mkdirSync } = require("node:fs");
const { join } = require("node:path");
const dc = require("node:diagnostics_channel");

const dir = join(__dirname, "results");
mkdirSync(dir, { recursive: true });
const write = (entry) =>
  appendFileSync(
    join(dir, "usage.jsonl"),
    JSON.stringify({ at: Date.now(), ...entry }) + "\n"
  );

const errorInfo = (e) =>
  e
    ? { name: e.name, status: e.statusCode ?? null, message: String(e.message ?? e).slice(0, 300) }
    : null;

// Token usage. Streamed calls only report it here, not on the channel below.
(globalThis.AI_SDK_TELEMETRY_INTEGRATIONS ??= []).push({
  onLanguageModelCallEnd({ provider, modelId, usage, finishReason }) {
    write({
      type: "model",
      provider,
      model: modelId,
      input: usage?.inputTokens ?? null,
      output: usage?.outputTokens ?? null,
      reasoning: usage?.outputTokenDetails?.reasoningTokens ?? null,
      total: usage?.totalTokens ?? null,
      finishReason,
    });
  },
});

// Tool calls and failures.
dc.tracingChannel("ai:telemetry").subscribe({
  asyncEnd({ type, event, result, error }) {
    if (type === "languageModelCall" && error) {
      write({ type: "model", provider: event.provider, model: event.modelId, error: errorInfo(error) });
    } else if (type === "executeTool") {
      const failed = result?.output?.type === "tool-error" && result.output.error;
      write({ type: "tool", tool: event.toolCall.toolName, error: errorInfo(error || failed) });
    }
  },
});

dc.subscribe("http.client.response.finish", ({ request, response }) => {
  const host = request.getHeader?.("host") ?? "";
  if (/sentry\.io$/.test(host)) write({ type: "sentry", status: response.statusCode });
});
