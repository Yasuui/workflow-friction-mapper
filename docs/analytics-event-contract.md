# Privacy-safe analytics event contract

This contract defines the only product data Workflow Friction Mapper is allowed to send to PostHog.

Every event also includes `traffic_class` (`organic` or `verification`) and `analytics_schema_version`. Verification traffic is set only when the URL contains `analytics_mode=verification` and must be excluded from public proof.

## Delivery status

**No event is delivered today.** The `before_send` filter keeps only the allowlisted properties below, which removes `token`. The PostHog SDK then drops the event, because its server would refuse it. Cookieless counting also needs `$raw_user_agent` and `$host`, which the filter blocks on purpose.

Turning analytics on is a privacy decision, so it is left to the owner: allow `token`, `distinct_id`, `$cookieless_mode`, `$raw_user_agent` and `$host` in the filter, enable cookieless mode in the PostHog project, update `PRIVACY.md`, and confirm one event arrives.

## Evidence funnel

| Event | Safe properties | Evidence use |
| --- | --- | --- |
| `mapper_viewed` | `acquisition_source` | Anonymous reach by fixed source category |
| `example_selected` | `example_label` | Which synthetic examples help users begin |
| `analysis_validation_failed` | `reason` | Empty-submit friction |
| `analysis_completed` | confidence and score bands, fixed recommendation category, example use | Activation, result mix, and recurring friction categories |
| `report_copied` | confidence and score bands | Result engagement |
| `report_downloaded` | confidence and score bands | Strong result-value signal |
| `analysis_reset` | confidence and score bands | Re-analysis intent |
| `feedback_submitted` | structured usefulness and reason categories, confidence and score bands | Direct usefulness evidence |
| `contact_clicked` | fixed destination category | High-intent portfolio contact signal |
| `entry_selected` | `entry` (`fix`, `build`, `example`) | Which way in people choose |
| `intake_submitted` | `audit_mode`, `context_band`, `used_template` | Guided-intake completion and context quality |
| `intake_abandoned` | `audit_mode`, `intake_stage` (`describe`, `steps`, `context`) | Where the intake loses people |
| `impact_viewed` | `audit_mode`, `context_band`, `used_example` | Reach of the quantified report |
| `impact_exported` | `audit_mode`, `export_format` (`markdown`, `summary`) | Value strong enough to take away |

None of these carry a title, description, step name, owner, tool, minute count or money figure. The sanitizer drops any key or value outside the allowlist.

## Portfolio KPIs

Use a trailing 30-day window unless a claim states otherwise.

- **Anonymous visitors:** unique privacy-preserving hashes with `mapper_viewed`.
- **Activation rate:** unique visitors with `analysis_completed` divided by anonymous visitors.
- **Strong engagement rate:** unique activated visitors with `report_copied` or `report_downloaded` divided by activated visitors.
- **Feedback response rate:** unique activated visitors with `feedback_submitted` divided by activated visitors.
- **Positive usefulness rate:** `yes` responses divided by all structured feedback responses.
- **Top friction signal:** share of completed analyses where `primary_opportunity` is `named` (an enum, never report wording).
- **Input quality mix:** distribution of `input_confidence`.
- **Acquisition mix:** distribution of `acquisition_source`.
- **Intake completion:** `intake_submitted` divided by `entry_selected` with `entry` `fix` or `build`.
- **Intake drop-off:** `intake_abandoned` by `intake_stage`.
- **Report takeaway rate:** unique visitors with `impact_exported` divided by unique visitors with `impact_viewed`, split by `used_example`.

## Model reliability (server logs, not analytics)

`/api/optimize` writes one line per model request: `[optimize] outcome=<live|repaired|fallback|interrupted> model=<label> generations=<n> latency_ms=<n> reason=<incomplete|invalid|empty|aborted|provider>`. It never includes prompt, reply or provider error text. Chart repair, fallback and interruption rates and p50/p95 latency from Vercel logs or a log drain.

Every public claim must include its date range and sample size. Do not present low-volume percentages without the underlying count.

See [evidence-playbook.md](evidence-playbook.md) for proof gates and claim templates.

## Forbidden data

Never add workflow descriptions, parsed steps, report text, exact form inputs, exact scores, exact calculated hours, names, emails, company identifiers, full URLs, referrer URLs, search terms, precise location, free text, autocapture, or session replay.

New event properties require a privacy test and an update to `PRIVACY.md` before deployment.
