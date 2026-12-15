"use client";

import {
  ArrowRight,
  BookOpen,
  ChevronDown as ChevronIcon,
  Clipboard,
  Download,
  FileText,
  Lightbulb,
  ListChecks,
  Workflow,
} from "lucide-react";
import { Sheet } from "./Sheet";
import { RouteMap } from "@/components/RouteMap";
import { Lookout } from "@/components/Lookout";
import { routeTitle, setupGuide } from "@/lib/route-plan";
import { useEffect, useState } from "react";
import {
  BRIEF_N8N_FILENAME,
  briefKicker,
  reportMeaning,
  type AgentReport,
  type EvidenceItem,
  type EvidenceKind,
  factsAndAssumptions,
  formatHours,
  quoteAppearsIn,
  reportToMarkdown,
  reportToPlainText,
  stripKindPrefix,
} from "@/lib/agent-protocol";
import { downloadBriefMarkdown, downloadBriefPdf, saveNamedFile } from "@/lib/brief-export";
import { reportToN8n } from "@/lib/n8n-export";
import { captureProductEvent, resultContextFromAgent, type FeedbackReason } from "@/lib/product-analytics";

const FEEDBACK_REASON: Record<"yes" | "partly" | "no", FeedbackReason> = {
  yes: "clear_next_step",
  partly: "missing_context",
  no: "wrong_priority",
};

type EvidenceFilter = "all" | EvidenceKind;

function KindPill({ kind }: { kind: EvidenceKind }) {
  const assumption = kind === "inference";
  return (
    <span className={`kind-pill ${assumption ? "is-assumption" : "is-fact"}`}>
      <i />
      {assumption ? "Assumption" : "Fact"}
    </span>
  );
}

function EvidenceCard({ item, type }: { item: EvidenceItem; type: "Friction" | "Bottleneck" }) {
  const step = stripKindPrefix(item.step);
  return (
    <article>
      <div className="evidence-head">
        <span className={`evidence-type ${type === "Bottleneck" ? "is-bottleneck" : ""}`}>
          <i />
          {type}
        </span>
        <KindPill kind={item.kind} />
      </div>
      <h3>{stripKindPrefix(item.issue)}</h3>
      <p>{stripKindPrefix(item.evidence)}</p>
      {step ? <p className="evidence-step">Step: {step}</p> : null}
    </article>
  );
}

// A pilot plan every recommendation carries: what to measure and when to stop. Savings are never
// claimed; only a measured before/after can show them.
const PILOT_STEPS = [
  "Run the change beside the current process for two weeks, on real work.",
  "Record handling minutes per run, exceptions, and rework, before and after.",
  "Stop or roll back if a request is lost or routed wrongly.",
];

export function ReportCard({
  report,
  source,
  createdAt,
  usedExample,
  onRefine,
}: {
  onRefine: () => void;
  report: AgentReport;
  source: string;
  createdAt: string;
  usedExample: boolean;
}) {
  const [panel, show] = useState<"export" | "actions" | "plan" | "evidence" | null>(null);
  const [copyStatus, setCopyStatus] = useState("Copy");
  const [feedbackValue, setFeedbackValue] = useState<"yes" | "partly" | "no" | null>(null);
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [evidenceFilter, setEvidenceFilter] = useState<EvidenceFilter>("all");
  const context = resultContextFromAgent(report);
  const { facts, assumptions } = factsAndAssumptions(report);
  const subtitle = workflowTitle(report);
  const meaning = reportMeaning(report);
  const doThis = report.doThis.length
    ? report.doThis
    : report.opportunities.slice(0, 3).map((item) => ({
        action: stripKindPrefix(item.title),
        why: stripKindPrefix(item.rationale),
        example: stripKindPrefix(item.evidence),
      }));
  const issueCount = report.friction.length + report.bottlenecks.length;
  const evidenceTotal = facts.length + assumptions.length;
  const claims = [...report.friction, ...report.bottlenecks, ...report.opportunities];
  const linked = claims.filter((item) => quoteAppearsIn(item.evidence, source));
  const abstained =
    !report.proposedSteps.length && !doThis.length && !report.friction.length && !report.automations.length;
  const keep = (item: EvidenceItem) => evidenceFilter === "all" || item.kind === evidenceFilter;
  const friction = report.friction.filter(keep);
  const bottlenecks = report.bottlenecks.filter(keep);
  const countKind = (kind: EvidenceKind) =>
    [...report.friction, ...report.bottlenecks].filter((item) => item.kind === kind).length;

  const headline = routeTitle(report.steps.join(" ") || subtitle);
  const guide = setupGuide(headline, source);
  const concern = report.bottlenecks[0] ?? report.friction[0];

  useEffect(() => {
    if (copyStatus === "Copy") return;
    const timeout = window.setTimeout(() => setCopyStatus("Copy"), 2000);
    return () => window.clearTimeout(timeout);
  }, [copyStatus]);

  async function copyBrief() {
    try {
      await navigator.clipboard.writeText(reportToMarkdown(report));
      setCopyStatus("Copied");
      captureProductEvent("report_copied", context);
    } catch {
      setCopyStatus("Copy failed");
    }
  }

  function downloadMd() {
    downloadBriefMarkdown(reportToMarkdown(report));
    captureProductEvent("report_downloaded", context);
  }

  function downloadPdf() {
    downloadBriefPdf(briefKicker(report.intent), reportToPlainText(report));
    captureProductEvent("report_downloaded", context);
  }

  function downloadN8n() {
    const workflow = reportToN8n(report, `${briefKicker(report.intent)}: ${subtitle}`);
    void saveNamedFile(JSON.stringify(workflow, null, 2), BRIEF_N8N_FILENAME, "utf8");
    captureProductEvent("report_downloaded", context);
  }

  function submitFeedback(value: "yes" | "partly" | "no") {
    if (feedbackSent) return;
    setFeedbackValue(value);
    captureProductEvent("feedback_submitted", {
      ...context,
      feedback_value: value,
      feedback_reason: FEEDBACK_REASON[value],
    });
    setFeedbackSent(true);
  }

  return (
    <section className="report-card" aria-label="Workflow optimization brief">
      <header className="report-card-head">
        <button className="control" onClick={() => show("export")}>
          <Download />
          Export report
        </button>
        {panel === "export" && (
          <Sheet title="Export original report" close={() => show(null)}>
            <p>For edited steps and checkmarks, choose Save checklist on the map.</p>
            <div className="export-options">
              <button type="button" className="control" onClick={copyBrief} aria-live="polite">
                <Clipboard />
                {copyStatus}
              </button>
              <button type="button" className="control" onClick={downloadMd}>
                <FileText />
                Markdown
              </button>
              <button type="button" className="control" onClick={downloadPdf}>
                <Download />
                PDF
              </button>
              <button type="button" className="control" onClick={downloadN8n}>
                <Workflow />
                n8n template
              </button>
            </div>
            <p>The n8n file contains placeholders. Review and configure each step before use.</p>
          </Sheet>
        )}
      </header>
      <div className="report-scroll">
        <div className="report-inner">
          <div className="assessment">
            <div>
              <span className="folio">
                {briefKicker(report.intent)} · {createdAt}
              </span>
              <h2>{headline}</h2>
              <p>
                {usedExample ? "Example" : "Based on your input"} ·{" "}
                {report.intent === "create" ? "Suggested plan" : "Current process"}
                {report.hours.annualManual != null && (
                  <> · {formatHours(report.hours.annualManual)} manual hrs/year</>
                )}
              </p>
            </div>
            {(abstained || report.intent !== "create") && (
              <div className="prescription">
                <span className="folio">
                  {abstained ? "More detail needed" : concern ? "Possible bottleneck" : "Recommended move"}
                </span>
                <h3>
                  {stripKindPrefix(concern?.issue || report.firstMove) ||
                    "Describe the step that takes the most work."}
                </h3>
              </div>
            )}
          </div>
          {!abstained && <RouteMap report={report} guide={guide} />}
          {report.question && (
            <button className="question-link" onClick={onRefine}>
              {report.question} <ArrowRight />
            </button>
          )}
          <nav className="resources" aria-label="Report details">
            {(report.intent !== "create" || doThis.length > 1 || report.automations.length > 0) &&
              (doThis.length > 0 || report.automations.length > 0) && (
                <button className="control quiet" onClick={() => show("actions")}>
                  <Lightbulb />
                  More ideas
                </button>
              )}
            {report.buildPlan && (
              <button className="control quiet" onClick={() => show("plan")}>
                <ListChecks />
                Build plan
              </button>
            )}
            <button className="control quiet" onClick={() => show("evidence")}>
              <BookOpen />
              Evidence
            </button>
          </nav>
          {panel === "actions" && (
            <Sheet title="More ideas" close={() => show(null)}>
              <section className="brief-section" id="brief-actions" aria-label="Actions">
                {doThis.length > 0 ? (
                  <>
                    <div className="section-head">
                      <span className="panel-label">This week</span>
                    </div>
                    <ol className="dothis-list">
                      {doThis.map((item, index) => (
                        <li key={`${item.action}-${index}`}>
                          <span className="dothis-index">{index + 1}</span>
                          <div>
                            <strong>{item.action}</strong>
                            {item.why ? <p>{item.why}</p> : null}
                            {item.example ? <p className="quiet-example">{item.example}</p> : null}
                          </div>
                        </li>
                      ))}
                    </ol>
                  </>
                ) : null}

                {report.automations.length > 0 ? (
                  <>
                    <div className="section-head">
                      <span className="panel-label">Automation options</span>
                    </div>
                    <div className="automation-grid">
                      {report.automations.map((item, index) => (
                        <article key={`${index}-${item.title}`} className="automation-item">
                          <div className="automation-head">
                            <h3>{item.title}</h3>
                            <span className={`effort-pill ${item.effort === "this week" ? "is-now" : ""}`}>
                              {item.effort}
                            </span>
                          </div>
                          <p>{item.how}</p>
                          {item.example ? <p className="quiet-example">{item.example}</p> : null}
                          {item.tools.length > 0 ? (
                            <p className="tool-line">
                              {item.tools.map((tool) => (
                                <span key={tool}>{tool}</span>
                              ))}
                            </p>
                          ) : null}
                        </article>
                      ))}
                    </div>
                  </>
                ) : null}
              </section>
            </Sheet>
          )}
          {panel === "plan" && (
            <Sheet title="Implementation & checks" close={() => show(null)}>
              <section className="brief-section" id="brief-plan" aria-labelledby="plan-title">
                <div className="section-head">
                  <h3 className="panel-label" id="plan-title">
                    Build plan
                  </h3>
                  <span className="section-note">
                    Confirm anything marked “Needs confirmation” before building
                  </span>
                </div>
                {report.buildPlan ? (
                  <ol className="build-plan">
                    {planRows(report.buildPlan).map((row, index) => (
                      <li className="plan-row" key={row.label}>
                        <div className="plan-row-title">
                          <span className="plan-number" aria-hidden="true">
                            {String(index + 1).padStart(2, "0")}
                          </span>
                          <h4>{row.label}</h4>
                        </div>
                        {Array.isArray(row.value) ? (
                          <ul className={row.numbered ? "is-numbered" : undefined}>
                            {row.value.length ? (
                              row.value.map((item, itemIndex) => (
                                <li key={`${item}-${itemIndex}`}>
                                  <PlanText text={item} />
                                </li>
                              ))
                            ) : (
                              <li>
                                <PlanText text="Needs confirmation" />
                              </li>
                            )}
                          </ul>
                        ) : (
                          <p>
                            <PlanText text={row.value || "Needs confirmation"} />
                          </p>
                        )}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="plan-notice">
                    This reply has no build plan yet. Ask Mapper to add a trigger, inputs, review steps and failure
                    handling.
                  </p>
                )}
              </section>

              {report.intent !== "create" && !abstained && (
                <ol className="pilot-panel">
                  {PILOT_STEPS.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              )}
            </Sheet>
          )}
          {panel === "evidence" && (
            <Sheet title="Evidence & assumptions" close={() => show(null)}>
              {meaning && (
                <div className="meaning-panel">
                  <span className="panel-label">What this is telling you</span>
                  <p>{meaning}</p>
                </div>
              )}
              {claims.length > 0 && (
                <p>
                  {linked.length} of {claims.length} claims quote your input.
                </p>
              )}
              {issueCount > 0 || evidenceTotal > 0 ? (
                <section className="brief-section" id="brief-evidence" aria-label="Evidence">
                  {issueCount > 0 ? (
                    <>
                      <div className="section-head">
                        <span className="panel-label">Friction and bottlenecks</span>
                        <div className="segmented" role="group" aria-label="Filter by evidence type">
                          {(
                            [
                              ["all", "All", issueCount],
                              ["fact", "Facts", countKind("fact")],
                              ["inference", "Assumptions", countKind("inference")],
                            ] as const
                          ).map(([value, label, count]) => (
                            <button
                              key={value}
                              type="button"
                              aria-pressed={evidenceFilter === value}
                              onClick={() => setEvidenceFilter(value)}
                            >
                              {label}
                              <span>{count}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                      {friction.length || bottlenecks.length ? (
                        <div className="evidence-grid">
                          {friction.map((item, index) => (
                            <EvidenceCard key={`friction-${index}-${item.issue}`} item={item} type="Friction" />
                          ))}
                          {bottlenecks.map((item, index) => (
                            <EvidenceCard
                              key={`bottleneck-${index}-${item.issue}`}
                              item={item}
                              type="Bottleneck"
                            />
                          ))}
                        </div>
                      ) : (
                        <p className="evidence-empty">
                          No {evidenceFilter === "fact" ? "facts" : "assumptions"} behind these issues.
                        </p>
                      )}
                    </>
                  ) : null}

                  {evidenceTotal > 0 ? (
                    <details className="facts-block">
                      <summary>
                        <span>
                          Facts and assumptions · {facts.length} {facts.length === 1 ? "fact" : "facts"},{" "}
                          {assumptions.length} {assumptions.length === 1 ? "assumption" : "assumptions"}
                        </span>
                        <ChevronIcon />
                      </summary>
                      <div className="facts-body">
                        {facts.map((item) => (
                          <p key={`fact-${item}`}>
                            <KindPill kind="fact" />
                            <span>{item}</span>
                          </p>
                        ))}
                        {assumptions.map((item) => (
                          <p key={`assumption-${item}`}>
                            <KindPill kind="inference" />
                            <span>{item}</span>
                          </p>
                        ))}
                      </div>
                    </details>
                  ) : null}
                </section>
              ) : null}
            </Sheet>
          )}
          <aside className="feedback-panel compact-feedback" aria-labelledby="feedback-title">
            {feedbackSent ? (
              <div className="feedback-thanks" role="status">
                <strong>Thank you for the feedback.</strong>
              </div>
            ) : (
              <>
                <span id="feedback-title">Was the first recommendation useful?</span>
                <div className="feedback-options" role="group" aria-label="Recommendation usefulness">
                  {(["yes", "partly", "no"] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      className={feedbackValue === value ? "selected" : ""}
                      onClick={() => submitFeedback(value)}
                    >
                      {value === "yes" ? "Yes" : value === "partly" ? "Partly" : "No"}
                    </button>
                  ))}
                </div>
              </>
            )}
          </aside>
        </div>
        <Lookout />
      </div>
    </section>
  );
}

function workflowTitle(report: AgentReport): string {
  const first = (report.intent === "create" ? report.proposedSteps[0] : report.steps[0]) ?? report.steps[0] ?? "";
  return first ? first.replace(/[.;:]+$/, "") : "Your workflow";
}

function planRows(
  plan: NonNullable<AgentReport["buildPlan"]>,
): Array<{ label: string; value: string | string[]; numbered?: boolean }> {
  return [
    { label: "Trigger", value: plan.trigger },
    { label: "Inputs", value: plan.inputs },
    { label: "Steps", value: plan.steps, numbered: true },
    { label: "Human review", value: plan.approval },
    { label: "Failure handling", value: plan.failure },
    { label: "Test before launch", value: plan.tests },
  ];
}

// "Needs confirmation" is the one thing a reader must act on, so it is marked, not buried.
// A leading "Kind:" label (Validate, Notify…) becomes a small tag.
function PlanText({ text }: { text: string }) {
  const pending = /^needs confirmation\b:?\s*/i.exec(text);
  if (pending) {
    const rest = text.slice(pending[0].length);
    return (
      <>
        <span className="needs-tag">Needs confirmation</span>
        {rest ? ` ${rest}` : null}
      </>
    );
  }
  const kind = /^(Fetch|Validate|Route|Notify|Write|Human review|Manual):\s*/.exec(text);
  if (kind)
    return (
      <>
        <span className={`kind-tag is-${kind[1].toLowerCase().replace(" ", "-")}`}>{kind[1]}</span>
        {text.slice(kind[0].length)}
      </>
    );
  return <>{text}</>;
}
