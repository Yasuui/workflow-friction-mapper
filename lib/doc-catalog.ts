// Browser and server share a closed list. Only an ID and a fetch time travel on the stream.
type Article = {
  id: string;
  tool: string;
  topic: string;
  url: string;
  product: RegExp;
  task: RegExp;
  heading: RegExp;
  selector: string;
};

function entry(
  id: string,
  tool: string,
  topic: string,
  url: string,
  product: RegExp,
  task: RegExp,
  heading: RegExp,
  selector = "article",
): Article {
  return { id, tool, topic, url, product, task, heading, selector };
}

export const articles: readonly Article[] = [
  entry(
    "slack",
    "Slack",
    "Reminders",
    "https://slack.com/help/articles/208423427-Set-a-reminder",
    /\bslack\b/i,
    /remind|\/remind/i,
    /set a reminder/i,
    ".article_body",
  ),
  entry(
    "github",
    "GitHub",
    "Creating an issue",
    "https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/creating-an-issue",
    /\bgithub\b/i,
    /issue|bug report|ticket/i,
    /creating an issue/i,
    ".markdown-body",
  ),
  entry(
    "linear",
    "Linear",
    "Issues",
    "https://linear.app/docs/creating-issues",
    /\blinear\b/i,
    /issue|ticket|bug report/i,
    /issues/i,
  ),
  entry(
    "drive",
    "Google Drive",
    "Share files and folders",
    "https://support.google.com/drive/answer/7166529?hl=en",
    /\bgoogle drive\b/i,
    /shar|permission|access|viewer|editor/i,
    /share.*files/i,
  ),
  entry(
    "versions",
    "Google Docs",
    "Version history",
    "https://support.google.com/docs/answer/190843?hl=en",
    /\bgoogle (docs|slides|sheets)\b/i,
    /version|edit history|restore|changes/i,
    /changed in a file/i,
  ),
  entry(
    "zapier",
    "Zapier",
    "Filter conditions",
    "https://help.zapier.com/hc/en-us/articles/8496276332557-Add-conditions-to-Classic-Zaps-with-filters",
    /\b(zapier|zaps?)\b/i,
    /condition|only|filter/i,
    /conditions.*filters/i,
    ".lt-article__body",
  ),
  entry(
    "n8n",
    "n8n",
    "Schedule Trigger",
    "https://docs.n8n.io/integrations/builtin/core-nodes/n8n-nodes-base.scheduletrigger",
    /\bn8n\b/i,
    /schedul|cron|daily|weekly|every|monthly/i,
    /schedule trigger/i,
    "main",
  ),
  entry(
    "todoist",
    "Todoist",
    "Recurring dates",
    "https://www.todoist.com/help/todoist/features/introduction-to-recurring-dates-YUYVJJAV",
    /\btodoist\b/i,
    /recurr|repeat|every|daily|weekly|monthly/i,
    /recurring dates/i,
    "main",
  ),
  entry(
    "notion-auto",
    "Notion",
    "Database automations",
    "https://www.notion.com/help/database-automations",
    /\bnotion\b/i,
    /automat|trigger/i,
    /database automations/i,
  ),
  entry(
    "notion",
    "Notion",
    "Database templates",
    "https://www.notion.com/help/database-templates",
    /\bnotion\b/i,
    /template|repeat|recurr/i,
    /database templates/i,
  ),
  entry(
    "trello",
    "Trello",
    "Card checklists",
    "https://support.atlassian.com/trello/docs/adding-checklists-to-cards/",
    /\btrello\b/i,
    /checklist|template/i,
    /checklists/i,
  ),
  entry(
    "trello-template",
    "Trello",
    "Template cards",
    "https://support.atlassian.com/trello/docs/creating-template-cards/",
    /\btrello\b/i,
    /template|reus/i,
    /template card/i,
  ),
  entry(
    "gmail",
    "Gmail",
    "Filter rules",
    "https://support.google.com/mail/answer/6579?hl=en",
    /\bgmail\b/i,
    /filter|label|sort|organiz/i,
    /filter your emails/i,
  ),
  entry(
    "forms",
    "Google Forms",
    "Response destination",
    "https://support.google.com/docs/answer/2917686?hl=en",
    /\bgoogle forms?\b/i,
    /response|sheet|submission/i,
    /save form responses/i,
  ),
  entry(
    "repeat",
    "Google Calendar",
    "Recurring events",
    "https://support.google.com/calendar/answer/37115?hl=en",
    /\bgoogle calendar\b/i,
    /recurr|repeat|every|each|daily|weekly|monthly/i,
    /recurring event/i,
  ),
  entry(
    "alert",
    "Google Calendar",
    "Event notifications",
    "https://support.google.com/calendar/answer/37242?hl=en",
    /\bgoogle calendar\b/i,
    /notif|alert|remind/i,
    /calendar notifications/i,
  ),
  entry(
    "tasks",
    "Google Calendar",
    "Tasks",
    "https://support.google.com/calendar/answer/9901136?hl=en",
    /\bgoogle calendar\b/i,
    /task|follow.up/i,
    /tasks in google calendar/i,
  ),
  entry(
    "excel",
    "Excel",
    "Dropdown lists",
    "https://support.microsoft.com/en-us/excel/get-started/create-a-drop-down-list",
    /\bexcel\b/i,
    /drop.?down|validat|status|required field|incomplete/i,
    /drop-down list/i,
    "main",
  ),
  entry(
    "sheets",
    "Google Sheets",
    "Dropdown lists",
    "https://support.google.com/docs/answer/186103?hl=en",
    /\bgoogle sheets\b/i,
    /drop.?down|validat|status|required field/i,
    /dropdown list/i,
  ),
  entry(
    "anki",
    "Anki",
    "Getting started",
    "https://docs.ankiweb.net/manual/getting-started",
    /\banki\b/i,
    /deck|study|card|review|getting started/i,
    /getting started/i,
    "main",
  ),
];

export function matchArticles(material: string): Article[] {
  const turns = material.split(/\n\n+/).reverse();
  const latest = turns[0] || "";
  const named = articles.filter((a) => a.product.test(latest));
  const scope = named.length ? latest : turns.slice(0, 3).join(" ");
  const candidates = named.length ? named : articles.filter((a) => a.product.test(scope));
  return candidates
    .filter((a) => a.task.test(scope))
    .sort((a, b) => Number(b.task.test(latest)) - Number(a.task.test(latest)))
    .slice(0, 2);
}

export type DocStatus = { id: string; checkedAt: number | null };
