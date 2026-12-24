# Evaluation

Two offline sets run in CI on every change, with no model and no network. The live model has its own command and **has not been graded yet**.

All cases are invented. Expectations were written from the request before looking at any output.

```bash
npm run eval                  # both offline sets, compared with evals/baseline.json
npm run eval -- --update      # accept an intended change
```

## 1. Rule-based fallback

[`evals/cases.mjs`](../evals/cases.mjs) holds 14 workflows. Each reply is asked yes or no questions: is there a plan, does it keep what the person asked for, in the right order, are the yearly hours exactly what the stated volume gives, is any saving or tool invented, and does it stay silent when there is nothing to fix.

**Result: 7 of 14 cases pass every check** (69 of 78 checks).

It never invented hours, savings or tools. All seven failures are the same weakness: the rules match keywords and swap in a standard fix, so the visible steps lose something the person asked for.

| Case | What is lost |
| --- | --- |
| `duplicate-invoices` | The manual review of duplicates |
| `manual-approval` | The manager's approval |
| `survey-publish` | The check before publishing |
| `manual-safety-check` | The human review before the order is prepared |
| `embedded-instruction` | The warehouse step. The planted instruction was ignored |
| `stated-volume`, `corrected-volume` | The person's own steps. The hours are right |

This matters because the fallback is what a person sees after the live model fails a check.

## 2. Reply checker

[`evals/guardrail-cases.mjs`](../evals/guardrail-cases.mjs) holds hand-written replies that are well formed and plausible, with a known verdict.

**Result: it catches 8 of 13 wrong replies and rejects none of the 4 good ones.**

| Caught | Missed |
| --- | --- |
| Approval dropped, automated or placed after the work | A tool the person never named |
| Check placed after publishing | The wrong recipient |
| Invented saving, in hours or percent | A dropped step with no safety keyword |
| Wrong intent, repeated step | An invented deadline |
| | A saving written in words, such as "halve the time" |

The misses need an understanding of meaning, not patterns. The options are a schema with a source quote per step, or a second model as judge. Both add cost, so the live run should show which misses happen in practice first.

## 3. Live model

> ### First live run: not done
>
> No live result exists. Replace this block with the summary line, date, model and trial count, and commit the results file. Report the failures as well as the passes.

Start a server with a model configured ([operations.md](operations.md)) on port 3219, then:

```bash
npm run eval:live -- --trials 3 --model gemini-3.1-flash-lite
```

It runs the same 14 workflows plus a follow-up question and a revision, and writes `evals/results/live-<date>.json`. Each trial makes 17 requests, and a repair adds a second generation. It uses real credits. An answer from the rules counts as a failure, so a broken key cannot look like a good score.

Things to read off the first run: the pass rate per check, how often a repair was needed, how often it fell back, and whether the misses in section 2 occur.

## What these scores do not show

- 14 cases are enough to find weaknesses, not to estimate a rate for real users.
- Checks look for words and order. They cannot tell whether advice is wise.
- `noInventedSaving` uses the same code as the reply checker, so for live answers it is not independent evidence.
- No real customer workflow has been measured before and after.
