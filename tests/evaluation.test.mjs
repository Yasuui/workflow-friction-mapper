import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { cases } from "../evals/cases.mjs";
import { summarize } from "../evals/score.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const summary = summarize();

test("the offline evaluation matches its recorded baseline, known failures included", () => {
  assert.deepEqual(summary, JSON.parse(read("evals/baseline.json")), "run npm run eval, then --update if the change is intended");
});

test("no good reply is rejected by the reply checker", () => {
  assert.deepEqual(summary.guardrails.wronglyRejected, []);
});

test("the published scores are the measured ones", () => {
  const { rules, guardrails } = summary;
  for (const path of ["README.md", "docs/evaluation.md"]) {
    const text = read(path);
    assert.ok(text.includes(`${rules.casesPassed} of ${rules.cases} cases`), `${path}: rules score`);
    assert.ok(text.includes(`${guardrails.caught} of ${guardrails.wrongReplies} wrong replies`), `${path}: checker score`);
  }
});

test("case ids are unique and every case states an expectation", () => {
  assert.equal(new Set(cases.map((item) => item.id)).size, cases.length);
  for (const item of cases) assert.ok(item.abstain || item.must?.length, item.id);
});
