// The page in a browser: navigation, the patcher, the MIDI extractor, adding clips.
//   npm run test:page      (one file: node --test tests/page/pages.test.ts)
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import JSZip from "jszip";
import { sha256 } from "../../lib/patch/index.ts";
import { readInput } from "../../lib/zip.ts";
import {
  CLIP,
  FOREIGN_CLIP,
  OFFICIAL,
  addClip,
  cell,
  connect,
  customs,
  eventually,
  key,
  says,
  start,
} from "./helpers.ts";
import type { Site } from "./helpers.ts";
import type { Page } from "playwright-core";

let at: Site;
before(async () => (at = await start()));
after(async () => {
  await at.close();
  assert.deepEqual(at.errors, [], "errors in the browser's console");
});

const heading = (p: Page) => p.innerText("h1");
const lit = async (p: Page) => (await p.innerText("nav [aria-current]")).replace(/\s+/g, " ");
const noFirmware = !Object.values(OFFICIAL).every(existsSync) && "no official firmware";

describe("the page", { concurrency: 4 }, () => {
  test("the pages, their addresses and titles", { concurrency: true }, async (t) => {
    for (const [hash, h1, title, button] of [
      ["", "Better Dual Loop", "Better Dual Loop", "MOD LIST"],
      ["#/patcher", "Firmware patcher", "Firmware patcher · Better Dual Loop", "FIRMWARE PATCHER"],
      ["#/drums", "Drum patterns", "Drum patterns · Better Dual Loop", "DRUM PATTERNS"],
      ["#/midi", "MIDI extractor", "MIDI extractor · Better Dual Loop", "DRUM PATTERNS"],
      ["#/nonsense", "Better Dual Loop", "Better Dual Loop", "MOD LIST"],
    ]) {
      await t.test(hash || "home", async () => {
        const p = await at.page(hash);
        assert.deepEqual([await heading(p), await p.title(), await lit(p)], [h1, title, button]);
        assert.equal(await p.locator(".newer").count(), 0, "no notice of a newer official firmware");
        await p.close();
      });
    }
  });

  test("the MIDI extractor leads back to the drums, by its red button and by the browser's back", async () => {
    const p = await at.page("#/drums");
    await p.click('.note a[href="#/midi"]');
    await eventually(async () => (await heading(p)) === "MIDI extractor", "not on the extractor");
    assert.equal(await p.getAttribute("nav [aria-current]", "aria-current"), "true"); // red; the page's own is "page"
    await p.click("nav [aria-current]");
    await eventually(async () => (await heading(p)) === "Drum patterns", "not back");
    assert.ok(await p.evaluate(() => document.activeElement!.matches("nav [aria-current=page]")), "keeps the focus");
    await p.goBack();
    await eventually(async () => (await heading(p)) === "MIDI extractor", "no history");
    await p.close();
  });

  test("the mod list describes the selected mod", async () => {
    const p = await at.page("");
    await p.click(".row >> nth=1");
    assert.equal(await p.getAttribute(".row >> nth=1", "aria-pressed"), "true");
    assert.equal(await p.locator(".row[aria-pressed=true]").count(), 1);
    assert.match(await p.innerText(".note"), /^SPLIT: INHERIT DRUMS/);
    await p.click("text=STRENGTH +1");
    assert.deepEqual(
      await p.locator(".row.on").allInnerTexts(),
      ["SPLIT: INHERIT DRUMS", "STRENGTH +1"],
      "a step with its parent",
    );
    await p.close();
  });

  // --- The patcher and the extractor ------------------------------------------------------------------------

  async function convert(p: Page, path: string) {
    const [download] = await Promise.all([
      p.waitForEvent("download", { timeout: 60000 }),
      p.setInputFiles("#file", path),
    ]);
    await eventually(
      async () => (await says(p)).includes("Download started."),
      () => says(p),
    );
    return { name: download.suggestedFilename(), bytes: new Uint8Array(readFileSync(await download.path())) };
  }

  test("the patcher makes the pinned image, as a zip and as a .bin", { skip: noFirmware }, async () => {
    const p = await at.page("#/patcher");
    await p.waitForSelector(".prompt");
    for (const path of [OFFICIAL.Windows, OFFICIAL.bin]) {
      const { name, bytes } = await convert(p, path);
      const { image } = await readInput(bytes);
      assert.equal(await sha256(image), at.release.output_sha256, path);
      assert.ok(name.includes(at.release.version), name);
      assert.ok(!(await p.isVisible("text=MIDI-DFU")), "the flashing steps stay closed");
    }
    await p.click("nav >> text=LIST");
    await p.click("nav >> text=PATCHER");
    await eventually(async () => (await key(p)) === "Download again", "the result is kept");
    await p.close();
  });

  test("the MIDI extractor makes a file per pattern", { skip: noFirmware }, async () => {
    const p = await at.page("#/midi");
    const { name, bytes } = await convert(p, OFFICIAL.Windows);
    assert.equal(name, `NUX_DualLoopStereo_drums_${at.release.official}.zip`);
    const files = Object.values((await JSZip.loadAsync(bytes)).files).filter((f) => !f.dir);
    assert.equal(files.length, 672);
    await p.close();
  });

  test("both refuse another file and ask again", { concurrency: true }, async (t) => {
    for (const hash of ["#/patcher", "#/midi"]) {
      await t.test(hash, async () => {
        const p = await at.page(hash);
        await p.waitForSelector(".prompt");
        await p.setInputFiles("#file", { name: "x.bin", mimeType: "", buffer: Buffer.alloc(1000) });
        await eventually(
          async () => /Not the official/.test(await says(p)),
          () => says(p),
        );
        assert.ok(await p.isVisible(".prompt"));
        await p.close();
      });
    }
  });

  test("a click anywhere on the screen chooses the file, a dragged file lights it up", async () => {
    const p = await at.page("#/patcher");
    await p.waitForSelector(".press");
    const [chooser] = await Promise.all([
      p.waitForEvent("filechooser"),
      p.click(".screen", { position: { x: 200, y: 200 } }),
    ]);
    assert.ok(chooser);
    const drag = (type: string) =>
      p.evaluate((type) => {
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(new File(["x"], "x"));
        document.body.dispatchEvent(new DragEvent(type, { bubbles: true, dataTransfer }));
      }, type);
    await drag("dragenter");
    await eventually(() => p.isVisible(".pedal.over"), "not lit");
    await drag("dragleave");
    await eventually(async () => !(await p.isVisible(".pedal.over")), "still lit");
    await p.close();
  });

  // --- Clips ------------------------------------------------------------------------------------------------

  const drop = (p: Page, selector: string) =>
    p.evaluate(
      ([selector, bytes]) => {
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(new File([Uint8Array.from(bytes)], "clip.mid"));
        for (const type of ["dragenter", "dragover", "drop"]) {
          const event = new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer });
          document.querySelector(selector)!.dispatchEvent(event);
        }
      },
      [selector, [...CLIP]] as const,
    );

  test("only the box takes a dropped clip, for the selected cell", async () => {
    const p = await at.page("#/drums");
    await connect(p);
    await cell(p, "4.4").click();
    await drop(p, ".box button");
    await eventually(async () => (await customs(p)) === 1, "not added");
    assert.match(await p.innerText(".panel"), /^Strength 4, variation 4\s+Custom, not saved/);
    await cell(p, "1.1").click();
    for (const elsewhere of ["body", ".cell", ".screen", "h1"]) await drop(p, elsewhere);
    await p.waitForTimeout(100);
    assert.equal(await customs(p), 1);
    await drop(p, ".box");
    await eventually(async () => (await customs(p)) === 2, "not added");
    await drop(p, ".box .roll");
    await p.waitForTimeout(100);
    assert.equal(await customs(p), 2, "replaced");
    await p.close();
  });

  test("another style comes in 4/4 if it has it", async () => {
    const p = await at.page("#/drums");
    await connect(p);
    const style = 'select[aria-label="Style"]';
    const meter = 'select[aria-label="Time signature"]';
    await p.selectOption(meter, "3");
    await p.selectOption(style, { label: "POP-1" });
    assert.equal(await p.inputValue(meter), "4", "from 3/4 to a style of both");
    await p.selectOption(style, { label: "BLUES" });
    assert.equal(await p.inputValue(meter), "3", "a style of 3/4 only");
    await p.selectOption(style, { label: "ROCK-1" });
    assert.equal(await p.inputValue(meter), "4", "and back");
    await p.close();
  });

  test("a clicked cell keeps the focus", async () => {
    const p = await at.page("#/drums");
    await connect(p);
    await cell(p, "2.2").focus();
    await p.keyboard.press("Enter");
    assert.deepEqual(
      await p.evaluate(() => ["aria-label", "aria-pressed"].map((a) => document.activeElement!.getAttribute(a))),
      ["2.2: Stock", "true"],
    );
    await p.close();
  });

  test("notes the kit has no sound for are rows by number, and warned about", async () => {
    const p = await at.page("#/drums");
    await connect(p);
    await addClip(p, "1.1", FOREIGN_CLIP);
    await p.waitForSelector(".roll");
    assert.deepEqual(
      (await p.locator(".note.lost").allTextContents()).map((s: string) => s.trim()),
      ["61", "58", "34", "33", "23"],
    );
    assert.match(await p.innerText(".warnings"), /General MIDI.*\n.*23, 33, 34, 58, 61\./);
    await p.close();
  });

  test("unsaved patterns stay on the other pages, and leaving asks", async () => {
    const p = await at.page("#/drums");
    await connect(p);
    await addClip(p, "1.1", CLIP);
    await p.click("nav >> text=PATCHER");
    await eventually(async () => (await heading(p)) === "Firmware patcher", "not on the patcher");
    await p.goBack();
    await eventually(async () => (await heading(p)) === "Drum patterns", "not back");
    assert.equal(await customs(p), 1);
    await p.click("nav >> text=LIST");
    let asked = false;
    p.on("dialog", (d) => {
      asked = d.type() === "beforeunload";
      d.accept();
    });
    await p.reload();
    assert.ok(asked);
    await p.close();
  });

  test("a browser that can't write to a drive (Firefox, Safari) says so", async () => {
    const p = await at.page("#/drums", { drive: false, picker: false });
    await p.waitForSelector(".log li");
    assert.match(await says(p), /needs Chrome or Edge/);
    assert.equal(await p.getByRole("button", { name: "Connect", exact: true }).count(), 0);
    await p.close();
  });
});
