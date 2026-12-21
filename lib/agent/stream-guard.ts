// A model stream that breaks part-way (a timeout or dropped connection after the first
// tokens) errors the whole stream. The AI SDK then never finishes the agent run: its
// invoke_agent span stays open and the response fails to pipe. This turns the break into
// an error part and closes the stream, so the run ends like any other model error.
export function endOnBreak<T>(
  stream: ReadableStream<T>,
  on: {
    chunk?: (chunk: T) => void; // every part, before it's passed on
    broke: (error: unknown) => T; // the stream threw: the part to send instead
    end: (how: "done" | "broke" | "cancel") => void; // once, however it ends
  }
): ReadableStream<T> {
  const reader = stream.getReader();
  let ended = false;
  const end = (how: "done" | "broke" | "cancel") => {
    if (ended) return;
    ended = true;
    on.end(how);
  };

  return new ReadableStream<T>({
    async pull(controller) {
      try {
        const { done, value } = await reader.read();
        if (done) {
          end("done");
          controller.close();
          return;
        }
        on.chunk?.(value);
        controller.enqueue(value);
      } catch (error) {
        controller.enqueue(on.broke(error));
        end("broke");
        controller.close();
      }
    },
    // The visitor left, or the SDK stopped reading.
    cancel(reason) {
      end("cancel");
      return reader.cancel(reason);
    },
  });
}
