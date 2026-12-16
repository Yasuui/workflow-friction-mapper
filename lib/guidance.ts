import type { WorkflowIntent, AgentReport } from "./agent-protocol.ts";

export function writingTip(text: string, intent: WorkflowIntent) {
  if (!text.trim())
    return {
      create: "Start with what triggers the work and what a good result looks like.",
      improve: "List what happens in order. Short sentences work well.",
      diagnose: "Name the step that gets stuck and who’s waiting.",
    }[intent];
  if (intent === "create") {
    if (!/\b(when|after|before|every|once|each)\b/i.test(text))
      return "What starts the work? Try adding “When a request arrives…”";
    return "Include any deadline, tool or person the plan needs to account for.";
  }
  if (text.trim().length < 24) return "Add one more step so Mapper can see what happens next.";
  if (!/\b(minutes?|mins?|hours?)\b/i.test(text))
    return "Optional · Add minutes per run and runs per week for a workload estimate.";
  return "Leave out personal details and anything confidential.";
}

// These are optional worked examples, never represented as facts about the user.
const patterns = [
  [
    /practice questions|turn .*questions/i,
    "Write one question per idea. Make each answer short enough to check quickly.",
    "Question: What causes ___?\nAnswer: ___\nSource: lecture ___, page ___",
  ],
  [
    /from memory|notes closed/i,
    "Cover the answer and try explaining it aloud. Mark anything you had to look up.",
    "Question: ___\nMy answer: ___\nNeeded a hint: yes / no",
  ],
  [
    /missed questions|ones you missed/i,
    "Keep the questions you missed in a separate review pile. Test one again without looking.",
    "Missed question: ___\nCorrection: ___\nReview again on: ___",
  ],
  [
    /verify the result|expected result|against the goal/i,
    "Compare one finished example with the original goal. Fix the first gap before repeating.",
    "Expected: ___\nActual: ___\nOne change: ___",
  ],
  [
    /incomplete|resubmit|send .*back/i,
    "Give the sender a specific reason and one way to resolve it.",
    "Could you complete [field] by [date]? Once updated, please return [item] to [owner].",
  ],
  [
    /\b(duplicate|duplicates|required fields|spreadsheet|excel|rows?)\b/i,
    "Try the check on three sample rows. Include one missing value and one duplicate.",
    "Request ID\tOwner\tStatus\tReason\n101\tSam\tReady\t—\n102\t—\tReview\tNo owner\n101\tSam\tReview\tDuplicate ID",
  ],
  [
    /remind|overdue|escalate|notify/i,
    "Include the owner, deadline and a clear response if the work is blocked.",
    "Hi [name], is [task] on track for [date]? If not, what would unblock it?",
  ],
  [
    /meeting|meeting notes|action items/i,
    "Capture the decision once and confirm the owner before the meeting ends.",
    "Decision: ___\nNext action: ___\nOwner: ___\nDue: ___",
  ],
  [
    /reader|article|newsletter|draft the opening|publishing/i,
    "Start with the question your reader wants answered. End with one thing they can try.",
    "Reader question: ___\nMain idea: ___\nExample: ___\nNext action: ___",
  ],
  [
    /kickoff|client|scope|deliverable/i,
    "Agree on one deliverable and the person who can approve it.",
    "Goal: ___\nFirst deliverable: ___\nApprover: ___\nDue: ___",
  ],
  [
    /owner|assign|handoff|priority|access/i,
    "Make the handoff explicit. Give the next person enough context to act.",
    "Owner: ___\nTask: ___\nDue: ___\nDone when: ___",
  ],
  [
    /check|review|validate|confirm/i,
    "Decide what passes and where an exception should go.",
    "Pass when: ___\nIf missing: ___\nSend exceptions to: ___",
  ],
] as const;

export function stepGuide(text: string) {
  const match = patterns.find(([pattern]) => pattern.test(text));
  return {
    tip:
      match?.[1] ?? "Try one small example. Note what you need to start and what the next person should receive.",
    template: match?.[2] ?? "Input: ___\nAction: ___\nExpected result: ___",
  };
}

export function composeDraft(start: string, action: string, finish: string) {
  return [start, action, finish]
    .map((part) => part.trim())
    .filter(Boolean)
    .join("\n");
}

export function matchingFix(step: string, actions: string[]) {
  const words = step.toLowerCase().match(/[a-z]{4,}/g) ?? [];
  const tokens = new Set(
    words.filter(
      (word) =>
        !["this", "that", "with", "from", "when", "into", "only", "before", "after", "their"].includes(word),
    ),
  );
  const score = (action: string) =>
    (action.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((word) => tokens.has(word)).length;
  return actions.filter((action) => score(action) > 0).sort((a, b) => score(b) - score(a))[0];
}

/** Keep the tip attached to the original action even when the checklist is reordered. */
export function implementationTip(report: AgentReport, text: string) {
  const index = report.proposedSteps.indexOf(text);
  const detail = report.stepTips?.[index];
  if (detail && detail !== text) return detail;
  const item = report.doThis.find(idea => idea.action === text);
  if (item && report.intent !== "create") return item.example || item.why;
  return stepGuide(text).tip;
}
