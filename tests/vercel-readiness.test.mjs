import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

test("uses a standard Next.js build for Vercel", async () => {
  const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));

  assert.equal(packageJson.scripts.dev, "next dev");
  assert.equal(packageJson.scripts.build, "next build");
  assert.equal(packageJson.scripts.start, "next start");
  assert.equal(packageJson.scripts.test, "tsc --noEmit && next build && node --test tests/*.test.mjs");
  assert.equal(packageJson.dependencies.vinext, undefined);
  assert.equal(packageJson.devDependencies.wrangler, undefined);
});

test("removes the unused hosting and API starter surfaces", async () => {
  const removed = [
    ".openai/hosting.json",
    "build/sites-vite-plugin.ts",
    "examples/d1/app/api/notes/route.ts",
    "vite.config.ts",
    "worker/index.ts",
  ];

  for (const path of removed) {
    await assert.rejects(access(new URL(path, root)));
  }
});

test("documents the live product with branded visual evidence", async () => {
  const readme = await readFile(new URL("README.md", root), "utf8");

  assert.match(readme, /https:\/\/workflow-friction-mapper\.vercel\.app/);
  assert.match(readme, /docs\/screenshots\/social-card\.png/);
  assert.match(readme, /docs\/screenshots\/planner-1440\.jpg/);
  assert.match(readme, /docs\/screenshots\/checklist\.jpg/);
  assert.match(readme, /docs\/screenshots\/planner-390\.jpg/);
  assert.match(readme, /docs\/screenshots\/planner-834\.jpg/);
  assert.match(readme, /## How it works/);
  assert.match(readme, /demo mode/i);
  assert.match(readme, /Workflow text is never sent to PostHog/);
  assert.match(readme, /gpt-5-mini/);
  assert.doesNotMatch(readme, /entirely in your browser/i);
  assert.doesNotMatch(readme, /No tracking/);
});
