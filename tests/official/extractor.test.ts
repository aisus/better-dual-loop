// The MIDI extractor on the official zips.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { mapNote, mapNumber, notesOf, partFromMidi, readMidi } from "../../lib/drum/midi.ts";
import { midiFiles, readStockPart } from "../../lib/drum/stock.ts";
import { STYLES, cellName, stockPart } from "../../lib/drum/styles.ts";
import { readOfficial } from "../../lib/patch/index.ts";
import { u32 } from "../../lib/patch/firmware.ts";
import { readInput } from "../../lib/zip.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const release = JSON.parse(readFileSync(join(ROOT, "release.json"), "utf8"));
const zipOf = (os: string) => join(ROOT, "firmware", "official", `NUX_DualLoopStereo_FW_V2.2.0_${os}.zip`);
const skip = !existsSync(zipOf("Windows")) || !existsSync(zipOf("macOS"));

const resourcesOf = async (os: string) => {
  const { image } = await readInput(new Uint8Array(readFileSync(zipOf(os))));
  return (await readOfficial(image, release)).resources;
};

test("every stock part, exactly as stored, from both zips", { skip }, async () => {
  const res = await resourcesOf("Windows");
  const files = midiFiles(res);
  assert.equal(files.length, 672);
  assert.deepEqual(midiFiles(await resourcesOf("macOS")), files);
  const byName = new Map(files.map((f) => [f.name.slice(f.name.lastIndexOf("/") + 1), f.bytes]));

  let hits = 0;
  let different = 0; // parts with hits the pedal plays as a closed hat and the import doesn't
  const lengths = new Set();
  for (const meter of [3, 4]) {
    const set = u32(res, meter === 4 ? 0x74 : 0x64);
    assert.equal(u32(res, set), STYLES[meter].length + 1);
    STYLES[meter].forEach(({ name, style }) => {
      const at = set + u32(res, set + 4 + 4 * style);
      assert.equal(String.fromCharCode(...res.subarray(at + 0x44, at + 0x64)).split("\0")[0], name);
      for (let p = 0; p < 16; p++) {
        const part = readStockPart(res, meter, style, p);
        const midi = readMidi(byName.get(`${name}-${meter}4-${cellName(p)}.mid`)!);
        assert.deepEqual(
          midi.notes.map((n) => [n.tick, n.note, n.vel]),
          part.events.map((e) => [e.tick, mapNumber(e.note, part.kit), e.vel]),
        );
        // Back through the editor's import: what the pedal's kit can play as written is unchanged.
        const back = partFromMidi(midi, { meter, ...stockPart(meter, style, p) });
        for (const k of ["tempo", "meter", "beats", "kit"] as const) {
          assert.equal(back.part[k], part[k], `${name} ${k}`);
        }
        assert.equal(back.part.events.length + back.lost.length, part.events.length);
        const sound = (note: number) => (notesOf(part.kit).includes(note) ? note : 22);
        if (part.events.some((e) => mapNote(e.note, part.kit) !== sound(e.note))) different++;
        hits += part.events.length;
        lengths.add(part.beats / meter);
      }
    });
  }
  assert.equal(hits, 68099);
  // The numbers the page names.
  assert.equal(different, 76);
  assert.deepEqual([...lengths].sort(), [4, 8]);
});
