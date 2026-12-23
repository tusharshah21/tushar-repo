import * as Sentry from "@sentry/nextjs";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateId,
  isStepCount,
  safeValidateUIMessages,
  streamText,
  toUIMessageStream,
} from "ai";
import { z } from "zod";

import { withBudget } from "@/lib/agent/budget";
import { AGENT_VERSION } from "@/lib/agent/config";
import { apologizeIfEmpty, MAX_STEPS, stepSettings, wroteText } from "@/lib/agent/empty-answer";
import { errorType } from "@/lib/agent/errors";
import { DEV } from "@/lib/agent/experiment";
import { modelWithFallback } from "@/lib/agent/fallback";
import { CHAIN } from "@/lib/agent/providers";
import { markEmptyAnswer } from "@/lib/agent/span-errors";
import { tools } from "@/lib/agent/tools";
import { isRateLimited } from "@/lib/rate-limit";

// Sentry can't trace the AI SDK on the edge runtime.
export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BODY_CHARS = 100_000;
const MAX_USER_CHARS = 1_000; // the widget's input allows the same

const RESTING =
  "The assistant is resting for now, because it has used up today's free model quota. Please try again later, or email Tushar at tusharkumarshah14394@gmail.com.";

// A normal chat reply, so the widget shows it like any answer.
function resting() {
  return createUIMessageStreamResponse({
    stream: createUIMessageStream({
      execute({ writer }) {
        const id = generateId();
        writer.write({ type: "text-start", id });
        writer.write({ type: "text-delta", id, delta: RESTING });
        writer.write({ type: "text-end", id });
      },
    }),
  });
}

const INSTRUCTIONS = `You are the assistant on Tushar's portfolio website. You answer questions about Tushar's work: projects, experience, skills, testimonials and how to get in touch.
Look things up with the tools and answer only from what they return. If something isn't in the results, say clearly that it isn't listed.
Never infer facts from file names or URLs. Don't connect a technology to a job unless that job's entry names it, even if a project or the skills list uses it.
Politely decline unrelated requests. Keep answers short and in plain text, without Markdown.`;

const bodySchema = z.object({
  messages: z.array(z.unknown()).min(1).max(40),
  conversationId: z.uuid(),
  userId: z.uuid(),
});

async function parseBody(req: Request) {
  const raw = await req.text();
  if (raw.length > MAX_BODY_CHARS) return null;

  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }

  const body = bodySchema.safeParse(json);
  if (!body.success) return null;

  const validated = await safeValidateUIMessages({
    messages: body.data.messages,
  });
  if (!validated.success) return null;

  // Files are refused because the AI SDK may download the URLs they point to. Only the
  // visitor's messages are length-checked: the agent's earlier answers can be longer.
  const messages = validated.data;
  const textLength = (m: (typeof messages)[number]) =>
    m.parts.reduce((n, p) => n + (p.type === "text" ? p.text.length : 0), 0);
  const allowed = messages.every(
    (m) =>
      m.role !== "system" &&
      m.parts.every((p) => p.type !== "file") &&
      (m.role !== "user" || textLength(m) <= MAX_USER_CHARS)
  );
  if (!allowed || messages[messages.length - 1].role !== "user") return null;

  return { ...body.data, messages };
}

export async function POST(req: Request) {
  // Time left to close the stream. DEV.deadlineMs is unset outside next dev.
  const deadline = Date.now() + (DEV.deadlineMs ?? (maxDuration - 5) * 1000);

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim();
  if (isRateLimited(ip || "unknown")) {
    return new Response("Too many requests", {
      status: 429,
      headers: { "Retry-After": "60" },
    });
  }

  const body = await parseBody(req);
  if (!body) return new Response("Invalid request", { status: 400 });

  // Set before any AI call so every span lands in the right Sentry conversation.
  Sentry.setConversationId(body.conversationId);
  Sentry.setUser({ id: body.userId });

  const budget = withBudget(CHAIN);
  const span = Sentry.getActiveSpan();
  if (span) Sentry.getRootSpan(span).setAttribute("agent.budget_mode", budget.mode);
  if (span && DEV.firstStepToolChoice) {
    Sentry.getRootSpan(span).setAttribute("agent.first_step_tool_choice", DEV.firstStepToolChoice);
  }
  if (budget.mode === "resting") return resting();

  const result = streamText({
    model: modelWithFallback(budget.chain, deadline, budget.mode),
    instructions: INSTRUCTIONS,
    messages: await convertToModelMessages(body.messages),
    tools,
    stopWhen: isStepCount(MAX_STEPS),
    // The last step must answer; dev only, the first step must call a tool.
    prepareStep: ({ stepNumber }) => stepSettings(stepNumber, DEV.firstStepToolChoice),
    maxOutputTokens: 4096,
    maxRetries: 0, // modelWithFallback does the retrying
    abortSignal: req.signal,
    runtimeContext: { provider: budget.chain[0].provider, agentVersion: AGENT_VERSION },
    telemetry: {
      functionId: "portfolio-agent",
      includeRuntimeContext: { provider: true, agentVersion: true },
    },
    // No text at all, and the run didn't fail and the visitor didn't leave.
    onEnd: ({ callId, content, finishReason }) => {
      if (finishReason !== "error" && !req.signal.aborted && !wroteText(content)) {
        markEmptyAnswer(callId);
      }
    },
    onError: ({ error }) => {
      // Provider errors were captured per attempt, and Sentry skips those here.
      Sentry.captureException(error, {
        tags: { error_type: errorType(error) },
      });
    },
  });

  return createUIMessageStreamResponse({
    // Visitors only get the answer, not the model's reasoning.
    stream: apologizeIfEmpty(toUIMessageStream({ stream: result.stream, sendReasoning: false })),
  });
}
