import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cases, conversation } from "../evals/cases.mjs";
import { evaluateGuardrails, evaluateRules, failed, scoreReply, summarize } from "../evals/score.mjs";

/**
 * npm run eval                    rules and reply checker, offline. Exits 1 if they differ from baseline.json
 * npm run eval -- --update        record the current result as the baseline
 * npm run eval:live               the configured model, through a local server. Costs credits
 * npm run eval:live -- --trials 3 repeat every case, because a model does not answer the same way twice
 */
const args = process.argv.slice(2);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);

if (args.includes("--live")) await runLive();
else runOffline();

function runOffline() {
  const baseline = new URL("../evals/baseline.json", import.meta.url);
  const summary = summarize(evaluateRules(), evaluateGuardrails());
  const json = JSON.stringify(summary, null, 2) + "\n";
  console.log(json);
  if (args.includes("--update")) return writeFileSync(baseline, json);
  if (readFileSync(baseline, "utf8") === json) return console.log("Matches evals/baseline.json");
  console.error("Differs from evals/baseline.json. If the change is intended, run: npm run eval -- --update");
  process.exitCode = 1;
}

async function runLive() {
  // Local only: the script never calls the public site.
  const endpoint = `http://127.0.0.1:${option("--port", "3219")}/api/optimize`;
  const trials = Number(option("--trials", "1"));
  const { mode } = await (await fetch(endpoint)).json();
  if (mode !== "live") throw new Error("The server is answering with rules. Start it with a model configured (docs/operations.md).");

  const rows = [];
  let client = 0;
  async function send(intent, messages) {
    const began = Date.now();
    client += 1;
    const response = await fetch(endpoint, {
      method: "POST",
      // The local server limits each client to 8 live requests, so each case is its own client.
      headers: { "Content-Type": "application/json", "x-forwarded-for": `198.51.100.${client % 250}` },
      body: JSON.stringify({ intent, messages }),
      signal: AbortSignal.timeout(65_000),
    });
    const events = (await response.text()).split("\n").filter((line) => line.startsWith("data: {")).map((line) => JSON.parse(line.slice(6)));
    return {
      output: events.filter((event) => event.type === "text-delta").map((event) => event.delta).join(""),
      // A rules answer never counts as a model answer, however good it is.
      live: events.some((event) => event.type === "text-start" && event.id === "live-text"),
      repaired: events.some((event) => event.type === "data-stage" && event.data.stage === "repairing"),
      ms: Date.now() - began,
    };
  }
  const turn = (role, text) => ({ id: crypto.randomUUID(), role, parts: [{ type: "text", text }] });
  function record(id, trial, reply, checks) {
    const row = { id, trial, live: reply.live, repaired: reply.repaired, ms: reply.ms, failures: reply.live ? failed(checks) : ["fallback"] };
    rows.push(row);
    console.log(`${id} #${trial} ${row.failures.length ? `failed: ${row.failures.join(", ")}` : "passed"} (${row.ms} ms${row.repaired ? ", repaired" : ""})`);
  }

  for (let trial = 1; trial <= trials; trial += 1) {
    for (const item of cases) {
      const reply = await send(item.intent, [turn("user", item.text)]);
      record(item.id, trial, reply, scoreReply(item, reply.output));
    }
    const history = [turn("user", conversation.first)];
    history.push(turn("assistant", (await send(conversation.intent, history)).output));
    for (const step of conversation.turns) {
      history.push(turn("user", step.text));
      const reply = await send(conversation.intent, history);
      history.push(turn("assistant", reply.output));
      const planned = /```workflow-report/.test(reply.output);
      record(`${conversation.id}/${step.id}`, trial, reply, {
        rightForm: planned === step.plan, keepsRequest: (step.must ?? []).every((pattern) => pattern.test(reply.output)),
      });
    }
  }

  const times = rows.map((row) => row.ms).sort((a, b) => a - b);
  const result = {
    date: new Date().toISOString().slice(0, 10),
    model: option("--model", "not recorded: pass --model"),
    trials,
    replies: rows.length,
    passed: rows.filter((row) => !row.failures.length).length,
    fallbacks: rows.filter((row) => !row.live).length,
    repaired: rows.filter((row) => row.repaired).length,
    medianMs: times[Math.floor(times.length / 2)],
    rows,
  };
  const out = option("--out", new URL(`../evals/results/live-${result.date}.json`, import.meta.url));
  if (out instanceof URL) mkdirSync(new URL(".", out), { recursive: true });
  writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
  console.log(`${result.passed} of ${result.replies} replies passed, ${result.fallbacks} fell back to rules, ${result.repaired} needed a repair.`);
}
