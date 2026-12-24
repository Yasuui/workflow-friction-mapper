# Architecture

One Next.js app, one static page and one server endpoint, `POST /api/optimize`. No database.

## The life of a request

| Step | Code | Limit | When it fails |
| --- | --- | --- | --- |
| Read the body | `lib/optimize-request.ts` | 4 MB, reading stops there | 413 |
| Check the shape | `lib/optimize-request.ts` | 40 messages, 80,000 characters, 10 inline files of known types | 400, 413 or 415 with a readable message |
| Read attachments | `lib/pdf-text.ts`, `lib/live-messages.ts` | 12,000 characters each; all PDFs share 5 seconds, 40 pages each | The reply asks for the text to be pasted |
| Check spend limits | `lib/hosted-limit.ts`, `lib/live-guard.ts` | Firewall rules, then 8 per client per 10 minutes, 4 at once, 300 a day per instance | Rules answer |
| Fetch official docs | `lib/documentation.ts` | 2 articles, 3,600 characters, 4 seconds | Continue without them |
| Call the model | `lib/agent-stream.ts` | 45 seconds, 6,000 output tokens, one repair | Rules answer |
| Check the reply | `lib/validate-reply.ts` | Whole reply, before any of it is sent | Repair once, then rules |
| Ground the reply | `groundReport` in `lib/agent-protocol.ts` | Runs in the browser as well | A fact becomes an assumption |

Each model request writes one log line with the outcome, model, generation count, latency and a fixed failure category. It holds no prompt, reply or provider error.

## Decisions

**Hold the reply until it is checked.** Tokens cannot be recalled once sent. The cost is a longer wait, so the page shows the real stage: drafting, checking or repairing.

**Repair once, from the original input.** The rejected draft is not replayed, so untrusted model output never becomes input. More attempts would multiply cost for little gain.

**Fail closed on limits.** A missing firewall rule or a limiter timeout blocks the model, not the user. The rules still answer.

**Parse PDFs in a worker.** A 584 KB test PDF that expands to 600 MB held the server for 10 seconds and 1.3 GB when parsed in the request thread. The worker is stopped on time or memory, has no environment variables, and leaves the event loop free.

**Turn documents into text on the server.** Chat Completions providers refuse text and CSV files. Text also gives one place to apply a size limit.

**Rebuild history from an allowlist.** The browser sends the conversation, so roles, part types and file URLs are untrusted. The server never fetches a URL that a client supplied.

**Keep the page static.** A nonce-based script policy needs a dynamic page. The Content-Security-Policy instead allows inline scripts but blocks every other origin for scripts, images and requests. That is weaker against inline injection, which React escaping covers.

**Cancel abandoned work.** `vercel.json` opts the endpoint into [request cancellation](https://vercel.com/docs/functions/functions-api-reference#cancel-requests), which is off by default. Without it, a closed tab keeps paying for the answer.

## What is not covered

- Rules mode has no rate limit of its own. Work per request is bounded, volume is not. A firewall rule on the path would cover it.
- Limits held in memory are per function instance. The firewall rules are the shared ones.
- Rule-based replies do not pass through the reply checker. [evaluation.md](evaluation.md) shows what that costs.

## Official documentation

Live requests match named products and tasks against the [approved article catalog](../lib/doc-catalog.ts). There is no search subscription and no separate model call. The server fetches fixed HTTPS destinations without redirects, and limits each response to 2.5 MB and four seconds. Only public article text is cached, for one hour per warm instance. Failed reads are retried after one minute.

The source panel lists retrieval times and flags partial or unavailable documentation. These times do not say when the publisher edited a page. Sources inform the response but do not guarantee every generated detail. Rules mode keeps static setup guides.

To extend coverage, add a task, product match, canonical URL, page-title check and article selector to the catalog. Use an official page that renders without JavaScript. Test redirects, blocked articles and unrelated tasks before relying on a new match.
