/**
 * Friction audit: the structured context a person gives about one process, and the
 * deterministic impact model computed from it.
 *
 * Every number shown in the impact view comes from the person's own inputs. The only
 * assumptions are the planning ranges per kind of work (LEVERS), which are labelled as
 * ranges to test in a pilot, never as measured savings.
 */

import { markdownText } from "./markdown-text.ts";

export type AuditMode = "fix" | "build";
export type StepKind = "entry" | "chase" | "approval" | "handoff" | "check" | "rework" | "work";
export type Goal = "time" | "errors" | "speed" | "visibility";
export type Band = "low" | "medium" | "high";

export interface AuditStep {
  id: string;
  name: string;
  owner: string;
  /** Hands-on minutes for one run of this step. Null when the person did not say. */
  minutes: number | null;
  kind: StepKind;
  /** The person chose to leave this step as it is. */
  keep?: boolean;
}

export interface AuditIntake {
  mode: AuditMode;
  title: string;
  description: string;
  steps: AuditStep[];
  /** How many times the whole process runs per week, across everyone who does it. */
  runsPerWeek: number | null;
  /** Working days from trigger to done. */
  cycleDays: number | null;
  /** Share of runs that need fixing or redoing, 0–100. */
  errorRatePct: number | null;
  /** Loaded cost of one staff hour, in the person's currency. */
  hourlyCost: number | null;
  currency: string;
  people: number | null;
  tools: string[];
  keepHuman: string;
  goal: Goal;
  /** Optional one-off effort to set up the change, in hours. Enables payback. */
  setupHours: number | null;
}

export const WORK_WEEKS_PER_YEAR = 52;
export const WORKDAY_MINUTES = 8 * 60;
export const MAX_STEPS = 12;

export const STEP_KINDS: Record<StepKind, { label: string; short: string; hint: string }> = {
  entry: { label: "Data entry or copying", short: "Data entry", hint: "Typing, copying or re-keying information" },
  chase: { label: "Chasing or follow-ups", short: "Chasing", hint: "Reminding, nudging, asking for status" },
  approval: { label: "Decision or approval", short: "Approval", hint: "Someone has to sign off" },
  handoff: { label: "Passing it on", short: "Handoff", hint: "Sending, forwarding, receiving" },
  check: { label: "Checking or reviewing", short: "Checking", hint: "Verifying, reconciling, comparing" },
  rework: { label: "Fixing mistakes", short: "Rework", hint: "Correcting, redoing, resubmitting" },
  work: { label: "Skilled work", short: "Core work", hint: "The part that needs your expertise" },
};

export const KIND_ORDER: StepKind[] = ["entry", "chase", "handoff", "check", "rework", "approval", "work"];

/**
 * Planning ranges: the share of a step's hands-on time a typical change of this kind removes.
 * They are deliberately conservative and always shown as ranges to confirm in a pilot.
 */
export const LEVERS: Record<StepKind, { title: string; how: string; low: number; high: number; human: boolean }> = {
  entry: {
    title: "Capture data once",
    how: "Replace re-typing with one intake form or an import into a shared tracker, so each item is entered once at the source.",
    low: 0.5, high: 0.8, human: false,
  },
  chase: {
    title: "Automate reminders",
    how: "Send a reminder automatically when an item waits past its due date, instead of chasing from memory.",
    low: 0.5, high: 0.75, human: false,
  },
  handoff: {
    title: "One shared tracker",
    how: "Give every item one row with an owner and a status, so nobody forwards files to ask where things are.",
    low: 0.3, high: 0.5, human: false,
  },
  check: {
    title: "Check at the source",
    how: "Turn the checks into required fields, dropdowns or a short checklist where the information is first entered.",
    low: 0.2, high: 0.4, human: false,
  },
  rework: {
    title: "Prevent errors upfront",
    how: "List the two most common mistakes and block them at intake with required fields or validation.",
    low: 0.4, high: 0.7, human: false,
  },
  approval: {
    title: "Faster decisions, still human",
    how: "Keep the decision with a person. Send one pre-filled summary with a due date and batch approvals once a day.",
    low: 0.1, high: 0.3, human: true,
  },
  work: {
    title: "Template the repeatable parts",
    how: "Turn the repeated message, document or checklist into a template so the skilled work starts from a draft.",
    low: 0.1, high: 0.25, human: false,
  },
};

const KIND_RULES: Array<[StepKind, RegExp]> = [
  ["approval", /\b(approv\w*|sign[- ]?off|signs? off|authori[sz]\w*|decides?|decision)\b/i],
  ["chase", /\b(chas\w*|follow(?:s|ing)?[- ]?up|remind\w*|nudg\w*|ping\w*|wait(?:s|ing)? for (?:a )?(?:reply|response|answer))\b/i],
  ["rework", /\b(fix\w*|correct\w*|redo\w*|rework\w*|resubmit\w*|re-?do)\b/i],
  ["entry", /\b(enter\w*|typ(?:e|es|ing)|cop(?:y|ies|ying)|past(?:e|es|ing)|re-?key\w*|input\w*|transcrib\w*|log(?:s|ging)? (?:it|them|each|every)|fill(?:s|ing)? (?:in|out)|data entry|update(?:s)? the (?:sheet|spreadsheet|tracker))\b/i],
  ["check", /\b(check\w*|review\w*|verif\w*|validat\w*|reconcil\w*|compar\w*|match\w*|audit\w*|inspect\w*)\b/i],
  ["handoff", /\b(send\w*|sent|forward\w*|pass(?:es|ing)? (?:it|them)|hand(?:s|ing)? (?:it )?off|share\w* (?:it |them )?with|submit\w*|email\w* (?:it|them) to|receiv\w*|upload\w*|download\w*)\b/i],
];

export function guessKind(text: string): StepKind {
  // The leading verb says what the person does: "Chase my manager for approval" is chasing.
  const lead = text.trim().replace(/^(?:(?:i|we|then|and|manually|usually|also|have to|need to|must)\s+)+/i, "").split(/\s+/).slice(0, 2).join(" ");
  for (const [kind, pattern] of KIND_RULES) if (pattern.test(lead)) return kind;
  for (const [kind, pattern] of KIND_RULES) if (pattern.test(text)) return kind;
  return "work";
}

const OWNER_HINTS: Array<[RegExp, string]> = [
  [/\b(my |the |our )?manager\b/i, "Manager"],
  [/\b(?:accounting|finance)\b/i, "Finance"],
  [/\b(?:client|customer)s?\b/i, "Client"],
  [/\b(legal)\b/i, "Legal"],
  [/\b(hr|people team)\b/i, "HR"],
  [/\bIT\b|\b(?:helpdesk|service desk)\b/, "IT"],
];

function guessOwner(text: string): string {
  // A step done *to* someone (chase my manager) is still done by the person describing it.
  if (/\b(chase|remind|ask|email|send|forward|follow up with)\b/i.test(text)) return "";
  for (const [pattern, owner] of OWNER_HINTS) if (pattern.test(text)) return owner;
  return "";
}

/** "about 20 minutes", "(15 min)", "2 hours", "half an hour" inside one step. */
export function minutesIn(text: string): number | null {
  const lower = digitize(text);
  const hours = lower.match(/(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/);
  if (hours) return clamp(Math.round(Number(hours[1]) * 60), 1, 2400);
  if (/\bhalf (?:an )?hour\b/.test(lower)) return 30;
  const minutes = lower.match(/(\d+(?:\.\d+)?)\s*(?:minutes?|mins?|m)\b/);
  if (minutes) return clamp(Math.round(Number(minutes[1])), 1, 2400);
  return null;
}

let counter = 0;
export function stepId(): string {
  counter += 1;
  return `s${Date.now().toString(36)}${counter}`;
}

function tidyStep(raw: string): string {
  let text = raw
    .replace(/^\s*(?:[-*•]|\d+[.)]|step\s*\d+[:.)]?)\s*/i, "")
    .replace(/\((?:about |around |~)?\d+(?:\.\d+)?\s*(?:minutes?|mins?|m|hours?|hrs?|h)\)/gi, "")
    .replace(/\b(?:it )?takes? (?:me |us )?(?:about |around |roughly )?\d+(?:\.\d+)?\s*(?:minutes?|mins?|hours?|hrs?)\b/gi, "")
    .replace(/^(?:and |then |after that,? |next,? |finally,? |first,? )+/i, "")
    .replace(/^(?:every (?:week|day|month),? )/i, "")
    .replace(/^(?:i|we)\s+(?:have to |need to |must |usually |then |also )*/i, "")
    .replace(/\s+/g, " ")
    .replace(/[\s,;:.]+$/, "")
    .trim();
  if (!text) return "";
  text = text.charAt(0).toUpperCase() + text.slice(1);
  return text.length > 120 ? `${text.slice(0, 117).trimEnd()}…` : text;
}

/** Statements about volume or duration of the whole process, not steps. */
const META = /^(?:it|this|the (?:whole )?(?:thing|process))\s+(?:takes|costs|happens|runs)\b|^(?:about |around )?\d+\s*(?:times|x)\b|^(?:it )?takes (?:me |us )?(?:about |around )?\d/i;

/** Split a free-text description into ordered, editable steps. */
export function splitIntoSteps(text: string): AuditStep[] {
  const lines = text.replace(/\r\n/g, "\n").split(/\n+/).map(line => line.trim()).filter(Boolean);
  const listy = lines.length >= 2 && lines.filter(line => /^(?:[-*•]|\d+[.)])\s/.test(line)).length >= 2;
  const chunks = listy
    ? lines.filter(line => /^(?:[-*•]|\d+[.)])\s/.test(line))
    : lines
        .join(" ")
        .split(/(?<=[.!?;])\s+|,\s*(?:and\s+)?then\s+|\s+and then\s+|,\s+(?=(?:chase|send|enter|check|review|wait|forward|email|update|approve|ask|remind|copy|file|upload|follow)\b)|\s+(?:->|→)\s+/i);
  const steps: AuditStep[] = [];
  for (const chunk of chunks) {
    if (!chunk.trim() || META.test(chunk.trim())) continue;
    // "manually enter them into Excel, chase my manager and send them to accounting"
    const parts = chunk.split(/,\s*(?:and\s+)?|\s+and\s+(?=(?:chase|send|enter|check|review|forward|email|update|approve|ask|remind|copy|file|upload|follow)\b)/i);
    for (const part of parts) {
      // "When a client signs" is the trigger, not a step.
      if (isTrigger(part)) continue;
      const name = tidyStep(part);
      if (name.length < 4 || META.test(name)) continue;
      steps.push({ id: stepId(), name, owner: guessOwner(part), minutes: minutesIn(part), kind: guessKind(part) });
      if (steps.length >= MAX_STEPS) return steps;
    }
  }
  return steps;
}

/** "When a client signs", "Every week a new invoice arrives": what starts the process, not a step in it. */
export function isTrigger(part: string): boolean {
  const text = part.trim();
  if (/^(?:when|whenever|once|as soon as|if|every time)\b/i.test(text)) return true;
  const rest = text.replace(/^(?:every|each)\s+(?:day|week|month|morning|monday|friday|quarter)\b,?\s*/i, "");
  return /^(?:a|an|the)\s+(?:new\s+)?[\w-]+\s+(?:signs|arrives|comes in|lands|joins|starts|submits|requests|books|raises|opens|is (?:created|submitted|opened|raised|received|signed))\b/i.test(rest);
}

const WORD_NUMBERS: Record<string, string> = {
  one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10",
  eleven: "11", twelve: "12", fifteen: "15", twenty: "20", thirty: "30", forty: "40", "forty-five": "45", sixty: "60", a: "1", an: "1",
};

function digitize(text: string): string {
  return text
    .toLowerCase()
    .replace(/\bhalf an? hour\b/g, "30 minutes")
    .replace(/\b(forty-five|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|sixty|an?)\s+(?=(?:hours?|hrs?|minutes?|mins?|times?|days?|working days?|business days?)\b)/g, (_, word: string) => `${WORD_NUMBERS[word]} `)
    .replace(/\btwice\s+(?=(?:a|per|each)\s)/g, "2 times ")
    .replace(/\bonce\s+(?=(?:a|per|each)\s)/g, "1 times ");
}

/** Whole-process facts stated in prose: "4 hours", "every week", "3 days". */
export function processFacts(text: string): { totalMinutes: number | null; runsPerWeek: number | null; cycleDays: number | null } {
  const lower = digitize(text);
  const total = lower.match(/(?:takes?|spend|costs?)\s+(?:me |us )?(?:about |around |roughly |nearly |over )?(\d+(?:\.\d+)?)\s*(hours?|hrs?|minutes?|mins?)/);
  const totalMinutes = total ? Math.round(Number(total[1]) * (/^h/.test(total[2]) ? 60 : 1)) : null;
  let runsPerWeek: number | null = null;
  const perWeek = lower.match(/(\d+(?:\.\d+)?)\s*(?:times?|x|runs?)\s*(?:a|per|each)\s*week/);
  const perDay = lower.match(/(\d+(?:\.\d+)?)\s*(?:times?|x|runs?)\s*(?:a|per|each)\s*day/);
  const perMonth = lower.match(/(\d+(?:\.\d+)?)\s*(?:times?|x|runs?)\s*(?:a|per|each)\s*month/);
  if (perDay) runsPerWeek = Number(perDay[1]) * 5;
  else if (perWeek) runsPerWeek = Number(perWeek[1]);
  else if (perMonth) runsPerWeek = round1(Number(perMonth[1]) / 4.33);
  else if (/\b(every|each) (?:work)?day\b|\bdaily\b/.test(lower)) runsPerWeek = 5;
  else if (/\b(every|each|once a|per) week\b|\bweekly\b/.test(lower)) runsPerWeek = 1;
  else if (/\b(every|each|once a|per) month\b|\bmonthly\b/.test(lower)) runsPerWeek = 0.25;
  const cycle = lower.match(/(\d+(?:\.\d+)?)\s*(?:working |business )?days?\b/);
  return { totalMinutes, runsPerWeek, cycleDays: cycle ? Number(cycle[1]) : null };
}

/**
 * When the person gave a total time but not per-step minutes, spread the unassigned
 * total across the steps by a simple weight, so the picture is complete. These minutes
 * are marked as estimates in the editor and the person can overwrite them.
 */
const SPREAD_WEIGHT: Record<StepKind, number> = { entry: 4, chase: 2.5, check: 2, rework: 2, work: 2, handoff: 1, approval: 1 };

export function spreadMinutes(steps: AuditStep[], totalMinutes: number): AuditStep[] {
  const known = steps.reduce((sum, step) => sum + (step.minutes ?? 0), 0);
  const open = steps.filter(step => step.minutes == null);
  const left = totalMinutes - known;
  if (!open.length || left <= 0) return steps;
  const weight = open.reduce((sum, step) => sum + SPREAD_WEIGHT[step.kind], 0);
  const spread = steps.map(step => step.minutes != null ? step : {
    ...step, minutes: Math.max(1, Math.round((left * SPREAD_WEIGHT[step.kind]) / weight / 5) * 5),
  });
  // Rounding to fives drifts; settle the difference on the heaviest estimated step so the
  // steps add up to the total the person stated.
  const drift = totalMinutes - spread.reduce((sum, step) => sum + (step.minutes ?? 0), 0);
  const heaviest = open.reduce((best, step) => (SPREAD_WEIGHT[step.kind] > SPREAD_WEIGHT[best.kind] ? step : best), open[0]);
  return spread.map(step => (step.id === heaviest.id && drift ? { ...step, minutes: Math.max(1, (step.minutes ?? 0) + drift) } : step));
}

export function emptyIntake(mode: AuditMode): AuditIntake {
  return {
    mode, title: "", description: "", steps: [], runsPerWeek: null, cycleDays: null, errorRatePct: null,
    hourlyCost: null, currency: "$", people: null, tools: [], keepHuman: "", goal: "time", setupHours: null,
  };
}

/* ---------------------------------------------------------------- context score */

export interface ContextScore {
  score: number;
  band: Band;
  label: string;
  next: string[];
}

export function contextScore(intake: AuditIntake): ContextScore {
  const steps = intake.steps.filter(step => step.name.trim());
  const timed = steps.filter(step => (step.minutes ?? 0) > 0);
  const owned = steps.filter(step => step.owner.trim());
  const typed = steps.some(step => step.kind !== "work");
  const checks: Array<[boolean, number, string]> = [
    [intake.description.trim().length >= 60, 10, "Describe the process in a sentence or two"],
    [steps.length >= 3, 15, "List at least three steps"],
    [steps.length > 0 && timed.length === steps.length, 20, steps.length ? `Add minutes to ${steps.length - timed.length || "each"} step${steps.length - timed.length === 1 ? "" : "s"} to unlock time estimates` : "Add minutes per step"],
    [intake.runsPerWeek != null && intake.runsPerWeek > 0, 15, "Say how often it happens"],
    [typed, 5, "Mark what kind of work each step is"],
    [steps.length > 0 && owned.length >= Math.ceil(steps.length / 2), 10, "Name who does each step to find handoffs"],
    [intake.cycleDays != null && intake.cycleDays > 0, 10, "Add how many days it takes from start to done"],
    [intake.hourlyCost != null && intake.hourlyCost > 0, 5, "Add an hourly cost to see the money involved"],
    [intake.errorRatePct != null, 5, "Estimate how often something has to be fixed"],
    [intake.keepHuman.trim().length > 0 || steps.some(step => step.kind === "approval"), 5, "Say what must stay with a person"],
  ];
  let score = 0;
  const next: string[] = [];
  for (const [done, points, tip] of checks) {
    if (done) score += points;
    else next.push(tip);
  }
  const band: Band = score >= 75 ? "high" : score >= 45 ? "medium" : "low";
  const label = band === "high" ? "Strong context" : band === "medium" ? "Good start" : "Needs more detail";
  return { score, band, label, next: next.slice(0, 3) };
}

/* ---------------------------------------------------------------- impact model */

export interface StepImpact {
  id: string;
  name: string;
  owner: string;
  kind: StepKind;
  minutes: number;
  share: number;
  savedLow: number;
  savedHigh: number;
  human: boolean;
  kept: boolean;
}

export interface Lever {
  kind: StepKind;
  title: string;
  how: string;
  steps: string[];
  /** Hands-on minutes per run this lever could remove. */
  minutesLow: number;
  minutesHigh: number;
  hoursLow: number;
  hoursHigh: number;
}

export interface SuccessMetric {
  name: string;
  baseline: string;
  target: string;
  how: string;
}

export interface PlanItem {
  when: string;
  title: string;
  detail: string;
}

export interface Range { low: number; high: number }

export interface Impact {
  ready: boolean;
  minutesPerRun: number;
  runsPerWeek: number | null;
  hoursPerWeek: number | null;
  hoursPerYear: number | null;
  costPerYear: number | null;
  savedMinutesPerRun: Range;
  savedHoursPerYear: Range | null;
  savedCostPerYear: Range | null;
  afterMinutesPerRun: Range;
  reduction: Range;
  handoffs: number;
  owners: string[];
  flowEfficiency: number | null;
  paybackWeeks: Range | null;
  steps: StepImpact[];
  byKind: Array<{ kind: StepKind; minutes: number; share: number }>;
  levers: Lever[];
  keepHuman: string[];
  metrics: SuccessMetric[];
  plan: PlanItem[];
  context: ContextScore;
}

export function computeImpact(intake: AuditIntake, firstMove?: string): Impact {
  const named = intake.steps.filter(step => step.name.trim());
  const minutesPerRun = named.reduce((sum, step) => sum + Math.max(0, step.minutes ?? 0), 0);
  const runs = intake.runsPerWeek != null && intake.runsPerWeek > 0 ? intake.runsPerWeek : null;

  const steps: StepImpact[] = named.map(step => {
    const minutes = Math.max(0, step.minutes ?? 0);
    const lever = LEVERS[step.kind];
    const kept = Boolean(step.keep);
    return {
      id: step.id, name: step.name.trim(), owner: step.owner.trim(), kind: step.kind, minutes,
      share: minutesPerRun ? minutes / minutesPerRun : 0,
      savedLow: kept ? 0 : minutes * lever.low,
      savedHigh: kept ? 0 : minutes * lever.high,
      human: lever.human, kept,
    };
  });

  const savedMinutesPerRun = {
    low: round1(steps.reduce((sum, step) => sum + step.savedLow, 0)),
    high: round1(steps.reduce((sum, step) => sum + step.savedHigh, 0)),
  };
  const yearly = (minutes: number) => runs == null ? null : round1((minutes * runs * WORK_WEEKS_PER_YEAR) / 60);
  const hoursPerYear = yearly(minutesPerRun);
  const savedHoursPerYear = runs == null ? null : { low: yearly(savedMinutesPerRun.low) ?? 0, high: yearly(savedMinutesPerRun.high) ?? 0 };
  const cost = intake.hourlyCost != null && intake.hourlyCost > 0 ? intake.hourlyCost : null;
  const costPerYear = cost != null && hoursPerYear != null ? Math.round(hoursPerYear * cost) : null;
  const savedCostPerYear = cost != null && savedHoursPerYear
    ? { low: Math.round(savedHoursPerYear.low * cost), high: Math.round(savedHoursPerYear.high * cost) } : null;

  const byKindMap = new Map<StepKind, number>();
  for (const step of steps) byKindMap.set(step.kind, (byKindMap.get(step.kind) ?? 0) + step.minutes);
  const byKind = KIND_ORDER
    .filter(kind => (byKindMap.get(kind) ?? 0) > 0)
    .map(kind => ({ kind, minutes: byKindMap.get(kind) ?? 0, share: minutesPerRun ? (byKindMap.get(kind) ?? 0) / minutesPerRun : 0 }))
    .sort((a, b) => b.minutes - a.minutes);

  const leverMap = new Map<StepKind, Lever>();
  for (const step of steps) {
    if (step.kept || step.savedHigh <= 0) continue;
    const base = LEVERS[step.kind];
    const lever = leverMap.get(step.kind) ?? {
      kind: step.kind, title: base.title, how: base.how, steps: [], minutesLow: 0, minutesHigh: 0, hoursLow: 0, hoursHigh: 0,
    };
    lever.steps.push(step.name);
    lever.minutesLow += step.savedLow;
    lever.minutesHigh += step.savedHigh;
    leverMap.set(step.kind, lever);
  }
  const levers = [...leverMap.values()]
    .map(lever => ({
      ...lever,
      minutesLow: round1(lever.minutesLow), minutesHigh: round1(lever.minutesHigh),
      hoursLow: yearly(lever.minutesLow) ?? 0, hoursHigh: yearly(lever.minutesHigh) ?? 0,
    }))
    .sort((a, b) => b.minutesHigh - a.minutesHigh);

  // A handoff is a change of owner between consecutive steps.
  let handoffs = 0;
  let previous = "";
  const owners: string[] = [];
  for (const step of steps) {
    const owner = step.owner.toLowerCase();
    if (owner && !owners.some(item => item.toLowerCase() === owner)) owners.push(step.owner);
    if (owner && previous && owner !== previous) handoffs += 1;
    if (owner) previous = owner;
  }

  const flowEfficiency = intake.cycleDays != null && intake.cycleDays > 0 && minutesPerRun > 0
    ? Math.min(1, minutesPerRun / (intake.cycleDays * WORKDAY_MINUTES)) : null;

  const weeklySaved = runs == null ? null : { low: (savedMinutesPerRun.low * runs) / 60, high: (savedMinutesPerRun.high * runs) / 60 };
  const paybackWeeks = intake.setupHours != null && intake.setupHours > 0 && weeklySaved && weeklySaved.high > 0
    ? { low: round1(intake.setupHours / weeklySaved.high), high: weeklySaved.low > 0 ? round1(intake.setupHours / weeklySaved.low) : Infinity }
    : null;

  const keepHuman = [
    ...steps.filter(step => step.kind === "approval" || step.kept).map(step => step.name),
    ...intake.keepHuman.split(/\n|;/).map(line => line.trim()).filter(Boolean),
  ].filter((item, index, all) => all.findIndex(other => other.toLowerCase() === item.toLowerCase()) === index).slice(0, 6);

  const afterMinutesPerRun = {
    low: Math.max(0, round1(minutesPerRun - savedMinutesPerRun.high)),
    high: Math.max(0, round1(minutesPerRun - savedMinutesPerRun.low)),
  };
  const reduction = minutesPerRun
    ? { low: savedMinutesPerRun.low / minutesPerRun, high: savedMinutesPerRun.high / minutesPerRun }
    : { low: 0, high: 0 };

  const context = contextScore(intake);
  const impact: Impact = {
    ready: steps.length > 0 && minutesPerRun > 0,
    minutesPerRun, runsPerWeek: runs,
    hoursPerWeek: runs == null ? null : round1((minutesPerRun * runs) / 60),
    hoursPerYear, costPerYear, savedMinutesPerRun, savedHoursPerYear, savedCostPerYear,
    afterMinutesPerRun, reduction, handoffs, owners, flowEfficiency, paybackWeeks,
    steps, byKind, levers, keepHuman, metrics: [], plan: [], context,
  };
  impact.metrics = successMetrics(intake, impact);
  impact.plan = thirtyDayPlan(intake, impact, firstMove);
  return impact;
}

function successMetrics(intake: AuditIntake, impact: Impact): SuccessMetric[] {
  const metrics: SuccessMetric[] = [];
  if (impact.minutesPerRun > 0) {
    metrics.push({
      name: "Hands-on time per run",
      baseline: formatMinutes(impact.minutesPerRun),
      target: `${formatMinutes(impact.afterMinutesPerRun.high)} or less`,
      how: "Time the next five runs before the change and five after. Compare the averages.",
    });
  }
  if (intake.cycleDays != null && intake.cycleDays > 0) {
    metrics.push({
      name: "Start-to-done turnaround",
      baseline: `${formatNumber(intake.cycleDays)} working day${intake.cycleDays === 1 ? "" : "s"}`,
      target: `${formatNumber(Math.max(0.5, round1(intake.cycleDays * 0.6)))} days or less`,
      how: "Note the start and finish date of each item in the tracker.",
    });
  } else {
    metrics.push({
      name: "Start-to-done turnaround",
      baseline: "Not measured yet",
      target: "Set after one week of tracking",
      how: "Note the start and finish date of each item for one week.",
    });
  }
  if (intake.errorRatePct != null) {
    metrics.push({
      name: "Items needing a fix",
      baseline: `${formatNumber(intake.errorRatePct)}%`,
      target: `${formatNumber(round1(intake.errorRatePct / 2))}% or less`,
      how: "Count items sent back or corrected, divided by all items.",
    });
  }
  if (impact.steps.some(step => step.kind === "chase")) {
    metrics.push({
      name: "Manual follow-ups",
      baseline: "Count them this week",
      target: "Zero chased from memory",
      how: "Tally each reminder you send by hand. Automated reminders do not count.",
    });
  }
  metrics.push({
    name: "Adoption",
    baseline: "0%",
    target: "9 in 10 items by week 4",
    how: "Share of items that go through the new step instead of the old route.",
  });
  return metrics.slice(0, 5);
}

function thirtyDayPlan(intake: AuditIntake, impact: Impact, firstMove?: string): PlanItem[] {
  const [first, second] = impact.levers;
  const today = firstMove?.trim() || (first
    ? `Pick one ${STEP_KINDS[first.kind].short.toLowerCase()} step (${first.steps[0]}) and write down exactly what is typed, sent or checked.`
    : "Time the next run of this process and write down each step as it happens.");
  // "You" is the reader; the people to confirm the map with are everyone else.
  const others = impact.owners.filter(owner => !/^(?:you|me|i|myself)$/i.test(owner.trim()));
  const plan: PlanItem[] = [
    { when: "Today", title: "First move", detail: today },
    {
      when: "Week 1",
      title: "Measure the baseline",
      detail: `Time the next runs and share this map with ${others.length ? others.slice(0, 3).join(", ") : "the people involved"} to confirm the steps.`,
    },
  ];
  if (first) plan.push({ when: "Week 2", title: first.title, detail: `${first.how} Start with: ${first.steps.slice(0, 2).join("; ")}.` });
  if (second) plan.push({ when: "Week 3", title: second.title, detail: `${second.how} Applies to: ${second.steps.slice(0, 2).join("; ")}.` });
  else if (impact.keepHuman.length) plan.push({ when: "Week 3", title: "Protect the human decisions", detail: `Agree a response time for ${impact.keepHuman[0].toLowerCase()} and give the decision-maker everything in one message.` });
  plan.push({
    when: "Week 4",
    title: "Compare and decide",
    detail: "Compare the new numbers with the baseline. Keep what moved the numbers, adjust what didn't, and roll back anything that lost or misrouted work.",
  });
  void intake;
  return plan;
}

/* ---------------------------------------------------------------- prompt + export */

/**
 * Compose the structured context as one chat message. Durations are written in minutes so
 * the server's volume parser reads the per-run total first.
 */
export function intakeToPrompt(intake: AuditIntake): string {
  const impact = computeImpact(intake);
  const lines: string[] = [];
  const steps = impact.steps;
  if (intake.mode === "build") {
    lines.push(`I want to set up a new workflow: ${intake.title.trim() || "untitled"}.`);
  } else {
    lines.push(`I want to fix this process: ${intake.title.trim() || "untitled"}.`);
  }
  if (impact.minutesPerRun > 0) {
    const parts = [`Each run takes about ${impact.minutesPerRun} minutes of hands-on time`];
    if (impact.runsPerWeek != null) parts.push(`${formatNumber(impact.runsPerWeek)} time${impact.runsPerWeek === 1 ? "" : "s"} a week`);
    if (impact.handoffs > 0) parts.push(`with ${impact.handoffs} handoffs`);
    lines.push(`${parts.join(", ")}.`);
  } else if (impact.runsPerWeek != null) {
    lines.push(`It happens ${formatNumber(impact.runsPerWeek)} times a week.`);
  }
  // Cap the free text so the grounding below always survives the length limit.
  if (intake.description.trim()) lines.push(`In my words: ${intake.description.trim().slice(0, 1200)}`);
  if (steps.length) {
    lines.push(intake.mode === "build" ? "What happens today, if anything:" : "Current steps:");
    steps.forEach((step, index) => {
      const bits = [STEP_KINDS[step.kind].short];
      if (step.owner) bits.push(`done by ${step.owner}`);
      if (step.minutes) bits.push(`${step.minutes} min`);
      if (step.kept) bits.push("keep as is");
      lines.push(`${index + 1}. ${step.name} (${bits.join(", ")})`);
    });
  }
  const context: string[] = [];
  if (intake.cycleDays) context.push(`From start to done takes ${formatNumber(intake.cycleDays)} working days.`);
  if (intake.errorRatePct != null) context.push(`About ${formatNumber(intake.errorRatePct)}% of items need fixing.`);
  if (intake.people) context.push(`${intake.people} people are involved.`);
  if (intake.tools.length) context.push(`Tools we use: ${intake.tools.join(", ")}.`);
  if (intake.keepHuman.trim()) context.push(`Must stay with a person: ${intake.keepHuman.trim()}.`);
  context.push(`My main goal: ${GOALS[intake.goal].prompt}.`);
  lines.push(context.join(" "));
  lines.push(...groundingLines(impact));
  lines.push("Show where time is lost, what to change, what to keep human, what to do today and how to measure success.");
  return lines.join("\n").slice(0, 3900);
}

/**
 * The page already shows the person a costed estimate from these inputs. Telling the model the
 * same ranking keeps its first move and bottleneck on the step the numbers point at, so the
 * written plan and the charts agree. Yearly figures use "h" so the server's per-run parser,
 * which reads the first "N hours", still finds the per-run time.
 */
function groundingLines(impact: Impact): string[] {
  const levers = impact.levers.filter(lever => lever.steps.length).slice(0, 3);
  if (!levers.length) return [];
  const lines = ["My estimate so far, biggest change first:"];
  levers.forEach((lever, index) => {
    const yearly = impact.runsPerWeek != null && lever.hoursHigh > 0 ? `, about ${formatRange({ low: lever.hoursLow, high: lever.hoursHigh })} h a year` : "";
    lines.push(`${index + 1}. ${lever.title} for ${lever.steps.slice(0, 2).join(" and ")}${yearly}`);
  });
  lines.push(`Keep my step names and order. Make the bottleneck and firstMove about "${levers[0].steps[0]}" unless my words show a bigger problem, and say why if so.`);
  return lines;
}

/** One line for the transcript: what was audited, without repeating the whole intake. */
export function auditSummary(intake: AuditIntake): string {
  const impact = computeImpact(intake);
  const bits = [`${impact.steps.length} step${impact.steps.length === 1 ? "" : "s"}`];
  if (impact.minutesPerRun) bits.push(`${formatMinutes(impact.minutesPerRun)} a run`);
  if (impact.runsPerWeek != null) bits.push(`${formatNumber(impact.runsPerWeek)}× a week`);
  return bits.join(" · ");
}

export const GOALS: Record<Goal, { label: string; prompt: string }> = {
  time: { label: "Save time", prompt: "spend less hands-on time" },
  errors: { label: "Fewer mistakes", prompt: "fewer errors and less rework" },
  speed: { label: "Faster turnaround", prompt: "finish each item sooner" },
  visibility: { label: "Know where things are", prompt: "always know the status and owner" },
};

export function impactToMarkdown(intake: AuditIntake, impact: Impact, headline: string, firstMove?: string): string {
  const out: string[] = [];
  const money = (value: number) => formatMoney(value, intake.currency);
  out.push(`# ${markdownText(headline)}`, "");
  out.push(`_Friction report from Workflow Friction Mapper. Figures come from the inputs below; savings are planning ranges to confirm in a pilot._`, "");
  out.push("## At a glance", "");
  out.push(`- Hands-on time per run: ${formatMinutes(impact.minutesPerRun)}`);
  if (impact.runsPerWeek != null) out.push(`- Runs per week: ${formatNumber(impact.runsPerWeek)}`);
  if (impact.hoursPerYear != null) out.push(`- Time per year: ${formatNumber(impact.hoursPerYear)} hours${impact.costPerYear != null ? ` (${money(impact.costPerYear)})` : ""}`);
  if (impact.savedHoursPerYear) out.push(`- Could reclaim: ${formatRange(impact.savedHoursPerYear)} hours/year${impact.savedCostPerYear ? ` (${money(impact.savedCostPerYear.low)}–${money(impact.savedCostPerYear.high)})` : ""}`);
  if (impact.flowEfficiency != null) out.push(`- Flow efficiency: ${Math.round(impact.flowEfficiency * 100)}% of the turnaround is hands-on work`);
  out.push(`- Handoffs between people: ${impact.handoffs}`, "");
  out.push("## Where time goes", "", "| Step | Kind | Owner | Minutes | Share |", "| --- | --- | --- | ---: | ---: |");
  for (const step of impact.steps) {
    out.push(`| ${cell(step.name)} | ${STEP_KINDS[step.kind].short} | ${cell(step.owner || "—")} | ${step.minutes} | ${Math.round(step.share * 100)}% |`);
  }
  out.push("", "## What to change", "");
  impact.levers.forEach((lever, index) => {
    out.push(`${index + 1}. **${lever.title}** — ${lever.how} Steps: ${markdownText(lever.steps.join("; "))}. Saves ${formatRange({ low: lever.minutesLow, high: lever.minutesHigh })} min per run.`);
  });
  if (impact.keepHuman.length) {
    out.push("", "## Keep human", "", ...impact.keepHuman.map(item => `- ${markdownText(item)}`));
  }
  out.push("", "## Do today", "", markdownText(firstMove?.trim() || impact.plan[0]?.detail || ""));
  out.push("", "## 30-day plan", "", ...impact.plan.map(item => `- **${item.when} — ${item.title}:** ${markdownText(item.detail)}`));
  out.push("", "## How to measure success", "", "| Metric | Baseline | Target | How |", "| --- | --- | --- | --- |");
  for (const metric of impact.metrics) out.push(`| ${metric.name} | ${metric.baseline} | ${metric.target} | ${metric.how} |`);
  out.push("", `_Assumptions: ${WORK_WEEKS_PER_YEAR} working weeks a year, ${WORKDAY_MINUTES / 60}-hour workdays. Savings ranges are typical for each kind of change, not measurements._`);
  return out.join("\n");
}

export function impactSummary(intake: AuditIntake, impact: Impact, headline: string, firstMove?: string): string {
  const parts = [`${headline}: ${formatMinutes(impact.minutesPerRun)} of hands-on work per run`];
  if (impact.hoursPerYear != null) parts[0] += `, about ${formatNumber(impact.hoursPerYear)} hours a year`;
  const lines = [`${parts[0]}.`];
  if (impact.levers[0]) lines.push(`Biggest lever: ${impact.levers[0].title.toLowerCase()} (${impact.levers[0].steps[0]}).`);
  if (impact.savedHoursPerYear) lines.push(`Planning range: ${formatRange(impact.savedHoursPerYear)} hours/year back, to confirm in a 4-week pilot.`);
  if (impact.keepHuman[0]) lines.push(`Stays human: ${impact.keepHuman.slice(0, 2).join(", ")}.`);
  const today = firstMove?.trim() || impact.plan[0]?.detail;
  if (today) lines.push(`Today: ${today}`);
  void intake;
  return lines.join("\n");
}

/* ---------------------------------------------------------------- formatting */

export function formatMinutes(minutes: number): string {
  const value = Math.round(minutes);
  if (value < 60) return `${value} min`;
  const hours = Math.floor(value / 60);
  const rest = value % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "—";
  // Estimates above ten read as whole numbers; a decimal would claim precision they do not have.
  if (Math.abs(value) >= 10) return Math.round(value).toLocaleString("en-US");
  return String(round1(value));
}

export function formatRange(range: Range): string {
  const low = formatNumber(range.low);
  const high = Number.isFinite(range.high) ? formatNumber(range.high) : "∞";
  return low === high ? low : `${low}–${high}`;
}

export function formatMoney(value: number, currency = "$"): string {
  const symbol = currency.trim().slice(0, 4) || "$";
  const amount = Math.round(value);
  const short = amount >= 10_000 ? `${round1(amount / 1000)}k` : amount.toLocaleString("en-US");
  return /^[A-Z]{3}$/.test(symbol) ? `${short} ${symbol}` : `${symbol}${short}`;
}

export function band(value: number, [medium, high]: [number, number]): Band {
  return value >= high ? "high" : value >= medium ? "medium" : "low";
}

function cell(text: string): string {
  return markdownText(text).replace(/\|/g, "/");
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
