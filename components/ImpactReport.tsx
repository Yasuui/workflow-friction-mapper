"use client";

import { Check, Clipboard, FileText, Hand, MessagesSquare, SlidersHorizontal, Sun, Target } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  KIND_ORDER,
  STEP_KINDS,
  WORKDAY_MINUTES,
  WORK_WEEKS_PER_YEAR,
  computeImpact,
  formatMinutes,
  formatMoney,
  formatNumber,
  formatRange,
  impactSummary,
  impactToMarkdown,
  type AuditIntake,
} from "@/lib/audit-model";
import { saveNamedFile } from "@/lib/brief-export";
import type { IntakeStage } from "@/components/AuditIntake";
import { captureProductEvent } from "@/lib/product-analytics";

const IMPACT_FILENAME = "friction-report.md";

/**
 * The quantified view of one audit. Every figure is computed from the person's inputs in the
 * browser; the adjust panel changes only these numbers, never the written plan.
 */
export function ImpactReport({
  intake: original,
  headline,
  firstMove,
  usedExample,
  onRefine,
  onSharpen,
}: {
  intake: AuditIntake;
  headline: string;
  firstMove: string;
  usedExample: boolean;
  onRefine: () => void;
  /** Reopen the intake with the current (possibly adjusted) answers where the gap is. */
  onSharpen?: (intake: AuditIntake, stage: IntakeStage) => void;
}) {
  const [intake, setIntake] = useState(original);
  const [done, setDone] = useState<Set<number>>(() => new Set());
  const [copy, setCopy] = useState("Copy summary");
  const impact = useMemo(() => computeImpact(intake, firstMove), [intake, firstMove]);
  const adjusted = intake !== original;
  const money = (value: number) => formatMoney(value, intake.currency);
  const viewed = useRef(false);

  useEffect(() => {
    if (viewed.current) return;
    viewed.current = true;
    captureProductEvent("impact_viewed", { audit_mode: original.mode, context_band: impact.context.band, used_example: usedExample });
  }, [original.mode, impact.context.band, usedExample]);

  useEffect(() => {
    if (copy === "Copy summary") return;
    const timeout = window.setTimeout(() => setCopy("Copy summary"), 2000);
    return () => window.clearTimeout(timeout);
  }, [copy]);

  async function copySummary() {
    try {
      await navigator.clipboard.writeText(impactSummary(intake, impact, headline, firstMove));
      setCopy("Copied");
      captureProductEvent("impact_exported", { audit_mode: intake.mode, export_format: "summary" });
    } catch {
      setCopy("Copy failed");
    }
  }

  function download() {
    void saveNamedFile(impactToMarkdown(intake, impact, headline, firstMove), IMPACT_FILENAME, "utf8");
    captureProductEvent("impact_exported", { audit_mode: intake.mode, export_format: "markdown" });
  }

  function setStepMinutes(id: string, minutes: number) {
    setIntake(current => ({ ...current, steps: current.steps.map(step => (step.id === id ? { ...step, minutes } : step)) }));
  }

  const maxMinutes = Math.max(1, ...impact.steps.map(step => step.minutes));
  const today = firstMove.trim() || impact.plan[0]?.detail || "";
  const savedPerRun = impact.savedMinutesPerRun;

  return (
    <div className="impact">
      {!impact.ready && (
        <div className="impact-empty" role="status">
          <SlidersHorizontal aria-hidden="true" />
          <p>
            <strong>Add minutes per step and how often it runs to unlock the numbers.</strong>
            <span>Use the adjust panel below, or tell Mapper in chat.</span>
          </p>
        </div>
      )}

      <section className="impact-kpis" aria-label="Key figures">
        <article className="kpi">
          <span>Hands-on time per run</span>
          <strong>{impact.minutesPerRun ? formatMinutes(impact.minutesPerRun) : "—"}</strong>
          <small>{impact.steps.length} steps{impact.owners.length ? ` · ${impact.owners.length} ${impact.owners.length === 1 ? "person" : "people"}` : ""}</small>
        </article>
        <article className="kpi">
          <span>Time this takes a year</span>
          <strong>{impact.hoursPerYear != null ? `${formatNumber(impact.hoursPerYear)} h` : "—"}</strong>
          <small>
            {impact.costPerYear != null ? `${money(impact.costPerYear)} of staff time` : impact.runsPerWeek != null ? `${formatNumber(impact.runsPerWeek)} runs a week` : "Add how often it runs"}
          </small>
        </article>
        <article className="kpi is-hero">
          <span>Could reclaim</span>
          <strong>{impact.savedHoursPerYear ? `${formatRange(impact.savedHoursPerYear)} h` : savedPerRun.high > 0 ? `${formatRange(savedPerRun)} min` : "—"}</strong>
          <small>
            {impact.savedHoursPerYear
              ? `a year${impact.savedCostPerYear ? ` · ${money(impact.savedCostPerYear.low)}–${money(impact.savedCostPerYear.high)}` : ""} · ${Math.round(impact.reduction.low * 100)}–${Math.round(impact.reduction.high * 100)}% less hands-on time`
              : savedPerRun.high > 0 ? "per run · add how often it runs for yearly figures" : "Planning range appears with step minutes"}
          </small>
        </article>
        <article className="kpi">
          <span>Flow efficiency</span>
          <strong>{impact.flowEfficiency != null ? `${Math.max(1, Math.round(impact.flowEfficiency * 100))}%` : "—"}</strong>
          <small>
            {impact.flowEfficiency != null
              ? `of the ${formatNumber(intake.cycleDays ?? 0)}-day turnaround is work; the rest is waiting`
              : "Add days from start to done"}
          </small>
        </article>
        <article className="kpi">
          <span>Handoffs</span>
          <strong>{impact.steps.length ? impact.handoffs : "—"}</strong>
          <small>{impact.handoffs ? "times the work changes hands" : impact.owners.length ? "One owner end to end" : "Name who does each step"}</small>
        </article>
        {impact.paybackWeeks && (
          <article className="kpi">
            <span>Payback</span>
            <strong>{formatRange(impact.paybackWeeks)} wk</strong>
            <small>for {formatNumber(intake.setupHours ?? 0)} h of setup</small>
          </article>
        )}
      </section>

      {impact.steps.length > 0 && impact.minutesPerRun > 0 && (
        <section className="impact-panel" aria-labelledby="where-time-goes">
          <header>
            <h3 id="where-time-goes">Where the time goes</h3>
            <p>Minutes per run. The striped part is what the changes below could remove (upper estimate).</p>
          </header>
          <div className="kind-stack" role="img" aria-label={impact.byKind.map(item => `${STEP_KINDS[item.kind].short} ${Math.round(item.share * 100)}%`).join(", ")}>
            {impact.byKind.map(item => (
              <i key={item.kind} className={`kind-${item.kind}`} style={{ flexGrow: item.minutes }} title={`${STEP_KINDS[item.kind].short}: ${item.minutes} min (${Math.round(item.share * 100)}%)`} />
            ))}
          </div>
          <ul className="kind-legend" aria-label="Kinds of work">
            {impact.byKind.map(item => (
              <li key={item.kind} className={`kind-${item.kind}`}><i aria-hidden="true" />{STEP_KINDS[item.kind].short} <b>{Math.round(item.share * 100)}%</b></li>
            ))}
          </ul>
          <ol className="time-bars">
            {impact.steps.map(step => (
              <li key={step.id} className={`kind-${step.kind}`}>
                <div className="time-label">
                  <strong>{step.name}</strong>
                  <span>
                    {STEP_KINDS[step.kind].short}{step.owner ? ` · ${step.owner}` : ""}
                    {step.human && <em><Hand aria-hidden="true" />stays human</em>}
                  </span>
                </div>
                <div className="time-track" title={`${step.minutes} min; could save ${wholeRange(step.savedLow, step.savedHigh)} min`}>
                  <i style={{ width: `${(step.minutes / maxMinutes) * 100}%` }}>
                    {step.savedHigh > 0 && <b style={{ width: `${(step.savedHigh / step.minutes) * 100}%` }} />}
                  </i>
                </div>
                <span className="time-value">
                  {step.minutes} min
                  {step.savedHigh > 0 && <small>−{wholeRange(step.savedLow, step.savedHigh)} min</small>}
                </span>
              </li>
            ))}
          </ol>
          <div className="before-after" aria-label="Hands-on time per run, today and after the changes">
            <div>
              <span>Today</span>
              <i style={{ width: "100%" }} />
              <b>{formatMinutes(impact.minutesPerRun)}</b>
            </div>
            <div className="is-after">
              <span>After</span>
              <i style={{ width: `${(impact.afterMinutesPerRun.high / impact.minutesPerRun) * 100}%` }}>
                <b style={{ width: `${((impact.afterMinutesPerRun.high - impact.afterMinutesPerRun.low) / Math.max(1, impact.afterMinutesPerRun.high)) * 100}%` }} />
              </i>
              <b>{formatMinutes(impact.afterMinutesPerRun.low)}–{formatMinutes(impact.afterMinutesPerRun.high)}</b>
            </div>
          </div>
        </section>
      )}

      {impact.levers.length > 0 && (
        <section className="impact-panel" aria-labelledby="what-to-change">
          <header>
            <h3 id="what-to-change">What to change, biggest first</h3>
            <p>Ranges are typical for each kind of change. Confirm them in a four-week pilot.</p>
          </header>
          <ol className="lever-list">
            {impact.levers.slice(0, 4).map((lever, position) => (
              <li key={lever.kind} className={`kind-${lever.kind}`}>
                <span className="lever-rank" aria-hidden="true">{position + 1}</span>
                <div>
                  <h4>{lever.title}</h4>
                  <p>{lever.how}</p>
                  <small>For: {lever.steps.join(" · ")}</small>
                </div>
                <div className="lever-gain">
                  <strong>{lever.hoursHigh > 0 && impact.hoursPerYear != null ? `${formatRange({ low: lever.hoursLow, high: lever.hoursHigh })} h` : `${formatRange({ low: lever.minutesLow, high: lever.minutesHigh })} min`}</strong>
                  <span>{lever.hoursHigh > 0 && impact.hoursPerYear != null ? "a year" : "per run"}</span>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="impact-split">
        <section className="impact-panel is-today" aria-labelledby="do-today">
          <header><h3 id="do-today"><Sun aria-hidden="true" />Do this today</h3></header>
          <p>{today}</p>
        </section>
        <section className="impact-panel" aria-labelledby="keep-human">
          <header><h3 id="keep-human"><Hand aria-hidden="true" />Keep human</h3></header>
          {impact.keepHuman.length ? (
            <ul className="keep-list">{impact.keepHuman.map(item => <li key={item}>{item}</li>)}</ul>
          ) : (
            <p className="muted">Nothing marked. Decisions about money, people and clients usually stay with a person.</p>
          )}
        </section>
      </div>

      <section className="impact-panel" aria-labelledby="thirty-days">
        <header>
          <h3 id="thirty-days">30-day plan</h3>
          <p>{done.size} of {impact.plan.length} done. Ticks stay on this screen only.</p>
        </header>
        <ol className="plan-list">
          {impact.plan.map((item, position) => (
            <li key={item.when} className={done.has(position) ? "is-done" : ""}>
              <label>
                <input
                  type="checkbox"
                  checked={done.has(position)}
                  onChange={() => setDone(current => {
                    const next = new Set(current);
                    if (next.has(position)) next.delete(position);
                    else next.add(position);
                    return next;
                  })}
                />
                <span className="plan-check" aria-hidden="true"><Check /></span>
                <span className="plan-when">{item.when}</span>
                <span className="plan-copy"><strong>{item.title}</strong><span>{item.detail}</span></span>
              </label>
            </li>
          ))}
        </ol>
      </section>

      <section className="impact-panel" aria-labelledby="measure">
        <header>
          <h3 id="measure"><Target aria-hidden="true" />How you will know it worked</h3>
          <p>Measure the baseline this week, then compare after four weeks.</p>
        </header>
        <div className="table-scroll" tabIndex={0} role="region" aria-label="Success metrics">
          <table className="metric-table">
            <thead><tr><th scope="col">Metric</th><th scope="col">Today</th><th scope="col">Target</th><th scope="col">How to measure</th></tr></thead>
            <tbody>
              {impact.metrics.map(metric => (
                <tr key={metric.name}><th scope="row">{metric.name}</th><td>{metric.baseline}</td><td>{metric.target}</td><td>{metric.how}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <details className="impact-panel adjust" open={!impact.ready}>
        <summary><SlidersHorizontal aria-hidden="true" />Adjust the numbers{adjusted ? " · edited" : ""}</summary>
        <p>Try other figures to see how the estimate moves. This changes the numbers here only; tell Mapper in chat to rewrite the plan.</p>
        <div className="adjust-grid">
          <Slider label="Runs a week" value={intake.runsPerWeek ?? 0} min={0} max={Math.max(20, (original.runsPerWeek ?? 0) * 3)} step={original.runsPerWeek != null && original.runsPerWeek < 1 ? 0.25 : 1}
            format={value => formatNumber(value)} onChange={value => setIntake(current => ({ ...current, runsPerWeek: value || null }))} />
          <Slider label={`Hourly cost (${intake.currency})`} value={intake.hourlyCost ?? 0} min={0} max={200} step={5}
            format={value => (value ? money(value) : "not set")} onChange={value => setIntake(current => ({ ...current, hourlyCost: value || null }))} />
          <Slider label="Days from start to done" value={intake.cycleDays ?? 0} min={0} max={30} step={1}
            format={value => (value ? `${value} d` : "not set")} onChange={value => setIntake(current => ({ ...current, cycleDays: value || null }))} />
          {intake.steps.map(step => (
            <Slider key={step.id} label={step.name} value={step.minutes ?? 0} min={0} max={Math.max(120, (step.minutes ?? 0) * 2)} step={5}
              format={value => `${value} min`} onChange={value => setStepMinutes(step.id, value)} />
          ))}
        </div>
        {adjusted && <button type="button" className="control quiet" onClick={() => setIntake(original)}>Reset to my answers</button>}
      </details>

      {onSharpen && !usedExample && impact.context.next.length > 0 && (
        <section className={`impact-panel sharpen is-${impact.context.band}`} aria-labelledby="sharpen-title">
          <div className="sharpen-head">
            <div>
              <h3 className="panel-label" id="sharpen-title">Sharpen this estimate</h3>
              <p>{impact.context.label}: {impact.context.score} of 100. Each answer narrows the ranges above and gives Mapper more to work with.</p>
            </div>
            <span className="sharpen-meter" role="img" aria-label={`Context ${impact.context.score} of 100`}>
              <i style={{ width: `${impact.context.score}%` }} />
            </span>
          </div>
          <ul>
            {impact.context.next.map(tip => <li key={tip}>{tip}</li>)}
          </ul>
          <button type="button" className="control" onClick={() => onSharpen(intake, sharpenStage(impact.context.next))}>
            <SlidersHorizontal />Add these details
          </button>
        </section>
      )}

      <footer className="impact-actions">
        <button type="button" className="control" onClick={copySummary} aria-live="polite"><Clipboard />{copy}</button>
        <button type="button" className="control" onClick={download}><FileText />Download report</button>
        <button type="button" className="control primary" onClick={onRefine}><MessagesSquare />Refine with Mapper</button>
      </footer>
      <p className="impact-footnote">
        Figures use your inputs, {WORK_WEEKS_PER_YEAR} weeks a year and {WORKDAY_MINUTES / 60}-hour workdays. Savings are planning ranges for each kind of change ({KIND_ORDER.length} kinds), not measurements.
        {usedExample ? " This is a worked example with sample figures." : ""}
      </p>
    </div>
  );
}

function Slider({ label, value, min, max, step, format, onChange }: {
  label: string; value: number; min: number; max: number; step: number; format: (value: number) => string; onChange: (value: number) => void;
}) {
  return (
    <label className="slider">
      <span><span className="slider-name">{label}</span><b>{format(value)}</b></span>
      <input type="range" min={min} max={max} step={step} value={Math.min(max, value)} onChange={event => onChange(Number(event.target.value))} />
    </label>
  );
}

/** Per-step minutes read as whole numbers: "3–6", or "5" when the range collapses. */
function wholeRange(low: number, high: number): string {
  const a = Math.max(1, Math.round(low));
  const b = Math.max(a, Math.round(high));
  return a === b ? `${a}` : `${a}–${b}`;
}

/** Step-level gaps are filled on the Steps screen; the rest on Context. */
function sharpenStage(tips: string[]): IntakeStage {
  return tips.some(tip => /\bstep|three steps|minutes/i.test(tip)) ? "steps" : "context";
}
