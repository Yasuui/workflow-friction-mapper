import type { UIMessage } from "ai";
import { stepGuide } from "./guidance.ts";
import { extractSteps } from "./workflow-analysis.ts";
import { extractFacts } from "./workflow-intake.ts";
import { LEVERS } from "./audit-model.ts";
import { STEP_KIND_LABEL, classifyStep } from "./n8n-export.ts";
import {
  inferWorkflowIntent,
  parseIntentToken,
  parseWorkflowIntent,
  stripIntentToken,
  type AgentReport,
  type AutomationItem,
  type DoThisItem,
  type EvidenceItem,
  type OpportunityItem,
  type WorkflowIntent,
} from "./agent-protocol.ts";

const MAX_FILE_CHARS = 12_000;

export async function collectUserMaterial(
  messages: UIMessage[],
  extractPdf?: (dataUrl: string) => Promise<string>,
): Promise<string> {
  const chunks: string[] = [];
  for (const message of messages) {
    if (message.role !== "user") continue;
    for (const part of message.parts) {
      if (part.type === "text") {
        const text = stripIntentToken(part.text);
        if (text && !/^please review the attached file/i.test(text)) chunks.push(text);
      }
      if (part.type === "file") {
        const name = part.filename ?? "attachment";
        const media = part.mediaType ?? "";
        if (media.startsWith("image/")) {
          chunks.push(`Image attached: ${name}. Pixels are available to the live model; in demo, describe the steps shown.`);
          continue;
        }
        if (media === "application/pdf" || name.toLowerCase().endsWith(".pdf")) {
          const text = extractPdf ? await extractPdf(part.url) : "";
          chunks.push(text.trim() ? `Attachment ${name}:\n${text.slice(0, MAX_FILE_CHARS)}` : `PDF ${name} was attached.`);
          continue;
        }
        if (media.startsWith("text/") || /\.(txt|md|csv|json)$/i.test(name) || part.url.startsWith("data:text") || part.url.startsWith("data:application/json")) {
          const decoded = decodeDataUrl(part.url);
          if (decoded.trim()) chunks.push(`Attachment ${name}:\n${decoded.slice(0, MAX_FILE_CHARS)}`);
        }
      }
    }
  }
  return chunks.join("\n\n").trim();
}

export function readMaterialIntent(messages: UIMessage[], fallback?: unknown): WorkflowIntent {
  const hinted = parseWorkflowIntent(fallback);
  if (hinted) return hinted;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role !== "user") continue;
    for (const part of message.parts) {
      if (part.type === "text") {
        const token = parseIntentToken(part.text);
        if (token) return token;
      }
    }
  }
  return "improve";
}

export function buildDemoReply(material: string, intentHint?: WorkflowIntent | null): string {
  const token = parseIntentToken(material);
  const text = stripIntentToken(material);
  if (text.length < 24 && !((intentHint ?? token) === "create" && text.length >= 8)) {
    if ((intentHint ?? token) === "create") {
      return "I can draft a new workflow once I have the job, what kicks it off, and who touches it after you.";
    }
    return "I need the actual process — a trigger and the steps in order. Type it, attach a .txt, .md, .csv, .json, or .pdf, or pick a sample.";
  }

  const intent = intentHint ?? token ?? inferWorkflowIntent(text);
  // Rules only see what the person says they actually do. "We do not use spreadsheets" or
  // "the system validates fields automatically" must not trigger a spreadsheet fix. When creating
  // a workflow, "automatically send reminders" is a requirement, so the full text is kept.
  const affirmed = intent === "create" ? text : affirmedText(text);
  if (intent !== "create" && !hasSupportedSignal(affirmed)) {
    return noSupportedImprovement(text, affirmed, intent);
  }
  // A simple request for help should not create another checklist version.
  const turns = text.split("\n\n");
  const help = turns.at(-1)?.trim().match(/^(?:how (?:do i|can i) (?:start|do (?:that|this)|implement (?:this|it))|(?:explain|help (?:me )?with) step (\d+)|(?:give me |show me )?an example)[?!.]*$/i);
  if (turns.length > 1 && help) {
    const earlier = turns.slice(0, -1).join("\n\n");
    const input = intent === "create" ? earlier : affirmedText(earlier);
    const items = intent === "create"
      ? buildProposedSteps(input, extractSteps(input), intent).map(action => ({ action, example: stepGuide(action).tip }))
      : detectDoThis(input, detectAutomations(input));
    const item = items[Number(help[1] ?? 1) - 1];
    if (item) return `${item.action}. ${item.example || stepGuide(item.action).tip}`;
    return "Which action do you want to work on? Paste its wording here.";
  }
  // The guided intake sends its steps numbered; read them as given rather than re-guessing.
  const intake = readIntakePrompt(text);
  const steps = intake?.steps ?? extractSteps(affirmed || text);
  const usableSteps = steps.length ? steps : [text.split(/[.?\n]/)[0]?.trim() || "The current process you described"];
  const facts = extractFacts(text);
  const friction = detectFriction(affirmed, usableSteps, intent);
  const bottlenecks = detectBottlenecks(affirmed, usableSteps, friction);
  const opportunities = intent === "create" ? [] : detectOpportunities(affirmed, usableSteps);
  const automations = intent === "create" ? [] : detectAutomations(affirmed);
  const proposedSteps = buildProposedSteps(affirmed, usableSteps, intent);
  const ruleMoves = intent === "create"
    ? [{ action: proposedSteps[0], why: "Try a small example first so you can adjust the rest of the plan.", example: proposedSteps[1] ?? "" }]
    : detectDoThis(affirmed, automations);
  // An intake already ranked its levers from the person's numbers; lead with the top one.
  const doThis = intent !== "create" && intake?.lever
    ? [intake.lever, ...ruleMoves.filter(item => item.action !== intake.lever?.action)]
    : ruleMoves;
  const missing: string[] = [];
  if (facts.minutesPerRun == null || facts.runsPerWeek == null) missing.push("volume");
  if (facts.sensitivity == null) missing.push("data-class");

  const annual =
    facts.minutesPerRun != null && facts.runsPerWeek != null
      ? Math.round(((facts.minutesPerRun / 60) * facts.runsPerWeek * 52) * 10) / 10
      : null;

  const question =
    intent !== "create" && missing.includes("volume")
      ? "About how many minutes does one run take, and how many times does it happen in a typical week?"
      : null;

  const firstMove = intent === "create" ? proposedSteps[0] :
    doThis[0]
      ? `${doThis[0].action}. ${doThis[0].example ? `Example: ${doThis[0].example}` : doThis[0].why}`
      : opportunities[0]
        ? `Start with ${opportunities[0].title.toLowerCase()}. Run it beside the current process and measure exceptions before expanding.`
        : `Write the ${usableSteps[0].toLowerCase()} step as a checklist with a named owner, then measure one week of exceptions.`;

  const meaning = buildMeaning(affirmed, intent, friction, firstMove);
  const summary = intent === "create" ? `Try this ${proposedSteps.length}-step workflow once. Start with: ${firstMove}` : annual
    ? `This process has ${usableSteps.length} visible steps and ${friction.length} possible friction points inferred from your description. From the volume you stated, that is about ${annual} manual hours per year. First move: ${firstMove}`
    : `This process has ${usableSteps.length} visible steps and ${friction.length} possible friction points inferred from your description. I did not estimate hours because volume was not stated. First move: ${firstMove}`;

  const report: AgentReport = {
    intent,
    summary,
    meaning,
    steps: usableSteps,
    proposedSteps,
    friction,
    bottlenecks,
    opportunities,
    doThis,
    automations,
    firstMove,
    assumptions: [
      ...(annual == null ? ["Hour and dollar impact is unknown until volume is stated."] : []),
      "Automation fit is inferred from the verbs and systems you named, not from a live systems audit.",
    ],
    missing,
    question,
    buildPlan: {
      trigger: `Needs confirmation: what starts “${usableSteps[0]}”?`,
      inputs: "Needs confirmation: identify the source, required fields, and data permissions.",
      steps: proposedSteps.map((step) => `${STEP_KIND_LABEL[classifyStep(step)]}: ${step}`),
      approval: proposedSteps.some((step) => classifyStep(step) === "review")
        ? `Keep a person on: ${proposedSteps.filter((step) => classifyStep(step) === "review").join("; ")}.`
        : "Needs confirmation: no approval step was described. Name who signs off before anything leaves the team.",
      failure: "Define the retry, duplicate handling, and how an owner is alerted before enabling.",
      tests: ["Run a synthetic example end to end and compare each outcome with the current process.", "Try missing input, a duplicate, and a failed step; check that no unintended action occurs."],
    },
    hours: {
      annualManual: annual,
      basis: annual != null ? `${facts.minutesPerRun} minutes × ${facts.runsPerWeek} runs/week × 52` : null,
      kind: "fact",
    },
  };

  const spoken = intent === "create"
    ? "Try this on one example first. You can change the plan as you go."
    : friction[0]
      ? `One possible friction point is that ${lowerFirst(friction[0].issue).replace(/[.]$/, "")}. Try this change on a single example first.`
      : "Here’s a small change you can try on your next run.";

  return `${spoken}\n\n\`\`\`workflow-report\n${JSON.stringify(report, null, 2)}\n\`\`\``;
}

function buildMeaning(
  text: string,
  intent: WorkflowIntent,
  friction: EvidenceItem[],
  firstMove: string,
): string {
  if (intent === "create") return `Try the proposed steps manually once. Check whether the last step meets your goal before automating anything.`;
  const lower = text.toLowerCase();
  if (/excel|spreadsheet|csv|row|field|duplicate/i.test(lower)) {
    if (intent === "diagnose") {
      return "Intake may be a bottleneck if rows need manual cleanup before entering the case queue. Check validation and the return path first.";
    }
    return "This brief is telling you to stop treating Excel cleanup as the real work. Validate required fields and duplicates on the sheet, return incomplete rows with a reason, and only let complete requests into the case queue.";
  }
  if (/meeting|notes|action items/i.test(lower)) {
    return "This brief is telling you to capture owners, actions, and due dates once, then remind only from that list — not by retyping notes after every meeting.";
  }
  if (/case|ticket|queue|monitor|status/i.test(lower) && /each day|daily|monitor/i.test(lower)) {
    return "This brief is telling you to stop polling every case every day. Watch exceptions near the deadline, and keep daily status checks off the critical path.";
  }
  if (/onboarding|new employee|course|access/i.test(lower)) {
    return "This brief is telling you to run onboarding from one shared checklist with named owners and due dates, instead of chasing courses and access in separate threads.";
  }
  if (intent === "diagnose" && friction[0]) {
    return `This brief suggests a possible break: ${lowerFirst(friction[0].issue)}. Check that step with the process owner before adding more work around it.`;
  }
  return `This brief is telling you to take one concrete move this week: ${lowerFirst(firstMove)}`;
}

function buildProposedSteps(text: string, steps: string[], intent: WorkflowIntent): string[] {
  if (intent !== "create") return steps;
  // Preserve explicit instructions before suggesting a pattern for a one-line goal.
  if (steps.length >= 3) return steps;
  const goal = steps[0];
  const checkGoal = `Verify the result against the original request: ${goal}`;
  if (steps.length === 1 && !/\b(no|never|without|not|avoid|only|don’t|don't)\b/i.test(text)) {
    if (/\b(newsletter|blog post|article)\b/i.test(text)) return [
      "Pick one reader question and outline three points",
      "Draft the opening, one example and a next step for the reader",
      "Check the claims, links and formatting in a private preview",
      "Get approval for the final version before publishing",
      checkGoal,
    ];
    if (/\b(study|lecture|exam|revision)\b/i.test(text)) return [
      "Turn the last topic into five practice questions",
      "Answer from memory with your notes closed",
      "Check each answer and save the ones you missed",
      "Retry missed questions before starting a new topic",
      checkGoal,
    ];
    if (/\b(client|customer)\b/i.test(text) && /kickoff|onboard|signs|brief/i.test(text)) return [
      "Create a kickoff checklist with the client’s goal, contact and deadline",
      "Collect the brief and flag missing decisions",
      "Confirm scope and a kickoff date with the client",
      "Record the first deliverable, its owner and the agreed due date",
      checkGoal,
    ];
  }
  return [
    `Choose one test case for: ${goal}`,
    "Write down the starting event and the expected result",
    ...steps.slice(1),
    "Run through the case once and note any missing inputs",
    "Check the result against the goal and record what to change",
  ];
}

function detectDoThis(text: string, automations: AutomationItem[]): DoThisItem[] {
  const lower = text.toLowerCase();
  if (/excel|spreadsheet|csv|row|field|duplicate/i.test(lower)) {
    return [
      {
        action: "Add a Status column plus a duplicate flag on the export sheet",
        why: "Incomplete and duplicate rows are cleaned by hand before anything else can start.",
        example: "Status flags a blank Owner or a duplicate Request ID (COUNTIF on the ID column).",
      },
      {
        action: "Return incomplete rows with a reason and a resubmit date",
        why: "Sending rows back without naming the gap creates another loop of questions.",
        example: "Missing: <fields>. Resubmit by <date>.",
      },
      {
        action: "Move only Ready rows into the case queue",
        why: "Valid requests wait behind cleanup if every row travels together.",
        example: "Filter Status=\"Ready\" into the case queue; Status=\"Return\" stays with the owner.",
      },
    ];
  }
  if (/meeting|notes|action items/i.test(lower)) {
    return [
      {
        action: "Capture actions on one list before anyone leaves the meeting",
        why: "Rewriting notes later drops owners and dates.",
        example: "A row per action: Owner | Action | Due date | Status.",
      },
      {
        action: "Send reminders only from due dates",
        why: "Manual nudges in Teams depend on someone remembering.",
        example: "Teams message: \"<action> is due <date>. Reply done or need a new date.\"",
      },
    ];
  }
  if (/case|ticket|queue|monitor|status/i.test(lower)) {
    return [
      {
        action: "Assign owner and priority at intake, not during the daily sweep",
        why: "Unowned cases sit until someone happens to look.",
        example: "Queue columns: Owner, Priority, Due, Last update.",
      },
      {
        action: "Alert only cases near the service deadline or with no update",
        why: "Daily status checks cap throughput at polling speed.",
        example: "A \"Needs a look\" view: Due within 24 hours OR Last update > 2 days.",
      },
    ];
  }
  if (/onboarding|new employee|course|access/i.test(lower)) {
    return [
      {
        action: "Put courses and access on one shared checklist with owners",
        why: "Separate chases hide what is still missing.",
        example: "Checklist item: \"Laptop + SSO — IT — due day 2\".",
      },
      {
        action: "Remind the named owner before each due date",
        why: "Weekly completion checks arrive after the miss.",
        example: "Reminder: \"<task> for <name> is due <date>. Mark done or flag a blocker.\"",
      },
    ];
  }
  return automations.slice(0, 2).map((item) => ({
    action: item.title,
    why: item.how,
    example: item.example,
  }));
}

function detectAutomations(text: string): AutomationItem[] {
  const lower = text.toLowerCase();
  if (/excel|spreadsheet|csv|row|field|duplicate/i.test(lower)) {
    return [
      {
        title: "Validate at source",
        how: "Add required-field columns and a duplicate key on the sheet so cleanup happens before anyone re-exports.",
        example: "A Status column with a flag for missing Owner or a duplicate Request ID.",
        tools: namedTools(text, ["spreadsheet"]),
        effort: "this week",
      },
      {
        title: "Return with a reason",
        how: "Send incomplete rows back with the missing fields named and a resubmit date, instead of a vague bounce.",
        example: "Missing: <fields>. Resubmit by <date>.",
        tools: namedTools(text, ["email", "spreadsheet"]),
        effort: "this week",
      },
      {
        title: "Exception queue",
        how: "Only incomplete or duplicate rows go back to the owner. Complete rows enter the case queue automatically in this process.",
        example: "Filter Status=\"Ready\" into the case queue; Status=\"Return\" stays with the owner.",
        tools: namedTools(text, ["spreadsheet", "checklist"]),
        effort: "next",
      },
    ];
  }
  if (/meeting|notes|action items/i.test(lower)) {
    return [
      {
        title: "One action template",
        how: "Capture notes and actions once so nobody retypes the meeting afterward.",
        example: "Owner | Action | Due date | Status — one row per action before the meeting ends.",
        tools: namedTools(text, ["checklist"]),
        effort: "this week",
      },
      {
        title: "Due-date reminder",
        how: "Send the next nudge only when an owner or date requires it.",
        example: "Teams message: \"<action> is due <date>. Reply done or need a new date.\"",
        tools: namedTools(text, ["email", "checklist"]),
        effort: "this week",
      },
      {
        title: "Escalate overdue only",
        how: "The project lead sees items past due, not every action from the meeting.",
        example: "Daily digest: actions where Status is not Done and Due date is past.",
        tools: namedTools(text, ["email", "checklist"]),
        effort: "next",
      },
    ];
  }
  if (/case|ticket|queue|monitor|status/i.test(lower)) {
    return [
      {
        title: "Priority at intake",
        how: "Review priority and assign an owner when the case enters the queue, not during the daily sweep.",
        example: "Queue columns: Owner, Priority, Due, Last update.",
        tools: namedTools(text, ["checklist"]),
        effort: "this week",
      },
      {
        title: "Exception alert",
        how: "Notify the owner near the service deadline instead of checking every case each day.",
        example: "A \"Needs a look\" view: Due within 24 hours OR Last update older than 2 days.",
        tools: namedTools(text, ["email", "checklist"]),
        effort: "this week",
      },
      {
        title: "Close with confirmation",
        how: "Closing is a recorded confirmation, not a memory of who checked the queue.",
        example: "Close note: \"Confirmed with <name> on <date>.\"",
        tools: namedTools(text, ["checklist"]),
        effort: "next",
      },
    ];
  }
  if (/onboarding|new employee|course|access/i.test(lower)) {
    return [
      {
        title: "Shared onboarding checklist",
        how: "Sequence courses and access from one list with a named owner on each item.",
        example: "\"Laptop + SSO — IT — due day 2\" on the same checklist as \"Security course — new hire — due day 5\".",
        tools: namedTools(text, ["checklist"]),
        effort: "this week",
      },
      {
        title: "Due-date reminder",
        how: "Remind each owner before the due date instead of discovering misses in the weekly check.",
        example: "Reminder: \"<task> for <name> is due <date>. Mark done or flag a blocker.\"",
        tools: namedTools(text, ["email", "checklist"]),
        effort: "this week",
      },
      {
        title: "Escalate missing items",
        how: "Surface only open items before onboarding closes.",
        example: "Exception list: any task still Open 3 days before the close date.",
        tools: namedTools(text, ["checklist"]),
        effort: "next",
      },
    ];
  }
  return [
    {
      title: "Validate at source",
      how: "Give the first step a consistent format so later work is comparable.",
      example: "Required fields: Request, Owner, Due date, Done looks like.",
      tools: namedTools(text, ["spreadsheet", "checklist"]),
      effort: "this week",
    },
    {
      title: "Shared checklist",
      how: "Make state visible to everyone who touches the work.",
      example: "One list with Owner, Status, and Due date on every row.",
      tools: namedTools(text, ["checklist"]),
      effort: "this week",
    },
    {
      title: "Due-date reminder",
      how: "Nudge only when a date or owner requires it.",
      example: "\"<item> is due <date>. Reply done or need a new date.\"",
      tools: namedTools(text, ["email", "checklist"]),
      effort: "next",
    },
  ];
}

function namedTools(text: string, fallback: string[]): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];
  if (/\bexcel\b/i.test(lower)) found.push("Excel");
  if (/\bteams\b/i.test(lower)) found.push("Teams");
  if (/\bcsv\b/i.test(lower)) found.push("CSV");
  for (const extra of fallback) {
    const label = extra.toLowerCase();
    if (!["spreadsheet", "email", "checklist"].includes(label)) continue;
    if (!found.some((item) => item.toLowerCase() === label)) found.push(extra);
  }
  return found.slice(0, 3);
}

function detectFriction(text: string, steps: string[], intent: WorkflowIntent): EvidenceItem[] {
  const lower = text.toLowerCase();
  const items: EvidenceItem[] = [];
  const push = (step: string, issue: string, evidence: string, kind: EvidenceItem["kind"] = "inference") => {
    if (!items.some((item) => item.issue === issue)) items.push({ step, issue, evidence, kind });
  };
  const stepFor = (re: RegExp, fallback: string) => steps.find((step) => re.test(step)) ?? fallback;

  if (/excel|spreadsheet|csv|copy|paste|row/i.test(lower)) {
    push(stepFor(/excel|export|row|field|spreadsheet/i, steps[0] ?? "Intake"), "Data cleanup may delay the next step", sentenceFor(text, /excel|spreadsheet|csv|copy|paste|row/i, "You mentioned spreadsheet, export, copy/paste, or row checks."));
  }
  if (/send|handoff|escalate|assign|notify/i.test(lower)) {
    push(stepFor(/send|escalat|assign|notify|hand/i, steps[1] ?? steps[0] ?? "Handoff"), "A person-to-person handoff may delay work", sentenceFor(text, /send|handoff|escalate|assign|notify/i, "You named send, assign, notify, or escalate steps."));
  }
  if (/remind|follow[- ]up|due date/i.test(lower)) {
    push(stepFor(/remind|follow|due/i, "Reminders"), "Reminders may depend on someone remembering to nudge", sentenceFor(text, /remind|follow[- ]up|due date/i, "You described reminders, follow-up, or due dates."));
  }
  if (/review|approv|check required|incomplete/i.test(lower)) {
    push(stepFor(/review|approv|check|incomplete/i, "Review"), "A human review gate may sit on the critical path", sentenceFor(text, /review|approv|check required|incomplete/i, "You described review, approval, or incomplete-item checks."));
  }
  if (/each day|daily|monitor|status/i.test(lower)) {
    push(stepFor(/monitor|status|day|daily/i, "Monitoring"), "Status checks may be polling rather than exception-based", sentenceFor(text, /each day|daily|monitor|status/i, "You described daily checks, monitoring, or status lookups."));
  }
  if (items.length === 0 && steps.length && intent !== "create") {
    push(steps[0], "State tracking may need a shared record", "Ordered steps were provided; a system of record for state was not specified.", "inference");
  }
  return items.slice(0, 4);
}

function detectBottlenecks(text: string, steps: string[], friction: EvidenceItem[]): EvidenceItem[] {
  if (/excel|spreadsheet|row|duplicate/i.test(text)) {
    return [
      {
        step: steps.find((step) => /excel|export|row|field/i.test(step)) ?? steps[0] ?? "Intake",
        issue: "Missing or duplicate rows can hold up the next step.",
        evidence: "Spreadsheet or row work was mentioned; whether cleanup delays later steps needs checking.",
        kind: "inference",
      },
    ];
  }
  if (/monitor|status|each day|daily/i.test(text)) {
    return [
      {
        step: steps.find((step) => /monitor|status|day/i.test(step)) ?? "Monitoring",
        issue: "Checking every case can leave less time to resolve urgent ones.",
        evidence: "Monitoring or status checks were mentioned; whether they poll rather than use alerts needs checking.",
        kind: "inference",
      },
    ];
  }
  return friction.slice(0, 1);
}

function detectOpportunities(text: string, steps: string[]): OpportunityItem[] {
  const lower = text.toLowerCase();
  const items: OpportunityItem[] = [];
  if (/excel|spreadsheet|csv|row|field/i.test(lower)) {
    items.push({
      title: "Validate incoming rows at the source",
      rationale: "Flag missing fields and duplicates before anyone re-exports the sheet.",
      evidence: quote(text, /excel|spreadsheet|csv|row|duplicate|field/i, steps[0]),
      kind: "inference",
    });
  }
  if (/meeting|notes|action items/i.test(lower)) {
    items.push({
      title: "Capture notes and actions once",
      rationale: "One structured action list removes re-typing after the meeting.",
      evidence: quote(text, /meeting|notes|action/i, steps[0]),
      kind: "inference",
    });
  }
  if (/remind|follow[- ]up|notify|teams/i.test(lower)) {
    items.push({
      title: "Trigger reminders from due dates",
      rationale: "Send the next nudge only when an owner or date requires it.",
      evidence: quote(text, /remind|follow|notify|teams/i, "Reminders"),
      kind: "inference",
    });
  }
  if (/case|ticket|queue|monitor|status/i.test(lower)) {
    items.push({
      title: "Watch cases by exception",
      rationale: "Surface only items near a deadline or stuck in a state — not every row, every day.",
      evidence: quote(text, /case|ticket|monitor|status|queue/i, "Case monitoring"),
      kind: "inference",
    });
  }
  if (/onboarding|new employee|course|access/i.test(lower)) {
    items.push({
      title: "Orchestrate onboarding from one checklist",
      rationale: "Sequence access and training from a shared state instead of separate chases.",
      evidence: quote(text, /onboarding|employee|course|access/i, "Onboarding"),
      kind: "inference",
    });
  }
  if (items.length === 0) {
    items.push({
      title: "Normalize the intake",
      rationale: "Give the first step a consistent format so later work is comparable.",
      evidence: steps[0] ?? "The opening step you described.",
      kind: "inference",
    });
  }
  return items.slice(0, 3);
}

const NEGATED = /\b(?:not|no|never|nothing|none|without|don't|doesn't|didn't|isn't|aren't|won't|no longer|stopped|avoid)\b/i;
const ALREADY_AUTOMATED = /\b(?:automatic(?:ally)?|automated|auto-?(?:fill|sync|generat|assign|send|remind|import|forward|approv)\w*|the system (?:validates|checks|sends|flags|routes|removes)|handled by the system)\b/i;

/** Clauses the person affirms they do by hand. Negated and already-automated clauses are dropped. */
/** Reads the fixed shape intakeToPrompt writes: numbered steps, then the ranked levers. */
export function readIntakePrompt(text: string): { steps: string[]; lever?: { action: string; why: string; example: string } } | null {
  const lines = text.split("\n").map(line => line.trim());
  const start = lines.findIndex(line => /^(?:Current steps|What happens today, if anything):$/.test(line));
  if (start < 0) return null;
  const steps: string[] = [];
  for (const line of lines.slice(start + 1)) {
    const match = line.match(/^\d+\.\s+(.+?)\s+\([^()]*\)$/);
    if (!match) break;
    steps.push(match[1]);
  }
  if (!steps.length) return null;
  const at = lines.findIndex(line => /biggest change first:$/.test(line));
  const title = at >= 0 ? lines[at + 1]?.match(/^1\.\s+(.+?) for /)?.[1] : undefined;
  const step = text.match(/firstMove about "([^"]+)"/)?.[1];
  const lever = Object.values(LEVERS).find(item => item.title === title);
  if (!lever || !step || !steps.includes(step)) return { steps };
  return { steps, lever: { action: `${lever.title} for “${step}”`, why: lever.how, example: "" } };
}

export function affirmedText(text: string): string {
  return text
    .split(/(?<=[.!?])\s+|\n+|;\s*|,?\s+but\s+/i)
    .map((clause) => clause.trim())
    .filter((clause) => clause && !NEGATED.test(clause) && !ALREADY_AUTOMATED.test(clause))
    .join("\n");
}

const SUPPORTED_SIGNAL =
  /excel|spreadsheet|csv|copy|paste|row|field|duplicate|send|handoff|escalate|assign|notify|remind|follow[- ]up|due date|review|approv|incomplete|each day|daily|monitor|status|meeting|notes|action items|case|ticket|queue|onboarding|new employee|course|access/i;

export function hasSupportedSignal(affirmed: string): boolean {
  return SUPPORTED_SIGNAL.test(affirmed);
}

/**
 * Abstains instead of forcing a recommendation when nothing the person affirms matches a rule.
 * Inventing a fix for a process that is already automated is worse than asking one question.
 */
function noSupportedImprovement(text: string, affirmed: string, intent: WorkflowIntent): string {
  const steps = extractSteps(affirmed);
  const negatedOnly = affirmed.trim().length < text.trim().length / 2;
  const question = negatedOnly
    ? "Most of what you described is already automated or not done. Which step still takes someone's time by hand?"
    : "Which step takes the most time by hand, and what tool or message is involved?";
  const report: AgentReport = {
    intent,
    summary: "No supported improvement yet. Nothing you described matches a manual pattern this rule set can stand behind.",
    meaning:
      "This is not a failure. It means there is no evidence-backed change to recommend from what was shared. Name the manual step that still costs time and Mapper will map it.",
    steps,
    proposedSteps: [],
    friction: [],
    bottlenecks: [],
    opportunities: [],
    doThis: [],
    automations: [],
    firstMove: "Name the one step that still needs a person every time, and roughly how long it takes.",
    assumptions: ["Clauses describing work that is automated or not done were set aside, not analysed."],
    missing: ["manual-step"],
    question,
    hours: { annualManual: null, basis: null, kind: "inference" },
  };
  return `I could not find a manual step worth changing in that description, so I will not invent one.\n\n${question}\n\n\`\`\`workflow-report\n${JSON.stringify(report, null, 2)}\n\`\`\``;
}

/** The person's own sentence that contains the match, quoted, so a claim is traceable to its source. */
function sentenceFor(text: string, re: RegExp, fallback: string): string {
  const sentence = affirmedText(text)
    .split("\n")
    .find((clause) => re.test(clause));
  if (!sentence) return fallback;
  const trimmed = sentence.replace(/\s+/g, " ").trim();
  return `“${trimmed.length > 160 ? `${trimmed.slice(0, 157)}…` : trimmed}”`;
}

function quote(text: string, re: RegExp, fallback: string): string {
  const match = text.match(re);
  if (!match) return fallback;
  const index = match.index ?? 0;
  const slice = text.slice(Math.max(0, index - 18), Math.min(text.length, index + 42)).replace(/\s+/g, " ").trim();
  return `“${slice}”`;
}

function decodeDataUrl(url: string): string {
  const match = url.match(/^data:([^;]+)(;base64)?,(.*)$/);
  if (!match) return "";
  try {
    if (match[2]) {
      if (typeof Buffer !== "undefined") return Buffer.from(match[3], "base64").toString("utf8");
      return decodeURIComponent(escape(atob(match[3])));
    }
    return decodeURIComponent(match[3]);
  } catch {
    return "";
  }
}

function lowerFirst(value: string): string {
  if (!value) return value;
  return value.charAt(0).toLowerCase() + value.slice(1);
}
