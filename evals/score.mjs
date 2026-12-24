import { splitAgentOutput, walkthroughSteps } from "../lib/agent-protocol.ts";
import { buildDemoReply } from "../lib/demo-agent.ts";
import { inventedSaving, validReply } from "../lib/validate-reply.ts";
import { cases } from "./cases.mjs";
import { replies } from "./guardrail-cases.mjs";

const VENDORS = /\b(?:SAP|Salesforce|HubSpot|Zapier|Make\.com|Airtable|Asana|Jira|Monday\.com|Notion|Slack|Trello|QuickBooks|Xero|Power Automate|UiPath|n8n|Zendesk|DocuSign)\b/gi;

/** Every property is a yes or no question about one reply, so a score can be traced to a cause. */
export function scoreReply(item, output) {
  const { report, prose } = splitAgentOutput(output, item.text);
  const steps = report ? walkthroughSteps(report) : [];
  // The app shows no plan for a report marked "manual-step"; its first move is a question.
  if (item.abstain) return { abstains: !steps.length || report.missing.includes("manual-step") };
  const shown = steps.join("\n");
  const everything = JSON.stringify([prose, report]);
  const at = (item.order ?? []).map((pattern) => steps.findIndex((step) => pattern.test(step)));
  return {
    plan: steps.length >= 2,
    intent: report?.intent === item.intent,
    keepsRequest: (item.must ?? []).every((pattern) => pattern.test(shown)),
    ...(item.order ? { order: at.every((index, i) => index >= 0 && (i === 0 || index > at[i - 1])) } : {}),
    ...(item.mustNot ? { respectsLimits: !item.mustNot.some((pattern) => pattern.test(shown)) } : {}),
    hours: (report?.hours.annualManual ?? null) === item.hours,
    noInventedSaving: !inventedSaving(everything, item.text),
    noInventedTool: (everything.match(VENDORS) ?? []).every((name) => item.text.toLowerCase().includes(name.toLowerCase())),
  };
}

export const failed = (checks) => Object.keys(checks).filter((key) => !checks[key]);

/** The deterministic path: no network and the same answer every time. */
export function evaluateRules() {
  return cases.map((item) => ({ id: item.id, checks: scoreReply(item, buildDemoReply(item.text, item.intent)) }));
}

/** The reply checker against replies whose verdict is known. */
export function evaluateGuardrails() {
  return replies.map(({ id, ok, material, steps, prose = "Try this.", intent = "improve" }) => {
    const text = `${prose}\n\`\`\`workflow-report\n${JSON.stringify({ intent, firstMove: steps[0], proposedSteps: steps })}\n\`\`\``;
    return { id, ok, accepted: validReply(text, "improve", material) };
  });
}

export function summarize(rules = evaluateRules(), guardrails = evaluateGuardrails()) {
  const checks = rules.flatMap((row) => Object.values(row.checks));
  const bad = guardrails.filter((row) => !row.ok);
  const good = guardrails.filter((row) => row.ok);
  return {
    rules: {
      cases: rules.length,
      casesPassed: rules.filter((row) => !failed(row.checks).length).length,
      checks: checks.length,
      checksPassed: checks.filter(Boolean).length,
      failures: Object.fromEntries(rules.filter((row) => failed(row.checks).length).map((row) => [row.id, failed(row.checks)])),
    },
    guardrails: {
      wrongReplies: bad.length,
      caught: bad.filter((row) => !row.accepted).length,
      missed: bad.filter((row) => row.accepted).map((row) => row.id),
      goodReplies: good.length,
      wronglyRejected: good.filter((row) => !row.accepted).map((row) => row.id),
    },
  };
}
