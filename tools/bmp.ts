// The firmware's pictures: palettised Windows BMPs (1, 4 or 8 bits, some RLE4 or RLE8 compressed,
// most top-down), decoded to RGBA and encoded the way the vendor's are. Also a PNG writer, to look
// at them. Where they are in the image: lib/patch/pictures.ts.
import { deflateSync, crc32 } from "node:zlib";

export type Rgba = { width: number; height: number; rgba: Uint8Array }; // rows top first

const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

// The vendor's 16-level grey palette (titles, pictures used as fonts), BGRx.
export const GREY_RAMP = Uint8Array.from({ length: 64 }, (_, i) => (i % 4 === 3 ? 0 : (i >> 2) * 0x11));

// Rows of palette indices from BI_RLE8 (bpp 8) or BI_RLE4 (bpp 4) records, in file row order.
function rleIndices(b: Uint8Array, src: number, w: number, h: number, bpp: number): number[][] {
  const rows = Array.from({ length: h }, () => new Array<number>(w).fill(0));
  const nibble = (v: number, i: number) => (bpp === 8 ? v : i % 2 === 0 ? v >> 4 : v & 0xf);
  let [x, y] = [0, 0];
  while (y < h) {
    const [count, value] = [b[src], b[src + 1]];
    src += 2;
    if (count) {
      for (let i = 0; i < count; i++, x++) if (x < w) rows[y][x] = nibble(value, i); // a run
    } else if (value === 0) {
      [x, y] = [0, y + 1]; // end of row
    } else if (value === 1) {
      break; // end of picture
    } else if (value === 2) {
      [x, y] = [x + b[src], y + b[src + 1]]; // move
      src += 2;
    } else {
      const n = bpp === 8 ? value : (value + 1) >> 1; // `value` pixels as they are, padded to 16 bits
      for (let i = 0; i < value; i++, x++) {
        if (x < w && y < h) rows[y][x] = nibble(b[src + (bpp === 8 ? i : i >> 1)], i);
      }
      src += n + (n & 1);
    }
  }
  return rows;
}

export function decodeBmp(b: Uint8Array, off = 0): Rgba {
  if (b[off] !== 0x42 || b[off + 1] !== 0x4d) throw new Error(`no BMP at 0x${off.toString(16)}`);
  const v = view(b);
  const [dataOff, hdrSize] = [v.getUint32(off + 10, true), v.getUint32(off + 14, true)];
  const [w, rawH] = [v.getInt32(off + 18, true), v.getInt32(off + 22, true)];
  const [bpp, comp] = [v.getUint16(off + 28, true), v.getUint32(off + 30, true)];
  if (![1, 4, 8].includes(bpp) || ![0, 1, 2].includes(comp) || (comp && comp !== { 8: 1, 4: 2 }[bpp])) {
    throw new Error(`unsupported BMP at 0x${off.toString(16)}: ${bpp} bpp, compression ${comp}`);
  }
  const colours = v.getUint32(off + 46, true) || 1 << bpp;
  const pal = off + 14 + hdrSize;
  const h = Math.abs(rawH);
  let rows: number[][];
  if (comp) {
    rows = rleIndices(b, off + dataOff, w, h, bpp);
  } else {
    const stride = Math.floor((w * bpp + 31) / 32) * 4;
    rows = Array.from({ length: h }, (_, y) =>
      Array.from({ length: w }, (_, x) => {
        const byte = b[off + dataOff + stride * y + ((x * bpp) >> 3)];
        return (byte >> (8 - bpp - ((x * bpp) % 8))) & ((1 << bpp) - 1);
      }),
    );
  }
  if (rawH > 0) rows.reverse(); // bottom-up
  const rgba = new Uint8Array(w * h * 4);
  rows.forEach((row, y) =>
    row.forEach((i, x) => {
      const at = (y * w + x) * 4;
      if (i < colours) rgba.set([b[pal + 4 * i + 2], b[pal + 4 * i + 1], b[pal + 4 * i]], at);
      rgba[at + 3] = 255; // an index past the palette is black
    }),
  );
  return { width: w, height: h, rgba };
}

// A top-down RLE BMP's palette and rows of palette indices, as makeBmp4Rle and makeBmp8Rle take them.
export function indexed(b: Uint8Array): { palette: Uint8Array; rows: number[][]; bpp: number } {
  const v = view(b);
  const [w, h, bpp] = [v.getInt32(18, true), -v.getInt32(22, true), v.getUint16(28, true)];
  const colours = v.getUint32(46, true) || 1 << bpp;
  const palette = b.slice(14 + v.getUint32(14, true), 14 + v.getUint32(14, true) + 4 * colours);
  return { palette, rows: rleIndices(b, v.getUint32(10, true), w, h, bpp), bpp };
}

// The smallest encoding of one row (without its end-of-row record), chosen by dynamic programming:
// runs of 1..maxRun equal units (2 bytes) and absolute runs of 3..maxRun units (2 bytes + the
// units padded to 16 bits). `units` are bytes: pixel pairs for RLE4, pixels for RLE8.
function rleRow(units: number[], maxRun: number, perUnit: number): number[] {
  const end = units.length;
  const cost = new Array<number>(end + 1).fill(Infinity);
  const choice: ["run" | "abs", number][] = new Array(end + 1);
  cost[end] = 0;
  for (let x = end - 1; x >= 0; x--) {
    let n = 1;
    while (x + n < end && n < maxRun && units[x + n] === units[x]) n++;
    for (let k = 1; k <= n; k++) {
      if (2 + cost[x + k] < cost[x]) [cost[x], choice[x]] = [2 + cost[x + k], ["run", k]];
    }
    for (let k = 3; k <= Math.min(maxRun, end - x); k++) {
      const c = 2 + k + (k & 1) + cost[x + k];
      if (c < cost[x]) [cost[x], choice[x]] = [c, ["abs", k]];
    }
  }
  const out: number[] = [];
  for (let x = 0; x < end;) {
    const [kind, k] = choice[x];
    if (kind === "run") out.push(perUnit * k, units[x]);
    else out.push(0, perUnit * k, ...units.slice(x, x + k), ...(k & 1 ? [0] : []));
    x += k;
  }
  return out;
}

// RLE4 works on pixel pairs, like the vendor's encoder: every record covers an even number of
// pixels (an odd-width row gets one background pixel), runs repeat one byte (2..254 pixels),
// absolute runs hold 3..127 bytes (6..254 pixels). The vendor's 263 RLE4 pictures use only such
// records, so the firmware's decoder is known to handle them. Trailing background is left to the
// end-of-row record.
function rle4Row(row: number[]): number[] {
  const px = row.length & 1 ? [...row, 0] : row;
  const pairs = Array.from({ length: px.length / 2 }, (_, i) => (px[2 * i] << 4) | px[2 * i + 1]);
  let end = pairs.length;
  while (end && pairs[end - 1] === 0) end--;
  return rleRow(pairs.slice(0, end), 127, 2);
}

// RLE8: runs of 1..255 pixels and absolute runs of 3..255, the records of the vendor's 350 RLE8
// pictures.
const rle8Row = (row: number[]) => rleRow(row, 255, 1);

// A top-down RLE BMP of rows of palette indices, with the vendor's header layout.
function makeBmp(rows: number[][], palette: Uint8Array, bpp: 4 | 8): Uint8Array {
  const records = rows.flatMap((r) => [...(bpp === 4 ? rle4Row(r) : rle8Row(r)), 0, 0]);
  records.splice(-2, 2, 0, 1); // the last end-of-row is the end of the picture
  const off = 14 + 40 + palette.length;
  const out = new Uint8Array(off + records.length);
  const v = view(out);
  out.set([0x42, 0x4d]);
  v.setUint32(2, out.length, true);
  v.setUint32(10, off, true);
  [40, rows[0].length, -rows.length].forEach((n, i) => v.setInt32(14 + 4 * i, n, true));
  v.setUint16(26, 1, true);
  v.setUint16(28, bpp, true);
  v.setUint32(30, bpp === 4 ? 2 : 1, true);
  v.setUint32(34, records.length, true);
  v.setInt32(38, 2834, true);
  v.setInt32(42, 2834, true);
  v.setUint32(46, bpp === 4 ? 0 : palette.length / 4, true);
  out.set(palette, 54);
  out.set(records, off);
  return out;
}

export const makeBmp4Rle = (rows: number[][], palette: Uint8Array) => makeBmp(rows, palette, 4);
export const makeBmp8Rle = (rows: number[][], palette: Uint8Array) => makeBmp(rows, palette, 8);

export function png({ width, height, rgba }: Rgba): Uint8Array {
  const chunk = (kind: string, body: Uint8Array) => {
    const out = new Uint8Array(12 + body.length);
    const v = view(out);
    v.setUint32(0, body.length);
    out.set(Buffer.from(kind, "latin1"), 4);
    out.set(body, 8);
    v.setUint32(8 + body.length, crc32(out.subarray(4, 8 + body.length)));
    return out;
  };
  const header = new Uint8Array(13);
  view(header).setUint32(0, width);
  view(header).setUint32(4, height);
  header.set([8, 6, 0, 0, 0], 8); // 8 bits, RGBA
  const raw = new Uint8Array(height * (1 + 4 * width));
  for (let y = 0; y < height; y++) raw.set(rgba.subarray(4 * width * y, 4 * width * (y + 1)), y * (1 + 4 * width) + 1);
  return Buffer.concat([
    Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", new Uint8Array()),
  ]);
}
