# 🌟 My Personal Portfolio

Welcome to my portfolio built with Next.js! This project showcases my work, skills, and projects in a sleek and modern web application.

## 🚀 Live Demo

Check out the live demo of my portfolio [here](https://tushars.app).

[![Deployed with Vercel](https://www.datocms-assets.com/31049/1618983297-powered-by-vercel.svg)](https://vercel.com?utm_source=your-username&utm_campaign=oss)

You can also view the design process on [Figma](https://www.figma.com/design/wO2BMzNOy4hnTdWFzRGD4n/Modern-Minimal-Portfolio-(Copy)?node-id=2001-5&t=KQUUf1ydyK4VXI13-1).

[![Figma](https://upload.wikimedia.org/wikipedia/commons/thumb/3/33/Figma-logo.svg/20px-Figma-logo.svg.png)](https://www.figma.com/design/wO2BMzNOy4hnTdWFzRGD4n/Modern-Minimal-Portfolio-(Copy)?node-id=2001-5&t=KQUUf1ydyK4VXI13-1)

## 🤖 AI assistant

The **TS** button at the bottom left of [tushars.app](https://tushars.app) opens a chat assistant that answers questions about my projects, experience, skills, testimonials and contact details. It answers only from six tools that read the site's own data (`lib/agent/tools.ts`): `get_projects`, `get_project_details`, `get_experience`, `get_skills`, `get_testimonials` and `get_contact_info`.

Write-up: DEV post for the Sentry Agent Tracing Challenge (link coming soon).

### Architecture

![How a question flows, and where each Sentry span sits](docs/agent-flow.png)

- `app/api/chat/route.ts`: the chat endpoint. Per-IP rate limit, a daily model budget, then the [AI SDK](https://ai-sdk.dev) `streamText` loop (up to 5 steps) with the six tools. The whole request has a 55 s deadline.
- `lib/agent/fallback.ts`: one model that tries a chain of models in turn.
- `lib/agent/budget.ts`: reads the requests left for the day from Groq's response headers. When the budget is used up, visitors get a "resting" reply instead of an error.
- `components/ChatWidget.tsx`: the chat panel.

### Sentry tracing

`sentry.server.config.ts` turns on Sentry's `vercelAIIntegration`, so every answer becomes a trace with an `invoke_agent portfolio-agent` span, a `generate_content` span per model call (with token usage) and an `execute_tool` span per tool call. The route sets a conversation ID so a whole chat shows up in Sentry's Conversations view. On top of the defaults:

- `lib/agent/span-errors.ts` (`failureHooks`): a failed model call marks its `invoke_agent` span and the request span as errors too. Without it, a run that failed after a tool call looked `ok`, and the request was logged as HTTP 200.
- Each model attempt is its own `ai.attempt` span with `agent.provider`, `agent.fallback_reason`, `agent.timeout_ms` and `agent.requests_left`.
- `lib/agent/stream-guard.ts`: a model stream that breaks part-way ends the run cleanly with an error, so the `invoke_agent` span still closes.
- The Dedupe integration is removed, so repeated identical errors (such as rate limits) are all counted.

### Fallback chain

Defined in `lib/agent/providers.ts`:

1. Groq `openai/gpt-oss-120b`, 15 s timeout.
2. Groq `openai/gpt-oss-20b`, 15 s timeout, if the first errors, times out or is over its share of the daily budget.
3. Optional: an OpenAI-compatible server (`UNOQ_BASE_URL`, used for an Arduino UNO Q running llama.cpp) and Gemini (`GEMINI_FALLBACK=true`).

A short rate limit gets one quick retry on the same model. Once a step has fallen back, the later steps of the same answer start from the model that worked.

### Run it locally with a fake model (no keys)

`scripts/fake-model.mjs` is a keyless stand-in that speaks the OpenAI-compatible API: it asks for `get_projects`, then answers from the result.

```bash
npm install
node scripts/fake-model.mjs            # serves http://localhost:8787/v1
```

In a second terminal, with no `.env.local` (so Sentry stays off and no real model is called):

```bash
UNOQ_BASE_URL=http://localhost:8787/v1 AGENT_FORCE_PROVIDER=unoq npm run dev
```

Open http://localhost:3000 and ask the TS button anything. `AGENT_FORCE_PROVIDER` only works under `next dev`. `node scripts/fake-model.check.mjs` runs the fake against the AI SDK, and `npm test` runs the agent's unit tests, which also need no keys.

### Environment variables

Names only; set them in `.env.local` or in Vercel.

| Name | Used for |
|---|---|
| `GROQ_API_KEY` | Groq models (the main chain) |
| `GROQ_MODEL`, `GROQ_FALLBACK_MODEL` | optional: override the two Groq models |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` | sending server and browser events to Sentry |
| `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN` | uploading source maps at build time |
| `UNOQ_BASE_URL`, `UNOQ_MODEL` | optional: an OpenAI-compatible server added to the chain |
| `GEMINI_FALLBACK`, `GEMINI_MODEL`, `GOOGLE_GENERATIVE_AI_API_KEY` | optional: Gemini as the last link |
| `AGENT_FORCE_PROVIDER`, `AGENT_DEADLINE_MS`, `AGENT_FIRST_STEP_TOOL_CHOICE` | dev only (`next dev`): experiment switches, ignored in production |

## 📂 Project Structure
Here's a brief overview of the project's structure:

## 🛠️ Technologies Used
- [Next.js](https://nextjs.org/)
- [Tailwind CSS](https://tailwindcss.com/)
- [Framer Motion](https://www.framer.com/motion/)
- [Three.js](https://threejs.org/)
- [Vercel](https://vercel.com/) for deployment

## 📸 Screenshots
### Home Page
![image](https://github.com/tusharshah21/tushar-repo/assets/96661387/06372468-e79c-4214-abcd-22ce1a2ef195)

### Projects Page
![image](https://github.com/tusharshah21/tushar-repo/assets/96661387/595f9ca4-6237-49c9-a3ba-62c377927372)

## 📄 License
This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 📬 Contact
Feel free to reach out to me via [tusharkumarshah14394@example.com](mailto:tusharkumarshah14394@example.com) or connect with me on [LinkedIn](https://www.linkedin.com/in/tushar21shah/).

## 📚 Learn More
To learn more about the technologies used:
- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Tailwind CSS Documentation](https://tailwindcss.com/docs) - explore Tailwind's utility-first CSS framework.
- [Framer Motion Documentation](https://www.framer.com/api/motion/) - understand animations with Framer Motion.
- [Three.js Documentation](https://threejs.org/docs/) - dive into the world of 3D graphics with Three.js.

Thank you for visiting my portfolio! I hope you enjoy exploring my work as much as I enjoyed creating it.
