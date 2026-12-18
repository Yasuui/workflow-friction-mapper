"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, PenLine, RotateCcw, Square } from "lucide-react";
import { computeImpact, formatMinutes, formatNumber, formatRange, type AuditIntake } from "@/lib/audit-model";

/**
 * Where the reply is. The server announces drafting, checking and repairing for verified live
 * replies; "done" holds the finished checklist for a moment before the report opens.
 */
export type AnalysisStage = "sending" | "drafting" | "checking" | "repairing" | "writing" | "done";

/**
 * The screen between submitting the intake and opening the report. The numbers come from the
 * person's own inputs, so they show at once; the plan is what the model is still writing.
 */
export function AuditProgress({
  intake,
  stage,
  live,
  error,
  onStop,
  onRetry,
  onEdit,
}: {
  intake: AuditIntake;
  stage: AnalysisStage;
  live: boolean;
  error: string;
  onStop: () => void;
  onRetry: () => void;
  onEdit: () => void;
}) {
  const impact = useMemo(() => computeImpact(intake), [intake]);
  const lever = impact.levers.find(item => item.steps.length);
  const [seconds, setSeconds] = useState(0);
  const failed = Boolean(error);

  useEffect(() => {
    if (failed) return;
    const started = Date.now();
    const timer = window.setInterval(() => setSeconds(Math.round((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [failed]);

  const writing = stage === "sending" || stage === "drafting";
  const done = stage === "done";
  const steps: Array<{ title: string; detail: string; state: "done" | "active" | "waiting" | "skipped" }> = [
    {
      title: "Mapped your steps",
      detail: impact.minutesPerRun
        ? `${impact.steps.length} step${impact.steps.length === 1 ? "" : "s"} · ${formatMinutes(impact.minutesPerRun)} a run`
        : `${impact.steps.length} step${impact.steps.length === 1 ? "" : "s"}`,
      state: "done",
    },
    {
      title: impact.hoursPerYear != null ? "Costed the time" : "No time to cost yet",
      detail: impact.hoursPerYear != null ? `${formatNumber(impact.hoursPerYear)} h a year of hands-on work` : "Add minutes and how often it runs afterwards to see yearly numbers",
      state: impact.hoursPerYear != null ? "done" : "skipped",
    },
    {
      title: lever ? `Writing changes for “${lever.steps[0]}”` : "Writing your plan",
      detail: live ? "Mapper drafts what to change, what to keep human and what to do today" : "Applying the rules for each kind of step",
      state: writing ? "active" : "done",
    },
    {
      title: stage === "repairing" ? "Rewriting a draft that missed something" : "Checking it against your steps",
      detail: stage === "repairing"
        ? "The first draft failed the check, so Mapper is writing it again from your inputs"
        : done ? "Every step and number lines up. Opening your report" : "Every step and number has to line up before you see it",
      state: done ? "done" : writing ? "waiting" : "active",
    },
  ];

  return (
    <section className={`audit-progress${failed ? " is-failed" : ""}`} aria-labelledby="progress-title">
      <header className="audit-head">
        <div>
          <span className="folio">{intake.mode === "build" ? "New workflow" : "Friction audit"}</span>
          <h1 id="progress-title">{intake.title.trim() || "Your workflow"}</h1>
        </div>
      </header>

      <div className="progress-grid">
        <div className="progress-kpis" aria-label="Your numbers so far">
          <div className="kpi is-hero">
            <span>{impact.hoursPerYear != null ? "Hands-on time a year" : "Hands-on time a run"}</span>
            <strong>{impact.hoursPerYear != null ? `${formatNumber(impact.hoursPerYear)} h` : impact.minutesPerRun ? formatMinutes(impact.minutesPerRun) : "—"}</strong>
            <small>From your inputs</small>
          </div>
          {impact.savedHoursPerYear && (
            <div className="kpi">
              <span>Could come back</span>
              <strong>{formatRange(impact.savedHoursPerYear)} h</strong>
              <small>a year, planning range</small>
            </div>
          )}
          {lever && (
            <div className="kpi">
              <span>Biggest lever</span>
              <strong className="is-text">{lever.title}</strong>
              <small>{lever.steps[0]}</small>
            </div>
          )}
        </div>

        <div className="progress-panel">
          {failed ? (
            <div className="progress-error" role="alert">
              <strong>The plan didn’t finish</strong>
              <p>{error} Your numbers are safe; nothing you entered is lost.</p>
              <div className="progress-actions">
                <button type="button" className="control primary" onClick={onRetry}><RotateCcw />Try again</button>
                <button type="button" className="control" onClick={onEdit}><PenLine />Edit inputs</button>
              </div>
            </div>
          ) : (
            <>
              <ol className="progress-steps" aria-live="polite">
                {steps.map(step => (
                  <li key={step.title} className={`is-${step.state}`} aria-current={step.state === "active" ? "step" : undefined}>
                    <span className="progress-dot" aria-hidden="true">{step.state === "done" ? <Check /> : <i />}</span>
                    <span>
                      <strong>{step.title}</strong>
                      <small>{step.detail}</small>
                    </span>
                    <span className="sr-only">{step.state === "done" ? "done" : step.state === "active" ? "in progress" : step.state === "skipped" ? "skipped" : "next"}</span>
                  </li>
                ))}
              </ol>
              <div className="progress-foot">
                <span aria-hidden="true">{live ? `${seconds}s · usually under 30s` : `${seconds}s`}</span>
                {!done && <button type="button" className="control quiet" onClick={onStop}><Square />Stop</button>}
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
