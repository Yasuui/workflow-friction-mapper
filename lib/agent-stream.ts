import type { DocStatus } from "./doc-catalog.ts";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  streamText,
  type LanguageModel,
  type UIMessage,
  type UIMessageStreamWriter,
} from "ai";

/**
 * Streams the agent reply with a guaranteed answer.
 *
 * Live models are tried in order. If one fails before it has written any text, the next is
 * tried, and if every model fails the deterministic demo brief is streamed with a one-line
 * notice, so the person never sees an empty or broken reply. A failure after text has started
 * cannot be replaced cleanly, so it ends the turn with an error the chat shows.
 */

export type LiveAttempt = {
  model: LanguageModel;
  label: string;
  repairInvalid?: boolean;
  /** Provider-specific options, sent only to the provider that understands them. */
  providerOptions?: Record<string, Record<string, string | number | boolean>>;
};

export type AgentStreamOptions = {
  attempts: LiveAttempt[];
  system: string;
  messages: UIMessage[];
  validateReply?: (text: string) => boolean;
  demoReply: () => Promise<string>;
  onModelError?: (label: string, error: unknown) => void;
  delayMs?: number;
  /** Aborts live attempts: the client disconnecting or the route's timeout. */
  abortSignal?: AbortSignal;
  /**
   * The attachment text the server read (decoded files, extracted PDFs). Sent back as a
   * `data-source` part so the browser can check quotes from attachments it cannot parse itself.
   */
  sourceMaterial?: string;
  docs?: DocStatus[];
  /** Runs once the stream has fully ended, however it ended. */
  onDone?: () => void;
  /** One content-free record per request: how the answer was produced and how long it took. */
  onOutcome?: (outcome: StreamOutcome) => void;
};

export type FailureReason = "incomplete" | "invalid" | "empty" | "aborted" | "provider";

export type StreamOutcome = {
  /** live: first draft passed. repaired: the one repair passed. fallback: rules answered. interrupted: failed after text reached the client. */
  outcome: "live" | "repaired" | "fallback" | "interrupted";
  /** The attempt that answered or failed last; "none" when no live model was configured. */
  model: string;
  /** Model generations started, repairs included. */
  generations: number;
  latencyMs: number;
  /** Why the last live attempt failed, as a fixed category. Never the provider's message. */
  reason?: FailureReason;
};

// The fenced JSON brief alone runs 800–1,500 tokens, and reasoning tokens count against this cap.
export const LIVE_MAX_OUTPUT_TOKENS = 6000;
const DEMO_CHUNK_CHARS = 2048;
export const LIVE_FALLBACK_NOTICE = "I couldn’t verify an AI answer. This reply uses rules instead.";

export function streamAgentReply(options: AgentStreamOptions): Response {
  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      try {
        await runAttempts(options, writer);
      } finally {
        options.onDone?.();
      }
    },
  });
  return createUIMessageStreamResponse({ stream });
}

async function runAttempts(options: AgentStreamOptions, writer: UIMessageStreamWriter) {
    let started = false;
    const began = Date.now();
    let generations = 0;
    let model = "none";
    let reason: FailureReason | undefined;
    const report = (outcome: StreamOutcome["outcome"]) =>
      options.onOutcome?.({ outcome, model, generations, latencyMs: Date.now() - began, ...(reason ? { reason } : {}) });
    for (const attempt of options.attempts) {
      const outcome = await pipeLiveAttempt(attempt, options, writer, started);
      started = started || outcome.started;
      generations += outcome.generations;
      model = attempt.label;
      reason = outcome.reason;
      if (outcome.status === "done") return report(outcome.repaired ? "repaired" : "live");
      if (options.abortSignal?.aborted && outcome.status === "failed-early") break;
      if (outcome.status === "failed-midstream") {
        writer.write({ type: "error", errorText: "The reply was interrupted. Try again." });
        return report("interrupted");
      }
    }
    if (options.attempts.length > 0) report("fallback");
    const demo = await options.demoReply();
    const notice = options.attempts.length > 0 ? `${LIVE_FALLBACK_NOTICE} ` : "";
    await writeText(writer, `${notice}${demo}`, { started, delayMs: options.delayMs ?? 0, source: options.sourceMaterial });
}

async function pipeLiveAttempt(
  attempt: LiveAttempt,
  options: AgentStreamOptions,
  writer: UIMessageStreamWriter,
  alreadyStarted: boolean,
): Promise<{ status: "done" | "failed-early" | "failed-midstream"; started: boolean; generations: number; repaired?: boolean; reason?: FailureReason }> {
  let started = alreadyStarted;
  let wroteText = false;
  let generations = 0;
  try {
    const messages = await convertToModelMessages(options.messages);
    const generate = (system: string) => {
      generations += 1;
      if (options.validateReply) stage(writer, generations === 1 ? "drafting" : "repairing");
      return streamText({
        model: attempt.model,
        system,
        messages,
        maxOutputTokens: LIVE_MAX_OUTPUT_TOKENS,
        // The bounded repair below replaces SDK retries for Gemini.
        maxRetries: attempt.repairInvalid ? 0 : 1,
        abortSignal: options.abortSignal,
        providerOptions: attempt.providerOptions,
        onError: () => {
          // Reported through the error chunk below; avoids a duplicate unhandled log.
        },
      });
    };
    const result = generate(options.system);
    // A partial plan cannot be recalled after the first token reaches the client.
    if (options.validateReply) {
      let text = await result.text;
      const reason = await result.finishReason;
      if (reason !== "stop") throw new StreamFailure("incomplete");
      stage(writer, "checking");
      if (!text.trim() || !options.validateReply(text)) {
        if (!attempt.repairInvalid || options.abortSignal?.aborted) throw new StreamFailure("invalid");
        // Retry once from the original input, without replaying untrusted model output.
        const repair = generate(options.system + "\nThe previous draft failed verification. Rebuild the answer from the user input. Check each required action in the visible proposedSteps titles, in order. Use the active intent, distinct actions, a concrete firstMove, no saving or percentage the user did not state, and exactly one complete workflow-report block for a plan.");
        text = await repair.text;
        const repairReason = await repair.finishReason;
        if (repairReason === "stop") stage(writer, "checking");
        if (repairReason !== "stop" || !text.trim() || !options.validateReply(text)) {
          throw new StreamFailure("invalid");
        }
      }
      await writeText(writer, text, { started, delayMs: 0, source: options.sourceMaterial, id: "live-text", docs: options.docs });
      return { status: "done", started: true, generations, repaired: generations > 1 };
    }
    // Hold everything until the first real token, so a model that fails early leaves nothing
    // half-written (no dangling start or text-start) before the next attempt or the demo.
    const pending: Parameters<UIMessageStreamWriter["write"]>[0][] = [];
    for await (const chunk of result.toUIMessageStream({ onError: describeError })) {
      if (chunk.type === "error") throw new Error(chunk.errorText);
      if (chunk.type === "start" && started) continue;
      if (chunk.type === "finish" && wroteText) {
        writeSource(writer, options.sourceMaterial);
        if (options.docs) writer.write({ type: "data-docs", data: options.docs });
      }
      if (!wroteText) {
        pending.push(chunk);
        if (chunk.type !== "text-delta" || !chunk.delta) continue;
        wroteText = true;
        for (const held of pending.splice(0)) {
          if (held.type === "start") started = true;
          writer.write(held);
        }
        continue;
      }
      writer.write(chunk);
    }
    if (!wroteText) throw new StreamFailure("empty");
    return { status: "done", started, generations };
  } catch (error) {
    options.onModelError?.(attempt.label, error);
    const reason: FailureReason = error instanceof StreamFailure ? error.reason : options.abortSignal?.aborted ? "aborted" : "provider";
    return { status: wroteText ? "failed-midstream" : "failed-early", started, generations, reason };
  }
}

class StreamFailure extends Error {
  readonly reason: FailureReason;
  constructor(reason: FailureReason) {
    super(`Model answer failed: ${reason}`);
    this.reason = reason;
  }
}

async function writeText(
  writer: UIMessageStreamWriter,
  text: string,
  { started, delayMs, source, id = "demo-text", docs }: { started: boolean; delayMs: number; source?: string; id?: string; docs?: DocStatus[] },
) {

  if (!started) writer.write({ type: "start" });
  writer.write({ type: "text-start", id });
  // The rule-based brief is already computed, so it ships at once in a few large deltas. A
  // positive delayMs is only for tests that want to observe ordering.
  const size = delayMs > 0 ? 5 : DEMO_CHUNK_CHARS;
  for (let index = 0; index < text.length; index += size) {
    writer.write({ type: "text-delta", id, delta: text.slice(index, index + size) });
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
  writer.write({ type: "text-end", id });
  writeSource(writer, source);
  if (docs) writer.write({ type: "data-docs", data: docs });
  writer.write({ type: "finish" });
}

/**
 * A verified reply is held back until it is complete, which can take a while, so the page is
 * told where it is: drafting, checking the finished draft, or rewriting one that failed. Transient
 * parts never enter the message history, so a failed attempt still leaves nothing half-written.
 */
function stage(writer: UIMessageStreamWriter, value: "drafting" | "checking" | "repairing") {
  writer.write({ type: "data-stage", data: { stage: value }, transient: true });
}

function writeSource(writer: UIMessageStreamWriter, source: string | undefined) {
  if (source) writer.write({ type: "data-source", data: { text: source } });
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
