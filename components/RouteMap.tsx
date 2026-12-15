"use client";

import { useRef, useState } from "react";
import { stepCaption, type AgentReport } from "@/lib/agent-protocol";
import { checklist, initialRoute, moveStep, type RouteStep } from "@/lib/route-plan";
import { downloadBriefMarkdown } from "@/lib/brief-export";

function SymbolMark({ text, done }: { text: string; done: boolean }) {
  const path = done ? "M4 12l5 5L20 6" :
    /check|review|verify|test/i.test(text) ? "M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6M7 10l2 2 4-4" :
    /send|publish|email|notify/i.test(text) ? "M2 10 22 2l-8 20-3-9-9-3Zm9 3L22 2" :
    /retry|remind|repeat|follow/i.test(text) ? "M4 11a8 8 0 1 1 2 7M4 5v6h6M12 7v5l4 2" :
    /write|draft|answer|record/i.test(text) ? "M4 16 17 3l4 4L8 20l-5 1 1-5Zm10-10 4 4M13 20h8" :
    "M3 6h7l2 3h9v11H3zM6 3h6l2 3h5";
  return <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={path}/></svg>;
}

export function RouteMap({ report }: { report: AgentReport }) {
  const [steps, setSteps] = useState(() => initialRoute(report));
  const [selected, select] = useState(0);
  const track = useRef<HTMLOListElement>(null);
  const nextId = useRef(steps.length);
  const [draft, edit] = useState<string | null>(null);
  const [adding, add] = useState(false);
  const [status, notify] = useState("");
  const [manual, setManual] = useState(false);
  const index = steps.findIndex((step) => step.id === selected);
  const current = steps[index];
  if (!current) return null;
  const issue = report.intent === "create" ? "" : stepCaption(report, current.text);
  const completed = steps.filter((step) => step.done).length;
  const next = [...steps.slice(index + 1), ...steps.slice(0,index)].find((step) => !step.done);
  const original = initialRoute(report);
  const changed = steps.some((step, i) => step.text !== original[i]?.text) || steps.length !== original.length;
  function update(items: RouteStep[], active = selected) {
    setSteps(items);
    select(active);
    requestAnimationFrame(() => track.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest", inline: "center" }));
    notify("");
    setManual(false);
    edit(null);
    add(false);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(checklist(steps));
      notify("Copied with progress");
    } catch {
      setManual(true);
      notify("Select and copy the checklist below.");
    }
  }
  return (
    <section className="route" aria-label="Interactive workflow">
      <div className="chart">
        <div className="chart-head">
          <span className="folio">{changed ? "Edited route" : report.intent === "create" || report.proposedSteps.some((s,i) => s !== report.steps[i]) ? "Suggested route" : "Current process"}</span>
          <span aria-live="polite">{completed} of {steps.length} complete</span>
          <progress max={steps.length} value={completed} aria-label="Workflow progress" />
        </div>
        <ol ref={track} className="stations">
          {steps.map((step, i) => {
            const flagged = report.intent !== "create" && stepCaption(report, step.text);
            return (
              <li key={step.id}>
                <button type="button" disabled={draft !== null} aria-pressed={step.id === selected}
                  data-done={step.done} title={step.text} onClick={() => select(step.id)}>
                  <span className="station"><SymbolMark text={step.text} done={step.done} /></span>
                  <small>{String(i+1).padStart(2,"0")} {flagged ? "· Review" : step.done ? "· Done" : ""}</small>
                  <strong>{step.text}</strong>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      {draft === null ? (
        <div className="station-detail">
          <div aria-live="polite">
            <span className="folio">Step {index+1} / {steps.length}</span>
            <h3>{current.text}</h3>
            {issue && <p>Check this step · {issue}</p>}
          </div>
          <div className="route-tools">
            <label><input type="checkbox" checked={current.done} onChange={() => {
              update(steps.map((s) => s === current ? { ...s, done: !s.done } : s));
            }}/> Done</label>
            <button onClick={() => edit(current.text)}>Edit</button>
            <button disabled={steps.length >= 20} onClick={() => { add(true); edit(""); }}>+ Step</button>
            {next && next !== current && <button className="next-stop" onClick={() => update(steps,next.id)}>Next open step →</button>}
          </div>
        </div>
      ) : (
        <form className="station-detail" onSubmit={(event) => {
          event.preventDefault();
          if (!draft.trim()) return;
          const item = { id: adding ? nextId.current++ : selected, text: draft.trim(), done: false };
          const items = steps.slice();
          items.splice(index + Number(adding), adding ? 0 : 1, item);
          update(items, item.id);
        }}>
          <label className="step-input">{adding ? "Insert after this step" : "Edit step"}
            <textarea autoFocus required maxLength={Math.max(500,current.text.length)} value={draft} onChange={(event) => edit(event.target.value)} />
          </label>
          <div className="route-tools">
            <button disabled={!draft.trim()} type="submit">Save</button>
            <button type="button" onClick={() => update(steps)}>Cancel</button>
            {!adding && <>
              <button type="button" disabled={!index || draft !== current.text} onClick={() => update(moveStep(steps,index,-1))}>Earlier</button>
              <button type="button" disabled={index === steps.length-1 || draft !== current.text} onClick={() => update(moveStep(steps,index,1))}>Later</button>
              <button type="button" disabled={steps.length === 1} onClick={() => update(steps.filter((s) => s !== current), (steps[index+1] ?? steps[index-1]).id)}>Remove</button>
            </>}
          </div>
        </form>
      )}
      <div className="route-foot">
        <button onClick={copy}>Copy checklist</button>
        <button onClick={() => downloadBriefMarkdown(checklist(steps))}>Markdown for Notion ↓</button>
        <span role="status">{status || (changed ? "Edits apply to the checklist only. Save before refining." : "Save as Markdown before leaving or refining.")}</span>
      </div>
      {manual && <textarea readOnly aria-label="Checklist to copy" value={checklist(steps)} onFocus={(event) => event.target.select()} />}
    </section>
  );
}
