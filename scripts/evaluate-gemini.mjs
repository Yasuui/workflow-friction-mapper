import assert from "node:assert/strict";
import { splitAgentOutput } from "../lib/agent-protocol.ts";

// Only fixed synthetic inputs against a local trial server. Never print model output.
const endpoint = "http://127.0.0.1:3219/api/optimize";
assert.equal((await (await fetch(endpoint)).json()).mode, "live", "Start the Gemini trial server first");
const cases = [
  ["create", "Create a plan to collect a project brief in Gmail and agree on a kickoff date with the client.", /kickoff/i],
  ["improve", "Improve this process. Every Friday I copy approved invoices from Gmail to Sheets. Flag duplicate invoices for manual review.", /duplicat/i],
  ["diagnose", "Diagnose delays and propose a plan. A manager approves each request before the team can start. Keep approval manual.", /approv/i],
];
for (const [intent, text, constraint] of cases) {
  const response = await fetch(endpoint, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ intent, messages: [{ id: intent, role: "user", parts: [{ type: "text", text }] }] }),
    signal: AbortSignal.timeout(60000),
  });
  assert.equal(response.status, 200);
  const lines = (await response.text()).split("\n").filter(line => line.startsWith("data: "));
  assert.equal(lines.pop(), "data: [DONE]");
  const events = lines.map(line => JSON.parse(line.slice(6)));
  const output = events.filter(e => e.type === "text-delta").map(e => e.delta).join("");
  const { report } = splitAgentOutput(output, text);
  const checks = {
    live: !events.some(e => e.id === "demo-text" || e.type === "error"),
    intent: report?.intent === intent,
    steps: Boolean(report?.proposedSteps.length),
    constraintMentioned: constraint.test(report?.proposedSteps.join(" ") ?? ""),
    noInventedHours: !/\d+\s*(hours?|hrs?)\b/i.test(output),
  };
  console.log(intent, checks);
  if (Object.values(checks).includes(false)) process.exitCode = 1;
}
