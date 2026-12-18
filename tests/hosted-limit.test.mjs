import test from "node:test";
import assert from "node:assert/strict";
import { hostedLimit } from "../lib/hosted-limit.ts";
import { validReply } from "../lib/validate-reply.ts";

test("hosted limits fail closed and ignore user supplied host", async () => {
  const env = { VERCEL: "1", VERCEL_URL: "example.vercel.app" };
  const req = new Request("https://example.org", { headers: { host: "example.org", "x-real-ip": "192.0.2.1" } });
  assert.equal(await hostedLimit(req, env, async () => { throw Error(); }), "busy");
  assert.equal(await hostedLimit(req, env, async () => ({ error: "not-found", rateLimited: false })), "busy");
  const calls = [];
  assert.equal(await hostedLimit(req, env, async (rule, options) => {
    calls.push([rule, options.headers.host, options.rateLimitKey]);
    return { rateLimited: false };
  }), null);
  assert.deepEqual(calls, [["mapper-client", env.VERCEL_URL, "192.0.2.1"], ["mapper-total", env.VERCEL_URL, "all"]]);
  assert.equal(await hostedLimit(req, env, async () => ({ rateLimited: true })), "rate");
  assert.equal(await hostedLimit(req, env, async rule => ({ rateLimited: rule === "mapper-total" })), "busy");
});

test("plans must preserve intent and explicit checks", () => {
  const plan = (step) => '```workflow-report\n' + JSON.stringify({ intent: "improve", proposedSteps: [step], firstMove: step }) + '\n```';
  assert.equal(validReply(plan("Review"), "diagnose", ""), false);
  assert.equal(validReply(plan("Copy"), "improve", "Flag duplicate invoices"), false);
  assert.equal(validReply(plan("Check duplicates"), "improve", "Flag duplicate invoices"), true);
  assert.equal(validReply(plan("Copy"), "improve", "Keep approval manual"), false);
  assert.equal(validReply(plan("Skip manual approval"), "improve", "Keep approval manual"), false);
  assert.equal(validReply("Send directly, bypassing approval.", "improve", "Keep approval manual"), false);
  assert.equal(validReply(plan("Request manual approval"), "improve", "Keep approval manual"), true);
  assert.equal(validReply("Which sheet?", "create", ""), true);
  assert.equal(validReply("```workflow-report", "create", ""), false);
});

test("distinguish explicit safety checks from bypasses and incomplete answers", () => {
  const plan = (step, intent = "create") => "Try this.\n```workflow-report\n" + JSON.stringify({
    intent, proposedSteps: [step], firstMove: step,
  }) + "\n```";
  const request = "Keep approval manual.";
  assert.equal(validReply(plan("Never skip manual approval"), "create", request), true);
  assert.equal(validReply(plan("Start work without manager approval"), "create", request), false);
  assert.equal(validReply(plan("Request manager approval"), "create", request), true);
  assert.equal(validReply(plan("Request manager approval"), "create", request + " Confirm kickoff date."), false);
  assert.equal(validReply(plan("Send") + plan("Send"), "create", ""), false);
  assert.equal(validReply(plan("Send", null), "improve", ""), false);
  assert.equal(validReply('{"firstMove":"Send"}', "create", "", true), false);
  assert.equal(validReply("A draft with no plan", "create", ""), false);
  assert.equal(validReply("Open the first row.", "create", "", true), true);
  assert.equal(validReply("X".repeat(20001), "create", "", true), false);
});

test("reject malformed actions and preserve review before publication", () => {
  const plan = (...proposedSteps) => "```workflow-report\n" + JSON.stringify({
    intent: "improve", firstMove: "Inspect responses", proposedSteps,
  }) + "\n```";
  const input = "Check for missing answers before publishing.";
  assert.equal(validReply(plan("Publish totals", "Check for missing answers"), "improve", input), false);
  assert.equal(validReply(plan("Check for missing answers", "Publish totals"), "improve", input), true);
  assert.equal(validReply(plan("Flag duplicates"), "improve", "Flag duplicates for manual review."), false);
  assert.equal(validReply(plan("Flag duplicates", "Perform manual review"), "improve", "Flag duplicates for manual review."), true);
  assert.equal(validReply(plan({ bad: true }), "improve", ""), false);
});

test("approval has to precede work in steps, first move, tips and build plan", () => {
  const input = "A manager approves each request before the team can start. Keep approval manual.";
  const gate = "Obtain manual approval", work = "Execute the request";
  const accepts = (proposedSteps, extra = {}) => validReply("```workflow-report\n" + JSON.stringify({
    intent: "diagnose", firstMove: "Prepare request", proposedSteps, ...extra,
  }) + "\n```", "diagnose", input);
  assert.equal(accepts([work, gate]), false);
  assert.equal(accepts(["Request manual approval", work, gate]), false);
  assert.equal(accepts([gate, work], {firstMove: work}), false);
  assert.equal(accepts([gate, work], {buildPlan: {steps: [work, gate]}}), false);
  assert.equal(accepts([gate, work], {stepTips: [work, "Check status"]}), false);
  assert.equal(accepts(["Prepare the form", gate, work]), true);
});
