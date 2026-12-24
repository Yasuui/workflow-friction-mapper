/**
 * One line of untrusted text for a Markdown export. Raw HTML would run or vanish in some viewers
 * ("Missing: <fields>" renders as "Missing: "), and a newline could start a new block.
 */
export function markdownText(text: string): string {
  return text.replace(/\s*\n\s*/g, " ").replace(/<(?=[a-z/!?])/gi, "\\<");
}
