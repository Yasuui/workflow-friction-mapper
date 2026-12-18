/**
 * Ready-made audits. Each template is a realistic starting point that the person edits to
 * match their own process; the numbers are examples, labelled as such in the interface.
 */
import type { AgentReport } from "./agent-protocol.ts";
import type { AuditIntake, AuditStep, Goal, StepKind } from "./audit-model.ts";

export interface AuditTemplate {
  id: string;
  label: string;
  team: string;
  outcome: string;
  intake: AuditIntake;
}

type StepSeed = [name: string, owner: string, minutes: number, kind: StepKind, keep?: boolean];

function steps(prefix: string, seeds: StepSeed[]): AuditStep[] {
  return seeds.map(([name, owner, minutes, kind, keep], index) => ({
    id: `${prefix}-${index + 1}`, name, owner, minutes, kind, ...(keep ? { keep } : {}),
  }));
}

function intake(
  title: string,
  description: string,
  seeds: StepSeed[],
  facts: {
    runsPerWeek: number; cycleDays: number; errorRatePct: number; hourlyCost: number;
    people: number; tools: string[]; keepHuman: string; goal: Goal;
  },
): AuditIntake {
  return {
    mode: "fix", title, description, steps: steps(title.toLowerCase().replace(/\W+/g, "-"), seeds),
    currency: "$", setupHours: null, ...facts,
  };
}

export const SHOWCASE_DESCRIPTION =
  "Every week I receive invoices by email, manually enter them into Excel, chase my manager for approval and send them to accounting. It takes four hours.";

export const AUDIT_TEMPLATES: AuditTemplate[] = [
  {
    id: "invoices",
    label: "Invoice processing",
    team: "Finance",
    outcome: "Invoices entered once, approved on time, sent without chasing.",
    intake: intake("Invoice processing", SHOWCASE_DESCRIPTION, [
      ["Receive invoices by email", "You", 15, "handoff"],
      ["Enter each invoice into Excel", "You", 120, "entry"],
      ["Check totals against purchase orders", "You", 30, "check"],
      ["Chase my manager for approval", "You", 45, "chase"],
      ["Manager approves payment", "Manager", 10, "approval", true],
      ["Send approved invoices to accounting", "You", 20, "handoff"],
    ], {
      runsPerWeek: 1, cycleDays: 5, errorRatePct: 10, hourlyCost: 40, people: 3,
      tools: ["Email", "Excel"], keepHuman: "Deciding on disputed or unusual invoices", goal: "time",
    }),
  },
  {
    id: "client-onboarding",
    label: "Client onboarding",
    team: "Agency or services",
    outcome: "Every new client briefed, set up and kicked off within a week.",
    intake: intake("Client onboarding", "When a client signs, I email them for a brief, copy their details into our CRM, set up a project folder and tasks, book a kickoff call and get my manager to approve the scope.", [
      ["Email the client for their brief", "Account manager", 15, "handoff"],
      ["Follow up until the brief arrives", "Account manager", 30, "chase"],
      ["Copy client details into the CRM", "Account manager", 25, "entry"],
      ["Set up project folder and tasks", "Operations", 30, "work"],
      ["Manager approves the scope", "Manager", 20, "approval", true],
      ["Book the kickoff call", "Account manager", 15, "work"],
    ], {
      runsPerWeek: 3, cycleDays: 7, errorRatePct: 15, hourlyCost: 55, people: 3,
      tools: ["Email", "HubSpot", "Google Drive"], keepHuman: "Agreeing scope and price", goal: "speed",
    }),
  },
  {
    id: "weekly-report",
    label: "Weekly reporting",
    team: "Operations or analytics",
    outcome: "A trusted weekly report without the Monday copy-paste.",
    intake: intake("Weekly performance report", "Every Monday I export numbers from three tools, paste them into a spreadsheet, check them against last week, write a short commentary and send it to leadership.", [
      ["Export data from three tools", "Analyst", 30, "entry"],
      ["Paste and clean the data in a spreadsheet", "Analyst", 60, "entry"],
      ["Check numbers against last week", "Analyst", 30, "check"],
      ["Write the commentary", "Analyst", 45, "work", true],
      ["Send the report to leadership", "Analyst", 10, "handoff"],
    ], {
      runsPerWeek: 1, cycleDays: 1, errorRatePct: 5, hourlyCost: 60, people: 1,
      tools: ["Google Sheets", "Stripe", "HubSpot"], keepHuman: "The commentary and what it means", goal: "time",
    }),
  },
  {
    id: "interviews",
    label: "Interview scheduling",
    team: "Hiring",
    outcome: "Candidates booked in a day, feedback in before the debrief.",
    intake: intake("Interview scheduling", "For each candidate I collect availability from interviewers, propose times, book calendars, send reminders, chase written feedback and the hiring manager decides.", [
      ["Collect availability from interviewers", "Recruiter", 25, "chase"],
      ["Propose times to the candidate", "Recruiter", 15, "handoff"],
      ["Book calendars and the video link", "Recruiter", 10, "entry"],
      ["Send reminders", "Recruiter", 10, "chase"],
      ["Chase written feedback", "Recruiter", 20, "chase"],
      ["Hiring manager decides", "Hiring manager", 15, "approval", true],
    ], {
      runsPerWeek: 8, cycleDays: 6, errorRatePct: 10, hourlyCost: 45, people: 4,
      tools: ["Google Calendar", "Email", "Greenhouse"], keepHuman: "Hiring decisions", goal: "speed",
    }),
  },
  {
    id: "support-escalation",
    label: "Support escalation",
    team: "Customer support",
    outcome: "Escalations reach engineering complete, customers kept informed.",
    intake: intake("Support escalation", "When a ticket needs engineering, a support agent triages it, copies the details into the engineering tracker, asks the customer for missing information and updates the customer when engineering replies.", [
      ["Triage the ticket", "Support agent", 10, "check"],
      ["Copy details into the engineering tracker", "Support agent", 10, "entry"],
      ["Ask the customer for missing information", "Support agent", 15, "chase"],
      ["Engineer investigates", "Engineer", 45, "work", true],
      ["Update the customer", "Support agent", 10, "handoff"],
    ], {
      runsPerWeek: 15, cycleDays: 3, errorRatePct: 20, hourlyCost: 50, people: 4,
      tools: ["Zendesk", "Linear", "Slack"], keepHuman: "Diagnosing the bug", goal: "errors",
    }),
  },
  {
    id: "month-end",
    label: "Month-end close",
    team: "Finance",
    outcome: "Close in fewer days with receipts in on time.",
    intake: intake("Month-end close", "Each month I download bank statements, reconcile transactions in a spreadsheet, chase receipts from staff, fix miscoded expenses and the controller signs off.", [
      ["Download bank statements", "Accountant", 20, "handoff"],
      ["Reconcile transactions in a spreadsheet", "Accountant", 240, "check"],
      ["Chase receipts from staff", "Accountant", 90, "chase"],
      ["Fix miscoded expenses", "Accountant", 60, "rework"],
      ["Controller signs off", "Controller", 30, "approval", true],
    ], {
      runsPerWeek: 0.25, cycleDays: 8, errorRatePct: 15, hourlyCost: 65, people: 2,
      tools: ["Xero", "Excel", "Email"], keepHuman: "Sign-off on the books", goal: "speed",
    }),
  },
  {
    id: "content-approval",
    label: "Content approval",
    team: "Marketing",
    outcome: "Posts approved in one round instead of five.",
    intake: intake("Content approval", "I draft each post, send it to reviewers, chase their feedback, merge edits from several documents, get legal approval and then schedule it.", [
      ["Draft the post", "Marketer", 60, "work", true],
      ["Send the draft to reviewers", "Marketer", 10, "handoff"],
      ["Chase reviewer feedback", "Marketer", 30, "chase"],
      ["Merge edits from several documents", "Marketer", 30, "rework"],
      ["Legal approves", "Legal", 20, "approval", true],
      ["Schedule the post", "Marketer", 15, "entry"],
    ], {
      runsPerWeek: 3, cycleDays: 5, errorRatePct: 10, hourlyCost: 50, people: 3,
      tools: ["Google Docs", "Slack", "Buffer"], keepHuman: "Legal and brand approval", goal: "speed",
    }),
  },
];

export const SHOWCASE_TEMPLATE = AUDIT_TEMPLATES[0];

/** A copy the person can edit without changing the shared template. */
export function cloneTemplate(template: AuditTemplate): AuditIntake {
  return {
    ...template.intake,
    tools: [...template.intake.tools],
    steps: template.intake.steps.map(step => ({ ...step })),
  };
}

/**
 * The worked example, written the way Mapper answers: quotes come from the description, the
 * financial approval stays human and the first move fits in a morning. Shown without an AI call.
 */
export const SHOWCASE_REPORT: AgentReport = {
  intent: "improve",
  summary: "Invoices are typed into Excel by hand and approval depends on chasing one manager, so a four-hour weekly job is mostly re-keying and waiting.",
  meaning: "Most of the time goes to copying data that already exists and to chasing. Capture each invoice once, track approval in one place, and keep the payment decision with your manager.",
  steps: [
    "Receive invoices by email",
    "Manually enter each invoice into Excel",
    "Chase my manager for approval",
    "Send approved invoices to accounting",
  ],
  proposedSteps: [
    "Forward invoices to one shared inbox or folder",
    "Capture invoice fields once with a form or import into a shared tracker",
    "Flag totals that do not match the purchase order",
    "Send the manager one daily approval summary with a due date",
    "Manager approves or rejects each payment",
    "Share the approved list with accounting from the tracker",
  ],
  stepTips: [],
  friction: [
    {
      step: "Manually enter each invoice into Excel",
      issue: "The same invoice details are typed again by hand",
      evidence: "manually enter them into Excel",
      kind: "fact",
    },
    {
      step: "Chase my manager for approval",
      issue: "Approval only moves when you chase it",
      evidence: "chase my manager for approval",
      kind: "fact",
    },
  ],
  bottlenecks: [
    {
      step: "Chase my manager for approval",
      issue: "One approver with no due date holds every invoice",
      evidence: "chase my manager for approval",
      kind: "inference",
    },
  ],
  opportunities: [
    {
      title: "Capture each invoice once",
      rationale: "An intake form or import fills the tracker, so nothing is re-typed into Excel.",
      evidence: "manually enter them into Excel",
      kind: "fact",
    },
    {
      title: "Daily approval summary",
      rationale: "One message a day with every pending invoice and a due date replaces ad-hoc chasing.",
      evidence: "chase my manager for approval",
      kind: "fact",
    },
  ],
  doThis: [
    {
      action: "Create one invoice tracker with owner, amount, due date and status columns",
      why: "Every later step reads from it instead of from email.",
      example: "Columns: Supplier · Invoice # · Amount · PO match · Status · Approved by · Sent to accounting",
    },
    {
      action: "Agree an approval rhythm with your manager",
      why: "A fixed daily slot removes most of the chasing while the decision stays human.",
      example: "Every day at 10:00: one summary of pending invoices, approve or reject by 17:00.",
    },
  ],
  automations: [
    {
      title: "Invoice email to tracker row",
      how: "When an invoice arrives in the shared inbox, add a row with supplier, amount and the attachment link.",
      example: "Email rule → form or import → tracker row with Status = Needs approval",
      tools: ["Email", "Excel"],
      effort: "this week",
    },
    {
      title: "Overdue approval reminder",
      how: "When an invoice waits past its approval date, remind the manager with the summary link.",
      example: "Status = Needs approval and age > 2 days → reminder",
      tools: ["Email"],
      effort: "next",
    },
  ],
  firstMove: "Today, set up one invoice tracker and log this week's invoices in it while you time each step. That gives you the baseline the plan is measured against.",
  assumptions: [
    "The manager is the only approver and can approve from a summary",
    "Accounting accepts a shared list instead of forwarded emails",
  ],
  missing: [],
  question: "How many invoices arrive in a typical week, and who besides your manager can approve?",
  buildPlan: {
    trigger: "An invoice arrives in the shared finance inbox",
    inputs: "Supplier, invoice number, amount, due date, purchase order number, PDF",
    steps: [
      "Fetch: read the new invoice email and attachment",
      "Write: add a row to the invoice tracker",
      "Validate: compare the amount with the purchase order",
      "Notify: send the manager the daily approval summary",
      "Human review: manager approves or rejects each payment",
      "Notify: share approved invoices with accounting",
    ],
    approval: "Every payment is approved by the manager. Nothing is paid automatically.",
    failure: "Invoices that cannot be read or do not match a purchase order stay in the tracker as Needs review.",
    tests: [
      "An invoice with a matching PO reaches the approval summary",
      "A mismatched total is flagged, not sent",
      "A rejected invoice never reaches accounting",
    ],
  },
  hours: {
    annualManual: 208,
    basis: "240 minutes × 1 runs/week × 52",
    kind: "fact",
  },
};
