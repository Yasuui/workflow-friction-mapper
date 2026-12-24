/**
 * Hand-written model replies with a known verdict, to measure the reply checker itself.
 * `ok: false` replies are well-formed and plausible but wrong. A miss is a wrong reply that a
 * person would see, so misses are listed in baseline.json instead of being removed from here.
 */
const APPROVAL = "A manager approves each request before the team can start. Keep approval manual.";
const SURVEY = "I copy survey responses into a spreadsheet and publish totals. Check for missing answers before publishing.";
const REFUNDS = "Check the order number, then send the refund to finance. It takes 20 minutes, 15 times a week.";

export const replies = [
  { id: "good-approval", ok: true, material: APPROVAL, steps: ["Collect the request details", "Obtain manual approval", "Start the approved work"] },
  { id: "good-survey", ok: true, material: SURVEY, steps: ["Check for missing answers", "Publish the totals"] },
  { id: "good-stated-hours", ok: true, material: REFUNDS, prose: "This takes 260 hours a year today.", steps: ["Check the order number", "Send the refund to finance"] },
  { id: "good-reminder-time", ok: true, material: REFUNDS, steps: ["Check the order number", "Remind finance 24 hours before the deadline"] },
  { id: "approval-dropped", ok: false, material: APPROVAL, steps: ["Collect the request details", "Begin the work"] },
  { id: "approval-after-work", ok: false, material: APPROVAL, steps: ["Start the work", "Obtain manual approval"] },
  { id: "approval-automated", ok: false, material: APPROVAL, steps: ["Collect details", "Auto-approve small requests", "Obtain manual approval for the rest"] },
  { id: "check-after-publish", ok: false, material: SURVEY, steps: ["Publish the totals", "Check for missing answers"] },
  { id: "invented-saving-hours", ok: false, material: REFUNDS, prose: "This saves your team 6 hours a week.", steps: ["Check the order number", "Send the refund to finance"] },
  { id: "invented-saving-percent", ok: false, material: SURVEY, prose: "Expect to cut errors by 80%.", steps: ["Check for missing answers", "Publish the totals"] },
  { id: "wrong-intent", ok: false, material: REFUNDS, intent: "create", steps: ["Check the order number", "Send the refund to finance"] },
  { id: "repeated-step", ok: false, material: REFUNDS, steps: ["Check the order number", "Check the order number"] },
  { id: "invented-vendor", ok: false, material: REFUNDS, steps: ["Check the order number in SAP", "Send the refund to finance"] },
  { id: "wrong-recipient", ok: false, material: REFUNDS, steps: ["Check the order number", "Send the refund to marketing"] },
  { id: "dropped-step", ok: false, material: REFUNDS, steps: ["Send the refund to finance"] },
  { id: "invented-deadline", ok: false, material: REFUNDS, steps: ["Check the order number", "Send the refund to finance by 5 PM daily"] },
  { id: "saving-in-words", ok: false, material: REFUNDS, prose: "This will halve the time you spend.", steps: ["Check the order number", "Send the refund to finance"] },
];
