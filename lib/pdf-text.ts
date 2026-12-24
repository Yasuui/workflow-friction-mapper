import { Worker } from "node:worker_threads";

/**
 * Text extraction for untrusted PDFs.
 *
 * A PDF far below the upload limit can expand to hundreds of megabytes, and pdf.js then blocks the
 * thread it runs on, so a timer on the same thread cannot stop it. The work runs in a worker that
 * is terminated at a deadline shared by every PDF in the request. The worker gets no environment
 * variables, so a parser bug has no credentials to read.
 */

/** Characters of one attachment the rules and the model read. */
export const MAX_ATTACHMENT_CHARS = 12_000;
export const MAX_PDF_PAGES = 40;
/** Wall-clock budget for all PDFs in one request. */
export const PDF_BUDGET_MS = 5_000;
/** resourceLimits covers the worker's heap but not its buffers, where a decompressed stream lands. */
const MAX_MEMORY_GROWTH_BYTES = 400_000_000;

// Kept as source text so the bundler leaves it alone. `unpdf` is a server external package, so
// it is resolved from node_modules, and the page loop stops as soon as enough text is read.
const WORKER_SOURCE = `
const { parentPort, workerData } = require("node:worker_threads");
(async () => {
  const { getDocumentProxy } = await import("unpdf");
  parentPort.postMessage({ ready: true });
  const pdf = await getDocumentProxy(workerData.bytes, { verbosity: 0, isEvalSupported: false });
  let text = "";
  for (let n = 1; n <= Math.min(pdf.numPages, workerData.maxPages) && text.length < workerData.maxChars; n += 1) {
    const page = await pdf.getPage(n);
    const { items } = await page.getTextContent();
    text += items.map((item) => (item.str || "") + (item.hasEOL ? "\\n" : "")).join("") + "\\n";
  }
  parentPort.postMessage({ text: text.trim().slice(0, workerData.maxChars) });
})().catch(() => parentPort.postMessage({ text: "" }));
`;

export type PdfReader = (dataUrl: string) => Promise<string>;

/** One reader per request: PDFs are read one at a time, once each, inside a shared time budget. */
export function createPdfReader(budgetMs = PDF_BUDGET_MS): PdfReader {
  const cache = new Map<string, Promise<string>>();
  let queue: Promise<unknown> = Promise.resolve();
  let remaining = budgetMs;
  return (dataUrl) => {
    let pending = cache.get(dataUrl);
    if (!pending) {
      pending = queue.then(async () => {
        if (remaining <= 0) return "";
        const began = Date.now();
        const text = await extractPdf(dataUrl, remaining);
        remaining -= Date.now() - began;
        return text;
      });
      queue = pending;
      cache.set(dataUrl, pending);
    }
    return pending;
  };
}

/** Returns "" for anything unreadable, too slow or too large, never an error. */
async function extractPdf(url: string, timeoutMs: number): Promise<string> {
  const match = url.match(/^data:[^,]+;base64,(.+)$/i);
  if (!match) return "";
  const bytes = Uint8Array.from(Buffer.from(match[1], "base64"));
  return new Promise((resolve) => {
    let ready = false;
    let worker: Worker | undefined;
    const baseline = process.memoryUsage.rss();
    const finish = (text: string) => {
      clearTimeout(timer);
      clearInterval(watch);
      void worker?.terminate();
      resolve(text);
    };
    const timer = setTimeout(() => {
      logFailure(ready ? "timeout" : "worker did not start");
      finish("");
    }, timeoutMs);
    const watch = setInterval(() => {
      if (process.memoryUsage.rss() - baseline < MAX_MEMORY_GROWTH_BYTES) return;
      logFailure("memory limit");
      finish("");
    }, 50);
    try {
      worker = new Worker(WORKER_SOURCE, {
        eval: true,
        env: {},
        execArgv: [],
        stdout: true,
        stderr: true,
        resourceLimits: { maxOldGenerationSizeMb: 256 },
        workerData: { bytes, maxPages: MAX_PDF_PAGES, maxChars: MAX_ATTACHMENT_CHARS },
      });
    } catch {
      logFailure("worker did not start");
      return finish("");
    }
    worker.on("message", (message: { ready?: true; text?: string }) => {
      if (message.ready) ready = true;
      else {
        if (!ready) logFailure("parser did not load");
        finish(message.text ?? "");
      }
    });
    worker.on("error", () => {
      logFailure(ready ? "worker crashed" : "worker did not start");
      finish("");
    });
  });
}

// Fixed categories only, so a log line can never carry document text.
function logFailure(reason: "timeout" | "worker did not start" | "parser did not load" | "worker crashed" | "memory limit") {
  console.warn(`[optimize] pdf=${reason.replaceAll(" ", "_")}`);
}

export function isPdfPart(filename: string | undefined, mediaType: string | undefined): boolean {
  const name = (filename ?? "").toLowerCase();
  const media = (mediaType ?? "").toLowerCase();
  return media === "application/pdf" || name.endsWith(".pdf");
}
