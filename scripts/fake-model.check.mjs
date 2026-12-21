import { spawn } from "node:child_process";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { streamText, tool, isStepCount } from "ai";
import { z } from "zod";
const server = spawn(process.execPath, ["scripts/fake-model.mjs"], { env: { ...process.env, PORT: "8799" } });
await new Promise((r) => server.stdout.once("data", r));
const fake = createOpenAICompatible({ name: "fake", baseURL: "http://localhost:8799/v1", includeUsage: true });
const r = streamText({ model: fake("fake-model"), prompt: "What projects has Tushar built?", stopWhen: isStepCount(5),
  tools: { get_projects: tool({ description: "projects", inputSchema: z.object({}), execute: async () => [{ name: "A" }, { name: "B" }] }) } });
const text = await r.text; server.kill();
if (!/Fake model: the projects tool returned \d+ characters/.test(text)) { console.error("FAIL", text); process.exit(1); }
console.log("ok:", text);
