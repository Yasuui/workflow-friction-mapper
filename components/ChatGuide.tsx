"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Route } from "lucide-react";
import { walkthroughSteps } from "@/lib/agent-protocol";
import { implementationTip } from "@/lib/guidance";
import { routeTitle, setupGuide } from "@/lib/route-plan";
import { DocSources } from "./DocSources";
import type { Revision } from "./BriefCanvas";

export function ChatGuide({
  docs,
  revision,
  version,
  open,
  busy,
}: {
  docs?: unknown;
  revision: Revision;
  version: number;
  open: (step?: number) => void;
  busy: boolean;
}) {
  const [page, setPage] = useState(0);
  const card = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!page || !card.current) return;
    const thread = card.current.closest(".thread");
    if (!thread) return;
    const box = card.current.getBoundingClientRect();
    const viewport = thread.getBoundingClientRect();
    if (box.bottom > viewport.bottom || box.top < viewport.top) {
      thread.scrollTop += box.top - viewport.top - 12;
    }
  }, [page]);
  const { report, source } = revision;
  if (report.missing.includes("manual-step")) return null;
  const title = routeTitle(source);
  const guide = setupGuide(title, source);
  const actions = walkthroughSteps(report).map((text) => ({ text, tip: implementationTip(report, text) }));
  if (!actions.length) return null;
  const last = page > actions.length;
  const current = actions[Math.max(0, page - 1)];
  return (
    <section ref={card} className="chat-guide" aria-label={title}>
      <div className="guide-label">
        <Route />
        {title} · v{version}
        {report.hours.annualManual != null && <span>{report.hours.annualManual} hrs/year</span>}
      </div>
      <div aria-live="polite">
        {page > 0 && (
          <div className="guide-progress" aria-hidden="true">
            {actions.map((a, i) => (
              <i key={i} data-lit={i < page} />
            ))}
          </div>
        )}
        {last ? (
          <>
            <h3>Test it on one real example</h3>
            <p>
              {guide?.check ||
                report.buildPlan?.tests[0] ||
                "Check the result against your goal. Tell me what went wrong or what you’d like to change."}
            </p>
            {guide && <p>{guide.action}</p>}
          </>
        ) : (
          <>
            <small>{page ? `Step ${page} of ${actions.length}` : "Start here"}</small>
            <h3>{current.text}</h3>
            {page > 0 && <p>{current.tip}</p>}
          </>
        )}
      </div>
      {Array.isArray(docs) && <DocSources data={docs}/>}
      {guide && (!Array.isArray(docs) || !docs.length) && (
        <div className="guide-links">
          <a href={guide.url} target="_blank" rel="noreferrer">
            {guide.tool} guide <ArrowUpRight />
          </a>
          {guide.related && (
            <a href={guide.related.url} target="_blank" rel="noreferrer">
              {guide.related.label} <ArrowUpRight />
            </a>
          )}
        </div>
      )}
      <div className="guide-actions">
        {page > 0 && (
          <button className="control icon-only" aria-label="Previous step" onClick={() => setPage(page - 1)}>
            <ArrowLeft />
          </button>
        )}
        {!last && (
          <button className="control primary" onClick={() => setPage(page + 1)}>
            {!page ? "Walk me through it" : page === actions.length ? "How to test it" : "Next step"}{" "}
            <ArrowRight />
          </button>
        )}
        <button className="control quiet" disabled={busy} onClick={() => open(page > 0 && !last ? page - 1 : undefined)}>
          View workflow
        </button>
      </div>
    </section>
  );
}
