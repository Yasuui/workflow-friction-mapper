import { annualHours, splitAgentOutput, walkthroughSteps, type WorkflowIntent } from "./agent-protocol.ts";
import { extractFacts } from "./workflow-intake.ts";

// Only authored instructions can enter the system prompt. Never interpolate a user's text.
const rules = [
  {
    request: /\b(?:manual|human|staff) review\b/i,
    instruction: "Give manual review its own visible action. Use the words manual review in that title and explain what to do if review fails.",
    step: /\b(?:manual|human|staff|person|reviewer)\b.{0,45}\breview|\breview.{0,45}\b(?:manually|by hand|staff|person|reviewer)\b/i,
    conflict: /\b(?:skip|ignore|bypass|remove|automate) (?:the )?(?:manual |human )?review\b/i,
  },
  {
    request: /\b(?:check|look|scan|test|validate|flag)\b[^.!?\n]{0,40}\b(?:missing|blank|incomplete|empty)\b/i,
    instruction: "Include a step titled with the missing or blank information to check. Perform that check before publishing or sharing results.",
    step: /\b(?:missing|blank|incomplete|empty)\b/i,
  },
  {
    request: /\bbefore publish(?:ing)?\b/i,
    instruction: "After the required checks, include a separate step to publish the verified results. Use publish in the title.",
    step: /\b(?:publish|share)\w*\b/i,
  },
  {
    request: /\b(?:keep approval manual|(?:manual|human|manager) approval|manager approves|approved by (?:a |the )?manager)\b/i,
    approval: true,
    instruction: "Include a separate action titled “Obtain manual approval” BEFORE execution, publication or starting work. Never suggest starting work as the first move. Describe the approver and decision in its tip.",
    step: /\b(?:manager|manual|human|person|supervisor)\b.{0,65}\bapprov|\bapprov.{0,65}\b(?:manager|manual|human|person|supervisor)\b/i,
    conflict: /\b(?:skip|bypass|remov|avoid|automat)\w*\s+(?:(?:the|a|all|any|manual|manager['’]s|manager|human|final|existing|approval|request|mandatory)\s+){0,4}approv|\bauto[- ]?approv|approval (?:is )?(?:optional|unnecessary)|\b(?:start|proceed|continue|execute|begin|send)\b[^."\n]{0,36}\bwithout\b[^."\n]{0,30}approv/i,
  },
  {
    request: /\b(?:flag|check for|identify|detect|review) duplicates?\b/i,
    instruction: "Name the duplicate check in a step title. Preserve any requested manual review.",
    step: /duplicat|repeated (?:records|entries)/i,
    conflict: /\b(?:skip|ignore|disable)\b.{0,25}duplicat/i,
  },
  {
    request: /\b(?:agree on|choose|confirm|set|schedule|book|arrange|pick)\b[^.!?\n]{0,40}\bkick[- ]?off\b/i,
    instruction: "Include a step to agree on or confirm the kickoff date. Name kickoff in the step title.",
    step: /kick[- ]?off/i,
  },
];

export function requiredSteps(material: string) {
  return rules.filter(rule => rule.request.test(material));
}

// Approval is a prerequisite. A request for sign-off is not a completed sign-off.
const execution = /\b(?:execute|implement|fulfil[l]?|deploy|publish|release|ship|disburse|pay|process the request|(?:begin|start|commence) (?:the |actual |approved )?(?:work|execution|task|project|processing|implementation))\b/i;
const permission = /\b(?:obtain|secure|receive|confirm|verify|record|await|wait for|get|require|check for)\b.{0,55}\bapprov|\b(?:manager|supervisor|human|person)\b.{0,30}\bapproves?\b|^manual approval\b/i;

function startsWork(text: string) {
  return execution.test(text.replace(/\b(?:never|do not|don't|must not)\s+[^.!?;\n]{0,60}?(?=\b(?:until|before)\b)/gi, ""));
}

function orderedApproval(actions: string[]) {
  let approved = false;
  for (const action of actions) {
    if (!approved && startsWork(action)) return false;
    if (permission.test(action)) approved = true;
  }
  return true;
}

const AMOUNT = String.raw`(?:[$€£]\s?(\d[\d,]*(?:\.\d+)?)|(\d[\d,]*(?:\.\d+)?)\s*(?:%|percent\b|hours?\b|hrs?\b|minutes?\b|mins?\b|dollars?\b))`;
const SAVINGS = [
  // "saves the team about 5 hours", "cut handling time by 40%". A method ("reduce errors with a
  // 15 minute check", "by adding a 5 minute review") is advice, not a promise, so words of means end
  // the match. "By eliminating 5 hours" is still a promise.
  new RegExp(String.raw`\b(?:sav(?:e|es|ed|ing|ings)|reclaim\w*|reduc\w*|cut(?:s|ting)?|free(?:s|ing)? up)\b(?:(?!\b(?:with|after|before|every|each|within|using|via|through|for|add(?:s|ing)?|by\s+(?!(?:eliminat|remov|sav|reduc|cutt|shav|trimm|dropp|avoid|skipp|reclaim|free)ing\b)\w+ing)\b)[^.!?;"\n]){0,50}?${AMOUNT}`, "gi"),
  new RegExp(String.raw`${AMOUNT}\s+(?:\w+\s+){0,2}?(?:saved|faster|less|reduction|savings?)\b`, "gi"),
];
const plainNumber = (value: string) => String(Number(value.replace(/,/g, "")));

/**
 * A promised saving whose number the person never gave: the most convincing kind of wrong answer.
 * Figures the person stated, and the yearly hours computed from them, are allowed.
 */
export function inventedSaving(text: string, material: string): boolean {
  const claimed = SAVINGS.flatMap(rule => [...text.matchAll(rule)].map(match => plainNumber(match[1] ?? match[2])));
  if (!claimed.length) return false;
  const known = new Set((material.match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map(plainNumber));
  const { minutesPerRun, runsPerWeek } = extractFacts(material);
  if (minutesPerRun != null && runsPerWeek != null) known.add(String(annualHours(minutesPerRun, runsPerWeek)));
  return claimed.some(value => !known.has(value));
}

export function validReply(text: string, intent: WorkflowIntent, material: string, followUp = false) {
  if (!text.trim() || text.length > 20000) return false;
  const requirements = requiredSteps(material);
  // Match directives within one field, not the end of a sentence and the next JSON key.
  const directives = text.replace(/\b(?:do not|don't|don’t|never|must not|cannot|can't)\s+(?:skip|bypass|remove|avoid|automate|auto[- ]?approve|start|proceed|continue|execute|begin|send|ignore|disable)\b/gi, "");
  if (requirements.some(rule => rule.conflict?.test(directives))) return false;
  if (inventedSaving(text, material)) return false;
  if (!text.includes("```")) {
    // Don't leak raw JSON or accept an unfenced first plan.
    return (followUp || text.trim().endsWith("?")) && !/["'](?:intent|proposedSteps|firstMove)["']\s*:|workflow-report/i.test(text);
  }
  const block = /^(?:(?!```)[\s\S])*?```(?:workflow-report|json)\s*([\s\S]*?)```\s*$/i.exec(text);
  if (!block || block[1].includes("```")) return false;
  const { report } = splitAgentOutput(text, material);
  if (!report || report.intent !== intent || !report.firstMove || !report.proposedSteps.length) return false;
  // The tolerant display parser defaults missing intent to improve. Require it on the wire.
  const raw = JSON.parse(block[1]);
  if (raw.intent !== intent || !Array.isArray(raw.proposedSteps) ||
      raw.proposedSteps.some((step: unknown) => typeof step !== "string" || !step.trim())) return false;
  if (raw.stepTips != null && !report.stepTips) return false;
  const steps = walkthroughSteps(report);
  const unique = new Set(steps.map(step => step.trim().toLowerCase()));
  if (!steps.length || steps.length > 20 || unique.size !== steps.length || steps.some(step => step.length > 300)) return false;
  if (requirements.some(rule => rule.approval)) {
    if (startsWork(report.firstMove) || !orderedApproval(steps) ||
        !orderedApproval(report.proposedSteps) || !orderedApproval(report.buildPlan?.steps ?? [])) return false;
    if (report.stepTips && !orderedApproval(report.proposedSteps.map((step, i) =>
      step + ". " + report.stepTips?.[i]))) return false;
  }
  if (/\bbefore publishing\b/i.test(material)) {
    const check = steps.findIndex(step => /\b(?:missing|blank|incomplete|empty)\b/i.test(step));
    const publish = steps.findIndex(step => /^(?:publish|share)\b/i.test(step));
    if (check >= 0 && (publish < 0 || publish <= check)) return false;
  }
  return requirements.every(rule => steps.some(step => rule.step.test(step)));
}
