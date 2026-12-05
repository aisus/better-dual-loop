// The layout: nothing scrolls sideways, every page with its sections closed fits a laptop's window, the pedal
// is the same box on every page, its console holds a line of 44 columns and the cursor in any monospace font
// (the widest common ones, SF Mono and Menlo, are 0.6 em a character).
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { COLUMNS, TALL_CLIP, addClip, connect, start } from "./helpers.ts";
import type { Site } from "./helpers.ts";
import type { Page } from "playwright-core";

let at: Site;
before(async () => (at = await start()));
after(() => at.close());

const HASHES = ["", "#/patcher", "#/drums", "#/midi"];
const measure = (p: Page) =>
  p.evaluate(() => {
    const { scrollWidth, clientWidth, scrollHeight } = document.documentElement;
    const { x, y, width, height } = document.querySelector(".pedal")!.getBoundingClientRect();
    return { wide: scrollWidth > clientWidth, scrollHeight, pedal: [x, y, width, height].map(Math.round).join(" ") };
  });
// The columns of the console's lines (after their 1.5 em mark), at 0.6 em a character; null without a console.
const columns = (p: Page) =>
  p.evaluate(() => {
    const log = document.querySelector(".log");
    if (!log) return null;
    const size = parseFloat(getComputedStyle(log).fontSize);
    return (log.clientWidth - 1.5 * size) / (0.6 * size);
  });

for (const [width, height] of [
  [1024, 768],
  [1366, 640],
  [1536, 730],
  [1920, 947],
  [2560, 1300],
]) {
  test(`${width} x ${height}`, async () => {
    const pedals = new Set();
    for (const hash of HASHES) {
      const p = await at.page(hash, { width, height });
      await p.waitForSelector(hash && hash !== "#/drums" ? ".press" : ".pedal");
      const { wide, scrollHeight, pedal } = await measure(p);
      pedals.add(pedal);
      assert.ok(!wide && scrollHeight <= height, `${hash}: ${scrollHeight} high`);
      const cols = await columns(p);
      assert.ok(cols === null || cols >= COLUMNS + 2, `${hash}: ${cols} columns`);
      if (hash === "#/drums") {
        await connect(p);
        await addClip(p, "1.1", TALL_CLIP);
        await p.waitForSelector(".roll");
        const m = await measure(p);
        pedals.add(m.pedal);
        assert.ok(!m.wide && m.scrollHeight <= height, `a clip of nine rows: ${m.scrollHeight} high`);
      }
      await p.close();
    }
    assert.equal(pedals.size, 1, [...pedals].join(" | "));
  });
}

for (const width of [320, 390, 960]) {
  test(`${width} wide: no scrolling sideways`, async () => {
    for (const hash of HASHES) {
      const p = await at.page(hash, { width, height: 640 });
      assert.ok(!(await measure(p)).wide, hash);
      await p.close();
    }
  });
}
