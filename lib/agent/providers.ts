import { google } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

export type ProviderName = "groq" | "gemini" | "unoq";

// AGENT_PROVIDER goes first and the others are fallbacks, in this order. getModel
// rejects unknown names, so a typo fails loudly.
export const PROVIDER = (process.env.AGENT_PROVIDER || "groq") as ProviderName;
export const PROVIDERS = Array.from(
  new Set<ProviderName>([PROVIDER, "groq", "gemini"])
);

export function getModel(provider: ProviderName) {
  switch (provider) {
    case "groq":
      return groq(process.env.GROQ_MODEL || "openai/gpt-oss-120b");

    case "gemini":
      return google(process.env.GEMINI_MODEL || "gemini-3.8-flash");

    // Arduino UNO Q running llama.cpp's OpenAI-compatible server. Not used yet.
    case "unoq": {
      const baseURL = process.env.UNOQ_BASE_URL;
      if (!baseURL) throw new Error("UNOQ_BASE_URL is not set");
      const unoq = createOpenAICompatible({
        name: "unoq",
        baseURL,
        includeUsage: true, // streamed responses omit token counts without this
      });
      return unoq(process.env.UNOQ_MODEL || "unoq-local");
    }

    default:
      throw new Error(`Unknown AGENT_PROVIDER: ${provider}`);
  }
}
