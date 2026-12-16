"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Route } from "lucide-react";
import { stepGuide } from "@/lib/guidance";
import { routeTitle, setupGuide } from "@/lib/route-plan";
import type { Revision } from "./BriefCanvas";

export function ChatGuide({
  revision,
  version,
  open,
  busy,
}: {
  revision: Revision;
  version: number;
  open: () => void;
  busy: boolean;
}) {
  const [page, setPage] = useState(0);
  const { report, source } = revision;
  if (report.missing.includes("manual-step")) return null;
  const title = routeTitle(source);
  const guide = setupGuide(title, source);
  const actions =
    report.intent !== "create" && report.doThis.length
      ? report.doThis.map((item) => ({ text: item.action, tip: item.example || item.why }))
      : report.proposedSteps.map((text) => ({ text, tip: stepGuide(text).tip }));
  if (!actions.length && report.firstMove)
    actions.push({ text: report.firstMove, tip: stepGuide(report.firstMove).tip });
  if (!actions.length) return null;
  const last = page > actions.length;
  const current = actions[Math.max(0, page - 1)];
  return (
    <section className="chat-guide" aria-label={title}>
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
            <p>Check the result against your goal. Tell me what went wrong or what you’d like to change.</p>
            {title !== "Your workflow" && (
              <>
                <p>Optional setup · {guide.action}</p>
                <a href={guide.url} target="_blank" rel="noreferrer">
                  {guide.tool} guide <ArrowUpRight />
                </a>
              </>
            )}
          </>
        ) : (
          <>
            <small>{page ? `Step ${page} of ${actions.length}` : "Start here"}</small>
            <h3>{current.text}</h3>
            {page > 0 && <p>{current.tip}</p>}
          </>
        )}
      </div>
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
        <button className="control quiet" disabled={busy} onClick={open}>
          View workflow
        </button>
      </div>
    </section>
  );
}
