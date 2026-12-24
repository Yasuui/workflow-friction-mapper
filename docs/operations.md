# Operations

Merging to `main` deploys production through Vercel. Everything below is configuration, not code.

## Choose a model

The first match wins. With none, the app runs on rules.

| Setting | Model |
| --- | --- |
| `MAPPER_GEMINI_TRIAL=1`, `GEMINI_API_KEY` | Gemini free tier, local only |
| `MAPPER_GEMINI_PRODUCTION=1`, `GEMINI_PRODUCTION_API_KEY` | Gemini direct |
| `MAPPER_GEMINI_GATEWAY=1` | Gemini through Vercel AI Gateway, no static key. **Used in production** |
| `LLM_BASE_URL`, `LLM_API_KEY`, `MODEL` | Any OpenAI-compatible endpoint |
| `OPENAI_API_KEY` | `gpt-5-mini`, then `gpt-4.1-mini`; override with `MODEL` and `FALLBACK_MODEL` |

A Gemini flag without its key, or two conflicting flags, selects rules. It never falls through to another paid provider. See [`lib/model-provider.ts`](../lib/model-provider.ts).

`GET /api/optimize` returns `live` or `demo`. It reports configuration only, not whether answers succeed.

## Firewall rules

Vercel live requests require two [Firewall SDK rules](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting-sdk), `mapper-client` per client and `mapper-total` under a shared key. Missing rules or timeouts fall back to rules. Configure both, set a provider budget and test on a protected preview before enabling public traffic. Request limits do not cap token costs or retries. The local key is not a production deployment or evidence of model quality.

## Vercel AI Gateway with deployment identity

Set only `MAPPER_GEMINI_GATEWAY=1` on the protected preview branch. Leave the direct Gemini flags unset. The server uses short-lived Vercel OIDC credentials for Google Gemini 3.1 Flash-Lite through Vercel AI Gateway. No static key is needed. Missing identity or conflicting flags select rules. Invalid plans can trigger one repair request. Provider failure falls back to rules.

Configure project-wide SDK limits `mapper-client` (8 per client IP) and `mapper-total` (30 shared) per 600 seconds. Missing checks block hosted model calls. These count workflows, not tokens or dollars. Review Gateway credit and usage before public release. Removing the opt-in and redeploying returns to rules when other providers are unset.

For a linked project, run `MAPPER_GEMINI_GATEWAY=1 vercel env run -e development -- npm run dev -- --hostname 127.0.0.1 --port 3219`, then `node scripts/check-journey.mjs --live`. This uses real credits and fictional inputs. Local tests do not exercise the hosted firewall.

## Free-tier Gemini trial

Use a dedicated **Mapper Gemini Trial** 1Password Environment with `GEMINI_API_KEY` from a Google project on the [free tier](https://ai.google.dev/gemini-api/docs/pricing) with billing disabled. Use sample content only. Google may use free-tier submissions to improve products. For local testing run `MAPPER_GEMINI_TRIAL=1 op run --environment <id> -- npm run dev`. The flag pins Gemini 3.1 Flash-Lite through [Google’s compatibility endpoint](https://ai.google.dev/gemini-api/docs/openai). No key means rules even if another provider is configured. The flag cannot verify account billing. Stop the server and omit the flag to return to normal provider selection.

Choose **Browse templates** to run one of seven samples. Ask “Explain step 1” or send a correction. Escape returns from the map to chat. The sample, chat and attachment contents go to the provider in live mode. Only use synthetic examples in this trial.

The trial flag is disabled on Vercel. To grade the model, run the local server with `-- --hostname 127.0.0.1 --port 3219` appended to the dev command and follow [evaluation.md](evaluation.md#3-live-model).

## Hosted Gemini release checklist

1. Keep the free trial local. Use a separate, approved Google project with a verified billing limit or quota and review [Gemini terms](https://ai.google.dev/gemini-api/terms) for the intended users and regions. Configuration cannot prove the account tier.
2. Set up Vercel Firewall SDK rules `mapper-client` and `mapper-total` on a protected preview. Confirm normal requests, a rejected request, missing rules and provider failure. The per-instance limit alone cannot cap global spend.
3. Inject `GEMINI_PRODUCTION_API_KEY` from a separate **Mapper Gemini Production** 1Password Environment. Set `MAPPER_GEMINI_PRODUCTION=1` and leave the trial flag and alternate providers unset. With no production key or conflicting flags the server uses rules.
4. Check the returned plan against the original request. Test an attachment, a revision, a failed model call and a manual approval. Reject any plan that loses a required sign-off or invents savings. The status endpoint reports configuration only. Inspect the actual answer for fallback.
5. For rollback, remove the production key and opt-in flag, leave other providers unset and release through the normal deployment process. Verify the mode endpoint and a synthetic workflow.

## Browser check

Run `npm run start -- --hostname 127.0.0.1 --port 3220` after a build with no model credentials. In another terminal run `node scripts/check-journey.mjs` with Chrome installed. It tests retry, walkthrough, canvas edits, returning to chat, revisions and reset at phone and desktop widths. It is not part of CI. Physical devices and real customer outcomes still need separate testing.

## Reading the logs

| Line | Meaning |
| --- | --- |
| `[optimize] outcome=... model=... generations=... latency_ms=... reason=...` | One per model request: `live`, `repaired`, `fallback` or `interrupted` |
| `[optimize] pdf=timeout` or `pdf=memory_limit` | A PDF was too expensive to read |
| `[optimize] pdf=worker_did_not_start` or `pdf=parser_did_not_load` | A deployment fault: PDFs are not being read at all |
