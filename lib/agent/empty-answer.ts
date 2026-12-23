import { generateId, type UIMessageChunk } from "ai";

export const MAX_STEPS = 5;
export const EMPTY_ANSWER =
  "Sorry, I couldn't put an answer together. Please try asking in a different way.";

// The last step gets no tools, so a run that spent its other steps on tool calls still ends
// with an answer. (toolChoice "none" isn't enough: gpt-oss on Groq sometimes calls a tool
// anyway, and Groq fails the request.) The dev-only first-step tool choice
// (lib/agent/experiment.ts) still applies to step 0.
export function stepSettings(stepNumber: number, firstStepToolChoice?: "required") {
  if (stepNumber === MAX_STEPS - 1) return { activeTools: [] };
  if (stepNumber === 0 && firstStepToolChoice) return { toolChoice: firstStepToolChoice };
  return undefined;
}

// Did the run write anything the visitor can read? `content` covers every step.
export const wroteText = (content: readonly { type: string; text?: string }[]) =>
  content.some((part) => part.type === "text" && !!part.text?.trim());

// A run that finishes with no text and no error would show the visitor an empty reply.
// Send an apology instead, just before the stream's finish part. lib/agent/span-errors.ts
// marks the same runs in Sentry (markEmptyAnswer).
export function apologizeIfEmpty(stream: ReadableStream<UIMessageChunk>) {
  let settled = false; // the visitor got some text, or an error or abort part
  return stream.pipeThrough(
    new TransformStream<UIMessageChunk, UIMessageChunk>({
      transform(chunk, controller) {
        if (
          (chunk.type === "text-delta" && chunk.delta.trim()) ||
          chunk.type === "error" ||
          chunk.type === "abort"
        ) {
          settled = true;
        }
        if (chunk.type === "finish" && !settled) {
          const id = generateId();
          controller.enqueue({ type: "text-start", id });
          controller.enqueue({ type: "text-delta", id, delta: EMPTY_ANSWER });
          controller.enqueue({ type: "text-end", id });
        }
        controller.enqueue(chunk);
      },
    })
  );
}
