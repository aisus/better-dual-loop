// The picture encoder and decoder (tools/bmp.ts): the RLE records the firmware is known to read,
// and the mod's committed pictures, which must come out of the encoder byte for byte.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { GREY_RAMP, decodeBmp, indexed, makeBmp4Rle, makeBmp8Rle } from "../../tools/bmp.ts";

const IMAGES = join(import.meta.dirname, "..", "..", "mod", "images");

// A fixed sequence of pseudo-random numbers (a linear congruential generator).
function random(seed: number) {
  return (n: number) => (seed = (seed * 1103515245 + 12345) % 2 ** 31) % n;
}

test("RLE4: rows come back, in records shaped like the vendor's", () => {
  const rand = random(1);
  for (const w of [1, 2, 7, 64, 255, 301]) {
    const rows = Array.from({ length: 9 }, () => Array.from({ length: w }, () => [0, 0, 0, 15, 15, rand(16)][rand(6)]));
    const bmp = makeBmp4Rle(rows, GREY_RAMP);
    const { width, height, rgba } = decodeBmp(bmp);
    assert.deepEqual([width, height], [w, 9]);
    assert.deepEqual(
      rows.flat(),
      Array.from({ length: w * 9 }, (_, i) => rgba[4 * i] / 0x11),
    );
    // Runs and absolute runs cover an even number of pixels, absolute runs at least 6, no moves.
    let at = new DataView(bmp.buffer).getUint32(10, true);
    for (;;) {
      const [n, v] = [bmp[at], bmp[at + 1]];
      at += 2;
      if (n) assert.equal(n % 2, 0);
      else if (v >= 3) {
        assert.ok(v % 2 === 0 && v >= 6, `absolute run of ${v}`);
        at += v / 2 + ((v / 2) & 1);
      } else if (v === 1) break;
      else assert.equal(v, 0, "no moves");
    }
    assert.equal(at, bmp.length);
  }
});

test("the mod's pictures re-encode to themselves", () => {
  const names = readdirSync(IMAGES).filter((n) => n.endsWith(".bmp"));
  assert.ok(names.length > 30);
  for (const name of names) {
    const bmp = new Uint8Array(readFileSync(join(IMAGES, name)));
    const { palette, rows, bpp } = indexed(bmp);
    assert.deepEqual((bpp === 4 ? makeBmp4Rle : makeBmp8Rle)(rows, palette), bmp, name);
  }
});
