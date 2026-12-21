// A keyless stand-in for the model, for running the chat locally (see README, "AI assistant").
// It speaks the OpenAI-compatible streaming API the UNO Q link uses: the first step asks for
// the get_projects tool, the next step answers from the tool result.
//   node scripts/fake-model.mjs            serves http://localhost:8787/v1
import { createServer } from "node:http";

const PORT = Number(process.env.PORT) || 8787;
const chunk = (delta, finish = null) => ({
  id: "fake", object: "chat.completion.chunk", created: Math.floor(Date.now() / 1000), model: "fake-model",
  choices: [{ index: 0, delta, finish_reason: finish }],
});

createServer(async (req, res) => {
  if (req.method !== "POST" || !req.url.endsWith("/chat/completions")) return res.writeHead(404).end();
  let body = "";
  for await (const part of req) body += part;
  const { messages = [] } = JSON.parse(body || "{}");
  const toolResult = messages.findLast((m) => m.role === "tool");

  const parts = toolResult
    ? [chunk({ role: "assistant", content: "Fake model: the projects tool returned " }), chunk({ content: `${String(toolResult.content).length} characters of data.` }), chunk({}, "stop")]
    : [chunk({ role: "assistant", tool_calls: [{ index: 0, id: "call_1", type: "function", function: { name: "get_projects", arguments: "{}" } }] }), chunk({}, "tool_calls")];

  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const p of parts) res.write(`data: ${JSON.stringify(p)}\n\n`);
  res.write(`data: ${JSON.stringify({ ...chunk({}), choices: [], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } })}\n\n`);
  res.end("data: [DONE]\n\n");
}).listen(PORT, () => console.log(`fake model on http://localhost:${PORT}/v1`));
