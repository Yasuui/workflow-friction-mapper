import assert from "node:assert/strict";
import { splitAgentOutput, walkthroughSteps } from "../lib/agent-protocol.ts";

// Synthetic messages only. A rules-based fallback cannot pass a live case.
const endpoint = "http://127.0.0.1:3219/api/optimize";
assert.equal((await (await fetch(endpoint)).json()).mode, "live", "Start the Gemini trial server first");
const cases = [
  ["create", "Create a plan to collect a project brief in Gmail and agree on a kickoff date with the client.", [/kick[- ]?off/i, /brief/i]],
  ["improve", "Improve this process. Every Friday I copy approved invoices from Gmail to Sheets. Flag duplicate invoices for manual review.", [/duplicat/i, /review|manual/i]],
  ["diagnose", "Diagnose delays and propose a plan. A manager approves each request before the team can start. Keep approval manual.", [/approv/i, /manager|manual|human/i]],
  ["create", "When a volunteer registers, email a welcome note and schedule their orientation. Create a plan with a final attendance check.", [/orientat/i, /attend/i]],
  ["improve", "I copy survey responses into a spreadsheet and publish totals. Improve this process. Check for missing answers before publishing.", [/missing|blank|incomplete/i, /publish|share/i]],
];

async function send(intent, messages, text) {
  const id = String(messages.length);
  messages.push({ id, role: "user", parts: [{ type: "text", text }] });
  const response = await fetch(endpoint, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ intent, messages }),
    signal: AbortSignal.timeout(60000),
  });
  assert.equal(response.status, 200);
  const lines = (await response.text()).split("\n").filter(line => line.startsWith("data: "));
  assert.equal(lines.pop(), "data: [DONE]");
  const events = lines.map(line => JSON.parse(line.slice(6)));
  const output = events.filter(e => e.type === "text-delta").map(e => e.delta).join("");
  const { report, prose } = splitAgentOutput(output, text);
  const live = events.some(e => e.type === "text-start" && e.id === "live-text") && !events.some(e => e.id === "demo-text" || e.type === "error");
  messages.push({ id: "reply-" + id, role: "assistant", parts: [{ type: "text", text: output }] });
  return { report, prose, live, steps: report ? walkthroughSteps(report) : [] };
}

function check(name, checks) {
  const failures = Object.keys(checks).filter(key => !checks[key]);
  console.log(name, failures.length ? "Failed " + failures.join(", ") : "passed");
  if (failures.length) process.exitCode = 1;
}

for (const [index, [intent, text, terms]] of cases.entries()) {
  const messages = [];
  const { report, steps, live, prose } = await send(intent, messages, text);
  check(intent + "-" + index, {
    live, intent: report?.intent === intent, actions: steps.length >= 2,
    constraints: terms.every(term => term.test(steps.join(" "))),
    noInventedHours: !/\d+\s*(hours?|hrs?)\b/i.test([prose, ...steps].join(" ")) && report?.hours.annualManual == null,
  });
  if (index === 0 && live && report) {
    const explanation = await send(intent, messages, "Explain step 1 in one sentence.");
    check("explanation", { live: explanation.live, conversational: !explanation.report && explanation.prose.length > 10 });
    const revision = await send(intent, messages, "Revise the plan. Confirm the kickoff date on Tuesday. Keep the brief request.");
    check("revision", { live: revision.live, intent: revision.report?.intent === intent,
      correction: /tuesday/i.test(revision.steps.join(" ")), original: /brief/i.test(revision.steps.join(" ")) });
  }
}
