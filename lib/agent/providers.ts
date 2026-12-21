import { google } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

import { DEV, edgeMetadata } from "@/lib/agent/experiment";

export type ProviderName = "groq" | "unoq" | "gemini";
export type Link = {
  provider: ProviderName;
  model:
    | ReturnType<typeof groq>
    | ReturnType<typeof google>
    | ReturnType<ReturnType<typeof createOpenAICompatible>>;
  timeoutMs?: number; // unset: whatever is left of the request's time
  reserve?: number; // skipped with fewer requests than this left today (lib/agent/budget.ts)
};

const GROQ_TIMEOUT_MS = 15_000;
const env = process.env;

// The models the agent tries, in this order.
export const CHAIN: Link[] = [
  {
    provider: "groq",
    model: groq(env.GROQ_MODEL || "openai/gpt-oss-120b"),
    timeoutMs: GROQ_TIMEOUT_MS,
    reserve: 15, // leaves the rest of the day's requests to the secondary
  },
  {
    provider: "groq",
    model: groq(env.GROQ_FALLBACK_MODEL || "openai/gpt-oss-20b"),
    timeoutMs: GROQ_TIMEOUT_MS,
    reserve: 5, // one request makes up to 5 model calls
  },
];

// Arduino UNO Q running llama.cpp's OpenAI-compatible server.
if (env.UNOQ_BASE_URL) {
  const unoq = createOpenAICompatible({
    name: "unoq",
    baseURL: env.UNOQ_BASE_URL,
    includeUsage: true, // streamed responses omit token counts without this
    metadataExtractor: {
      extractMetadata: async ({ parsedBody }) => edgeMetadata(parsedBody),
      createStreamExtractor: () => {
        let last: unknown; // llama-server puts its timings on the final chunk
        return {
          processChunk: (chunk) => {
            if (edgeMetadata(chunk)) last = chunk;
          },
          buildMetadata: () => edgeMetadata(last),
        };
      },
    },
  });
  CHAIN.push({ provider: "unoq", model: unoq(env.UNOQ_MODEL || "unoq-local") });
}

if (env.GEMINI_FALLBACK === "true") {
  CHAIN.push({ provider: "gemini", model: google(env.GEMINI_MODEL || "gemini-3.8-flash") });
}

// Dev only (lib/agent/experiment.ts): keep just the forced provider's links.
if (DEV.forceProvider) {
  const only = CHAIN.filter((link) => link.provider === DEV.forceProvider);
  if (!only.length) throw new Error(`AGENT_FORCE_PROVIDER=${DEV.forceProvider} isn't in the chain`);
  CHAIN.splice(0, CHAIN.length, ...only);
}
