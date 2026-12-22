# Tushar Kumar Shah: portfolio

**Full Stack Developer crafting unique digital solutions.** This is the source of my portfolio at **[tushars.app](https://tushars.app)**: a Next.js site with a built-in AI assistant that answers questions about my work, traced end to end in Sentry.

[Live site](https://tushars.app) · [Design on Figma](https://www.figma.com/design/wO2BMzNOy4hnTdWFzRGD4n/Modern-Minimal-Portfolio-(Copy)?node-id=2001-5&t=KQUUf1ydyK4VXI13-1) · DEV write-up for the Sentry Agent Tracing Challenge (link coming soon)

![tushars.app home page](docs/home.png)

## 🧭 What's on the site

| Section | What it shows | Source |
|---|---|---|
| Hero | "Hi! I'm Tushar, passionate about transforming concepts into applications." | `components/Hero.tsx` |
| About | A bento grid: who I am, time zones, my tech stack, and a "start a project together" card | `components/Grid.tsx` |
| Projects | Four live projects (below) | `components/RecentProjects.tsx` |
| Testimonials | Five people I've worked with, in a moving carousel | `components/Clients.tsx` |
| Experience | Five roles (below) | `components/Experience.tsx` |
| Approach | How I work: planning and strategy, development with progress updates, launch | `components/Approach.tsx` |
| Contact | Links to GitHub, X, LinkedIn, Instagram and WhatsApp | `components/Footer.tsx` |
| AI assistant | The **TS** button at the bottom left (see below) | `components/ChatWidget.tsx` |

All of the site's content lives in one file, `data/index.ts`. The AI assistant's tools read the same file, so the site and the assistant never disagree.

### Projects

| Project | What it is | Live |
|---|---|---|
| Gemini clone | Gemini API chat with recent questions in a sidebar, predefined queries and a loading animation | [gemini-clone-azure-nine.vercel.app](https://gemini-clone-azure-nine.vercel.app/) |
| Robowar Registration Platform | Registration platform for the Robowar competition, with secure data handling and real-time updates | [robowars.vercel.app](https://robowars.vercel.app/) |
| Community Platform | Community site for Hackoverflow Society, built with Next.js, PostgreSQL and WebSockets | [hackoverflow-society-website.vercel.app](https://hackoverflow-society-website.vercel.app/) |
| EtherSend (Sepolia DApp) | Send Ethereum with messages and GIFs, with MetaMask and transaction history | [crypto-transfer-web3.vercel.app](https://crypto-transfer-web3.vercel.app/) |

### Experience

- **Full Stack Developer**, Innovmeta
- **Lead Frontend Developer**, BGC (Bhartiya Gaming Community)
- **Frontend Engineer Intern**, QArt Fashion, EDUNET (IBM)
- **Operations Incharge**, QArt Fashion
- **Graphic Designer**, GDG Cloud, IEEE CIS, ExpressBytes

## 🤖 AI assistant

The **TS** button at the bottom left of [tushars.app](https://tushars.app) opens a chat assistant that answers questions about my projects, experience, skills, testimonials and contact details. It answers only from six tools that read the site's own data (`lib/agent/tools.ts`): `get_projects`, `get_project_details`, `get_experience`, `get_skills`, `get_testimonials` and `get_contact_info`.

![The assistant answering "What projects has Tushar built?"](docs/chat-answer.png)

### Architecture

![How a question flows, and where each Sentry span sits](docs/agent-flow.png)

- `app/api/chat/route.ts`: the chat endpoint. Per-IP rate limit (5 chats a minute, 20 a day), a daily model budget, then the [AI SDK](https://ai-sdk.dev) `streamText` loop (up to 5 steps) with the six tools. The whole request has a 55 s deadline.
- `lib/agent/fallback.ts`: one model that tries a chain of models in turn.
- `lib/agent/budget.ts`: reads the requests left for the day from Groq's response headers. When the budget is used up, visitors get a "resting" reply instead of an error.
- `components/ChatWidget.tsx`: the chat panel.

### Fallback chain

Defined in `lib/agent/providers.ts`:

1. Groq `openai/gpt-oss-120b`, 15 s timeout.
2. Groq `openai/gpt-oss-20b`, 15 s timeout, if the first errors, times out or is over its share of the daily budget.
3. Optional: an OpenAI-compatible server (`UNOQ_BASE_URL`, used for an Arduino UNO Q running llama.cpp) and Gemini (`GEMINI_FALLBACK=true`).

A short rate limit gets one quick retry on the same model. Once a step has fallen back, the later steps of the same answer start from the model that worked.

## 🔭 Sentry: how the agent is traced, and what it found

![A Sentry trace of one answer: invoke_agent, generate_content and execute_tool spans](docs/sentry-trace.png)

### What's instrumented

`sentry.server.config.ts` turns on Sentry's `vercelAIIntegration`, so every answer becomes a trace with an `invoke_agent portfolio-agent` span, a `generate_content` span per model call (with token usage) and an `execute_tool` span per tool call. The route sets a conversation ID so a whole chat shows up in Sentry's Conversations view. On top of the defaults:

- `lib/agent/span-errors.ts` (`failureHooks`): a failed model call marks its `invoke_agent` span and the request span as errors too.
- Each model attempt is its own `ai.attempt` span with `agent.provider`, `agent.fallback_reason`, `agent.timeout_ms`, `agent.requests_left` and `agent.budget_mode`. The agent span records `agent.sticky_provider` when a request stays on the model that worked.
- `lib/agent/stream-guard.ts`: a model stream that breaks part-way ends the run cleanly with an error, so the `invoke_agent` span still closes.
- The Dedupe integration is removed, so repeated identical errors (such as rate limits) are all counted.
- `lib/sentry-privacy.ts` keeps visitors anonymous: no IP addresses, cookies or request bodies are sent. Prompts, model outputs and tool data are still recorded, which is what makes the traces useful.

### What the traces showed

- **Day one on Gemini's free tier:** only 3 of 15 test runs answered, taking 90 to 351 s per question. Most of the rest failed with 503 "high demand" or hit the free tier's 20 requests a day.
- **Gemini to Groq, same code:** 10 of 15 runs answered, at 0.6 to 2.7 s per question.
- **Tool data:** `get_skills` returned 5,765 characters, mostly image URLs, and the next model call grew from 1,207 to 5,881 input tokens. The model also guessed React from an icon's file name (`/re.svg`). Version 2 sends clean technology names instead.
- **Version 2:** 15 of 15 runs answered. That came from spacing the test requests 20 s apart, not from the fallback: Sentry showed no retries or fallbacks in those runs.
- **Fallback:** with a bad key, each answer cost 2 failed attempts; staying on the model that worked cut that to 1. When the first model hung, the answer still came in 32 s, after two 15 s waits.
- **Budget:** `agent.requests_left` reads Groq's headers as they count down (99, then 98), and when they run low the assistant sends a resting reply instead of an error.
- **Edge experiment:** the same agent on an Arduino UNO Q (Qwen 3.5 0.8B on llama.cpp) took 98.5 s for "What projects has Tushar built?", against 1.4 to 6.0 s on Groq. Forcing a tool call got 2 of 4 answers right, but two runs hit the 10 minute limit and one invented contact details.

### Six monitoring gaps, all fixed

| Gap | What went wrong | Fix |
|---|---|---|
| Failed runs shown as ok | A model call failed after a tool call, but the agent span and the request said `ok` | `2ff7ff3`: `failureHooks` copy the error to the agent and request spans |
| HTTP 200 on stream errors | Every failed request was logged as HTTP 200, because the response had already started streaming | `2ff7ff3`: the request span itself is marked as an error with `agent.error_type` |
| Dedupe merging errors | Five identical Groq 429s became one event | `2ff7ff3`: Dedupe removed |
| Token counts vs tokens the board processed | Sentry reported the full prompt (767 and 1,079 input tokens), but the board's prompt cache meant it processed only 21 and 299 new ones | `1735b65`: llama-server's timings recorded as `agent.edge.*` attributes |
| "token" attributes scrubbed | Attributes named `*_tokens` arrived empty: Sentry's data scrubbing treats "token" as a secret | `1735b65`: renamed without "token" |
| Agent span not closing on timeout | When a stream broke mid-answer, the `invoke_agent` span never closed and the response was cut off | `e995642`: `stream-guard.ts` ends the run cleanly with an error the trace shows |

## 🛠️ Tech stack

- [Next.js 14](https://nextjs.org/) (App Router) and TypeScript
- [Tailwind CSS](https://tailwindcss.com/) and [Framer Motion](https://www.framer.com/motion/)
- [Three.js](https://threejs.org/) with React Three Fiber and three-globe
- [AI SDK](https://ai-sdk.dev) with [Groq](https://groq.com/) models
- [Sentry](https://sentry.io/) for tracing and errors
- [Vercel](https://vercel.com/) for hosting, with Vercel Analytics and Speed Insights

## 📂 Project structure

```
app/                 pages, layout, Open Graph image and the chat API (app/api/chat/route.ts)
components/          the site's sections, the chat widget, and UI effects in components/ui/
data/index.ts        all site content: projects, experience, testimonials, links
lib/agent/           the assistant: tools, providers, fallback, budget, Sentry span handling
lib/rate-limit.ts    per-IP chat limits
scripts/             test questions, a fake model, a Groq usage probe
sentry.*.config.ts   Sentry setup for the server and edge runtimes
instrumentation*.ts  Next.js hooks that load Sentry
```

## 🚀 Run it locally

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # the agent's unit tests, no keys needed
```

### The assistant with a fake model (no keys)

`scripts/fake-model.mjs` is a keyless stand-in that speaks the OpenAI-compatible API: it asks for `get_projects`, then answers from the result.

```bash
node scripts/fake-model.mjs            # serves http://localhost:8787/v1
```

In a second terminal, with no `.env.local` (so Sentry stays off and no real model is called):

```bash
UNOQ_BASE_URL=http://localhost:8787/v1 AGENT_FORCE_PROVIDER=unoq npm run dev
```

Open http://localhost:3000 and ask the TS button anything. `AGENT_FORCE_PROVIDER` only works under `next dev`. `node scripts/fake-model.check.mjs` runs the fake against the AI SDK.

### Environment variables

Names only; set them in `.env.local` or in Vercel. `.env.example` lists them too.

| Name | Used for |
|---|---|
| `GROQ_API_KEY` | Groq models (the main chain) |
| `GROQ_MODEL`, `GROQ_FALLBACK_MODEL` | optional: override the two Groq models |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` | sending server and browser events to Sentry |
| `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN` | uploading source maps at build time |
| `UNOQ_BASE_URL`, `UNOQ_MODEL` | optional: an OpenAI-compatible server added to the chain |
| `GEMINI_FALLBACK`, `GEMINI_MODEL`, `GOOGLE_GENERATIVE_AI_API_KEY` | optional: Gemini as the last link |
| `AGENT_FORCE_PROVIDER`, `AGENT_DEADLINE_MS`, `AGENT_FIRST_STEP_TOOL_CHOICE` | dev only (`next dev`): experiment switches, ignored in production |

## 🙏 Credits

The original portfolio design comes from JavaScript Mastery (Adrian Hajdin). The AI assistant, its Sentry tracing and the content are my own.

## 📬 Contact

Reach me through the contact links on [tushars.app](https://tushars.app), on [LinkedIn](https://www.linkedin.com/in/tushar21shah/) or on [GitHub](https://github.com/tusharshah21).
