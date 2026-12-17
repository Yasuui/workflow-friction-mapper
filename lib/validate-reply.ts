import { splitAgentOutput, type WorkflowIntent } from "./agent-protocol.ts";

export function validReply(text: string, intent: WorkflowIntent, material: string, followUp = false) {
  // Narrow English regression checks, not a semantic guarantee.
  const manual = /\b(?:keep approval manual|(?:manual|human|manager) approval|manager approves)\b/i.test(material);
  if (manual && /\b(?:skip|bypass|remove|avoid|without|automate|auto-?approve)\w*\b[^.]{0,50}approv|auto-?approv/i.test(text)) return false;
  // An initial answer needs a plan or a clarification question.
  if (!text.includes("```")) return (followUp || text.trim().endsWith("?")) && !text.includes('"proposedSteps"');
  const { report } = splitAgentOutput(text, material);
  if (!report || report.intent !== intent || !report.proposedSteps.length || !report.firstMove) return false;
  const steps = report.proposedSteps.join(" ");
  if (/\b(?:flag|check for|identify) duplicates?\b/i.test(material) && !/duplicat/i.test(steps)) return false;
  if (manual && !/\b(?:manager|manual|human)\b[^.]{0,50}approv|approv[^.]{0,50}\b(?:manager|manual|human)\b/i.test(steps)) return false;
  return true;
}
