"use client";

import { Sheet } from "./Sheet";
import { LayoutGrid, ArrowRight, Compass, PenLine, Wrench, ArrowUp, BookOpen, ClipboardList as BriefIcon, FileSpreadsheet, GraduationCap, Handshake, ListChecks, Mail, MessagesSquare, Paperclip as ClipIcon, Plus as PlusIcon, UserPlus } from "lucide-react";
import { DocSources } from "./DocSources";
import { ChatGuide } from "./ChatGuide";
import { writingTip } from "@/lib/guidance";
import { Lookout } from "@/components/Lookout";
import { FormEvent, KeyboardEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { FlowMark } from "@/components/FlowMark";
import { StickerAgent, type StickerMood } from "@/components/StickerAgent";
import { BriefCanvas, type Revision } from "@/components/BriefCanvas";
import { AuditIntake, type IntakeStage } from "@/components/AuditIntake";
import { AuditProgress, type AnalysisStage } from "@/components/AuditProgress";
import { auditSummary, emptyIntake, intakeToPrompt, contextScore, type AuditIntake as Intake, type AuditMode } from "@/lib/audit-model";
import { SHOWCASE_DESCRIPTION, SHOWCASE_REPORT, SHOWCASE_TEMPLATE, cloneTemplate } from "@/lib/audit-templates";
import {
  AGENT_GREETING,
  chatIntro,
  walkthroughSteps,
  IDEA_STARTERS,
  PRODUCT_LINE,
  PRODUCT_NAME,
  PRODUCT_SHORT_NAME,
  WORKFLOW_STARTERS,
  inferWorkflowIntent,
  intentLine,
  outboundMessages,
  splitAgentOutput,
  stripIntentToken,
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

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}

const outcomes: Record<string,string> = {
  "Client kickoff": "Collect a brief and agree on a start date.",
  "Study routine": "Turn a lecture into practice questions.",
  Newsletter: "Take one idea from outline to publication.",
  "Data review": "Catch missing and duplicate rows before handoff.",
  "Meeting follow-up": "Turn notes into tasks with owners and deadlines.",
  "Case monitoring": "Flag cases that need attention before a deadline.",
  Onboarding: "Track access, training and overdue tasks.",
};
const exampleIcons: Record<string, typeof BookOpen> = {
  "Client kickoff": Handshake, "Study routine": GraduationCap, Newsletter: Mail,
  "Data review": FileSpreadsheet, "Meeting follow-up": MessagesSquare,
  "Case monitoring": ListChecks, Onboarding: UserPlus,
};

export function WorkflowChat() {
  // A new conversation owns a new transport state. Late finishes cannot repopulate a reset chat.
  const [session, setSession] = useState(0);
  return <Conversation key={session} restart={() => setSession(value => value + 1)} />;
}

const EXAMPLE_ID = "example-invoices";
/** How long the finished checklist stays up before the report opens. */
const FINISH_HOLD_MS = 700;

function stamp(): string {
  return new Date().toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function Conversation({ restart }: { restart: () => void }) {
  const sending = useRef(false);
  // The guided intake replaces the start screen while open; the submitted intake rides along
  // with every report in this conversation so the Impact view can compute from it.
  const [auditDraft, setAuditDraft] = useState<{ intake: Intake; usedTemplate: boolean; stage?: IntakeStage } | null>(null);
  const auditRef = useRef<Intake | null>(null);
  const openOnFinish = useRef(false);
  const [preparing, setPreparing] = useState(false);
  const [retry, setRetry] = useState(false);
  const [draft, setDraft] = useState("");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [error, setError] = useState("");

  const usedExampleRef = useRef(false);
  const [mode, setMode] = useState<"demo" | "live" | "unknown">("unknown");
  // The canvas shows one brief at a time; older briefs in the thread can be reopened by message id.
  const [canvas, setCanvas] = useState<Revision | null>(null);
  const [snapshots, setSnapshots] = useState<Record<string, Revision>>({});
  const [templates, setTemplates] = useState(false);
  const [requestedStep, setRequestedStep] = useState<number>();
  const [reviewing, setReviewing] = useState(false);
  // A submitted intake waits on its own screen, not in the transcript, until the report opens.
  const [analysing, setAnalysing] = useState<Intake | null>(null);
  const [analysisStage, setAnalysisStage] = useState<AnalysisStage>("sending");
  const finishTimer = useRef<number | undefined>(undefined);
  function clearFinishTimer() {
    window.clearTimeout(finishTimer.current);
    finishTimer.current = undefined;
  }
  useEffect(() => clearFinishTimer, []);
  // Intake prompts are long and machine-shaped; the transcript shows a short summary instead.
  const [auditPrompts, setAuditPrompts] = useState<Record<string, Intake>>({});
  const backButton = useRef<HTMLButtonElement>(null);
  function backToChat() {
    setReviewing(false);
    requestAnimationFrame(() => composerRef.current?.focus({preventScroll:true}));
  }
  const [intent, setIntent] = useState<WorkflowIntent | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const pinToBottom = useRef(true);
  const canvasReport = canvas?.report ?? null;

  const { messages, sendMessage, regenerate, status, stop } = useChat({
    transport: CHAT_TRANSPORT,
    onData: (part) => {
      if (part.type !== "data-stage") return;
      const stage = (part.data as { stage?: unknown } | undefined)?.stage;
      if (stage === "drafting" || stage === "checking" || stage === "repairing") setAnalysisStage(stage);
    },
    onError: (failure) => {
      setRetry(true);
      setError(readableChatError(failure));
    },
    onFinish: ({ message, messages: all, isError, isAbort }) => {
      if (isAbort) {
        setRetry(true);
        setError("Reply stopped.");
        return;
      }
      if (isError) return;
      setRetry(false);
      // Whatever came back, the wait is over: a report opens below, anything else reads in chat.
      const source = userSourceOf(all);
      const report = splitAgentOutput(textOf(message), source).report;
      if (!report) {
        setAnalysing(null);
        openOnFinish.current = false;
        return;
      }
      // Show the finished checklist for a beat, so the last step is seen to pass before the report.
      setAnalysisStage("done");
      clearFinishTimer();
      finishTimer.current = window.setTimeout(() => setAnalysing(null), FINISH_HOLD_MS);
      const snapshot: Revision = {
        id: message.id, report, source, usedExample: usedExampleRef.current, createdAt: stamp(),
        ...(auditRef.current ? { audit: auditRef.current } : {}),
      };
      setSnapshots((previous) => ({ ...previous, [message.id]: snapshot }));
      setCanvas(snapshot);
      if (openOnFinish.current) {
        // A guided audit lands straight on its Impact view.
        openOnFinish.current = false;
        setRequestedStep(undefined);
        setReviewing(true);
      }

      captureProductEvent("analysis_completed", {
        ...resultContextFromAgent(report),
        primary_opportunity: report.opportunities.length || report.doThis.length ? "named" : "none",
        used_example: usedExampleRef.current,
      });
    },
  });

  const busy = preparing || status === "submitted" || status === "streaming";
  const hasUser = messages.some((message) => message.role === "user");
  const starting = !hasUser;
  const versions = Object.keys(snapshots);
  const activeVersion = canvas ? versions.indexOf(canvas.id) + 1 : 0;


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
    if (reviewing) return;
    if (starting) logRef.current.scrollTop = 0;
    else if (pinToBottom.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [messages, status, starting, reviewing, snapshots]);

  // Grow the composer with its content, up to the CSS max-height.
  useLayoutEffect(() => {
    const field = composerRef.current;
    if (!field) return;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }, [draft, reviewing, canvas]);

  // Keep shortcuts out of dialogs and text editing.
  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      if (document.querySelector("dialog[open]") || event.defaultPrevented) return;
      if (event.key === "Escape" && reviewing) {
        backToChat();
        return;
      }
      if (event.key === "/" && !event.metaKey && !event.ctrlKey && !event.altKey && !isTypingTarget(event.target)) {
        event.preventDefault();
        if (reviewing) backToChat();
        else composerRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reviewing]);

  // Text arriving means the checked reply is being written out.
  const lastText = messages.length ? textOf(messages[messages.length - 1]) : "";
  const stage: AnalysisStage = status === "streaming" && messages[messages.length - 1]?.role === "assistant" && lastText ? "writing" : analysisStage;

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
    if (busy || sending.current) return;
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

    sending.current = true;
    setPreparing(true);
    try {
      const { parts, note } = await filesToChatParts(files);
      // Never submit an incomplete attachment set without telling the user.
      const problem = note || attachmentBudgetError(messages, parts);
      if (problem) {
        setError(problem);
        return;
      }
      setIntent(resolved);
      setError("");
      setRetry(false);
      setDraft("");
      setPendingFiles([]);
      pinToBottom.current = true;
      const payload = trimmed ? `${intentLine(resolved)}\n${trimmed}` : intentLine(resolved);
      setPreparing(false);
      await sendMessage({ text: payload, files: parts }, { body: { intent: resolved } });
    } catch {
      setError("Couldn’t send this message. Check the attachments and try again.");
    } finally {
      sending.current = false;
      setPreparing(false);
    }
  }

  async function retryLast() {
    if (sending.current || busy) return;
    sending.current = true;
    setRetry(false);
    setError("");
    pinToBottom.current = true;
    try {
      await regenerate({ body: { intent: goal } });
    } catch {
      setRetry(true);
      setError("Couldn’t reconnect. Try again.");
    } finally {
      sending.current = false;
    }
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

  function openBrief(id: string, step?: number) {
    setRequestedStep(step);
    setCanvas(snapshots[id]);
    setReviewing(true);
    requestAnimationFrame(() => backButton.current?.focus({preventScroll:true}));
  }

  function openAudit(auditMode: AuditMode, from?: Intake) {
    captureProductEvent("entry_selected", { entry: auditMode });
    setError("");
    setReviewing(false);
    setAuditDraft({ intake: from ?? emptyIntake(auditMode), usedTemplate: Boolean(from) });
    requestAnimationFrame(() => logRef.current?.scrollTo({ top: 0 }));
  }

  function openExample() {
    captureProductEvent("entry_selected", { entry: "example" });
    const example: Revision = {
      id: EXAMPLE_ID, report: SHOWCASE_REPORT, source: SHOWCASE_DESCRIPTION, usedExample: true,
      createdAt: "Worked example", audit: cloneTemplate(SHOWCASE_TEMPLATE),
    };
    setRequestedStep(undefined);
    setCanvas(example);
    setReviewing(true);
    requestAnimationFrame(() => backButton.current?.focus({ preventScroll: true }));
  }

  function submitAudit(intake: Intake, usedTemplate: boolean) {
    captureProductEvent("intake_submitted", { audit_mode: intake.mode, context_band: contextScore(intake).band, used_template: usedTemplate });
    auditRef.current = intake;
    openOnFinish.current = true;
    const resolved = intake.mode === "build" ? "create" : "improve";
    const prompt = intakeToPrompt(intake);
    setAuditPrompts(current => ({ ...current, [prompt.trim()]: intake }));
    clearFinishTimer();
    setAuditDraft(null);
    setAnalysisStage("sending");
    setAnalysing(intake);
    setReviewing(false);
    requestAnimationFrame(() => logRef.current?.scrollTo({ top: 0 }));
    void submitConversation(prompt, [], resolved);
  }

  function retryAudit() {
    setAnalysisStage("sending");
    openOnFinish.current = true;
    void retryLast();
  }

  /** Back to the intake with what the person entered (or adjusted on the report), at a chosen stage. */
  function editAudit(from: Intake, at: IntakeStage = "steps") {
    if (busy) void stop();
    clearFinishTimer();
    setAnalysing(null);
    setError("");
    setRetry(false);
    openOnFinish.current = false;
    setReviewing(false);
    setAuditDraft({ intake: from, usedTemplate: true, stage: at });
    requestAnimationFrame(() => logRef.current?.scrollTo({ top: 0 }));
  }

  function cancelAudit(stage: IntakeStage) {
    if (auditDraft) captureProductEvent("intake_abandoned", { audit_mode: auditDraft.intake.mode, intake_stage: stage });
    setAuditDraft(null);
    // Leaving an edit started from a report goes back to that report.
    if (hasUser && canvas) {
      setReviewing(true);
      return;
    }
    requestAnimationFrame(() => composerRef.current?.focus({ preventScroll: true }));
  }

  function reset() {
    if (canvasReport) captureProductEvent("analysis_reset", resultContextFromAgent(canvasReport));
    void stop();
    restart();
    requestAnimationFrame(() => document.getElementById("workflow-message")?.focus());
  }

  function onThreadScroll() {
    const el = logRef.current;
    if (!el) return;
    pinToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 72;
  }

  const thread = messages;
  const inferred = inferWorkflowIntent(draft);
  const describesProcess = pendingFiles.length > 0 || /\b(improve|every|we|i spend|too much time|following up|currently|manually|every day|i usually|each day|i have to|then|steps|export)\b/i.test(draft);
  const goal = intent ?? (describesProcess || inferred !== "improve" ? inferred : "create");
  const placeholder = hasUser
    ? mode === "live" ? "Ask a question or change the plan…" : "Add a detail or correction…"
    : "I spend too much time following up after meetings…";

  const attachmentHint = mode === "demo" ? "PDF, TXT, MD, CSV or JSON. Images need AI." : ATTACH_SHORT_HINT;
  const composer = (
    <div className="composer-dock">
      <div className="composer-inner">
        <form className="chat-composer" onSubmit={handleSubmit}>
          {pendingFiles.length > 0 ? (
            <ul className="pending-files" aria-label="Files to attach">
              {pendingFiles.map((file, index) => (
                <li key={`${file.name}-${index}`}>
                  <ClipIcon />
                  <span>{file.name}</span>
                  <button type="button" disabled={preparing} aria-label={`Remove ${file.name}`} onClick={() => { setError(""); setPendingFiles((current) => current.filter((_, itemIndex) => itemIndex !== index)); }}>×</button>
                </li>
              ))}
            </ul>
          ) : null}
          <div className="composer-row">
            <label className="attach-button" title={mode === "demo" ? attachmentHint : ATTACH_HINT}>
              <span className="sr-only">Attach a file. {attachmentHint}</span>
              <input
                disabled={preparing}
                ref={fileRef}
                type="file"
                multiple
                accept={FILE_ACCEPT}
                onChange={(event) => addPendingFiles(event.target.files)}
              />
              <ClipIcon />
            </label>
            <label className="composer-field">
              <span className="sr-only">Message Mapper</span>
              <textarea
                readOnly={preparing}
                id="workflow-message"
                ref={composerRef}
                aria-describedby={starting ? "writing-tip" : undefined}
                rows={starting ? 3 : 1}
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
            {preparing ? <span role="status">Reading files…</span> : busy ? (
              <button className="send-button is-stop" type="button" onClick={() => stop()} aria-label="Stop the reply">
                <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" /></svg>
              </button>
            ) : (
              <button className="send-button" type="submit" aria-label={starting ? "Send" : "Send message"}>
                {starting && <span>Send</span>}
                {starting ? <ArrowRight /> : <ArrowUp />}
              </button>
            )}
          </div>
        </form>
        {error && <p className="form-error" role="alert">{error}</p>}
        {retry && !busy && !draft.trim() && <button type="button" className="control quiet" onClick={retryLast}>Retry last message</button>}
        <div className={`composer-meta ${hasUser ? "is-quiet" : ""}`}>
          {starting && <p id="writing-tip" className="attach-hint" key={goal}>
            {pendingFiles.length ? attachmentHint : draft ? writingTip(draft, goal) : ""}
          </p>}
          {mode !== "demo" && <p className="hint-mode">May go to an AI provider. Leave out sensitive data.</p>}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {templates && <Sheet title="Choose a template" close={() => setTemplates(false)}>
        <p>Choose a sample to start a conversation. You can change the details in chat.</p>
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
          {reviewing && <button className="control primary" ref={backButton} onClick={backToChat}><MessagesSquare/>Back to chat</button>}
          {hasUser && <button type="button" className="ghost-button is-outlined" aria-label="New analysis" onClick={reset}>
            <PlusIcon />
            <span className="label-collapse">New analysis</span>
          </button>}
        </div>
      </header>

      <div className={`studio-panes ${reviewing ? "has-canvas" : hasUser ? "chat-page" : ""}`}>
        <section className="conversation" aria-label="Conversation with Mapper">
          {canvas && <BriefCanvas revision={canvas} version={canvas.id === EXAMPLE_ID ? 1 : activeVersion}
            onRefine={canvas.id === EXAMPLE_ID ? () => openAudit("fix", cloneTemplate(SHOWCASE_TEMPLATE)) : backToChat}
            onSharpen={canvas.id === EXAMPLE_ID ? undefined : editAudit}
            showing={reviewing} requestedStep={requestedStep} onPlanChange={() => setRequestedStep(undefined)}/>}
          <div id="workflow-history" className="thread" hidden={reviewing} ref={logRef} onScroll={onThreadScroll} role="log" aria-live="polite" aria-label="Workflow conversation">
            <div className="thread-inner">
              {analysing ? (
                <AuditProgress
                  intake={analysing}
                  stage={stage}
                  live={mode !== "demo"}
                  error={busy ? "" : error}
                  onStop={() => void stop()}
                  onRetry={retryAudit}
                  onEdit={() => editAudit(analysing)}
                />
              ) : auditDraft ? (
                <AuditIntake
                  key={`${auditDraft.stage ?? "start"}-${auditDraft.intake.title}`}
                  initial={auditDraft.intake}
                  initialStage={auditDraft.stage}
                  usedTemplate={auditDraft.usedTemplate}
                  live={mode !== "demo"}
                  busy={busy}
                  onSubmit={submitAudit}
                  onCancel={cancelAudit}
                  returnLabel={hasUser && canvas ? "Back to report" : undefined}
                />
              ) : starting ? (
                <section className="empty-state" aria-labelledby="empty-title">
                  <div className="empty-head">

                    <h1 id="empty-title">What would you like to make easier?</h1>
                    <p>{AGENT_GREETING}</p>
                  </div>
                  <nav className="entry-paths" aria-label="Ways to start">
                    <button type="button" className="entry-path is-primary" onClick={() => openAudit("fix")}>
                      <span className="entry-icon" aria-hidden="true"><Wrench /></span>
                      <span className="entry-copy">
                        <strong>Fix a frustrating process</strong>
                        <small>Map the steps, time and handoffs. Get a costed plan and KPIs.</small>
                      </span>
                      <span className="entry-meta">About 3 min</span>
                    </button>
                    <button type="button" className="entry-path" onClick={() => openAudit("build")}>
                      <span className="entry-icon" aria-hidden="true"><PenLine /></span>
                      <span className="entry-copy">
                        <strong>Build a workflow from scratch</strong>
                        <small>Design a new process with owners, checks and a first step.</small>
                      </span>
                      <span className="entry-meta">About 2 min</span>
                    </button>
                    <button type="button" className="entry-path" onClick={openExample}>
                      <span className="entry-icon" aria-hidden="true"><Compass /></span>
                      <span className="entry-copy">
                        <strong>Explore a real example</strong>
                        <small>Invoice processing, 4 hours a week, mapped end to end. Try the sliders.</small>
                      </span>
                      <span className="entry-meta">Instant</span>
                    </button>
                  </nav>
                  <p className="entry-divider"><span>or describe it in your own words</span></p>
                  {composer}
                  {!draft.trim() && !pendingFiles.length && <div className="starter-chips">
                    <button type="button" onClick={() => setTemplates(true)}><LayoutGrid/>Browse templates</button>
                  </div>}
                </section>
              ) : null}
              {!analysing && !auditDraft && thread.map((message, index) => {
                const raw = textOf(message);
                const fromAudit = message.role === "user" ? auditPrompts[raw.trim()] : undefined;
                if (fromAudit) {
                  return (
                    <article key={message.id} className="turn user">
                      <div className="turn-body">
                        <button type="button" className="bubble user audit-sent" onClick={() => editAudit(fromAudit)}
                          aria-label={`Edit the inputs for ${fromAudit.title.trim() || "this audit"}`}>
                          <strong>{fromAudit.title.trim() || "Workflow audit"}</strong>
                          <small>{auditSummary(fromAudit)} · Edit inputs</small>
                        </button>
                      </div>
                    </article>
                  );
                }
                const parsed = message.role === "assistant" ? splitAgentOutput(raw) : { prose: raw, report: null, streamingFence: false };
                const visible = parsed.report && !parsed.report.missing.includes("manual-step")
                  ? [...walkthroughSteps(parsed.report), ...(parsed.report.stepTips ?? [])] : [];
                const prose = message.role === "assistant" ? chatIntro(parsed.prose, visible.length > 0, visible) : parsed.prose;
                const isLast = index === thread.length - 1;
                const streamingThis = isLast && message.role === "assistant" && status === "streaming";
                const files = fileNames(message);
                const turnMood: StickerMood = streamingThis ? "streaming" : (parsed.report ? "done" : "idle");
                const report = snapshots[message.id]?.report;
                const docs = message.parts.find(part => part.type === "data-docs");
                return (
                  <article key={message.id} className={`turn ${message.role}`}>
                    {message.role === "assistant" ? (
                      <StickerAgent mood={turnMood} size="sm" />
                    ) : null}
                    <div className="turn-body">
                      {prose || files.length ? (
                        <div className={`bubble ${message.role}`}>
                          {prose ? (
                            streamingThis ? <StreamProse text={prose} caret /> : <p>{prose}</p>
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
                            <strong>Building your plan</strong>
                            <span>Finding a practical first step</span>
                          </span>
                          <span className="thinking-dots" aria-hidden="true"><i /><i /><i /></span>
                        </div>
                      ) : null}
                      {docs?.type === "data-docs" && !streamingThis && !report && <DocSources data={docs.data}/>}
                      {report && !streamingThis && <ChatGuide docs={docs?.type === "data-docs" ? docs.data : undefined} revision={snapshots[message.id]}
                        version={versions.indexOf(message.id)+1} busy={busy} open={step => openBrief(message.id, step)}/>}
                    </div>
                  </article>
                );
              })}
              {waitingForToken && !analysing && !auditDraft ? (
                <article className="turn assistant thinking-turn">
                  <StickerAgent mood="thinking" size="sm" />
                  <div className="bubble assistant thinking-bubble">
                    <span>Reading your workflow</span>
                    <span className="thinking-dots" aria-hidden="true"><i /><i /><i /></span>
                  </div>
                </article>
              ) : null}
            </div>
            {starting && <Lookout />}
          </div>

          {!starting && !reviewing && !analysing && !auditDraft && composer}
        </section>
      </div>
    </>
  );
}
