# Workflow Friction Mapper

![Workflow Friction Mapper — Find the friction before you automate](docs/screenshots/social-card.png)

Describe a workflow, compare revisions on an interactive map and try one change with a step-by-step checklist.

**[Open the live tool](https://workflow-friction-mapper.vercel.app)** · **[View the source](https://github.com/Yasuui/workflow-friction-mapper)**

Built by [Yonis Diriye](https://www.linkedin.com/in/yonisdiriye/).

[![CI](https://github.com/Yasuui/workflow-friction-mapper/actions/workflows/ci.yml/badge.svg)](https://github.com/Yasuui/workflow-friction-mapper/actions/workflows/ci.yml)

## Status

| Part | State |
| --- | --- |
| Public site | Live on Vercel |
| Live model path | **Live in production**: Gemini 3.1 Flash-Lite through Vercel AI Gateway (OIDC), with one repair attempt and rules as fallback. Each request logs a content-free outcome line |
| Demo agent | Deterministic: rule-based step extraction and evidence labelling, covered by tests. Answers whenever the model fails or is not configured |
| Impact model | Deterministic, in the browser: time, cost, handoffs, flow efficiency and saving ranges computed only from what the person enters |
| API boundary | Validated: roles, part types, sizes and inline attachments are checked before any parsing or model call |
| Users | No accounts, no stored workflow data |

What this is not yet: a measured product. The guided-intake funnel events exist, but PostHog delivery in production is unverified, Vercel Web Analytics and Speed Insights are off (metered), and the live model has not been graded.

Vercel live requests require two [Firewall SDK rules](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting-sdk), `mapper-client` per client and `mapper-total` under a shared key. Missing rules or timeouts fall back to rules. Configure both, set a provider budget and test on a protected preview before enabling public traffic. Request limits do not cap token costs or retries. The local key is not a production deployment or evidence of model quality.

## Why it exists

Teams often automate a process before they understand it. This agent is the first conversation: extract the real steps, name the friction, and pick one reversible move.

## How it works

1. **Pick a way in.** *Fix a frustrating process* and *Build a workflow from scratch* open a three-stage guided intake (describe → steps → context). Mapper splits the description into steps, guesses each step's kind (data entry, chasing, handoff, checking, rework, approval, work) and owner, and a live preview shows the numbers filling in as context improves. *Explore a real example* opens a worked invoice audit instantly, with no model call. You can still describe anything in your own words, or choose a sample from Browse templates.
2. **Read the Impact view.** Hands-on time per run, hours and cost a year, a reclaimable range, flow efficiency, handoffs and payback; where the time goes by step and by kind; the biggest changes first; what stays human; one thing to do today; a 30-day plan; and success metrics with a baseline and target. Sliders re-run the numbers without another model call. Every figure comes from the person's inputs; saving ranges are labelled planning assumptions per kind of change.
3. **Read what you share.** Text, Markdown, CSV, JSON, and PDF text go to the optimizer. Images go to the live model when a key is present.
4. **Try the first action.** Walk me through it shows one example at a time. View workflow opens that version’s editable checklist. Back to chat returns to the conversation for questions and corrections. Claims are facts from your material or labeled inferences — no invented hours or tools.
5. **Take it with you.** From Impact: copy a short summary or download `friction-report.md`. From the plan: copy, download Markdown (`workflow-optimization-brief.md`), PDF (`workflow-optimization-brief.pdf`), or an inert **n8n workflow scaffold** (`workflow-scaffold.n8n.json`): one placeholder node per plan step, named by what it does, with notes for review, failure handling and launch tests. Example: [`docs/n8n/example-data-review.n8n.json`](docs/n8n/example-data-review.n8n.json).

Without a model key the UI runs in **demo mode** (the rule-based agent, grounded in what you typed). With `OPENAI_API_KEY`, `/api/optimize` uses **gpt-5-mini** (`MODEL`, fallback `gpt-4.1-mini`). Set `LLM_BASE_URL`, `LLM_API_KEY` and `MODEL` to use any OpenAI-compatible endpoint instead, including free and low-cost models. See [`.env.example`](.env.example) and [`lib/model-provider.ts`](lib/model-provider.ts).

The tool does not replace process owners, security review, or measured validation.

## Official documentation

Live requests match named products and tasks against the [approved article catalog](lib/doc-catalog.ts). A single generation uses at most two articles and 3,600 excerpt characters total. There is no search subscription or separate model call. The existing provider retry policy and usage limits still apply. Model tokens and hosting bandwidth can cost money outside free allowances.

The server fetches fixed HTTPS destinations without redirects. It limits each response to 2.5 MB and four seconds. Only the public article text is cached, for one hour per warm instance. Failed reads are retried after one minute. The source panel lists retrieval times for successful lookups and flags partial or unavailable documentation. These times do not indicate when the publisher edited a page. Sources inform the response but do not guarantee every generated detail. Rules mode keeps static setup guides.

To extend coverage, add a task, product match, canonical URL, page-title check and article selector in the catalog. Use an official page that renders without JavaScript. Test redirects, blocked articles and unrelated tasks before relying on a new match.

## Product views

![Chat walkthrough](docs/screenshots/chat-390.jpg)

![Interactive workflow map](docs/screenshots/planner-1440.jpg)

[Checklist detail](docs/screenshots/checklist.jpg)

![Booking and referrals](docs/screenshots/lookout.jpg)

Choose **View workflow** for the optional map. Select a step for a practical template, or open **Setup help** for an optional tool and official guide. Marking a step done advances to the next unfinished step. The checklist can be copied or imported into Notion as Markdown. The original assessment and its PDF, Markdown and n8n exports stay unchanged. Checklist edits stay in this tab and are excluded from follow-up messages. Save before refreshing or starting a new analysis.

The booking and referral buttons use separate campaign tags on Yonis’s Cal.com link. When analytics is configured, count `contact_clicked` for `calcom` and `referral_copied` separately. Neither event confirms a booked call. No workflow or identifying detail is placed in the URL.

[Tablet](docs/screenshots/planner-834.jpg) · [Phone](docs/screenshots/planner-390.jpg)

## What is and is not collected

- No account
- Chat messages and attachments are sent to `/api/optimize` so the agent can read them
- In live mode that content is sent to the configured model provider
- Cookieless, explicit-event-only product analytics; no autocapture or session replay
- Workflow text is never sent to PostHog

See [PRIVACY.md](PRIVACY.md). Analytics definitions live in [docs/analytics-event-contract.md](docs/analytics-event-contract.md).

## What the brief includes

- A proposed build plan: trigger, inputs, steps, human review, failure handling and checks before launch
- Details that need confirmation, rather than a claim that the automation is already running
- Ordered current steps
- Friction and bottlenecks with evidence (fact vs inference)
- Opportunities tied to named steps
- One first move
- Optional hours only when you stated volume
- Copy, Markdown, and PDF export

## Run locally

Requirements: Node.js 22.13 or newer.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Demo mode works with no API key.

### Free-tier Gemini trial

Use a dedicated **Mapper Gemini Trial** 1Password Environment with `GEMINI_API_KEY` from a Google project on the [free tier](https://ai.google.dev/gemini-api/docs/pricing) with billing disabled. Use sample content only. Google may use free-tier submissions to improve products. For local testing run `MAPPER_GEMINI_TRIAL=1 op run --environment <id> -- npm run dev`. The flag pins Gemini 3.1 Flash-Lite through [Google’s compatibility endpoint](https://ai.google.dev/gemini-api/docs/openai). No key means rules even if another provider is configured. The flag cannot verify account billing. Stop the server and omit the flag to return to normal provider selection.

Choose **Browse templates** to run one of seven samples. Ask “Explain step 1” or send a correction. Escape returns from the map to chat. The sample, chat and attachment contents go to the provider in live mode. Only use synthetic examples in this trial.

The trial flag is disabled on Vercel. Run the local server with `-- --hostname 127.0.0.1 --port 3219` appended to the dev command, then run `node scripts/evaluate-gemini.mjs`. Five synthetic workflows plus an explanation and a revision check intent, visible actions, key terms and unsupported hours. A fallback fails the live check. Inspect plans manually for correctness.

### Hosted Gemini release checklist

1. Keep the free trial local. Use a separate, approved Google project with a verified billing limit or quota and review [Gemini terms](https://ai.google.dev/gemini-api/terms) for the intended users and regions. Configuration cannot prove the account tier.
2. Set up Vercel Firewall SDK rules `mapper-client` and `mapper-total` on a protected preview. Confirm normal requests, a rejected request, missing rules and provider failure. The per-instance limit alone cannot cap global spend.
3. Inject `GEMINI_PRODUCTION_API_KEY` from a separate **Mapper Gemini Production** 1Password Environment. Set `MAPPER_GEMINI_PRODUCTION=1` and leave the trial flag and alternate providers unset. With no production key or conflicting flags the server uses rules.
4. Check the returned plan against the original request. Test an attachment, a revision, a failed model call and a manual approval. Reject any plan that loses a required sign-off or invents savings. The status endpoint reports configuration only. Inspect the actual answer for fallback.
5. For rollback, remove the production key and opt-in flag, leave other providers unset and release through the normal deployment process. Verify the mode endpoint and a synthetic workflow.

### Vercel AI Gateway with deployment identity

Set only `MAPPER_GEMINI_GATEWAY=1` on the protected preview branch. Leave the direct Gemini flags unset. The server uses short-lived Vercel OIDC credentials for Google Gemini 3.1 Flash-Lite through Vercel AI Gateway. No static key is needed. Missing identity or conflicting flags select rules. Invalid plans can trigger one repair request. Provider failure falls back to rules.

Configure project-wide SDK limits `mapper-client` (8 per client IP) and `mapper-total` (30 shared) per 600 seconds. Missing checks block hosted model calls. These count workflows, not tokens or dollars. Review Gateway credit and usage before public release. Removing the opt-in and redeploying returns to rules when other providers are unset.

For a linked project, run `MAPPER_GEMINI_GATEWAY=1 vercel env run -e development -- npm run dev -- --hostname 127.0.0.1 --port 3219`, then `node scripts/check-journey.mjs --live`. This uses real credits and fictional inputs. Local tests do not exercise the hosted firewall.

## Verify

```bash
npm run lint   # ESLint with the React Compiler rules
npm test       # tsc --noEmit, next build, then node --test against the built output
```

CI runs both on every pull request with no model key, so the suite never calls a paid API.

What the tests cover:

- **Evidence honesty.** Keyword-derived friction, bottlenecks and opportunities are always labelled as inferences, in the card and in the Markdown export. Hours appear only when the user stated volume.
- **Step extraction.** Data classifications ("Internal data") are not counted as steps; real actions on data are kept.
- **API boundary.** The payloads the UI really sends pass. System-role injection, remote file URLs, mislabelled binaries, malformed JSON and oversized bodies are rejected with 4xx, never 500.
- **Rendering and export.** The pre-rendered shell, file names, SEO routes and the data-URL download path.

For browser checks, run `npm run start -- --hostname 127.0.0.1 --port 3220` after the build with no model credentials. In another terminal run `node scripts/check-journey.mjs` with Chrome installed. It tests retry, walkthrough, canvas edits, returning to chat, revisions and reset at phone and desktop widths. Physical devices and real customer outcomes still need separate testing.

## Design and audit

- [Design system](docs/design-system.md): tokens, type, components, layout and the accessibility checklist.
- [Audit, November 2026](docs/audit-2026-11.md): UX findings and fixes, output reliability plan, cost options and security.

## Product architecture

```text
Chat + attachments (type and size checked in the browser)
      |
/api/optimize
  ├─ request guard (lib/optimize-request.ts)  → 400 / 413 / 415 with a readable message
  ├─ no key:  deterministic demo agent, streamed
  └─ live model → hosted and local limits → reviewed documentation and bounded context
                  → complete response check → one Gemini repair if invalid → rules on failure
      |
Chat reply + structured brief → shared walkthrough and canvas steps
      |
Copy / workflow-optimization-brief.md / .pdf
```

Design choices worth knowing:

- **Facts vs inferences is a data field, not wording.** Every evidence item carries `kind: "fact" | "inference"`, so the UI, the Markdown and the PDF can't drift apart.
- **Hours come from code, not the model.** Annual hours are computed from the user's own numbers and passed to the model as a fact; the prompt forbids inventing them. The report recomputes its workload field from the input. Free-form model prose still needs review.
- **The browser history is untrusted.** The server rebuilds each message from an allowlist instead of forwarding the client's payload.

Core stack: Next.js, React, TypeScript, Vercel AI SDK, Tailwind CSS, and Vercel.

## Connect

- [LinkedIn](https://www.linkedin.com/in/yonisdiriye/)
- [GitHub](https://github.com/Yasuui)
- [Book a conversation](https://cal.com/yonis-diriye)

## License

[MIT](LICENSE)
