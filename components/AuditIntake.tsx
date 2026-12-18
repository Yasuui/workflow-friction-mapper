"use client";

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Plus, Sparkles, Trash2, X } from "lucide-react";
import { useId, useMemo, useState, type KeyboardEvent } from "react";
import {
  GOALS,
  KIND_ORDER,
  MAX_STEPS,
  STEP_KINDS,
  computeImpact,
  contextScore,
  formatMinutes,
  formatNumber,
  formatRange,
  isTrigger,
  processFacts,
  splitIntoSteps,
  spreadMinutes,
  stepId,
  type AuditIntake as Intake,
  type AuditStep,
  type Goal,
  type StepKind,
} from "@/lib/audit-model";
import { AUDIT_TEMPLATES, cloneTemplate } from "@/lib/audit-templates";

export type IntakeStage = "describe" | "steps" | "context";
const STAGES: Array<{ id: IntakeStage; label: string }> = [
  { id: "describe", label: "Describe" },
  { id: "steps", label: "Steps" },
  { id: "context", label: "Context" },
];
const TOOL_SUGGESTIONS = ["Email", "Excel", "Google Sheets", "Slack", "Teams", "HubSpot", "Salesforce", "Notion", "Jira", "Xero", "QuickBooks"];
const FREQUENCY = { day: 5, week: 1, month: 12 / 52 } as const;
type Frequency = keyof typeof FREQUENCY;

/**
 * Guided context intake: three short stages, a live preview of what the inputs unlock, and a
 * structured prompt for Mapper at the end. Nothing leaves the browser until the person submits.
 */
export function AuditIntake({
  initial,
  initialStage,
  returnLabel,
  usedTemplate: startedFromTemplate,
  live,
  busy,
  onSubmit,
  onCancel,
}: {
  initial: Intake;
  /** Reopening from a report lands where the missing detail goes. */
  initialStage?: IntakeStage;
  /** When set, a direct way out (for example back to the report this edit came from). */
  returnLabel?: string;
  usedTemplate: boolean;
  live: boolean;
  busy: boolean;
  onSubmit: (intake: Intake, usedTemplate: boolean) => void;
  onCancel: (stage: IntakeStage) => void;
}) {
  const [intake, setIntake] = useState<Intake>(initial);
  const [stage, setStage] = useState<IntakeStage>(initialStage ?? (initial.steps.length ? "steps" : "describe"));
  const [usedTemplate, setUsedTemplate] = useState(startedFromTemplate);
  const [error, setError] = useState("");
  const [frequency, setFrequency] = useState<Frequency>("week");
  const [frequencyCount, setFrequencyCount] = useState<string>(initial.runsPerWeek != null ? formatNumber(initial.runsPerWeek) : "");
  const [toolDraft, setToolDraft] = useState("");
  const ids = useId();
  const build = intake.mode === "build";
  const impact = useMemo(() => computeImpact(intake), [intake]);
  const score = useMemo(() => contextScore(intake), [intake]);
  const index = STAGES.findIndex(item => item.id === stage);

  function patch(next: Partial<Intake>) {
    setIntake(current => ({ ...current, ...next }));
    setError("");
  }

  function patchStep(id: string, next: Partial<AuditStep>) {
    setIntake(current => ({ ...current, steps: current.steps.map(step => (step.id === id ? { ...step, ...next } : step)) }));
  }

  function moveStep(position: number, offset: -1 | 1) {
    setIntake(current => {
      const steps = [...current.steps];
      const target = position + offset;
      if (target < 0 || target >= steps.length) return current;
      [steps[position], steps[target]] = [steps[target], steps[position]];
      return { ...current, steps };
    });
  }

  function applyTemplate(id: string) {
    const template = AUDIT_TEMPLATES.find(item => item.id === id);
    if (!template) return;
    const next = { ...cloneTemplate(template), mode: intake.mode };
    setIntake(next);
    setFrequency("week");
    setFrequencyCount(next.runsPerWeek != null ? formatNumber(next.runsPerWeek) : "");
    setUsedTemplate(true);
    setError("");
    setStage("steps");
  }

  /** Turn the description into editable steps the first time, without overwriting edits. */
  function draftSteps() {
    const facts = processFacts(intake.description);
    let steps = intake.steps;
    if (!steps.length) {
      steps = splitIntoSteps(intake.description);
      if (facts.totalMinutes && steps.length && steps.every(step => step.minutes == null)) {
        steps = spreadMinutes(steps, facts.totalMinutes);
      }
    }
    const runsPerWeek = intake.runsPerWeek ?? facts.runsPerWeek;
    if (runsPerWeek != null && !frequencyCount) setFrequencyCount(formatNumber(runsPerWeek));
    setIntake(current => ({
      ...current,
      steps,
      title: current.title.trim() || guessTitle(current.description),
      runsPerWeek,
      cycleDays: current.cycleDays ?? facts.cycleDays,
    }));
  }

  function next() {
    if (stage === "describe") {
      if (intake.description.trim().length < 12 && !intake.title.trim()) {
        setError(build ? "Say in a sentence what you want to set up." : "Describe the process in a sentence or two, or pick a template.");
        return;
      }
      draftSteps();
      setStage("steps");
    } else if (stage === "steps") {
      const named = intake.steps.filter(step => step.name.trim());
      if (!build && named.length === 0) {
        setError("Add at least one step, even a rough one.");
        return;
      }
      setIntake(current => ({ ...current, steps: current.steps.filter(step => step.name.trim()) }));
      setStage("context");
    }
    setError("");
    requestAnimationFrame(() => document.getElementById(`${ids}-stage`)?.focus({ preventScroll: false }));
  }

  function back() {
    setError("");
    if (index === 0) onCancel(stage);
    else setStage(STAGES[index - 1].id);
  }

  function submit() {
    if (busy) return;
    const clean = { ...intake, steps: intake.steps.filter(step => step.name.trim()) };
    if (!clean.description.trim() && !clean.steps.length) {
      setError("Add a short description or at least one step first.");
      return;
    }
    onSubmit(clean, usedTemplate);
  }

  function setRuns(count: string, unit: Frequency) {
    setFrequencyCount(count);
    setFrequency(unit);
    const value = Number(count);
    patch({ runsPerWeek: count.trim() && Number.isFinite(value) && value > 0 ? Math.round(value * FREQUENCY[unit] * 100) / 100 : null });
  }

  function addTool(raw: string) {
    const name = raw.trim().replace(/,$/, "").slice(0, 40);
    if (!name || intake.tools.some(tool => tool.toLowerCase() === name.toLowerCase()) || intake.tools.length >= 8) {
      setToolDraft("");
      return;
    }
    patch({ tools: [...intake.tools, name] });
    setToolDraft("");
  }

  function toolKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      addTool(toolDraft);
    } else if (event.key === "Backspace" && !toolDraft && intake.tools.length) {
      patch({ tools: intake.tools.slice(0, -1) });
    }
  }

  const facts = processFacts(intake.description);
  const untimed = intake.steps.filter(step => step.name.trim() && !step.minutes).length;
  const owners = [...new Set(intake.steps.map(step => step.owner.trim()).filter(Boolean))];

  return (
    <section className="audit" aria-labelledby={`${ids}-title`}>
      <header className="audit-head">
        <div>
          <span className="folio">{build ? "Build a workflow" : "Fix a process"} · {index + 1} of 3</span>
          <h1 id={`${ids}-title`}>{build ? "What do you want to set up?" : "Map the process as it runs today"}</h1>
        </div>
        <ol className="audit-stages" aria-label="Progress">
          {STAGES.map((item, position) => (
            <li key={item.id} aria-current={item.id === stage ? "step" : undefined} className={position < index ? "is-done" : ""}>
              <span aria-hidden="true">{position + 1}</span>
              {item.label}
            </li>
          ))}
        </ol>
      </header>

      <div className="audit-grid">
        <div className="audit-main" id={`${ids}-stage`} tabIndex={-1}>
          {stage === "describe" && (
            <div className="audit-stage">
              <label className="field">
                <span>{build ? "Name the workflow" : "What do you call it?"}</span>
                <input
                  value={intake.title}
                  maxLength={80}
                  placeholder={build ? "New client intake" : "Invoice processing"}
                  onChange={event => patch({ title: event.target.value })}
                />
              </label>
              <label className="field">
                <span>{build ? "What should happen, and who is involved?" : "Explain it like you would to a new colleague"}</span>
                <textarea
                  rows={5}
                  value={intake.description}
                  maxLength={1200}
                  placeholder={build
                    ? "When a client signs, collect their brief, set up the project and book a kickoff. Our account manager runs it, a manager approves scope."
                    : "Every week I receive invoices by email, manually enter them into Excel, chase my manager for approval and send them to accounting. It takes four hours."}
                  onChange={event => patch({ description: event.target.value })}
                />
                <small>
                  {facts.totalMinutes || facts.runsPerWeek
                    ? `Picked up: ${[facts.totalMinutes ? `${formatMinutes(facts.totalMinutes)} per run` : "", facts.runsPerWeek ? `${formatNumber(facts.runsPerWeek)}× a week` : ""].filter(Boolean).join(", ")}. You can adjust it next.`
                    : "Mention how long it takes and how often, and Mapper fills those in for you."}
                </small>
              </label>
              <div className="audit-templates">
                <h2>Or start from a template</h2>
                <p>Real-world starting points with example figures. Change them to match yours.</p>
                <ul>
                  {AUDIT_TEMPLATES.map(template => (
                    <li key={template.id}>
                      <button type="button" onClick={() => applyTemplate(template.id)}>
                        <strong>{template.label}</strong>
                        <small>{template.team}</small>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {stage === "steps" && (
            <div className="audit-stage">
              <p className="audit-lead">
                {build
                  ? "List what happens today, if anything. Skip this if you are starting from nothing."
                  : "Check each step. Minutes are hands-on time for one run, not waiting time. Pick what kind of work it is: that is what the estimates use."}
              </p>
              {usedTemplate && <p className="audit-note"><Sparkles aria-hidden="true" />Example figures from the template. Replace them with yours for a sharper report.</p>}
              <datalist id={`${ids}-owners`}>
                {["You", "Manager", ...owners].filter((owner, position, all) => all.indexOf(owner) === position).map(owner => <option key={owner} value={owner} />)}
              </datalist>
              <ol className="step-rows">
                {intake.steps.map((step, position) => (
                  <li key={step.id} className={`step-row kind-${step.kind}`}>
                    <span className="step-index" aria-hidden="true">{position + 1}</span>
                    <label className="step-name">
                      <span className="sr-only">Step {position + 1} name</span>
                      <input value={step.name} maxLength={90} placeholder="What happens" onChange={event => patchStep(step.id, { name: event.target.value })} />
                    </label>
                    <label className="step-owner">
                      <span className="sr-only">Who does step {position + 1}</span>
                      <input value={step.owner} maxLength={40} list={`${ids}-owners`} placeholder="Who" onChange={event => patchStep(step.id, { owner: event.target.value })} />
                    </label>
                    <label className="step-minutes">
                      <span className="sr-only">Minutes for step {position + 1}</span>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={1440}
                        step={5}
                        value={step.minutes ?? ""}
                        placeholder="min"
                        onChange={event => {
                          const value = event.target.value === "" ? null : Math.min(1440, Math.max(0, Math.round(Number(event.target.value))));
                          patchStep(step.id, { minutes: Number.isFinite(value) ? value : null });
                        }}
                      />
                      <i aria-hidden="true">min</i>
                    </label>
                    <label className="step-kind">
                      <span className="sr-only">Kind of work for step {position + 1}</span>
                      <select value={step.kind} onChange={event => patchStep(step.id, { kind: event.target.value as StepKind })}>
                        {KIND_ORDER.map(kind => <option key={kind} value={kind}>{STEP_KINDS[kind].short}</option>)}
                      </select>
                    </label>
                    <label className="step-keep" title="Leave this step as it is">
                      <input type="checkbox" checked={Boolean(step.keep)} onChange={event => patchStep(step.id, { keep: event.target.checked })} />
                      <span>Keep</span>
                    </label>
                    <div className="step-tools">
                      <button type="button" className="control icon-only quiet" aria-label={`Move step ${position + 1} up`} disabled={position === 0} onClick={() => moveStep(position, -1)}><ArrowUp /></button>
                      <button type="button" className="control icon-only quiet" aria-label={`Move step ${position + 1} down`} disabled={position === intake.steps.length - 1} onClick={() => moveStep(position, 1)}><ArrowDown /></button>
                      <button type="button" className="control icon-only quiet" aria-label={`Remove step ${position + 1}`} onClick={() => patch({ steps: intake.steps.filter(item => item.id !== step.id) })}><Trash2 /></button>
                    </div>
                  </li>
                ))}
              </ol>
              <div className="step-actions">
                <button
                  type="button"
                  className="control"
                  disabled={intake.steps.length >= MAX_STEPS}
                  onClick={() => patch({ steps: [...intake.steps, { id: stepId(), name: "", owner: owners[0] ?? "", minutes: null, kind: "work" }] })}
                >
                  <Plus />Add step
                </button>
                {facts.totalMinutes && untimed > 0 && intake.steps.length > 0 ? (
                  <button type="button" className="control quiet" onClick={() => patch({ steps: spreadMinutes(intake.steps, facts.totalMinutes!) })}>
                    Spread your {formatMinutes(facts.totalMinutes)} across steps
                  </button>
                ) : null}
              </div>
              <details className="kind-guide">
                <summary>What the kinds mean</summary>
                <dl>
                  {KIND_ORDER.map(kind => (
                    <div key={kind} className={`kind-${kind}`}><dt><i aria-hidden="true" />{STEP_KINDS[kind].short}</dt><dd>{STEP_KINDS[kind].hint}</dd></div>
                  ))}
                </dl>
              </details>
            </div>
          )}

          {stage === "context" && (
            <div className="audit-stage">
              <p className="audit-lead">A few facts turn the plan into numbers your team can act on. Skip any you do not know.</p>
              <div className="context-grid">
                <fieldset className="field">
                  <legend>How often does it run?</legend>
                  <div className="field-row">
                    <input
                      aria-label="Number of runs"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={500}
                      value={frequencyCount}
                      placeholder="1"
                      onChange={event => setRuns(event.target.value, frequency)}
                    />
                    <select aria-label="Per" value={frequency} onChange={event => setRuns(frequencyCount, event.target.value as Frequency)}>
                      <option value="day">times a workday</option>
                      <option value="week">times a week</option>
                      <option value="month">times a month</option>
                    </select>
                  </div>
                </fieldset>
                <NumberField label="Working days from start to done" value={intake.cycleDays} min={0} max={120} placeholder="5" onChange={cycleDays => patch({ cycleDays })} />
                <NumberField label="Share of items that need fixing (%)" value={intake.errorRatePct} min={0} max={100} placeholder="10" onChange={errorRatePct => patch({ errorRatePct })} />
                <fieldset className="field">
                  <legend>Cost of one hour of staff time</legend>
                  <div className="field-row">
                    <select aria-label="Currency" value={intake.currency} onChange={event => patch({ currency: event.target.value })}>
                      {["$", "€", "£", "CAD", "AUD"].map(currency => <option key={currency} value={currency}>{currency}</option>)}
                    </select>
                    <input
                      aria-label="Hourly cost"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={2000}
                      value={intake.hourlyCost ?? ""}
                      placeholder="45"
                      onChange={event => patch({ hourlyCost: positive(event.target.value, 2000) })}
                    />
                  </div>
                </fieldset>
                <NumberField label="People involved" value={intake.people} min={1} max={500} placeholder="3" onChange={people => patch({ people })} />
                <NumberField label="Setup effort you could spend (hours, optional)" value={intake.setupHours} min={0} max={400} placeholder="6" onChange={setupHours => patch({ setupHours })} />
              </div>
              <div className="field">
                <label htmlFor={`${ids}-tools`}>Tools you use today</label>
                <div className="tag-input">
                  {intake.tools.map(tool => (
                    <span key={tool} className="tag">
                      {tool}
                      <button type="button" aria-label={`Remove ${tool}`} onClick={() => patch({ tools: intake.tools.filter(item => item !== tool) })}><X /></button>
                    </span>
                  ))}
                  <input
                    id={`${ids}-tools`}
                    value={toolDraft}
                    maxLength={40}
                    placeholder={intake.tools.length ? "Add another" : "Type a tool and press Enter"}
                    onChange={event => setToolDraft(event.target.value)}
                    onKeyDown={toolKey}
                    onBlur={() => toolDraft.trim() && addTool(toolDraft)}
                  />
                </div>
                <div className="tag-suggestions">
                  {TOOL_SUGGESTIONS.filter(tool => !intake.tools.includes(tool)).slice(0, 6).map(tool => (
                    <button key={tool} type="button" onClick={() => addTool(tool)}><Plus />{tool}</button>
                  ))}
                </div>
              </div>
              <label className="field">
                <span>What must stay with a person?</span>
                <input value={intake.keepHuman} maxLength={140} placeholder="Approving payments, client conversations" onChange={event => patch({ keepHuman: event.target.value })} />
              </label>
              <fieldset className="field goal-picker">
                <legend>What matters most?</legend>
                <div role="radiogroup">
                  {(Object.keys(GOALS) as Goal[]).map(goal => (
                    <label key={goal} className={intake.goal === goal ? "is-on" : ""}>
                      <input type="radio" name={`${ids}-goal`} value={goal} checked={intake.goal === goal} onChange={() => patch({ goal })} />
                      {GOALS[goal].label}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          )}

          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="audit-nav">
            <span className="audit-nav-start">
              <button type="button" className="control quiet" onClick={back}><ArrowLeft />{index === 0 ? (returnLabel ?? "Cancel") : "Back"}</button>
              {returnLabel && index > 0 && <button type="button" className="control quiet" onClick={() => onCancel(stage)}>{returnLabel}</button>}
            </span>
            {stage === "context" ? (
              <button type="button" className="control primary" disabled={busy} onClick={submit}>
                Build my report<ArrowRight />
              </button>
            ) : (
              <button type="button" className="control primary" onClick={next}>Continue<ArrowRight /></button>
            )}
          </div>
          {stage === "context" && live && <p className="hint-mode">Your answers go to an AI provider to write the plan. Leave out names and sensitive data.</p>}
        </div>

        <aside className="audit-preview" aria-label="What your answers unlock">
          <div className={`context-meter band-${score.band}`}>
            <div className="meter-head">
              <span>Context strength</span>
              <strong>{score.label}</strong>
            </div>
            <div className="meter-track" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score.score} aria-label="Context strength">
              <i style={{ width: `${score.score}%` }} />
            </div>
            {score.next.length > 0 && (
              <ul>{score.next.map(tip => <li key={tip}>{tip}</li>)}</ul>
            )}
          </div>
          <dl className="preview-kpis">
            <div><dt>Hands-on per run</dt><dd>{impact.minutesPerRun ? formatMinutes(impact.minutesPerRun) : "—"}</dd></div>
            <div><dt>Hours a year</dt><dd>{impact.hoursPerYear != null ? formatNumber(impact.hoursPerYear) : "—"}</dd></div>
            <div className="is-accent"><dt>Could reclaim</dt><dd>{impact.savedHoursPerYear ? `${formatRange(impact.savedHoursPerYear)} h` : "—"}</dd></div>
            <div><dt>Handoffs</dt><dd>{impact.steps.length ? impact.handoffs : "—"}</dd></div>
          </dl>
          {impact.minutesPerRun > 0 && (
            <ol className="preview-bars" aria-label="Minutes per step">
              {impact.steps.map(step => (
                <li key={step.id} className={`kind-${step.kind}`}>
                  <span>{step.name}</span>
                  <i style={{ width: `${Math.max(4, step.share * 100)}%` }} aria-hidden="true" />
                  <b>{step.minutes} min</b>
                </li>
              ))}
            </ol>
          )}
          {!impact.ready && <p className="preview-empty">Add minutes to the steps and how often it runs to see yearly time and savings.</p>}
        </aside>
      </div>
    </section>
  );
}

function NumberField({ label, value, min, max, placeholder, onChange }: {
  label: string; value: number | null; min: number; max: number; placeholder: string; onChange: (value: number | null) => void;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        value={value ?? ""}
        placeholder={placeholder}
        onChange={event => onChange(event.target.value === "" ? null : clampNumber(Number(event.target.value), min, max))}
      />
    </label>
  );
}

function positive(raw: string, max: number): number | null {
  if (!raw.trim()) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? Math.min(max, value) : null;
}

function clampNumber(value: number, min: number, max: number): number | null {
  if (!Number.isFinite(value)) return null;
  return Math.min(max, Math.max(min, value));
}

function guessTitle(description: string): string {
  // Skip a sentence that only says what starts the process ("Every week a new client signs").
  const sentences = description.trim().split(/[.!?\n]/).map(sentence => sentence.trim()).filter(Boolean);
  const first = sentences.find(sentence => !isTrigger(sentence)) ?? sentences[0] ?? "";
  const words = first
    .replace(/^(?:every|each|once a)\s+\w+,?\s+/i, "")
    .replace(/^(?:when|whenever|once)\s[^,]+,\s*/i, "")
    .replace(/^(?:i|we)\s+(?:have to\s+|need to\s+)?/i, "")
    .split(/[\s,]+/).slice(0, 5).join(" ");
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "";
}
