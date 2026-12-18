import assert from "node:assert/strict";
import test from "node:test";

import { WORKFLOW_STARTERS, splitAgentOutput } from "../lib/agent-protocol.ts";
import { buildDemoReply } from "../lib/demo-agent.ts";
import { classifyStep, reportToN8n } from "../lib/n8n-export.ts";
import { liveConfig } from "../lib/model-provider.ts";

function starterReport(index = 0) {
  const { report } = splitAgentOutput(buildDemoReply(WORKFLOW_STARTERS[index].prompt, "improve"));
  assert.ok(report);
  return report;
}

test("steps are classified by what they do, not left as 'review whether to automate'", () => {
  assert.equal(classifyStep("Check required fields and remove duplicates"), "validate");
  assert.equal(classifyStep("Send reminders in Teams"), "notify");
  assert.equal(classifyStep("Assign an owner"), "route");
  assert.equal(classifyStep("Export requests from Excel"), "fetch");
  assert.equal(classifyStep("Escalate overdue actions to the project lead"), "review");
  assert.equal(classifyStep("Think about it"), "manual");
  // The action decides, not words in its object or a participle used as a modifier.
  assert.equal(classifyStep("Email the approved invoice to the customer"), "notify");
  assert.equal(classifyStep("Record the email in the spreadsheet"), "write");
  assert.equal(classifyStep("Then we send the reviewed draft to legal"), "notify");
  assert.equal(classifyStep("A new IT case enters the queue"), "fetch");
  assert.equal(classifyStep("The manager approves the request"), "review");

  for (const [index, starter] of WORKFLOW_STARTERS.entries()) {
    const plan = starterReport(index).buildPlan;
    assert.ok(plan, starter.label);
    assert.ok(plan.steps.every((step) => !/review whether to automate/i.test(step)), starter.label);
    assert.ok(plan.steps.every((step) => /^(Fetch|Validate|Route|Notify|Write|Human review|Manual): /.test(step)), starter.label);
  }
});

test("the n8n scaffold is valid, linear and inert", () => {
  const report = starterReport(0);
  const workflow = reportToN8n(report, "Data review");
  const names = workflow.nodes.map((node) => node.name);
  assert.equal(new Set(names).size, names.length, "node names are unique");
  assert.ok(workflow.nodes.every((node) => node.id && node.type.startsWith("n8n-nodes-base.") && Array.isArray(node.position)));

  // Only a manual trigger, placeholders and notes: importing it cannot call anything.
  const types = new Set(workflow.nodes.map((node) => node.type));
  assert.deepEqual([...types].sort(), ["n8n-nodes-base.manualTrigger", "n8n-nodes-base.noOp", "n8n-nodes-base.stickyNote"]);

  const flow = workflow.nodes.filter((node) => node.type !== "n8n-nodes-base.stickyNote");
  assert.equal(flow.length, report.buildPlan.steps.length + 1);
  for (let index = 0; index < flow.length - 1; index += 1) {
    assert.equal(workflow.connections[flow[index].name].main[0][0].node, flow[index + 1].name);
  }
  assert.ok(flow.every((node) => node.name.length <= 70));
  assert.match(JSON.stringify(workflow), /Proposed, not running/);
  assert.match(flow[1].name, /^1\. Fetch · /);
});

test("duplicate step names stay unique in n8n", () => {
  const report = starterReport(0);
  const workflow = reportToN8n({ ...report, buildPlan: { ...report.buildPlan, steps: ["Send it", "Send it"] } });
  const names = workflow.nodes.map((node) => node.name);
  assert.equal(new Set(names).size, names.length);
});

test("model provider: demo without keys, OpenAI by default, any compatible endpoint when configured", () => {
  assert.equal(liveConfig({}).mode, "demo");

  const openai = liveConfig({ OPENAI_API_KEY: "sk-test" });
  assert.equal(openai.mode, "live");
  assert.deepEqual(openai.models, ["gpt-5-mini", "gpt-4.1-mini"]);
  const [primary] = openai.attempts();
  assert.deepEqual(primary.providerOptions, { openai: { reasoningEffort: "low" } });

  const compatible = liveConfig({
    LLM_BASE_URL: "https://openrouter.ai/api/v1",
    LLM_API_KEY: "test",
    MODEL: "some/model:free",
    FALLBACK_MODEL: "other/model",
  });
  assert.equal(compatible.mode, "live");
  assert.equal(compatible.provider, "openrouter");
  const attempts = compatible.attempts();
  assert.equal(attempts.length, 2);
  // OpenAI-only parameters are never sent to another provider.
  assert.ok(attempts.every((attempt) => attempt.providerOptions === undefined));

  // A compatible endpoint without an explicit model stays in demo rather than guessing one.
  assert.equal(liveConfig({ LLM_BASE_URL: "https://api.groq.com/openai/v1", LLM_API_KEY: "x" }).mode, "demo");
});

test("Gemini Gateway trial uses one configured chat model without a paid fallback", () => {
  const config = liveConfig({
    LLM_API_KEY: "fixture",
    LLM_BASE_URL: "https://ai-gateway.vercel.sh/v1",
    MODEL: "google/gemini-3.1-flash-lite",
  });
  assert.equal(config.mode, "live");
  const attempts = config.attempts();
  assert.equal(attempts.length, 1);
  assert.equal(attempts[0].model.modelId, "google/gemini-3.1-flash-lite");
  assert.equal(attempts[0].providerOptions, undefined);
});

test("Gemini trial stays on the fixed Google model or uses rules", () => {
  const env = { MAPPER_GEMINI_TRIAL:"1", OPENAI_API_KEY:"fixture", MODEL:"other", FALLBACK_MODEL:"other", LLM_BASE_URL:"https://example.invalid", LLM_API_KEY:"fixture" };
  assert.equal(liveConfig(env).mode, "demo");
  const config = liveConfig({...env, GEMINI_API_KEY:"fixture"});
  assert.equal(config.provider, "gemini");
  assert.deepEqual(config.models, ["gemini-3.1-flash-lite"]);
  assert.equal(config.attempts().length, 1);
  assert.equal(liveConfig({GEMINI_API_KEY:"fixture"}).mode, "demo");
});

test("Vercel cannot enable a local Gemini trial, even with another provider configured", () => {
  assert.equal(liveConfig({ VERCEL: "1", MAPPER_GEMINI_TRIAL: "1", GEMINI_API_KEY: "test", OPENAI_API_KEY: "test" }).mode, "demo");
});

test("hosted Gemini requires a separate production opt-in and key", () => {
  const env = { VERCEL: "1", MAPPER_GEMINI_PRODUCTION: "1", GEMINI_API_KEY: "trial", OPENAI_API_KEY: "other" };
  assert.equal(liveConfig(env).mode, "demo");
  const production = { ...env, GEMINI_PRODUCTION_API_KEY: "fixture" };
  assert.equal(liveConfig({ ...production, MAPPER_GEMINI_TRIAL: "1" }).mode, "demo");
  const config = liveConfig(production);
  assert.equal(config.provider, "gemini");
  assert.deepEqual(config.models, ["gemini-3.1-flash-lite"]);
  assert.equal(config.attempts().length, 1);
});

test("Gateway uses a pinned Gemini model, fails closed and repairs invalid drafts", () => {
  const env = {MAPPER_GEMINI_GATEWAY:"1", OPENAI_API_KEY:"fixture", LLM_BASE_URL:"https://example.invalid", LLM_API_KEY:"fixture", MODEL:"wrong"};
  assert.equal(liveConfig(env).mode, "demo");
  const gateway = {...env, VERCEL_OIDC_TOKEN:"fixture"};
  assert.equal(liveConfig({...gateway, MAPPER_GEMINI_TRIAL:"1"}).mode, "demo");
  assert.equal(liveConfig({...gateway, MAPPER_GEMINI_PRODUCTION:"1"}).mode, "demo");
  const config = liveConfig(gateway);
  assert.deepEqual(config.models, ["google/gemini-3.1-flash-lite"]);
  assert.equal(config.provider, "vercel");
  assert.equal(config.attempts()[0].repairInvalid, true);
  const compatible = liveConfig({LLM_BASE_URL:"https://ai-gateway.vercel.sh/v1",LLM_API_KEY:"fixture", MODEL:"google/gemini-3.1-flash-lite", FALLBACK_MODEL:"other"});
  assert.deepEqual(compatible.attempts().map(a=>a.repairInvalid), [true,false]);
});
