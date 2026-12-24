# Workflow Friction Mapper

[![CI](https://github.com/Yasuui/workflow-friction-mapper/actions/workflows/ci.yml/badge.svg)](https://github.com/Yasuui/workflow-friction-mapper/actions/workflows/ci.yml)

Describe a process you run at work. An agent splits it into steps, names where it gets stuck, and returns a plan with one first move. Time and cost figures are computed from numbers you enter, never by the model.

**[Try it live](https://workflow-friction-mapper.vercel.app)** · choose *Explore a real example* for a finished report with no model call.

![Workflow Friction Mapper: find the friction before you automate](docs/screenshots/social-card.png)

Teams often automate a process before they understand it. This is the conversation to have first.

## How it works

```text
Browser        chat, guided intake, attachments (PDF, text, CSV, JSON, images)
   |
/api/optimize  1. request guard      roles, types, sizes; no remote file URLs
   |           2. attachments        read as bounded text, PDFs in a killable worker
   |           3. spend limits       per client, shared, per instance; fail closed
   |           4. live model         Gemini 3.1 Flash-Lite through Vercel AI Gateway
   |           5. reply checker      reject, repair once, or fall back to rules
   |
Browser        facts checked against your own words, figures computed, exports
```

If the model is missing, limited, slow or wrong, a deterministic rule-based agent answers and says so. That is also **demo mode**: with no key, the whole app runs on rules at no cost.

## Guardrails

- **Facts must quote you.** Each claim carries `kind: "fact" | "inference"`. A "fact" whose quote is not in your material is shown as an assumption.
- **Hours come from code.** Yearly hours are recomputed from the minutes and frequency you state. A reply that promises a saving you never gave is rejected.
- **Sign-offs survive.** If you ask to keep an approval or a check, a plan that drops, automates or reorders it is rejected.
- **Files are data.** Attachment text never enters the system prompt. The model has no tools, and links, images and HTML in its output are neutralised, exports included.
- **Exports are inert.** The n8n export is placeholder nodes only. Importing it cannot send, write or spend.

## How good is it?

`npm run eval` scores two fixed, synthetic sets offline, and CI fails if either result changes.

| What is measured | Result |
| --- | --- |
| Rule-based fallback, whole workflows | 7 of 14 cases meet every expectation |
| Reply checker, plausible but wrong plans | catches 8 of 13 wrong replies, rejects 0 of 4 good ones |
| Live model | **Not graded yet.** `npm run eval:live` runs the same cases |

The failures are listed in [docs/evaluation.md](docs/evaluation.md).

## Limits

- The fallback is a safety net, not an equal. It often gives generic advice and can miss a constraint you stated.
- The checker does not catch an invented tool, a wrong recipient or a quietly dropped step. A person has to read the plan.
- Request limits cap the number of model calls, not the bill. A provider budget has to be set in the account.
- Saving ranges are planning assumptions per kind of change, not measurements.
- Product analytics is not delivering events yet ([why](docs/analytics-event-contract.md#delivery-status)).

## Run it

Node.js 22.13 or newer. No key needed.

```bash
npm install
npm run dev      # http://localhost:3000, demo mode
npm run lint
npm test         # typecheck, production build, tests
npm run eval     # offline evaluation
```

Set `OPENAI_API_KEY` to use `gpt-5-mini`, or point it at any OpenAI-compatible endpoint. See [.env.example](.env.example).

## Privacy

No account and no stored workflows. In live mode your messages and attachment text go to the model provider. Workflow text is never sent to PostHog. Details in [PRIVACY.md](PRIVACY.md).

## Product views

![Interactive workflow map](docs/screenshots/planner-1440.jpg)

[Tablet](docs/screenshots/planner-834.jpg) · [Phone](docs/screenshots/planner-390.jpg) · [Checklist](docs/screenshots/checklist.jpg) · [Chat](docs/screenshots/chat-390.jpg)

## Find your way around

| Path | Contents |
| --- | --- |
| [`app/api/optimize/route.ts`](app/api/optimize/route.ts) | The one server endpoint |
| [`lib/validate-reply.ts`](lib/validate-reply.ts) | Reply checker |
| [`lib/agent-stream.ts`](lib/agent-stream.ts) | Attempt, repair and fallback |
| [`lib/audit-model.ts`](lib/audit-model.ts) | Time and cost arithmetic |
| [`evals/`](evals) | Evaluation cases, scorer and baseline |
| [`docs/`](docs/README.md) | Architecture, operations, evaluation, design and history |

Built with Next.js, React, TypeScript and the Vercel AI SDK by [Yonis Diriye](https://www.linkedin.com/in/yonisdiriye/). [Book a conversation](https://cal.com/yonis-diriye). [MIT licence](LICENSE).
