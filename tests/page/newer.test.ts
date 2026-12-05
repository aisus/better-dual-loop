// The notice while a port to a newer official firmware is underway (release.json's `newer_official`,
// docs/porting.md): on every page, saying what still works, without breaking the layout. The site built
// without it shows none (pages.test.ts).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { eventually, start } from "./helpers.ts";
import type { Site } from "./helpers.ts";

let at: Site;
before(async () => (at = await start({ newer_official: "V2.3.0" })));
after(async () => {
  await at.close();
  assert.deepEqual(at.errors, [], "errors in the browser's console");
});

test("every page names the newer firmware and what still works", { concurrency: true }, async (t) => {
  for (const hash of ["", "#/patcher", "#/drums", "#/midi"]) {
    await t.test(hash || "home", async () => {
      const p = await at.page(hash, { drive: false });
      const text = (await p.innerText(".newer p")).replace(/\s+/g, " ");
      assert.match(text, /^NUX has released firmware V2\.3\.0\. At the moment the mod supports only V2\.2\.0\./);
      assert.match(text, /Already patched pedals work with the drum editor as before\.$/);
      await p.close();
    });
  }
});

test("closed, it stays away until the page is loaded again", async () => {
  const p = await at.page("", { drive: false });
  await p.click('.newer button[aria-label="Close"]');
  assert.equal(await p.locator(".newer").count(), 0);
  await p.click("text=FIRMWARE PATCHER");
  await eventually(async () => (await p.innerText("h1")) === "Firmware patcher", "not on the patcher");
  assert.equal(await p.locator(".newer").count(), 0, "back on another page");
  await p.reload();
  assert.equal(await p.locator(".newer").count(), 1, "back after a reload");
  await p.close();
});

test("nothing scrolls sideways with it, on a laptop or a phone", { concurrency: true }, async (t) => {
  for (const [name, options] of [
    ["laptop", { width: 1366, height: 640 }],
    ["phone", { width: 390, height: 844, mobile: true }],
  ] as const) {
    await t.test(name, async () => {
      const p = await at.page("#/patcher", { drive: false, ...options });
      const wide = await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      assert.equal(wide, false);
      await p.close();
    });
  }
});
