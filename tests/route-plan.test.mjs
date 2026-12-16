import test from "node:test";
import assert from "node:assert/strict";
import { workflowIdeas, addIdea, initialRoute, checklist, moveStep, BOOKING, REFERRAL, setupGuide } from "../lib/route-plan.ts";
import { groundReport, parseReportJson } from "../lib/agent-protocol.ts";

test("editing a pilot retains checked identity and leaves the original brief intact", () => {
  const original = { steps: ["old"], proposedSteps: ["Plan", "Run\ntrial"] };
  const steps = initialRoute(original);
  steps[0].done = true;
  assert.equal(checklist(moveStep(steps, 0, 1)), "- [ ] Run trial\n- [x] Plan");
  assert.equal(moveStep(steps, 0, -1), steps);
  assert.deepEqual(original.proposedSteps, ["Plan", "Run\ntrial"]);
});

test("booking, referrals and setup links do not accept input as a destination", () => {
  for (const link of [BOOKING, REFERRAL]) {
    const url = new URL(link);
    assert.equal(url.origin + url.pathname, "https://cal.com/yonis-diriye");
    assert.deepEqual([...url.searchParams.keys()], ["utm_source","utm_medium"]);
  }
  assert.notEqual(BOOKING, REFERRAL);
  assert.equal(new URL(setupGuide("https://untrusted.invalid").url).hostname, "www.notion.com");
});

test("assessment recomputes hours from supplied volume, never model estimates", () => {
  const report = parseReportJson(JSON.stringify({ steps: ["Review"], hours: { annualManual: 999 } }));
  assert.equal(groundReport(report,"Review").hours.annualManual, null);
  assert.equal(groundReport(report,"30 minutes, 10 times a week").hours.annualManual, 260);
});

test("a later correction changes the rate while preserving the duration", () => {
  const report = parseReportJson(JSON.stringify({ steps: ["Review"] }));
  const source = "Review takes 30 minutes, 10 times a week.\n\nActually 4 times a week.";
  assert.equal(groundReport(report,source).hours.annualManual, 104);
});

test("ideas skip existing steps and insert once without losing progress", () => {
  const report = { proposedSteps: ["Check", "Send"], doThis: [{action:"check"}, {action:"Flag"}],
    opportunities: [{title:" FLAG "}], automations: [] };
  assert.deepEqual(workflowIdeas(report).map(i=>i.title), ["Flag"]);
  const steps = initialRoute(report);
  steps[0].done = true;
  const next = addIdea(steps, 0, "Flag");
  assert.equal(checklist(next), "- [x] Check\n- [ ] Flag\n- [ ] Send");
  assert.equal(steps.length, 2);
  assert.equal(addIdea(next, 1, "flag"), next);
  assert.equal(addIdea(next, 10, "Review"), next);
});
