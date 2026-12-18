import assert from "node:assert/strict";
import test from "node:test";
import { readUIMessageStream } from "ai";
import { MockLanguageModelV3, simulateReadableStream } from "ai/test";

import { LIVE_FALLBACK_NOTICE, LIVE_MAX_OUTPUT_TOKENS, streamAgentReply } from "../lib/agent-stream.ts";

const user = { id: "u1", role: "user", parts: [{ type: "text", text: "Export rows, check fields, send back incomplete ones." }] };
const usage = { inputTokens: { total: 10 }, outputTokens: { total: 10 } };

function textModel(text) {
  return new MockLanguageModelV3({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "stream-start", warnings: [] },
          { type: "text-start", id: "t" },
          ...text.match(/.{1,7}/gs).map((delta) => ({ type: "text-delta", id: "t", delta })),
          { type: "text-end", id: "t" },
          { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
        ],
      }),
    }),
  });
}

const throwingModel = () =>
  new MockLanguageModelV3({
    doStream: async () => {
      throw new Error("401 invalid api key");
    },
  });

const midstreamModel = () =>
  new MockLanguageModelV3({
    doStream: async () => ({
      stream: simulateReadableStream({
        chunks: [
          { type: "stream-start", warnings: [] },
          { type: "text-start", id: "t" },
          { type: "text-delta", id: "t", delta: "Partial answer" },
          { type: "error", error: new Error("connection reset") },
        ],
      }),
    }),
  });

async function finalMessage(response) {
  let last;
  for await (const message of readUIMessageStream({ stream: uiChunks(response) })) last = message;
  return last;
}

function uiChunks(response) {
  // Parse the SSE body back into UI message chunks.
  const decoder = new TextDecoder();
  let buffer = "";
  return response.body.pipeThrough(
    new TransformStream({
      transform(bytes, controller) {
        buffer += decoder.decode(bytes, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop();
        for (const event of events) {
          const data = event.replace(/^data: /, "").trim();
          if (data && data !== "[DONE]") controller.enqueue(JSON.parse(data));
        }
      },
    }),
  );
}

const textOf = (message) => message.parts.filter((part) => part.type === "text").map((part) => part.text).join("");
const demoReply = async () => "Demo brief.";

test("streams the live model's text and asks for enough output tokens for the brief", async () => {
  const model = textModel("Possible friction at intake. ```workflow-report\n{}\n```");
  const message = await finalMessage(
    streamAgentReply({
      attempts: [{ model, label: "primary", providerOptions: { openai: { reasoningEffort: "low" } } }],
      system: "s",
      messages: [user],
      demoReply,
      delayMs: 0,
    }),
  );
  assert.equal(textOf(message), "Possible friction at intake. ```workflow-report\n{}\n```");
  assert.equal(model.doStreamCalls[0].maxOutputTokens, LIVE_MAX_OUTPUT_TOKENS);
  assert.equal(model.doStreamCalls[0].providerOptions.openai.reasoningEffort, "low");
});

test("falls through to the next model when the first fails before writing", async () => {
  const errors = [];
  const message = await finalMessage(
    streamAgentReply({
      attempts: [
        { model: throwingModel(), label: "primary" },
        { model: textModel("Fallback model answer."), label: "fallback" },
      ],
      system: "s",
      messages: [user],
      demoReply,
      onModelError: (label) => errors.push(label),
      delayMs: 0,
    }),
  );
  assert.equal(textOf(message), "Fallback model answer.");
  assert.deepEqual(errors, ["primary"]);
});

test("serves the demo brief with a notice when every model fails, leaving one clean text part", async () => {
  const message = await finalMessage(
    streamAgentReply({
      attempts: [
        { model: throwingModel(), label: "primary" },
        { model: throwingModel(), label: "fallback" },
      ],
      system: "s",
      messages: [user],
      demoReply,
      delayMs: 0,
    }),
  );
  assert.equal(textOf(message), `${LIVE_FALLBACK_NOTICE} Demo brief.`);
  assert.equal(message.parts.filter((part) => part.type === "text").length, 1);
});

test("without a key the demo streams with no notice", async () => {
  const message = await finalMessage(streamAgentReply({ attempts: [], system: "s", messages: [user], demoReply, delayMs: 0 }));
  assert.equal(textOf(message), "Demo brief.");
});

test("a failure after text has started ends the turn with an error instead of mixing in the demo", async () => {
  const response = streamAgentReply({
    attempts: [{ model: midstreamModel(), label: "primary" }, { model: textModel("never used"), label: "fallback" }],
    system: "s",
    messages: [user],
    demoReply,
    delayMs: 0,
  });
  const chunks = [];
  const reader = uiChunks(response).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  assert.ok(chunks.some((chunk) => chunk.type === "error"));
  assert.ok(!chunks.some((chunk) => chunk.type === "text-delta" && /Demo brief|never used/.test(chunk.delta)));
});

test("attachment text the server read is returned as a data-source part for grounding", async () => {
  const message = await finalMessage(
    streamAgentReply({ attempts: [], system: "s", messages: [user], demoReply, delayMs: 0, sourceMaterial: "Attachment sop.pdf:\nApprove refunds daily." }),
  );
  assert.equal(textOf(message), "Demo brief.");
  const source = message.parts.find((part) => part.type === "data-source");
  assert.equal(source?.data.text, "Attachment sop.pdf:\nApprove refunds daily.");

  const plain = await finalMessage(streamAgentReply({ attempts: [], system: "s", messages: [user], demoReply, delayMs: 0 }));
  assert.equal(plain.parts.some((part) => part.type === "data-source"), false);
});

test("Gemini trial streams through Google's compatibility endpoint with no secondary request", async (t) => {
  const { liveConfig } = await import("../lib/model-provider.ts");
  const config = liveConfig({ MAPPER_GEMINI_TRIAL: "1", GEMINI_API_KEY: "fixture" });
  const requests = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    requests.push([String(url), JSON.parse(init.body).model]);
    const chunk = { id: "test", created: 1, model: "gemini-3.1-flash-lite",
      choices: [{ index: 0, delta: { role: "assistant", content: "Check the owner." }, finish_reason: "stop" }] };
    return new Response(`data: ${JSON.stringify(chunk)}\n\ndata: [DONE]\n\n`, {headers: {"Content-Type": "text/event-stream"}});
  });
  const reply = await finalMessage(streamAgentReply({ attempts: config.attempts(), system: "test", messages: [user], demoReply }));
  assert.deepEqual(requests, [["https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", "gemini-3.1-flash-lite"]]);
  assert.equal(textOf(reply), "Check the owner.");
});

test("only successful live responses report source status, never rule fallbacks", async () => {
  const docs=[{id:"gmail",checkedAt:1234}];
  for (const [model,success] of [[textModel("Try a filter."),true],[throwingModel(),false]]) {
    const message=await finalMessage(streamAgentReply({attempts:[{model,label:"test"}],system:"s",messages:[user],docs,demoReply}));
    assert.deepEqual(message.parts.find(part=>part.type==="data-docs")?.data,success?docs:undefined);
  }
});

test("invalid model output never reaches the client before fallback", async () => {
  const message = await finalMessage(streamAgentReply({
    attempts: [{ model: textModel("invalid draft"), label: "trial" }],
    system: "s", messages: [user], demoReply, validateReply: () => false,
  }));
  assert.equal(textOf(message), LIVE_FALLBACK_NOTICE + " Demo brief.");
});

test("repair runs once and never exposes a rejected draft", async () => {
  for (const repaired of [true, false]) {
    const model = textModel("candidate");
    let checks = 0;
    let released = 0;
    const message = await finalMessage(streamAgentReply({
      attempts: [{ model, label: "trial", repairInvalid: true }], system: "test", messages: [user],
      validateReply: () => ++checks === 2 && repaired, demoReply,
      onDone: () => released++,
    }));
    assert.equal(model.doStreamCalls.length, 2);
    assert.equal(released, 1);
    assert.equal(textOf(message), repaired ? "candidate" : LIVE_FALLBACK_NOTICE + " Demo brief.");
  }
});

test("Gateway refuses redirects and falls back to rules on access denial", async (t) => {
  const { liveConfig } = await import("../lib/model-provider.ts");
  const config = liveConfig({ MAPPER_GEMINI_GATEWAY: "1", VERCEL_OIDC_TOKEN: "fake" });
  const calls = [];
  t.mock.method(globalThis, "fetch", async (input, init) => {
    calls.push([String(input), init.redirect, JSON.parse(init.body).model]);
    return new Response("denied", { status: 403 });
  });
  const message = await finalMessage(streamAgentReply({
    attempts: config.attempts(), system: "s", messages: [user], demoReply, delayMs: 0,
  }));
  assert.deepEqual(calls, [["https://ai-gateway.vercel.sh/v1/chat/completions", "error", "google/gemini-3.1-flash-lite"]]);
  assert.ok(textOf(message).includes("Demo brief."));
});

test("each request reports one content-free outcome for monitoring", async () => {
  const cases = [
    { attempts: [{ model: textModel("good"), label: "gemini", repairInvalid: true }], validate: () => true, expect: { outcome: "live", generations: 1 } },
    { attempts: [{ model: textModel("good"), label: "gemini", repairInvalid: true }], validate: (() => { let n = 0; return () => ++n === 2; })(), expect: { outcome: "repaired", generations: 2 } },
    { attempts: [{ model: textModel("bad"), label: "gemini", repairInvalid: true }], validate: () => false, expect: { outcome: "fallback", generations: 2, reason: "invalid" } },
    { attempts: [{ model: throwingModel(), label: "gemini" }], expect: { outcome: "fallback", generations: 1, reason: "provider" } },
    { attempts: [{ model: midstreamModel(), label: "gemini" }], expect: { outcome: "interrupted", generations: 1, reason: "provider" } },
  ];
  for (const { attempts, validate, expect } of cases) {
    const outcomes = [];
    await finalMessage(streamAgentReply({ attempts, system: "s", messages: [user], demoReply, validateReply: validate, onOutcome: o => outcomes.push(o) }));
    assert.equal(outcomes.length, 1, expect.outcome);
    const [outcome] = outcomes;
    assert.deepEqual({ outcome: outcome.outcome, generations: outcome.generations, ...(outcome.reason ? { reason: outcome.reason } : {}) }, expect);
    assert.equal(outcome.model, "gemini");
    assert.ok(Number.isInteger(outcome.latencyMs) && outcome.latencyMs >= 0);
    assert.deepEqual(Object.keys(outcome).sort(), Object.keys({ outcome: 1, model: 1, generations: 1, latencyMs: 1, ...(expect.reason ? { reason: 1 } : {}) }).sort(),
      "no message text or provider error ever reaches the outcome record");
  }
  const none = [];
  await finalMessage(streamAgentReply({ attempts: [], system: "", messages: [user], demoReply, onOutcome: o => none.push(o) }));
  assert.equal(none.length, 0, "rules-only requests are not model outcomes");
});

test("a held-back reply tells the page its stage without adding to the message", async () => {
  const stages = [];
  const parts = [];
  const response = streamAgentReply({
    attempts: [{ model: textModel("candidate"), label: "trial", repairInvalid: true }], system: "s", messages: [user],
    validateReply: (() => { let n = 0; return () => ++n === 2; })(), demoReply,
  });
  for await (const chunk of uiChunks(response)) {
    if (chunk.type === "data-stage") stages.push([chunk.data.stage, chunk.transient]);
    if (chunk.type === "text-delta") parts.push(chunk.delta);
  }
  assert.deepEqual(stages, [["drafting", true], ["checking", true], ["repairing", true], ["checking", true]]);
  assert.equal(parts.join(""), "candidate");
});

test("a draft that passes first time still reports its check before the text", async () => {
  const order = [];
  const response = streamAgentReply({
    attempts: [{ model: textModel("candidate"), label: "trial", repairInvalid: true }], system: "s", messages: [user],
    validateReply: () => true, demoReply,
  });
  for await (const chunk of uiChunks(response)) {
    if (chunk.type === "data-stage") order.push(chunk.data.stage);
    if (chunk.type === "text-start") order.push("text");
  }
  assert.deepEqual(order, ["drafting", "checking", "text"]);
});
