import test from "node:test";
import assert from "node:assert/strict";
import { composeDraft, matchingFix, stepGuide, writingTip } from "../lib/guidance.ts";
import { routeTitle, setupGuide } from "../lib/route-plan.ts";
import { WORKFLOW_STARTERS, splitAgentOutput } from "../lib/agent-protocol.ts";
import { buildDemoReply } from "../lib/demo-agent.ts";

test("guided drafts preserve the trigger, middle and outcome in order", () => {
  const values = ["A client signs", "Collect the brief", "Confirm the kickoff"];
  const draft = composeDraft(...values);
  assert.deepEqual(splitAgentOutput(buildDemoReply(draft, "create")).report.proposedSteps, values);
  assert.equal(composeDraft("  ", "  Collect the brief ", ""), "Collect the brief");
});

test("prompts adapt to the selected goal and avoid repeated volume hints", () => {
  assert.match(writingTip("", "diagnose"), /stuck/);
  assert.match(writingTip("Send updates", "create"), /starts/);
  assert.match(writingTip("Export the requests and check the IDs", "improve"), /minutes/);
  assert.doesNotMatch(writingTip("Review takes 10 minutes per run", "improve"), /minutes/);
});

test("only matching actions are offered and spreadsheet samples paste as columns", () => {
  const report = splitAgentOutput(buildDemoReply(WORKFLOW_STARTERS[0].prompt, "improve")).report;
  const actions = report.doThis.map(({ action }) => action);
  assert.match(matchingFix(report.steps[0], actions), /Status column/);
  assert.match(matchingFix(report.steps[2], actions), /incomplete rows/);
  assert.equal(matchingFix("Do this before lunch", actions), undefined);
  const rows = stepGuide(report.steps[0]).template.split("\n");
  assert.equal(rows.length, 4);
  assert.ok(rows.every((row) => row.split("\t").length === 4));
  assert.doesNotMatch(stepGuide("Browse the catalog").template, /Owner/);
  assert.notEqual(stepGuide("Answer from memory").template, stepGuide("Retry missed questions").template);
});

test("official setup links follow the workflow and cannot include user content", () => {
  const source = "Export from Excel https://untrusted.invalid/?thing=secret";
  const guide = setupGuide(routeTitle(source), source);
  assert.equal(new URL(guide.url).hostname, "support.microsoft.com");
  assert.doesNotMatch(guide.url, /secret/);
  assert.equal(setupGuide("Meeting follow-up").tool, "Google Calendar");
  assert.equal(setupGuide("Study routine").tool, "Anki");
});
