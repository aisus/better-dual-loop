// The drum page follows the pedal's drive: unplugged, plugged in again, restarted, changed by others. The
// clock stands still but for pass(), which lets the page look at the drive once.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import {
  CLIP,
  OTHER_CLIP,
  addClip,
  cell,
  connect,
  customs,
  eventually,
  give,
  key,
  pass,
  prompt,
  says,
  start,
} from "./helpers.ts";
import type { Site } from "./helpers.ts";
import type { Page } from "playwright-core";

// What comes next, as the console's last line has it.
const EDIT = /^Add a MIDI clip/;
const SAVE = /^Save the changes/;
const RESTART = /^Restart the pedal/;
const WAIT = /^Plug the pedal back in/;
const NONE = "The pedal has no custom patterns.";

let at: Site;
before(async () => (at = await start()));
after(async () => {
  await at.close();
  assert.deepEqual(at.errors, [], "errors in the browser's console");
});

async function drums() {
  const p = await at.page("#/drums", { clock: true });
  await connect(p);
  return p;
}
const next = (p: Page, pattern: RegExp) =>
  eventually(
    async () => pattern.test(await prompt(p)),
    async () => `${pattern}, not: ${await says(p)}`,
  );
const said = (p: Page, text: string) =>
  eventually(
    async () => (await says(p)).includes(text),
    async () => `"${text}", not: ${await says(p)}`,
  );
const gone = (p: Page) => p.evaluate(() => (window.pedal.error = "NotFoundError"));
const back = (p: Page) => p.evaluate(() => (window.pedal.error = null));
const file = (p: Page, name: string, content: string | number[] | null) =>
  p.evaluate(([n, c]) => window.pedal.file(n, c), [name, content] as const);
const status = (p: Page, line: string, entries?: string[]) =>
  p.evaluate(([l, e]) => window.pedal.status(l, e), [line, entries] as const);
async function save(p: Page) {
  await p.click(".key.lit");
  await said(p, "Saved:");
}
// Unplugged and back, whatever happens to the drive in between.
async function replug(p: Page, meanwhile: () => unknown = () => {}) {
  await gone(p);
  await pass(p);
  await next(p, /back in/);
  await meanwhile();
  await back(p);
  await pass(p);
}

describe("the drive", { concurrency: 6 }, () => {
  test("connected, edited, unplugged, plugged in again: what isn't saved stays", async () => {
    const p = await drums();
    await next(p, EDIT);
    await said(p, NONE);
    assert.equal(await key(p), "");
    await addClip(p, "3.2", CLIP);
    await next(p, SAVE);
    assert.equal(await key(p), "Save to the pedal");
    await gone(p);
    await pass(p);
    await next(p, WAIT);
    assert.equal(await key(p), "Reconnect the pedal");
    await addClip(p, "3.3", CLIP);
    assert.equal(await customs(p), 2, "edits while it's gone");
    await back(p);
    await pass(p);
    await next(p, SAVE);
    await said(p, "Connected.");
    assert.equal(await customs(p), 2);
  });

  test("saved: asks for a restart until the pedal has answered", async () => {
    const p = await drums();
    await addClip(p, "3.2", CLIP);
    await addClip(p, "3.3", CLIP);
    await save(p);
    await next(p, RESTART);
    await pass(p);
    await next(p, RESTART);
    await gone(p);
    await pass(p);
    await said(p, "Disconnected.");
    await next(p, /^Restart the pedal and plug it back in/);
    await back(p);
    await pass(p);
    await said(p, "Not restarted yet");
    await next(p, RESTART);
    await replug(p, () => status(p, "OK 2 entries, 2 loaded, 500 bytes", ["4 1 9 OK", "4 1 10 OK"]));
    await next(p, EDIT);
    await said(p, "The pedal has 2 custom patterns.");
    assert.doesNotMatch(await says(p), /Saved:|Not restarted/, "the console starts anew");
    await replug(p);
    await next(p, EDIT);
  });

  test("restarted while the tab was hidden: seen on return, with what was refused", async () => {
    const p = await drums();
    for (const c of ["2.2", "3.2", "3.3"]) await addClip(p, c, CLIP);
    await save(p);
    await p.evaluate(() => window.pedal.hide(true));
    await status(p, "OK 3 entries, 2 loaded, 700 bytes", ["4 1 9 OK", "4 1 10 OK", "4 1 5 BAD beats"]);
    const looks = await p.evaluate(() => window.pedal.looks);
    await pass(p);
    assert.equal(await p.evaluate(() => window.pedal.looks), looks, "no looks while hidden");
    await p.evaluate(() => window.pedal.hide(false));
    await said(p, "refused 1 of 3 patterns");
    assert.equal(await p.locator(".cell.problem").count(), 1);
  });

  test("a save that got lost is asked for again", async () => {
    const p = await drums();
    await addClip(p, "3.2", CLIP);
    await save(p);
    const before = await p.evaluate(() => window.pedal.read("PATTERNS.BIN"));
    await addClip(p, "3.3", CLIP);
    await save(p);
    await replug(p, async () => {
      await file(p, "PATTERNS.BIN", before);
      await status(p, "OK 1 entries, 1 loaded, 300 bytes");
    });
    await next(p, SAVE);
    await said(p, "didn't reach the pedal");
    assert.equal(await customs(p), 2);
  });

  test("patterns changed by others: ours stay if not saved, theirs are taken otherwise", async () => {
    const p = await drums();
    await addClip(p, "3.2", CLIP);
    await save(p);
    await replug(p, () => status(p, "OK 1 entries, 1 loaded, 300 bytes"));
    await said(p, "The pedal has 1 custom pattern.");
    await addClip(p, "3.3", CLIP);
    await replug(p, () => file(p, "PATTERNS.BIN", null));
    await next(p, SAVE);
    await said(p, "Saving replaces them");
    assert.equal(await customs(p), 2);
    await save(p);
    await replug(p, () => status(p, "OK 2 entries, 2 loaded, 500 bytes"));
    await replug(p, async () => {
      await file(p, "PATTERNS.BIN", null);
      await status(p, "NONE");
    });
    await next(p, EDIT);
    assert.equal(await customs(p), 0);
  });

  test("the browser takes its permission back: picking the pedal again keeps ours", async () => {
    const p = await drums();
    await addClip(p, "3.2", CLIP);
    await p.evaluate(() => (window.pedal.error = "NotAllowedError"));
    await pass(p);
    await next(p, /the browser asks again/);
    await back(p);
    await p.getByRole("button", { name: "Reconnect the pedal" }).click();
    await next(p, SAVE);
    assert.equal(await customs(p), 1);
    assert.equal(await p.evaluate(() => window.pedal.picks), 2);
  });

  test("unreadable for a while", async () => {
    const p = await drums();
    await addClip(p, "3.2", CLIP);
    await p.evaluate(() => (window.pedal.error = "NotReadableError"));
    await pass(p);
    await next(p, WAIT);
    await back(p);
    await pass(p);
    await next(p, SAVE);
  });

  test("watched from another page, too", async () => {
    const p = await drums();
    await p.click("nav >> text=LIST");
    await gone(p);
    await pass(p);
    await p.click("nav >> text=PATTERNS");
    await next(p, WAIT);
  });

  test("unplugged in the moment of saving: an error, and nothing is lost", async () => {
    const p = await drums();
    await addClip(p, "3.2", CLIP);
    await gone(p);
    await p.click(".key.lit");
    await said(p, "disconnected");
    assert.equal(await customs(p), 1);
  });

  test("all stock again", async () => {
    const p = await drums();
    await addClip(p, "3.2", CLIP);
    await save(p);
    await replug(p, () => status(p, "OK 1 entries, 1 loaded, 300 bytes"));
    await p.click("text=Revert to stock");
    await p.click(".key.lit");
    await said(p, "Saved: only stock patterns.");
    await replug(p, () => status(p, "NONE"));
    await said(p, NONE);
    await next(p, EDIT);
  });

  test("nothing to save after edits that lead back to what is saved", async () => {
    const p = await drums();
    const saveKey = (is: boolean) =>
      eventually(async () => ((await key(p)) === "Save to the pedal") === is, `save key: ${!is}`);
    await addClip(p, "3.2", CLIP);
    await saveKey(true);
    await p.click("text=Revert to stock");
    await saveKey(false);
    await next(p, EDIT);
    await addClip(p, "3.2", CLIP);
    await save(p);
    await addClip(p, "3.3", CLIP);
    await next(p, SAVE);
    await p.click("text=Revert to stock");
    await next(p, RESTART);
    await saveKey(false);
    await cell(p, "3.2").click();
    await p.click("text=Revert to stock");
    await saveKey(true);
    await give(p, CLIP);
    await saveKey(false);
    assert.equal(await p.innerText(".state"), "Custom, saved");
    await give(p, OTHER_CLIP);
    await saveKey(true);
    assert.equal(await p.innerText(".state"), "Custom, not saved");
    await give(p, [1, 2, 3]);
    await eventually(async () => /Not a MIDI file/.test(await p.innerText(".warnings")), "the clip's error, under it");
    await give(p, CLIP);
    await saveKey(false);
    assert.equal(await p.locator(".warnings").count(), 0, "the error goes with a clip that works");
    const chooser = p.waitForEvent("filechooser");
    await p.getByRole("button", { name: "Replace the MIDI clip" }).click();
    await (await chooser).setFiles({ name: "other.mid", mimeType: "audio/midi", buffer: Buffer.from(OTHER_CLIP) });
    await saveKey(true);
  });
});
