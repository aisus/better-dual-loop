// The MIDI extractor, without its page: the stock drum patterns in the user's NUX zip or .bin as MIDI
// files.
import { midiFiles } from "../lib/drum/stock.ts";
import { STYLE_LIST } from "../lib/drum/styles.ts";
import { readOfficial } from "../lib/patch/index.ts";
import release from "../release.json";
import { openInput, size } from "./input.ts";
import { makeZip } from "../lib/zip.ts";
import type { AddLine } from "./state/converter.ts";

// The result for the user's `file`: {name, blob}; throws what is wrong with it. `line` as for the
// patcher (patcher.ts).
export async function extractFile(file: File, line: AddLine) {
  const { image } = await openInput(file, line);
  const extracting = line("Extracting the patterns…", "busy");
  const files = midiFiles((await readOfficial(image, release)).resources);
  extracting(`${files.length} patterns, ${STYLE_LIST.length} styles.`, "done");
  const packing = line("Packing the zip…", "busy");
  const blob = new Blob([await makeZip(files)], { type: "application/zip" });
  packing(`Zip packed: ${size(blob.size)}.`, "done");
  return { name: `NUX_DualLoopStereo_drums_${release.official}.zip`, blob };
}
