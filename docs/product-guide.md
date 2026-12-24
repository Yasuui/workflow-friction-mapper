# Product guide

## From description to plan

1. **Pick a way in.** *Fix a frustrating process* and *Build a workflow from scratch* open a three-stage guided intake (describe → steps → context). Mapper splits the description into steps, guesses each step's kind (data entry, chasing, handoff, checking, rework, approval, work) and owner, and a live preview shows the numbers filling in as context improves. *Explore a real example* opens a worked invoice audit instantly, with no model call. You can still describe anything in your own words, or choose a sample from Browse templates.
2. **Read the Impact view.** Hands-on time per run, hours and cost a year, a reclaimable range, flow efficiency, handoffs and payback; where the time goes by step and by kind; the biggest changes first; what stays human; one thing to do today; a 30-day plan; and success metrics with a baseline and target. Sliders re-run the numbers without another model call. Every figure comes from the person's inputs; saving ranges are labelled planning assumptions per kind of change.
3. **Read what you share.** Text, Markdown, CSV, JSON, and PDF text go to the optimizer. Images go to the live model when a key is present.
4. **Try the first action.** Walk me through it shows one example at a time. View workflow opens that version’s editable checklist. Back to chat returns to the conversation for questions and corrections. Claims are facts from your material or labeled inferences — no invented hours or tools.
5. **Take it with you.** From Impact: copy a short summary or download `friction-report.md`. From the plan: copy, download Markdown (`workflow-optimization-brief.md`), PDF (`workflow-optimization-brief.pdf`), or an inert **n8n workflow scaffold** (`workflow-scaffold.n8n.json`): one placeholder node per plan step, named by what it does, with notes for review, failure handling and launch tests. Example: [`docs/n8n/example-data-review.n8n.json`](n8n/example-data-review.n8n.json).

## The workflow view

Choose **View workflow** for the optional map. Select a step for a practical template, or open **Setup help** for an optional tool and official guide. Marking a step done advances to the next unfinished step. The checklist can be copied or imported into Notion as Markdown. The original assessment and its PDF, Markdown and n8n exports stay unchanged. Checklist edits stay in this tab and are excluded from follow-up messages. Save before refreshing or starting a new analysis.

## What the brief includes

- A proposed build plan: trigger, inputs, steps, human review, failure handling and checks before launch
- Details that need confirmation, rather than a claim that the automation is already running
- Ordered current steps
- Friction and bottlenecks with evidence (fact vs inference)
- Opportunities tied to named steps
- One first move
- Optional hours only when you stated volume
- Copy, Markdown, and PDF export

The tool does not replace process owners, security review, or measured validation.

## Booking and referral links

The booking and referral buttons use separate campaign tags on Yonis’s Cal.com link. When analytics is configured, count `contact_clicked` for `calcom` and `referral_copied` separately. Neither event confirms a booked call. No workflow or identifying detail is placed in the URL.

![Booking and referrals](screenshots/lookout.jpg)
