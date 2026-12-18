import assert from "node:assert/strict";
import { chromium } from "playwright-core";

// Live mode is explicit because it consumes credits. Only use fictional inputs.
const live = process.argv.includes("--live");
const base = live ? "http://127.0.0.1:3219" : "http://127.0.0.1:3220";
assert.equal((await (await fetch(base + "/api/optimize")).json()).mode, live ? "live" : "demo");
const browser = await chromium.launch({channel:"chrome"});
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(10000);
    async function submit(action) {
      const pending = page.waitForResponse(r => r.url() === base + "/api/optimize" && r.request().method() === "POST", {timeout:60000});
      await action();
      const response = await pending;
      assert.equal(response.status(), 200);
      const body = await response.text();
      assert.ok(body.includes("[DONE]"));
      if (live) {
        assert.ok(body.includes('"live-text"') && !body.includes('"demo-text"'), "Expected live model, received fallback");
      }
    }
    async function capture(name) {
      if (process.env.MAPPER_PROOF_DIR) await page.screenshot({path:process.env.MAPPER_PROOF_DIR + "/" + name + "-" + width + ".png"});
    }
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const button = name => page.getByRole("button", { name, exact: true });
    const field = page.getByRole("textbox", {name:"Message Mapper"});
    const map = page.getByRole("region", {name:"Interactive workflow"});
    let posts = 0;
    await page.route("**/api/optimize", async route => {
      if (route.request().method() === "POST" && ++posts === 1) return route.abort();
      return route.continue();
    });
    await page.goto(base, {waitUntil:"networkidle"});
    await button("Browse templates").click();
    await page.getByRole("button",{name:/Client kickoff/}).click();
    await submit(() => button("Retry last message").click());
    await button("Walk me through it").click();
    assert.equal(posts, 2);
    assert.equal(await page.locator(".turn.user").count(), 1);
    await button("Next step").click();
    const current = await page.locator(".chat-guide h3").innerText();
    await capture("chat");
    await field.fill("Keep my unsent draft");
    await button("View workflow").click();
    await map.waitFor();
    assert.equal(await map.locator(".step-body h3").innerText(), current);
    await capture("canvas");
    await button("Edit").click();
    await page.getByRole("dialog").getByRole("textbox").fill("Confirm the kickoff date by email");
    await button("Save step").click();
    await map.getByText("Confirm the kickoff date by email",{exact:true}).last().waitFor();
    await button("Done & continue").click();
    assert.notEqual(await map.locator(".step-body h3").innerText(), "Confirm the kickoff date by email");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.keyboard.press("Escape");
    await field.waitFor();
    assert.equal(await field.inputValue(), "Keep my unsent draft");
    await button("View workflow").click();
    await map.waitFor();
    assert.equal(await map.locator(".step-body h3").innerText(), "Confirm the kickoff date by email");
    await button("Back to chat").click();
    if (live) {
      await field.fill("Explain step 1 in one sentence.");
      await submit(() => field.press("Enter"));
      await page.locator(".turn.assistant").nth(1).waitFor();
      assert.equal(await page.locator(".chat-guide").count(), 1);
    }
    await field.fill("Revise the plan. Collect the brief on Friday. Keep the kickoff date confirmation.");
    await submit(() => field.press("Enter"));
    await page.locator(".chat-guide").nth(1).waitFor();
    if (live) {
      await button("View workflow").last().click();
      await map.waitFor();
      assert.match(await map.innerText(), /friday/i);
      await button("Back to chat").click();
    }
    await button("View workflow").first().click();
    assert.equal(await map.locator(".step-body h3").innerText(), "Confirm the kickoff date by email");
    await button("New analysis").click();
    await button("Browse templates").waitFor();
    assert.equal(await field.inputValue(),"");
    assert.equal(await page.locator(".turn").count(),0);
    assert.deepEqual(errors, []);
    console.log(width, "passed");
    await page.close();
  }
} finally {
  await browser.close();
}
