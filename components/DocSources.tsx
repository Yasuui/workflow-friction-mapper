import { BookOpenCheck, ArrowUpRight } from "lucide-react";
import { articles } from "@/lib/doc-catalog";

export function DocSources({ data }: { data: unknown }) {
  if (!Array.isArray(data)) return null;
  const entries = data.slice(0, 2).flatMap((item) => {
    const article = articles.find((a) => a.id === item?.id);
    if (!article) return [];
    const checked = typeof item.checkedAt === "number" && item.checkedAt > 0 && item.checkedAt <= 8640000000000000;
    return [{ article, time: checked ? new Date(item.checkedAt) : null }];
  });
  const count = entries.filter((entry) => entry.time).length;
  if (!entries.length)
    return (
      <small className="no-docs">No matching official guide. Check product settings before making changes.</small>
    );
  return (
    <details className="doc-sources">
      <summary>
        <BookOpenCheck />
        {count ? `${count} official ${count === 1 ? "source" : "sources"} consulted` : "Live check unavailable"}
        {entries.length > count && count > 0 ? " · partial" : ""}
      </summary>
      {entries.map(({ article, time }) => (
        <div key={article.id}>
          <a href={article.url} target="_blank" rel="noreferrer">
            {article.tool} · {article.topic}
            <ArrowUpRight />
          </a>
          {time ? (
            <time dateTime={time.toISOString()}>
              Retrieved{" "}
              {time.toLocaleString(undefined, {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
            </time>
          ) : (
            <small>Couldn’t retrieve this page. Confirm the steps directly.</small>
          )}
        </div>
      ))}
      <p>
        Retrieval time is local. The publisher may have updated the article earlier. AI suggestions can go beyond
        the guide.
      </p>
    </details>
  );
}
