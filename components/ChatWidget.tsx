"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useEffect, useRef, useState } from "react";
import { FaPaperPlane, FaXmark } from "react-icons/fa6";

const USER_ID_KEY = "chat-user-id";

// Random ID, so Sentry can group one visitor's chats without knowing who they are.
function getUserId() {
  let id = localStorage.getItem(USER_ID_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(USER_ID_KEY, id);
  }
  return id;
}

const ChatWidget = () => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  // New conversation on every page load: messages don't survive a reload either.
  const [conversationId] = useState(() => crypto.randomUUID());
  const [transport] = useState(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        body: () => ({ conversationId, userId: getUserId() }),
      })
  );
  const { messages, sendMessage, status, error } = useChat({ transport });
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, status, open]);

  // Bottom left, and raised on phones, to stay clear of Sentry's feedback button.
  return (
    <div className="fixed bottom-4 left-4 z-[5000] text-white">
      {open ? (
        <div
          role="dialog"
          aria-label="Chat about Tushar's work"
          onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
          className="mb-16 flex h-[min(32rem,calc(100vh-6rem))] w-[min(24rem,calc(100vw-2rem))] flex-col sm:mb-0 overflow-hidden rounded-xl border border-white/[.125] bg-black-100 shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-white/[.125] px-4 py-3">
            <p className="font-semibold">
              Ask about <span className="text-purple">Tushar</span>
            </p>
            <button
              type="button"
              aria-label="Close chat"
              onClick={() => setOpen(false)}
            >
              <FaXmark />
            </button>
          </div>

          <div
            ref={listRef}
            aria-live="polite"
            className="flex-1 space-y-3 overflow-y-auto p-4 text-sm"
          >
            {messages.length === 0 && (
              <p className="text-white-100">
                Hi! Ask me about Tushar&apos;s projects, experience or skills.
              </p>
            )}
            {messages.map((message) => {
              const text = message.parts
                .map((part) => (part.type === "text" ? part.text : ""))
                .join("");
              if (!text) return null;
              return (
                <p
                  key={message.id}
                  className={`w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-lg px-3 py-2 ${
                    message.role === "user"
                      ? "ml-auto bg-purple text-black"
                      : "bg-[#10132E] text-white-100"
                  }`}
                >
                  {text}
                </p>
              );
            })}
            {status === "submitted" && (
              <p className="animate-pulse text-white-100">Thinking...</p>
            )}
            {error && (
              <p role="alert" className="text-red-400">
                Something went wrong. Please try again in a minute.
              </p>
            )}
          </div>

          <form
            className="flex gap-2 border-t border-white/[.125] p-3"
            onSubmit={(e) => {
              e.preventDefault();
              const text = input.trim();
              if (!text || busy) return;
              sendMessage({ text });
              setInput("");
            }}
          >
            <input
              autoFocus
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={1000}
              aria-label="Your question"
              placeholder="Ask a question..."
              className="min-w-0 flex-1 rounded-lg border border-white/[.125] bg-[#10132E] px-3 py-2 text-sm placeholder:text-white-100/60 focus:outline-none focus:ring-1 focus:ring-purple"
            />
            <button
              type="submit"
              aria-label="Send"
              disabled={busy || !input.trim()}
              className="rounded-lg bg-purple px-3 text-black disabled:opacity-50"
            >
              <FaPaperPlane />
            </button>
          </form>
          <p className="px-3 pb-3 text-xs text-white-100">
            Chats are logged to improve this assistant. Don&apos;t share
            personal info.
          </p>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="rounded-lg border border-white/[.125] bg-black-100 px-5 py-3 text-sm font-medium shadow-2xl hover:border-purple"
        >
          Ask about my work
        </button>
      )}
    </div>
  );
};

export default ChatWidget;
