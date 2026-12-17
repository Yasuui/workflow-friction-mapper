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
