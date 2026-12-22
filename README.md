# tushars.app

My portfolio site, with an AI assistant that answers questions about my work and is traced end to end in [Sentry](https://sentry.io/).

**[Live site](https://tushars.app)** · [Figma design](https://www.figma.com/design/wO2BMzNOy4hnTdWFzRGD4n/Modern-Minimal-Portfolio-(Copy)?node-id=2001-5&t=KQUUf1ydyK4VXI13-1) · DEV write-up (coming soon)

![tushars.app home page](docs/home.png)

## Features

- **Portfolio:** projects, experience, testimonials and contact links, all from one data file (`data/index.ts`).
- **AI assistant:** the **TS** button opens a chat that answers only from six tools reading that same file.
- **Resilient models:** Groq `gpt-oss-120b`, then `gpt-oss-20b`, with per-attempt timeouts, a 55 s request deadline, a daily quota budget and per-IP limits.
- **Traced in Sentry:** every answer is a trace of `invoke_agent`, `generate_content` and `execute_tool` spans, with failures marked at every level.

## Tech stack

Next.js 14 (App Router) · TypeScript · Tailwind CSS · Framer Motion · Three.js · [AI SDK](https://ai-sdk.dev) · Groq · Sentry · Vercel

## Getting started

Requires Node.js 24 (the `engines` field in `package.json`).

```bash
npm install
npm run dev     # http://localhost:3000
npm test        # unit tests, no keys needed
```

The site runs without any keys. For the assistant, copy `.env.example` to `.env.local` and add a `GROQ_API_KEY`, or run it against the bundled fake model:

```bash
node scripts/fake-model.mjs                                        # terminal 1
UNOQ_BASE_URL=http://localhost:8787/v1 AGENT_FORCE_PROVIDER=unoq npm run dev   # terminal 2
```

<details>
<summary>Environment variables</summary>

| Name | Used for |
|---|---|
| `GROQ_API_KEY` | Groq models (the main chain) |
| `GROQ_MODEL`, `GROQ_FALLBACK_MODEL` | optional: override the two Groq models |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` | server and browser events |
| `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN` | source map upload at build time |
| `UNOQ_BASE_URL`, `UNOQ_MODEL` | optional: an OpenAI-compatible server in the chain |
| `GEMINI_FALLBACK`, `GEMINI_MODEL`, `GOOGLE_GENERATIVE_AI_API_KEY` | optional: Gemini as the last link |
| `AGENT_FORCE_PROVIDER`, `AGENT_DEADLINE_MS`, `AGENT_FIRST_STEP_TOOL_CHOICE` | dev only (`next dev`), ignored in production |

</details>

## How the assistant works

![How a question flows, and where each Sentry span sits](docs/agent-flow.png)

| File | Role |
|---|---|
| `app/api/chat/route.ts` | Chat endpoint: rate limit, budget, then the AI SDK `streamText` loop (up to 5 steps) |
| `lib/agent/tools.ts` | The six tools: projects, project details, experience, skills, testimonials, contact |
| `lib/agent/providers.ts`, `fallback.ts` | The model chain, and staying on the model that worked |
| `lib/agent/budget.ts` | Reads Groq's remaining requests; sends a resting reply when they run low |
| `lib/agent/span-errors.ts`, `stream-guard.ts` | Make failures show on the agent and request spans, and close the agent span when a stream breaks |
| `sentry.server.config.ts`, `lib/sentry-privacy.ts` | Sentry setup: `vercelAIIntegration`, Dedupe off, no IPs, cookies or request bodies |

## What Sentry found

Building the assistant with Sentry open exposed six monitoring gaps, all now fixed:

| Gap | Fix |
|---|---|
| Failed runs shown as ok: the model span had the error, the agent span and request said `ok` | `2ff7ff3` |
| Every failed request logged as HTTP 200, because streaming had already started | `2ff7ff3` |
| Dedupe merged five identical 429s into one event | `2ff7ff3` |
| Token counts showed the full prompt, not what the edge board actually processed | `1735b65` |
| Attributes named `*_tokens` arrived empty, scrubbed as secrets | `1735b65` |
| A stream that broke mid-answer left the agent span open and cut the response off | `e995642` |

<details>
<summary>Results from the test runs</summary>

- Gemini free tier: 3 of 15 runs answered, at 90 to 351 s per question.
- Same code on Groq: 10 of 15 answered, at 0.6 to 2.7 s per question.
- Version 2: 15 of 15, thanks to spacing the requests 20 s apart, not the fallback.
- Bad key: 2 failed attempts per answer, cut to 1 by staying on the model that worked.
- Arduino UNO Q running Qwen 3.5 0.8B: 98.5 s for one question, against 1.4 to 6.0 s on Groq.

</details>

![A Sentry trace of one answer](docs/sentry-trace.png)

## Contact

[LinkedIn](https://www.linkedin.com/in/tushar21shah/) · [GitHub](https://github.com/tusharshah21) · [tushars.app](https://tushars.app)
