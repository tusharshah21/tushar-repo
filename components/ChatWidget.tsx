"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { FaPaperPlane, FaXmark } from "react-icons/fa6";
import { TbSparkles } from "react-icons/tb";
import photo from "@/public/profile.png";

const USER_ID_KEY = "chat-user-id";
const NUDGE_KEY = "chat-nudge-seen";
const LABEL = "Ask my AI assistant";

// Random ID, so Sentry can group one visitor's chats without knowing who they are.
function getUserId() {
  let id = localStorage.getItem(USER_ID_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(USER_ID_KEY, id);
  }
  return id;
}

function markNudgeSeen() {
  try {
    localStorage.setItem(NUDGE_KEY, "1");
  } catch {}
}

const ChatWidget = () => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [nudge, setNudge] = useState(false);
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

  // First visit only: marked as seen once shown or once the chat opens, so it never comes back.
  useEffect(() => {
    if (open) return;
    try {
      if (localStorage.getItem(NUDGE_KEY)) return;
    } catch {}
    const show = () => {
      setNudge(true);
      markNudgeSeen();
    };

    // Phones: wait until the visitor has scrolled past the hero, not a timer.
    if (window.matchMedia("(max-width: 767px)").matches) {
      const hero = document.getElementById("hero");
      if (!hero) return;
      const observer = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting || entry.boundingClientRect.bottom > 0) return;
        observer.disconnect();
        show();
      });
      observer.observe(hero);
      return () => observer.disconnect();
    }

    const timer = setTimeout(show, 4000);
    return () => clearTimeout(timer);
  }, [open]);

  const openChat = () => {
    setNudge(false);
    markNudgeSeen();
    setOpen(true);
  };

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
        <div className="relative">
          {nudge && (
            <div
              role="status"
              className="absolute bottom-full left-0 mb-3 flex w-max max-w-[15rem] items-start gap-2 rounded-lg border border-white/[.125] bg-black-100 px-3 py-2 text-sm shadow-2xl"
            >
              <p>Hi! Ask my AI about my projects.</p>
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => setNudge(false)}
                className="mt-0.5 text-white-100 hover:text-white"
              >
                <FaXmark />
              </button>
              <span
                aria-hidden
                className="absolute -bottom-1.5 left-5 h-3 w-3 rotate-45 border-b border-r border-white/[.125] bg-black-100"
              />
            </div>
          )}
          <button
            type="button"
            aria-label={LABEL}
            onClick={openChat}
            className="group relative block h-12 w-12 rounded-full border border-white/[.125] bg-black-100 shadow-2xl hover:border-purple focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple sm:h-14 sm:w-14"
          >
            <span className="absolute inset-0 overflow-hidden rounded-full">
              <Image
                src={photo}
                alt=""
                fill
                sizes="112px"
                className="scale-[2] object-cover object-[50%_45%]"
              />
            </span>
            <span
              className={`absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-purple text-black ring-2 ring-black-100 ${
                nudge ? "motion-safe:animate-pulse" : ""
              }`}
            >
              <TbSparkles className="h-3.5 w-3.5" />
            </span>
            <span
              aria-hidden
              className="pointer-events-none absolute left-full top-1/2 ml-3 -translate-y-1/2 whitespace-nowrap rounded-md border border-white/[.125] bg-black-100 px-2 py-1 text-xs opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 motion-safe:transition-opacity"
            >
              {LABEL}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};

export default ChatWidget;
