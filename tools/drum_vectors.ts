// The drum patterns' shared test file for the pedal (tests/unit/drum-vectors.ts): writes
// <out>/PATTERNS.BIN, the STATUS.TXT the mod must write for it (<out>/STATUS-expected.TXT), a copy
// with a broken CRC (<out>/crc/PATTERNS.BIN, expected: patterns BAD crc, every part stock) and the
// list of what each cell must play (<out>/CELLS.TXT).
//
//   node tools/drum_vectors.ts build/drum [room]      (room: the mod's patterns-room, 125416)
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readPatterns, statusText } from "../lib/drum/patterns.ts";
import { CASES, RELEASE, vectors } from "../tests/unit/drum-vectors.ts";

const [out, roomArg = "125416"] = process.argv.slice(2);
if (!out) {
  console.error("usage: node tools/drum_vectors.ts <out dir> [room]");
  process.exit(2);
}
const room = Number(roomArg);
const file = vectors();
mkdirSync(join(out, "crc"), { recursive: true });
writeFileSync(join(out, "PATTERNS.BIN"), file);
writeFileSync(join(out, "STATUS-expected.TXT"), statusText(readPatterns(file, room), { release: RELEASE, room }));
const broken = file.slice();
broken[broken.length - 1] ^= 0xff;
writeFileSync(join(out, "crc", "PATTERNS.BIN"), broken);
const cells = CASES.map(
  ([e, verdict, plays]) =>
    `${e.meter}/4 style ${e.style} cell ${(e.part >> 2) + 1}.${(e.part & 3) + 1}  ${verdict.padEnd(13)} ${plays}`,
);
writeFileSync(join(out, "CELLS.TXT"), cells.join("\n") + "\n");
console.log(`${out}/PATTERNS.BIN: ${file.length} bytes, ${CASES.length} entries`);
console.log(cells.join("\n"));
