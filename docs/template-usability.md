# Conversation-first usability check

Local Chromium at 1440, 834 and 390 px passed the following journey. Choose Browse templates → Data review. Walk through the suggestions, open the workflow, complete a step and return to chat. Ask “Explain step 1” and confirm the reply leaves the version unchanged. Send a correction of 30 minutes four times a week and check the new estimate of 104 hours per year. Reopen the earlier workflow to verify progress, press Escape and start a new study plan from free text.

## Earlier canvas-first baseline

The following timings and controls apply only to the previous design.

Local production build, December 15, 2026. Chromium ran each of the seven templates once per viewport, starting from an empty workflow. The chooser takes two clicks from home. Timing starts just before the automated template click and stops when the route is visible. It includes browser automation, scrolling and rendering. It excludes page load, reading, template selection time and model inference.

| Width | Completed | Median | Range |
| --- | --- | --- | --- |
| 1440 | 7/7 | 71 ms | 44–317 ms |
| 834 | 7/7 | 257 ms | 50–262 ms |
| 390 | 7/7 | 273 ms | 62–375 ms |

Across all 21 runs the median was 257 ms. These are local rules measurements. They do not predict hosted performance or show that users understood the steps.

At each width, open Data review, verify the composer is absent, click Refine, type “Correction: 30 minutes, 4 times a week.” Press Escape and resume. Check that the draft has focus immediately. Send it, confirm 104 manual hours/year, reopen version one, return to latest, open with / and close again.

Initial tests exposed a floating trigger covering mobile table cells, delayed draft focus and a case workflow that began with a status description. The revised mobile header keeps the table clear, focus is restored on mount and the first case action now asks users to open the case.

## First-time participant test

Give each participant one fictional goal without naming the controls. Ask a student to prepare for a quiz, a freelancer to start a signed project or a team lead to prevent duplicate requests. Ask them to state their first action, change the workload and retrieve the original plan.

Record elapsed time to a useful step, time to a correct revision, wrong turns, help requests and whether the person can explain which version is active. Ask what they expected to happen when choosing a template. Run the same tasks separately with the free-tier trial and record any fallback. No participant sessions have been conducted yet.
