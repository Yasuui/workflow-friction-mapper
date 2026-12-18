import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  KIND_ORDER,
  auditSummary,
  computeImpact,
  contextScore,
  emptyIntake,
  guessKind,
  impactToMarkdown,
  intakeToPrompt,
  processFacts,
  splitIntoSteps,
} from "../lib/audit-model.ts";
import { AUDIT_TEMPLATES, SHOWCASE_DESCRIPTION, SHOWCASE_REPORT, cloneTemplate } from "../lib/audit-templates.ts";

const invoice = AUDIT_TEMPLATES.find(template => template.id === "invoices");

test("the invoice sentence splits into four real steps and keeps chasing apart from approving", () => {
  const steps = splitIntoSteps(SHOWCASE_DESCRIPTION);
  assert.deepEqual(steps.map(step => step.kind), ["handoff", "entry", "chase", "handoff"]);
  assert.match(steps[2].name, /^Chase my manager/);
  assert.equal(guessKind("Manager approves the payment"), "approval");
  assert.equal(guessKind("Chase my manager for approval"), "chase");
});

test("word numbers and frequency phrases are understood", () => {
  const facts = processFacts(SHOWCASE_DESCRIPTION);
  assert.equal(facts.totalMinutes, 240);
  assert.equal(facts.runsPerWeek, 1);
  assert.equal(processFacts("It happens twice a week and takes half an hour").totalMinutes, 30);
});

test("triggers are not steps and a pronoun is not an IT owner", () => {
  const steps = splitIntoSteps("When a client signs, I create their folder. Review it with the account lead.");
  assert.equal(steps.length, 2);
  assert.notEqual(steps[1].owner, "IT");
});

test("the invoice template reproduces the worked example's numbers", () => {
  const intake = cloneTemplate(invoice);
  const impact = computeImpact(intake);
  assert.equal(impact.ready, true);
  assert.equal(impact.minutesPerRun, 240);
  assert.equal(impact.hoursPerYear, 208);
  assert.equal(impact.costPerYear, 208 * 40);
  assert.equal(SHOWCASE_REPORT.hours.annualManual, impact.hoursPerYear);
  assert.ok(impact.savedHoursPerYear.low > 0 && impact.savedHoursPerYear.low < impact.savedHoursPerYear.high);
  assert.ok(impact.savedHoursPerYear.high < impact.hoursPerYear, "never claims the whole process disappears");
  assert.equal(impact.levers[0].kind, "entry", "data entry is the largest lever");
  const approval = impact.steps.find(step => step.kind === "approval");
  assert.equal(approval.human, true);
  assert.equal(approval.savedHigh, 0, "the human approval is never counted as saved time");
  assert.ok(impact.metrics.length >= 3 && impact.plan.length >= 3);
});

test("every template's steps sum to a positive total with known kinds", () => {
  for (const template of AUDIT_TEMPLATES) {
    const intake = cloneTemplate(template);
    const impact = computeImpact(intake);
    assert.ok(impact.minutesPerRun > 0, template.id);
    assert.ok(impact.hoursPerYear > 0, template.id);
    for (const step of intake.steps) assert.ok(KIND_ORDER.includes(step.kind), `${template.id}: ${step.kind}`);
  }
});

test("cloneTemplate never shares state with the template", () => {
  const copy = cloneTemplate(invoice);
  copy.steps[0].minutes = 999;
  copy.tools.push("Changed");
  assert.notEqual(invoice.intake.steps[0].minutes, 999);
  assert.ok(!invoice.intake.tools.includes("Changed"));
});

test("an empty intake is not ready and asks for the most useful context first", () => {
  const intake = emptyIntake("fix");
  const impact = computeImpact(intake);
  assert.equal(impact.ready, false);
  const score = contextScore(intake);
  assert.equal(score.band, "low");
  assert.ok(score.next.length > 0 && score.next.length <= 3);
  assert.ok(contextScore(cloneTemplate(invoice)).score > score.score);
});

test("the prompt stays bounded and states time per run in minutes, not hours", () => {
  const prompt = intakeToPrompt(cloneTemplate(invoice));
  assert.ok(prompt.length <= 3900);
  assert.match(prompt, /240 minutes/);
  assert.doesNotMatch(prompt, /\b4 hours\b/, "the server's volume parser would read the first hours figure");
  assert.match(prompt, /Keep human/i);
});

test("the markdown export carries the numbers and labels estimates", () => {
  const intake = cloneTemplate(invoice);
  const markdown = impactToMarkdown(intake, computeImpact(intake), "Invoice processing");
  assert.match(markdown, /^# Invoice processing/m);
  assert.match(markdown, /208/);
  assert.match(markdown, /assumption|estimate/i);
});

test("the showcase report's evidence quotes the description it explains", () => {
  for (const item of SHOWCASE_REPORT.evidence ?? []) {
    if (item.kind === "fact") assert.ok(SHOWCASE_DESCRIPTION.toLowerCase().includes(item.evidence.toLowerCase()), item.evidence);
  }
});

test("guided-intake analytics only carry enums and booleans", () => {
  const analytics = readFileSync(new URL("../lib/product-analytics.ts", import.meta.url), "utf8");
  for (const event of ["entry_selected", "intake_submitted", "intake_abandoned", "impact_viewed", "impact_exported"]) {
    assert.match(analytics, new RegExp(`"${event}"`));
  }
  const sources = ["../components/AuditIntake.tsx", "../components/ImpactReport.tsx", "../components/WorkflowChat.tsx"]
    .map(path => readFileSync(new URL(path, import.meta.url), "utf8")).join("\n");
  for (const call of sources.matchAll(/captureProductEvent\("(?:entry_selected|intake_\w+|impact_\w+)",\s*\{([^}]*)\}/g)) {
    assert.doesNotMatch(call[1], /title|description|name|owner|tools|keepHuman|steps/, call[0]);
  }
});

test("an event that starts the process is not a step, and spread minutes add up to the stated total", async () => {
  const { spreadMinutes } = await import("../lib/audit-model.ts");
  const text = "Every week a new client signs. I create their folder in Google Drive, copy the contract details into HubSpot, then chase the account lead for the kickoff date and email the client a welcome pack. It takes about two hours each time, three times a week.";
  const steps = splitIntoSteps(text);
  assert.ok(!steps.some(step => /client signs/i.test(step.name)), steps.map(step => step.name).join(" | "));
  const facts = processFacts(text);
  assert.equal(facts.totalMinutes, 120);
  assert.equal(facts.runsPerWeek, 3);
  const spread = spreadMinutes(steps, facts.totalMinutes);
  assert.equal(spread.reduce((sum, step) => sum + step.minutes, 0), 120);
});

test("the prompt hands the model the same ranking the page shows, so the plan and numbers agree", () => {
  const intake = cloneTemplate(invoice);
  const impact = computeImpact(intake);
  const prompt = intakeToPrompt(intake);
  const top = impact.levers[0];
  assert.match(prompt, /biggest change first/);
  assert.ok(prompt.includes(`1. ${top.title} for ${top.steps[0]}`));
  assert.ok(prompt.includes(`firstMove about "${top.steps[0]}"`));
  assert.doesNotMatch(prompt, /\d+ hours?\b/, "yearly figures must not look like per-run hours to the server parser");
  const long = { ...intake, description: "x ".repeat(3000) };
  assert.match(intakeToPrompt(long), /biggest change first/, "a long description cannot push the grounding past the limit");
});

test("the transcript summary names size and pace without repeating the intake", () => {
  assert.equal(auditSummary(cloneTemplate(invoice)), "6 steps · 4 h a run · 1× a week");
});

test("the rules fallback reads an intake's own steps and leads with its top lever", async () => {
  const { buildDemoReply } = await import("../lib/demo-agent.ts");
  const { splitAgentOutput } = await import("../lib/agent-protocol.ts");
  const intake = cloneTemplate(invoice);
  const report = splitAgentOutput(buildDemoReply(intakeToPrompt(intake), "improve")).report;
  assert.deepEqual(report.steps, intake.steps.map(step => step.name));
  const top = computeImpact(intake).levers[0];
  assert.ok(report.firstMove.startsWith(`${top.title} for “${top.steps[0]}”`));
});
