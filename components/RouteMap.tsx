"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeftRight,
  FileInput,
  ListFilter,
  Network,
  Send,
  FilePenLine,
  ScanEye,
  MousePointer2,
  ArrowRight,
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Lightbulb,
  CircleCheck,
  Copy,
  Download,
  ListChecks,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Wrench,
} from "lucide-react";
import { stepCaption, type AgentReport } from "@/lib/agent-protocol";
import { matchingFix, stepGuide, implementationTip } from "@/lib/guidance";
import {
  addIdea,
  type WorkingPlan,
  type workflowIdeas,
  checklist,
  initialRoute,
  moveStep,
  type RouteStep,
  type setupGuide,
} from "@/lib/route-plan";
import { downloadBriefMarkdown } from "@/lib/brief-export";
import { classifyStep } from "@/lib/n8n-export";
import { Sheet } from "./Sheet";

const stepIcons = {
  fetch: FileInput,
  validate: ListFilter,
  route: Network,
  notify: Send,
  write: FilePenLine,
  review: ScanEye,
  manual: MousePointer2,
};
const stepLabels = {
  fetch: "Collect",
  validate: "Check",
  route: "Assign",
  notify: "Send",
  write: "Record",
  review: "Review",
  manual: "Action",
};
type Panel = "compare" | "list" | "edit" | "add" | "tools" | "save" | null;

export function RouteMap({
  report,
  guide,
  plan,
  savePlan,
  ideas,
  onReturn,
}: {
  report: AgentReport;
  guide: ReturnType<typeof setupGuide>;
  plan?: WorkingPlan;
  savePlan: (plan: WorkingPlan) => void;
  ideas?: ReturnType<typeof workflowIdeas>;
  onReturn: () => void;
}) {
  const { steps, selected, finished } = plan ?? { steps: initialRoute(report), selected: 0, finished: false };
  const [placement, setPlacement] = useState<number | null>(null);
  const [inserted, setInserted] = useState<number | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [draft, edit] = useState("");
  const [status, notify] = useState("");
  const [manual, setManual] = useState("");

  const activeButton = useRef<HTMLButtonElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const active = strip.current?.querySelector<HTMLElement>("[aria-current]");
    const list = active?.closest("ol");
    if (list && active) {
      list.scrollLeft +=
        active.getBoundingClientRect().left -
        list.getBoundingClientRect().left -
        (list.clientWidth - active.offsetWidth) / 2;
    }
  }, [selected, steps.length]);
  const index = steps.findIndex((step) => step.id === selected);
  const current = steps[index];
  if (!current)
    return <p className="empty-map">Describe what starts the process and what happens next to map your steps.</p>;
  const completed = steps.filter((step) => step.done).length;
  const next = [...steps.slice(index + 1), ...steps.slice(0, index)].find((step) => !step.done);
  const adding = panel === "add";
  const issue = report.intent === "create" ? "" : stepCaption(report, current.text);
  const prompt = stepGuide(current.text);
  const detail = implementationTip(report, current.text);

  const original = initialRoute(report);
  const changed = steps.some((step, i) => step.text !== original[i]?.text) || steps.length !== original.length;
  const fix =
    report.intent !== "create" && original.some((s) => s.text === current.text)
      ? matchingFix(
          current.text,
          report.doThis.map((item) => item.action),
        )
      : undefined;
  const suggestion = fix && !steps.some((step) => step.text === fix) ? fix : null;
  const specific = detail !== prompt.tip && detail !== suggestion;
  const context = suggestion || (issue && !changed ? issue : specific ? null : detail);
  const table =
    !specific && prompt.template.includes("\t") ? prompt.template.split("\n").map((row) => row.split("\t")) : null;

  function show(value: Panel) {
    notify("");
    setManual("");
    setPanel(value);
  }
  function update(items: RouteStep[], id = selected, done = false) {
    savePlan({ steps: items, selected: id, finished: done });
    show(null);
  }
  function complete() {
    const updated = steps.map((step) => (step === current ? { ...step, done: true } : step));
    update(updated, next?.id, !next);
    requestAnimationFrame(() => activeButton.current?.focus({ preventScroll: true }));
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify("Copied to clipboard");
    } catch {
      setManual(text);
      notify("Copy blocked. Select the text below.");
    }
  }
  function insert(text: string, after: boolean) {
    const item = { id: after ? Math.max(...steps.map((step) => step.id)) + 1 : selected, text, done: false };
    const items = steps.slice();
    items.splice(index + Number(after), after ? 0 : 1, item);
    update(items, item.id);
  }
  if (ideas) {
    const after = placement !== null && steps.some((s) => s.id === placement) ? placement : selected;
    const previous = steps.findIndex((step) => step.id === after);
    return (
      <section className="idea-space" aria-label="Workflow ideas">
        <div className="idea-controls">
          <label>
            Insert after
            <select value={after} onChange={(e) => setPlacement(Number(e.target.value))}>
              {steps.map((step, i) => (
                <option key={step.id} value={step.id}>
                  {i + 1}. {step.text}
                </option>
              ))}
            </select>
          </label>
          <button className="control" onClick={onReturn}>
            Back to workflow <ArrowRight />
          </button>
        </div>
        <div className="idea-grid">
          {ideas.map((idea) => {
            const existing = steps.find(
              (step) => step.text.trim().toLowerCase() === idea.title.trim().toLowerCase(),
            );
            return (
              <article key={idea.title} className="idea">
                <span className="folio">
                  <Lightbulb />
                  {idea.type}
                </span>
                <h3>{idea.title}</h3>
                <p>{idea.detail}</p>
                {idea.example && <blockquote>{idea.example}</blockquote>}
                {idea.tools.length > 0 && <small>{idea.tools.join(" · ")}</small>}
                <button
                  className="control"
                  disabled={!existing && steps.length >= 20}
                  onClick={() => {
                    if (existing) {
                      update(steps, existing.id);
                      onReturn();
                      return;
                    }
                    const updated = addIdea(steps, after, idea.title);
                    if (updated === steps) return;
                    const added = updated[previous + 1];
                    update(updated, added.id);
                    setPlacement(added.id);
                    setInserted(added.id);
                  }}
                >
                  {existing ? (
                    <>
                      <Check />
                      View step {steps.indexOf(existing) + 1}
                    </>
                  ) : (
                    <>
                      <Plus />
                      Add after step {previous + 1}
                    </>
                  )}
                </button>
              </article>
            );
          })}
        </div>
        <div className="idea-status" role="status">
          {steps.length >= 20
            ? "Your workflow has reached 20 steps."
            : inserted !== null && steps.some((s) => s.id === inserted)
              ? "Step added to your checklist. Choose another idea or return to the workflow."
              : ""}
        </div>
      </section>
    );
  }
  const baseline = report.steps.filter(Boolean);
  const canCompare = baseline.length > 0 && (report.intent !== "create" || changed);
  const same = baseline.length === steps.length && steps.every((s, i) => s.text === baseline[i]);
  const list = (
    <ol className="steps">
      {steps.map((step, i) => {
        const kind = classifyStep(step.text);
        const Icon = stepIcons[kind];
        return (
          <li key={step.id} data-done={step.done} data-kind={kind}>
            <button
              type="button"
              aria-current={step.id === selected ? "step" : undefined}
              onClick={() => update(steps, step.id)}
            >
              <span className="number">{step.done ? <Check aria-label="Completed" /> : <Icon />}</span>
              <span className="node-label">
                {String(i + 1).padStart(2, "0")} · {step.done ? "Done" : stepLabels[kind]}
              </span>
              <span className="node-text">{step.text}</span>
            </button>
            {i < steps.length - 1 && <ChevronRight className="connector" aria-hidden="true" />}
          </li>
        );
      })}
    </ol>
  );
  const copyState = (
    <>
      <span className="notice" role="status">
        {status}
      </span>
      {manual && <textarea readOnly value={manual} aria-label="Text to copy" onFocus={(e) => e.target.select()} />}
    </>
  );
  return (
    <section className="route" aria-label="Interactive workflow">
      <div className="route-nav">
        <div className="route-heading">
          <h3>{changed ? "Edited steps" : report.intent === "create" ? "Your steps" : "Process map"}</h3>
          <span>
            {completed} of {steps.length} done
          </span>
        </div>
        <progress aria-label="Workflow progress" max={steps.length} value={completed} />
        <div ref={strip} className="desktop-steps">
          {list}
        </div>
        <div className="map-actions">
          {canCompare && (
            <button className="control quiet" onClick={() => show("compare")}>
              <ArrowLeftRight />
              Compare
            </button>
          )}
          <button className="control mobile-steps" onClick={() => show("list")}>
            <ListChecks /> Choose a step <ChevronDown />
          </button>
          <button
            disabled={steps.length >= 20}
            className="control quiet"
            onClick={() => {
              edit("");
              show("add");
            }}
          >
            <Plus />
            Add step
          </button>
        </div>
      </div>
      <div className="focus-panel">
        {finished ? (
          <div className="step-body" key="finished">
            <CircleCheck className="finish-mark" />
            <h3 aria-live="polite" tabIndex={-1}>
              You’ve finished all {steps.length} steps.
            </h3>
            <p>Save this run with its checkmarks, or use the same steps again.</p>
            <div className="tool-row">
              <button ref={activeButton} className="control primary" onClick={() => show("save")}>
                Save checklist <Download />
              </button>
              <button
                className="control"
                onClick={() =>
                  update(
                    steps.map((step) => ({ ...step, done: false })),
                    steps[0].id,
                  )
                }
              >
                <RotateCcw />
                Start another run
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="focus-head">
              <span className="folio">
                {current.done ? "Completed" : "Step " + (index + 1) + " of " + steps.length}
              </span>
              <button
                className="control quiet"
                onClick={() => {
                  edit(current.text);
                  show("edit");
                }}
              >
                <Pencil />
                Edit
              </button>
            </div>
            <div className="step-body" key={selected} aria-live="polite">
              <h3>{current.text}</h3>
              {context && <p>{context}</p>}
              {suggestion && steps.length < 20 && (
                <button type="button" className="apply-fix" onClick={() => insert(suggestion, true)}>
                  <Plus />
                  Add fix after this step
                </button>
              )}
              <div className="snippet">
                <div>
                  <strong>{specific ? "How to do it" : "Try this format"}</strong>
                  <button className="control quiet" onClick={() => copy(specific ? detail : prompt.template)}>
                    <Copy />
                    {specific ? "Copy instructions" : "Copy template"}
                  </button>
                </div>
                {table ? (
                  <div className="sample-table">
                    <table aria-label="Sample records">
                      <thead>
                        <tr>
                          {table[0].map((label) => (
                            <th key={label}>{label}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {table.slice(1).map((row, i) => (
                          <tr key={i}>
                            {row.map((value, j) => (
                              <td key={j}>{value}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p>{specific ? detail : prompt.template}</p>
                )}
                {!panel && copyState}
              </div>
            </div>
            <div className="tool-row">
              {!current.done ? (
                <button ref={activeButton} className="control primary" onClick={complete}>
                  <Check />
                  {next ? "Done & continue" : "Complete workflow"}
                </button>
              ) : (
                <button
                  className="control"
                  onClick={() => update(steps.map((s) => (s === current ? { ...s, done: false } : s)))}
                >
                  <RotateCcw />
                  Undo completion
                </button>
              )}
              {current.done && next && (
                <button className="control primary" onClick={() => update(steps, next.id)}>
                  Continue <ArrowRight />
                </button>
              )}
              {guide && (
                <button className="control quiet" onClick={() => show("tools")}>
                  <Wrench />
                  Setup help
                </button>
              )}
            </div>
          </>
        )}
      </div>
      <div className="route-bottom">
        {!finished && (
          <button className="control" onClick={() => show("save")}>
            <Download />
            Save checklist
          </button>
        )}
        <span>{changed ? "Your changes are in this checklist only." : "Select a step to see how to do it."}</span>
      </div>
      {panel && (
        <Sheet
          title={
            {
              compare: "What changes?",
              list: "Choose a step",
              edit: "Edit step",
              add: "Add a step",
              tools: "Setup help",
              save: "Save checklist",
            }[panel]
          }
          close={() => show(null)}
        >
          {panel === "compare" && (
            <>
              <p>
                {same
                  ? "Your checklist still follows the original process. Try one suggested change before your next run."
                  : "Compare the original steps with your working checklist. Select a step to review it."}
              </p>
              <div className="comparison">
                <section>
                  <h3>Original · {baseline.length}</h3>
                  <ol>
                    {baseline.map((text, i) => (
                      <li key={i}>{text}</li>
                    ))}
                  </ol>
                </section>
                {!same && (
                  <section>
                    <h3>Working plan · {steps.length}</h3>
                    <ol>
                      {steps.map((step) => (
                        <li key={step.id}>
                          <button onClick={() => update(steps, step.id)}>{step.text}</button>
                        </li>
                      ))}
                    </ol>
                  </section>
                )}
              </div>
              {suggestion && steps.length < 20 && (
                <section className="compare-fix">
                  <span className="folio">Try after step {index + 1}</span>
                  <h3>{suggestion}</h3>
                  <p>{report.doThis.find((item) => item.action === suggestion)?.why}</p>
                  <button className="control primary" onClick={() => insert(suggestion, true)}>
                    <Plus />
                    Add to checklist
                  </button>
                </section>
              )}
            </>
          )}
          {panel === "list" && list}
          {(panel === "add" || panel === "edit") && (
            <form
              className="sketch"
              onSubmit={(event) => {
                event.preventDefault();
                if (draft.trim()) insert(draft.trim(), adding);
              }}
            >
              <label>
                {adding ? "Insert after step " + (index + 1) : "Step " + (index + 1)}
                <textarea
                  required
                  rows={4}
                  value={draft}
                  maxLength={Math.max(500, current.text.length)}
                  onChange={(event) => edit(event.target.value)}
                />
              </label>
              {!adding && (
                <div className="tool-row">
                  <button
                    className="control"
                    type="button"
                    disabled={!index || draft !== current.text}
                    onClick={() => update(moveStep(steps, index, -1))}
                  >
                    <ArrowUp />
                    Earlier
                  </button>
                  <button
                    className="control"
                    type="button"
                    disabled={index === steps.length - 1 || draft !== current.text}
                    onClick={() => update(moveStep(steps, index, 1))}
                  >
                    <ArrowDown />
                    Later
                  </button>
                  <button
                    className="control quiet"
                    type="button"
                    disabled={steps.length === 1 || draft !== current.text}
                    onClick={() =>
                      update(
                        steps.filter((s) => s !== current),
                        (steps[index + 1] ?? steps[index - 1]).id,
                      )
                    }
                  >
                    <Trash2 />
                    Remove
                  </button>
                </div>
              )}
              <button className="control primary" type="submit" disabled={!draft.trim()}>
                Save step <Check />
              </button>
            </form>
          )}
          {panel === "tools" && guide && (
            <>
              <h3>{guide.tool}</h3>
              <p>{guide.action}</p>
              <a className="control" href={guide.url} target="_blank" rel="noreferrer">
                {guide.tool} guide <ArrowUpRight />
              </a>
              {guide.related && (
                <a className="control" href={guide.related.url} target="_blank" rel="noreferrer">
                  {guide.related.label} <ArrowUpRight />
                </a>
              )}
              {guide.check && <p>{guide.check}</p>}
            </>
          )}
          {panel === "save" && (
            <>
              <p>
                Keep your edits and progress before refining or leaving this page. The original report stays
                unchanged.
              </p>
              <div className="tool-row">
                <button className="control primary" onClick={() => copy(checklist(steps))}>
                  <Copy />
                  Copy checklist
                </button>
                <button className="control" onClick={() => downloadBriefMarkdown(checklist(steps))}>
                  <Download />
                  Markdown
                </button>
              </div>
              {copyState}
              <a
                className="source-link"
                target="_blank"
                rel="noreferrer"
                href="https://www.notion.com/help/import-data-into-notion"
              >
                Import Markdown into Notion <ArrowUpRight />
              </a>
            </>
          )}
        </Sheet>
      )}
    </section>
  );
}
