"use client";

import { Sheet } from "./Sheet";
import { LayoutGrid, X, History, ArrowRight, ArrowUp, BookOpen, ClipboardList as BriefIcon, FileSpreadsheet, GraduationCap, Handshake, Lightbulb, ListChecks, Mail, MessagesSquare, Paperclip as ClipIcon, Plus as PlusIcon, Route, ScanSearch, SlidersHorizontal, UserPlus } from "lucide-react";
import { QuickStart } from "./QuickStart";
import { writingTip } from "@/lib/guidance";
import { Lookout } from "@/components/Lookout";
import { FormEvent, KeyboardEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { FlowMark } from "@/components/FlowMark";
import { StickerAgent, type StickerMood } from "@/components/StickerAgent";
import { BriefCanvas, type Revision } from "@/components/BriefCanvas";
import {
  AGENT_GREETING,
  IDEA_STARTERS,
  PRODUCT_LINE,
  PRODUCT_NAME,
  PRODUCT_SHORT_NAME,
  WORKFLOW_INTENTS,
  WORKFLOW_STARTERS,
  briefKicker,
  inferWorkflowIntent,
  intentLine,
  outboundMessages,
  splitAgentOutput,
  stepIsFriction,
  stripIntentToken,
  type AgentReport,
  type WorkflowIntent,
} from "@/lib/agent-protocol";
import { ATTACH_HINT, ATTACH_SHORT_HINT, FILE_ACCEPT, MAX_FILES, attachmentBudgetError, filesToChatParts } from "@/lib/chat-attachments";
import {
  acquisitionSource,
  captureProductEvent,
  resultContextFromAgent,
} from "@/lib/product-analytics";

// The intent travels per request in sendMessage's body, so the transport holds no component state.
const CHAT_TRANSPORT = new DefaultChatTransport({
  api: "/api/optimize",
  prepareSendMessagesRequest: ({ id, messages, body, trigger, messageId }) => ({
    body: { ...body, id, messages: outboundMessages(messages), trigger, messageId },
  }),
});

const GREETING_MESSAGE: UIMessage = {
  id: "agent-greeting",
  role: "assistant",
  parts: [{ type: "text", text: AGENT_GREETING }],
};

function textOf(message: UIMessage): string {
  return message.parts
    .filter((part): part is { type: "text"; text: string } => part.type === "text")
    .map((part) => stripIntentToken(part.text))
    .join("\n");
}

/** The API answers rejected requests with { error }; the transport surfaces that body as the message. */
// Everything the person supplied, used to check that a "fact" in a brief quotes their own
// material: typed text, text attachments decoded here, and attachment text (including PDFs) the
// server read and returned as a data-source part.
function userSourceOf(messages: UIMessage[]): string {
  const chunks: string[] = [];
  for (const message of messages) {
    for (const part of message.parts) {
      if (message.role === "user" && part.type === "text") chunks.push(part.text);
      else if (message.role === "user" && part.type === "file") chunks.push(decodeTextDataUrl(part.url, part.mediaType));
      else if (part.type === "data-source") chunks.push(readSourcePart(part.data));
    }
  }
  return chunks.filter(Boolean).join("\n\n");
}

function readSourcePart(data: unknown): string {
  const text = (data as { text?: unknown } | null)?.text;
  return typeof text === "string" ? text : "";
}

function decodeTextDataUrl(url: string, mediaType: string): string {
  const match = /^data:([^;,]+)?(;base64)?,([\s\S]*)$/.exec(url);
  if (!match || !/^(text\/|application\/json)/.test(mediaType)) return "";
  try {
    if (!match[2]) return decodeURIComponent(match[3]);
    const bytes = Uint8Array.from(atob(match[3]), (char) => char.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return "";
  }
}

const MODE_LABEL = { live: "Live model", demo: "Rule-based · no AI", unknown: "Engine unknown" } as const;
const MODE_SHORT = { live: "Live", demo: "Rules", unknown: "…" } as const;
const MODE_HINT = {
  live: "Replies come from the live model, then are checked against what you shared",
  demo: "Replies are deterministic rules grounded in what you share. No AI call, and images cannot be read",
  unknown: "Could not confirm which engine is answering",
} as const;

function readableChatError(failure: Error): string {
  try {
    const parsed = JSON.parse(failure.message) as { error?: unknown };
    if (typeof parsed.error === "string" && parsed.error) return parsed.error;
  } catch {
    // Not a JSON error body; fall through to the generic message.
  }
  return "Mapper could not finish that reply. Try again, or start a new conversation.";
}

function fileNames(message: UIMessage): string[] {
  return message.parts
    .filter((part): part is { type: "file"; filename?: string; mediaType: string; url: string } => part.type === "file")
    .map((part) => part.filename ?? "attachment");
}

function StreamProse({ text, caret }: { text: string; caret?: boolean }) {
  // Each streamed delta becomes its own span so only new tokens animate.
  // State is adjusted during render (not in an effect) to avoid a second paint per token.
  const [stream, setStream] = useState(() => ({ committed: text, chunks: text ? [text] : [] }));
  if (stream.committed !== text) {
    const continues = Boolean(text) && text.startsWith(stream.committed);
    const delta = continues ? text.slice(stream.committed.length) : "";
    setStream({
      committed: text,
      chunks: !text ? [] : continues ? [...stream.chunks, delta] : [text],
    });
  }
  const { chunks } = stream;

  return (
    <p>
      {chunks.map((chunk, index) => (
        <span key={index} className="token-rise">{chunk}</span>
      ))}
      {caret ? <span className="stream-caret" aria-hidden="true" /> : null}
    </p>
  );
}

function briefSummary(report: AgentReport): string {
  const steps = report.intent === "create" && report.proposedSteps.length ? report.proposedSteps : report.steps;
  const parts = [`${steps.length} ${steps.length === 1 ? "step" : "steps"}`];
  if (report.intent !== "create") {
    const flagged = steps.filter((step) => stepIsFriction(report, step)).length;
    parts.push(`${flagged} with friction`);
  }
  if (report.doThis.length) parts.push(`${report.doThis.length} ${report.doThis.length === 1 ? "action" : "actions"}`);
  return parts.join(" · ");
}

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}

const intentIcons = {create: Route, improve: SlidersHorizontal, diagnose: ScanSearch};
const outcomes: Record<string,string> = {
  "Client kickoff": "Collect a brief and agree on a start date.",
  "Study routine": "Turn a lecture into practice questions.",
  Newsletter: "Take one idea from outline to publication.",
  "Data review": "Catch missing and duplicate rows before handoff.",
  "Meeting follow-up": "Turn notes into tasks with owners and deadlines.",
  "Case monitoring": "Flag cases that need attention before a deadline.",
  Onboarding: "Track access, training and overdue tasks.",
};
const exampleIcons: Record<string, typeof Route> = {
  "Client kickoff": Handshake, "Study routine": GraduationCap, Newsletter: Mail,
  "Data review": FileSpreadsheet, "Meeting follow-up": MessagesSquare,
  "Case monitoring": ListChecks, Onboarding: UserPlus,
};

export function WorkflowChat() {
  const [sketch, setSketch] = useState(false);
  const [draft, setDraft] = useState("");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [error, setError] = useState("");

  const usedExampleRef = useRef(false);
  const [mode, setMode] = useState<"demo" | "live" | "unknown">("unknown");
  // The canvas shows one brief at a time; older briefs in the thread can be reopened by message id.
  const [canvas, setCanvas] = useState<Revision | null>(null);
  const [snapshots, setSnapshots] = useState<Record<string, Revision>>({});
  const [templates, setTemplates] = useState(false);
  const [refining, setRefining] = useState(false);
  const refineButton = useRef<HTMLButtonElement>(null);
  function refine() {
    setRefining(true);
  }
  function collapse() {
    setRefining(false);
    requestAnimationFrame(() => refineButton.current?.focus());
  }
  const [historyOpen, setHistoryOpen] = useState(false);
  const [intent, setIntent] = useState<WorkflowIntent | null>(null);
  const [exampleDraft, setExampleDraft] = useState("");
  const logRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const pinToBottom = useRef(true);
  const canvasReport = canvas?.report ?? null;

  const { messages, sendMessage, setMessages, status, stop } = useChat({
    messages: [GREETING_MESSAGE],
    transport: CHAT_TRANSPORT,
    onError: (failure) => setError(readableChatError(failure)),
    onFinish: ({ message, messages: all, isError, isAbort }) => {
      if (isError || isAbort) return;
      const source = userSourceOf(all);
      const report = splitAgentOutput(textOf(message), source).report;
      if (!report) return;
      const snapshot = { id: message.id, report, source, usedExample: usedExampleRef.current, createdAt: new Date().toLocaleString(undefined, {
        month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
      }) };
      setSnapshots((previous) => ({ ...previous, [message.id]: snapshot }));
      setCanvas(snapshot);
      setRefining(false);
      setHistoryOpen(mode !== "demo");
      captureProductEvent("analysis_completed", {
        ...resultContextFromAgent(report),
        primary_opportunity: report.opportunities.length || report.doThis.length ? "named" : "none",
        used_example: usedExampleRef.current,
      });
    },
  });

  const busy = status === "submitted" || status === "streaming";
  const hasUser = messages.some((message) => message.role === "user");
  const showIntentPicker = !hasUser;
  const versions = Object.keys(snapshots);
  const activeVersion = canvas ? versions.indexOf(canvas.id) + 1 : 0;
  const latest = activeVersion === versions.length;

  useEffect(() => {
    captureProductEvent("mapper_viewed", { acquisition_source: acquisitionSource() });
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/optimize")
      .then((response) => response.json())
      .then((data: { mode?: string }) => {
        if (!cancelled) setMode(data.mode === "live" || data.mode === "demo" ? data.mode : "unknown");
      })
      .catch(() => {
        if (!cancelled) setMode("unknown");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!logRef.current) return;
    // The empty state reads top-down; a conversation follows its newest turn.
    if (showIntentPicker) logRef.current.scrollTop = 0;
    else if (pinToBottom.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [messages, status, showIntentPicker, historyOpen]);

  useLayoutEffect(() => {
    if (refining) composerRef.current?.focus({ preventScroll: true });
  }, [refining]);

  // Grow the composer with its content, up to the CSS max-height.
  useLayoutEffect(() => {
    const field = composerRef.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }, [draft, refining, canvas]);

  // Keep shortcuts out of dialogs and text editing.
  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if (document.querySelector("dialog[open]") || event.defaultPrevented) return;
      if (event.key === "Escape" && refining && !busy) {
        collapse();
        return;
      }
      if (event.key === "Escape" && historyOpen) {
        setHistoryOpen(false);
        refineButton.current?.focus();
        return;
      }
      if (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey && !isTypingTarget(event.target)) {
        event.preventDefault();
        if (canvas && latest) refine();
        else composerRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [historyOpen, refining, busy, canvas, latest]);

  const waitingForToken = useMemo(() => {
    if (status === "submitted") return true;
    if (status !== "streaming") return false;
    const last = messages[messages.length - 1];
    if (!last || last.role !== "assistant") return true;
    return !splitAgentOutput(textOf(last)).prose;
  }, [status, messages]);

  function addPendingFiles(fileList: FileList | null) {
    if (!fileList?.length) return;
    // The picker clears its live FileList before React may run the updater.
    const selected = Array.from(fileList);
    setError("");
    setPendingFiles((current) => {
      const next = [...current];
      for (const file of selected) {
        if (next.length >= MAX_FILES) break;
        if (!next.some((item) => item.name === file.name && item.size === file.size)) next.push(file);
      }
      return next;
    });
    if (fileRef.current) fileRef.current.value = "";
  }

  async function submitConversation(text: string, files: File[], resolved = goal) {
    const trimmed = text.trim();
    if (!trimmed && files.length === 0) {
      setError("Add a short description of the workflow first.");
      captureProductEvent("analysis_validation_failed", { reason: "missing_description" });
      return;
    }
    if (mode === "demo" && files.some((file) => file.type.startsWith("image/") || /\.(png|jpe?g|gif|webp)$/i.test(file.name))) {
      setError("Rules can’t read images. Remove the image and paste its text instead.");
      return;
    }

    const { parts, note } = await filesToChatParts(files);
    // Check the combined size before clearing the composer, so the person can remove a file.
    const budgetError = attachmentBudgetError(messages, parts);
    if (budgetError) {
      setError(budgetError);
      return;
    }
    setIntent(resolved);
    setError(note);
    if (exampleDraft && trimmed === exampleDraft) { usedExampleRef.current = true; }
    setExampleDraft("");
    setDraft("");
    setPendingFiles([]);
    pinToBottom.current = true;
    if (canvas) setHistoryOpen(true);
    const payload = trimmed ? `${intentLine(resolved)}\n${trimmed}` : intentLine(resolved);
    await sendMessage({ text: payload, files: parts }, { body: { intent: resolved } });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    void submitConversation(draft, pendingFiles);
  }

  function handleComposerKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (busy) return;
      void submitConversation(draft, pendingFiles);
    }
  }

  function chooseIntent(next: WorkflowIntent) {
    if (next !== intent && draft === exampleDraft) setDraft("");
    if (next !== intent) setExampleDraft("");
    setIntent(next);
    setError("");
    composerRef.current?.focus();
  }

  function openBrief(id: string) {
    setRefining(false);
    setCanvas(snapshots[id]);
    setHistoryOpen(false);
    requestAnimationFrame(() => refineButton.current?.focus({preventScroll:true}));
  }

  function reset() {
    if (canvasReport) captureProductEvent("analysis_reset", resultContextFromAgent(canvasReport));
    stop();
    setMessages([GREETING_MESSAGE]);
    setDraft("");
    setPendingFiles([]);
    setError("");

    usedExampleRef.current = false;
    setRefining(false);
    setCanvas(null);
    setSnapshots({});
    setHistoryOpen(false);
    setIntent(null);
    setExampleDraft("");
    pinToBottom.current = true;
    requestAnimationFrame(() => composerRef.current?.focus());
  }

  function onThreadScroll() {
    const el = logRef.current;
    if (!el) return;
    pinToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 72;
  }

  // The greeting's guidance lives in the empty state, so the thread starts at the first real turn.
  const thread = messages.filter((message) => message.id !== GREETING_MESSAGE.id);
  const inferred = inferWorkflowIntent(draft);
  const describesProcess = pendingFiles.length > 0 || /\b(we|currently|manually|every day|i usually|each day|i have to|then|steps|export)\b/i.test(draft);
  const goal = intent ?? (describesProcess || inferred !== "improve" ? inferred : "create");
  const selectedIntent = WORKFLOW_INTENTS.find((item) => item.id === goal);
  const placeholder = hasUser
    ? mode === "live" ? "Ask about this workflow or add a constraint…" : "Add a detail or correction…"
    : selectedIntent?.placeholder ?? "What are you trying to do?";

  const starters = goal === "create" ? IDEA_STARTERS : WORKFLOW_STARTERS;
  const attachmentHint = mode === "demo" ? "PDF, TXT, MD, CSV or JSON. Images need AI." : ATTACH_SHORT_HINT;
  const composer = (
    <div className="composer-dock">
      {canvas && <div className="followup-meta">
        <span role="status">{busy ? "Updating your plan…" : `Version ${activeVersion} · ${versions.length > 1 ? "Earlier plans in History" : "Try “30 minutes, 4 times a week”"}`}</span>
        {!busy && <button className="control icon-only" type="button" aria-label="Close composer" onClick={collapse}><X/></button>}
      </div>}
      <div className="composer-inner">
        <form className="chat-composer" onSubmit={handleSubmit}>
          {pendingFiles.length > 0 ? (
            <ul className="pending-files" aria-label="Files to attach">
              {pendingFiles.map((file, index) => (
                <li key={`${file.name}-${index}`}>
                  <ClipIcon />
                  <span>{file.name}</span>
                  <button type="button" aria-label={`Remove ${file.name}`} onClick={() => { setError(""); setPendingFiles((current) => current.filter((_, itemIndex) => itemIndex !== index)); }}>×</button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="composer-row">
            <label className="attach-button" title={mode === "demo" ? attachmentHint : ATTACH_HINT}>
              <span className="sr-only">Attach a file. {attachmentHint}</span>
              <input
                ref={fileRef}
                type="file"
                multiple
                accept={FILE_ACCEPT}
                onChange={(event) => addPendingFiles(event.target.files)}
              />
              <ClipIcon />
            </label>
            {showIntentPicker && <button className="prompt-help" type="button" onClick={() => setSketch(true)}><Lightbulb /> Guide me</button>}
            <label className="composer-field">
              <span className="sr-only">Message Mapper</span>
              <textarea
                id="workflow-message"
                ref={composerRef}
                aria-describedby={showIntentPicker ? "writing-tip" : undefined}
                rows={showIntentPicker ? 3 : 1}
                value={draft}
                maxLength={4000}
                placeholder={placeholder}
                onChange={(event) => {
                  setDraft(event.target.value);
                  if (event.target.value.trim()) setError("");
                }}
                onKeyDown={handleComposerKey}
              />
            </label>
            {busy ? (
              <button className="send-button is-stop" type="button" onClick={() => stop()} aria-label="Stop the reply">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" /></svg>
              </button>
            ) : (
              <button className="send-button" type="submit" aria-label={showIntentPicker ? "Make plan" : "Send message"}>
                {showIntentPicker && <span>Make plan</span>}
                {showIntentPicker ? <ArrowRight /> : <ArrowUp />}
              </button>
            )}
          </div>
        </form>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        <div className={`composer-meta ${hasUser ? "is-quiet" : ""}`}>
          {showIntentPicker && <p id="writing-tip" className="attach-hint" key={goal}>
            {pendingFiles.length ? attachmentHint : draft && draft === exampleDraft ? "Edit this example or choose Make plan to try it as written." : writingTip(draft, goal)}
          </p>}
          {mode !== "demo" && <p className="hint-mode">May go to an AI provider. Leave out sensitive data.</p>}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {templates && <Sheet title="Choose a template" close={() => setTemplates(false)}>
        <p>Start with sample data. You can refine the plan after it opens.</p>
        {mode !== "demo" && <p>Only the sample goes to the AI provider.</p>}
        {[...IDEA_STARTERS, ...WORKFLOW_STARTERS].map((item, index) => {
          const Icon = exampleIcons[item.label] ?? BookOpen;
          const target = item.analyticsLabel ? (item.label === "Data review" || item.label === "Case monitoring" ? "diagnose" : "improve") : "create";
          return <div className="template-row" key={item.label}>
            {(index === 0 || index === IDEA_STARTERS.length) && <h3>{index === 0 ? "Personal & client work" : "Team operations"}</h3>}
            <button type="button" disabled={busy} onClick={() => {
              setTemplates(false);
              usedExampleRef.current = true;
              void submitConversation(item.prompt, [], target);
            }}><Icon/><span><strong>{item.label}</strong><small>{outcomes[item.label]}</small></span><ArrowRight/></button>
          </div>;
        })}
      </Sheet>}
      {sketch && <QuickStart intent={goal} existing={draft} close={() => setSketch(false)} apply={(value) => {
        setIntent(goal);
        setDraft(value);
        setExampleDraft("");
        setError("");
        setSketch(false);
        requestAnimationFrame(() => composerRef.current?.focus());
      }} />}
      <header className="app-chrome">
        <Link className="wordmark" href="/">
          <span className="mark" aria-hidden="true"><FlowMark /></span>
          <span className="wordmark-copy">
            <strong>{PRODUCT_SHORT_NAME}</strong>
            <small>{PRODUCT_NAME}</small>
          </span>
          <span className="sr-only">{PRODUCT_LINE}</span>
        </Link>
        <div className="chrome-actions">
          <span className={`mode-badge is-${mode}`} title={MODE_HINT[mode]}>
            <i aria-hidden="true" />
            <span className="label-long">{MODE_LABEL[mode]}</span>
            <span className="label-short" aria-hidden="true">{MODE_SHORT[mode]}</span>
          </span>
          {canvas && latest && !refining && !busy && (
            <button className="control primary refine-fab" ref={refineButton} onClick={refine} title="Refine workflow (/)">
              <MessagesSquare/>{draft || pendingFiles.length ? "Resume draft" : "Refine"}
            </button>
          )}
          {canvas && <button type="button" className="ghost-button is-outlined" aria-controls="workflow-history"
            aria-expanded={historyOpen} onClick={() => {pinToBottom.current=true; setHistoryOpen(!historyOpen);}}>
            <History/> History
          </button>}
          {hasUser && <button type="button" className="ghost-button is-outlined" aria-label="New analysis" onClick={reset}>
            <PlusIcon />
            <span className="label-collapse">New analysis</span>
          </button>}
        </div>
      </header>

      <div className={`studio-panes ${canvas ? "has-canvas" : ""}`}>
        <section className="conversation" aria-label="Conversation with Mapper">
          {canvas && <BriefCanvas revision={canvas} version={activeVersion} onRefine={latest ? refine : () => openBrief(versions[versions.length-1])}/>}
          <div id="workflow-history" className="thread" hidden={Boolean(canvas && !historyOpen)} ref={logRef} onScroll={onThreadScroll} role="log" aria-live="polite" aria-label="Workflow conversation">
            <div className="thread-inner">
              {showIntentPicker ? (
                <section className="empty-state" aria-labelledby="empty-title">
                  <div className="empty-head">

                    <h1 id="empty-title">What’s your workflow?</h1>
                    <p>{AGENT_GREETING}</p>
                  </div>
                  <div className="intent-cards" role="group" aria-label="Choose a goal">
                    {WORKFLOW_INTENTS.map((card) => {
                      const Icon = intentIcons[card.id];
                      return (
                      <button key={card.id} type="button"
                        className={`intent-card ${goal === card.id ? "is-selected" : ""}`}
                        aria-pressed={goal === card.id}
                        onClick={() => chooseIntent(card.id)}>
                        <Icon />{card.title}
                      </button>
                    );})}
                  </div>
                  {composer}
                  {(!draft.trim() || draft === exampleDraft) && (
                    <div className="sample-row">
                      <p className="sample-label">Try an editable example</p>
                      <div className="starter-chips">
                        {!draft.trim() && !pendingFiles.length && <button type="button" onClick={() => setTemplates(true)}><LayoutGrid/>All templates</button>}
                        {starters.map((starter) => {
                          const Icon = exampleIcons[starter.label] ?? BookOpen;
                          return (
                          <button key={starter.label} type="button" onClick={() => {
                            if (starter.analyticsLabel) {
                              captureProductEvent("example_selected", { example_label: starter.analyticsLabel });
                            }
                            setIntent(goal);
                            setDraft(starter.prompt);
                            setExampleDraft(starter.prompt);
                            setError("");
                            composerRef.current?.focus();
                          }}>
                            <Icon />{starter.label}
                          </button>
                        );})}
                      </div>
                    </div>
                  )}
                </section>
              ) : null}
              {thread.map((message, index) => {
                const raw = textOf(message);
                const parsed = message.role === "assistant" ? splitAgentOutput(raw) : { prose: raw, report: null, streamingFence: false };
                const isLast = index === thread.length - 1;
                const streamingThis = isLast && message.role === "assistant" && status === "streaming";
                const files = fileNames(message);
                const turnMood: StickerMood = streamingThis ? "streaming" : (parsed.report ? "done" : "idle");
                const report = snapshots[message.id]?.report;
                return (
                  <article key={message.id} className={`turn ${message.role}`}>
                    {message.role === "assistant" ? (
                      <StickerAgent mood={turnMood} size="sm" />
                    ) : null}
                    <div className="turn-body">
                      {parsed.prose || files.length ? (
                        <div className={`bubble ${message.role}`}>
                          {parsed.prose ? (
                            streamingThis ? <StreamProse text={parsed.prose} caret /> : <p>{parsed.prose}</p>
                          ) : null}
                          {files.length > 0 ? (
                            <ul className="message-files">
                              {files.map((name) => <li key={name}><ClipIcon />{name}</li>)}
                            </ul>
                          ) : null}
                        </div>
                      ) : null}
                      {streamingThis && parsed.streamingFence ? (
                        // The prose is done but the brief is still arriving; keep the wait visible.
                        <div className="brief-chip is-pending" role="status">
                          <span className="brief-chip-icon" aria-hidden="true"><BriefIcon /></span>
                          <span className="brief-chip-copy">
                            <strong>Drafting the brief</strong>
                            <span>Mapping steps, friction and first moves</span>
                          </span>
                          <span className="thinking-dots" aria-hidden="true"><i /><i /><i /></span>
                        </div>
                      ) : null}
                      {report && !streamingThis ? (
                        <button
                          type="button"
                          className={`brief-chip ${canvas?.id === message.id ? "is-active" : ""}`}
                          disabled={busy} onClick={() => openBrief(message.id)}
                        >
                          <span className="brief-chip-icon" aria-hidden="true"><BriefIcon /></span>
                          <span className="brief-chip-copy">
                            <strong>Version {versions.indexOf(message.id)+1} · {briefKicker(report.intent)}</strong>
                            <span>{briefSummary(report)}</span>
                          </span>
                          <span className="brief-chip-cta">{canvas?.id === message.id ? "Viewing" : "Open →"}</span>
                        </button>
                      ) : null}
                    </div>
                  </article>
                );
              })}
              {waitingForToken ? (
                <article className="turn assistant thinking-turn">
                  <StickerAgent mood="thinking" size="sm" />
                  <div className="bubble assistant thinking-bubble">
                    <span>Reading your workflow</span>
                    <span className="thinking-dots" aria-hidden="true"><i /><i /><i /></span>
                  </div>
                </article>
              ) : null}
            </div>
            {showIntentPicker && <Lookout />}
          </div>

          {canvas && !latest ? (
            <div className="past-revision">Viewing version {activeVersion}. Your edits are kept in this tab.
              <button type="button" className="control primary" onClick={()=>openBrief(versions[versions.length-1])}>Return to latest <ArrowRight/></button>
            </div>
          ) : !showIntentPicker && (!canvas || refining || busy) && composer}
        </section>
      </div>
    </>
  );
}
