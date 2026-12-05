// The image format and the initialised RAM (lib/patch/firmware.ts's parse and CRC, tools/firmware.ts,
// tools/scatterload.ts). The tests on NUX's image skip without it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32mpeg2, parse } from "../../lib/patch/firmware.ts";
import { repack } from "../../tools/firmware.ts";
import { decompress, regions } from "../../tools/scatterload.ts";
import { noOfficial, official } from "./official.ts";

// Bit by bit: slow, but plainly CRC-32/MPEG-2.
function crcReference(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte << 24;
    for (let i = 0; i < 8; i++) crc = crc & 0x80000000 ? (crc << 1) ^ 0x04c11db7 : crc << 1;
  }
  return crc >>> 0;
}

test("CRC-32/MPEG-2: the catalogue's check value, and the bitwise reference", () => {
  assert.equal(crc32mpeg2(new TextEncoder().encode("123456789")), 0x0376e6e7);
  const range = Uint8Array.from({ length: 768 }, (_, i) => i & 0xff);
  for (const data of [new Uint8Array(), new Uint8Array(1), new Uint8Array(7).fill(0xff), range]) {
    assert.equal(crc32mpeg2(data), crcReference(data));
  }
});

// A header with the magic and a resource offset, an unknown word at 0x60.
function header(resOffset: number): Uint8Array {
  const h = new Uint8Array(0x200);
  h.set(new TextEncoder().encode("NUXNML-3DLSFirmware"));
  const v = new DataView(h.buffer);
  v.setUint32(0x34, resOffset, true);
  v.setUint32(0x60, 0xc01e, true);
  return h;
}

test("repack and parse: sections, CRCs, the unknown words kept", () => {
  const fw = parse(repack(header(0x400), new Uint8Array(0x100).fill(0x11), new Uint8Array(0x300).fill(0x22)));
  assert.deepEqual(fw.code, new Uint8Array(0x100).fill(0x11));
  assert.deepEqual(fw.resources, new Uint8Array(0x300).fill(0x22));
  assert.equal(fw.codeCrc, crc32mpeg2(fw.code));
  assert.equal(fw.resCrc, crc32mpeg2(fw.resources));
  assert.equal(new DataView(fw.header.buffer, fw.header.byteOffset).getUint32(0x60, true), 0xc01e);
});

test("repack refuses a layout the bootloader aborts, parse an image without the magic", () => {
  assert.throws(() => repack(header(0x400), new Uint8Array(0x201), new Uint8Array(0x300)), /rounded up to 0x400/);
  assert.throws(() => repack(header(0x800), new Uint8Array(0x100), new Uint8Array(0x300)), /rounded up to 0x400/);
  assert.throws(() => parse(new Uint8Array(0x400)), /no magic/);
});

test("decompress: literals and a back-reference, a reference before the start", () => {
  // token 0x13: 3 literals copy 2 bytes ("ab"), match nibble 1: 3 bytes from 2 back
  assert.deepEqual(decompress(Uint8Array.from([0x13, 0x61, 0x62, 0x02]), 0, 4), new TextEncoder().encode("ababa"));
  assert.throws(() => decompress(Uint8Array.from([0x11, 0x05]), 0, 2), /before the start/);
});

test("NUX's image: valid CRCs, and repacked byte for byte", noOfficial, () => {
  const image = official();
  const fw = parse(image);
  assert.equal(crc32mpeg2(fw.code), fw.codeCrc);
  assert.equal(crc32mpeg2(fw.resources), fw.resCrc);
  assert.ok(fw.padding.every((b) => b === 0));
  assert.ok(Buffer.from(repack(fw.header, fw.code, fw.resources)).equals(image));
});

test("NUX's image: a changed byte of code, a new code CRC only", noOfficial, () => {
  const fw = parse(official());
  const code = fw.code.slice();
  code[0x1000] ^= 0xff;
  const patched = parse(repack(fw.header, code, fw.resources));
  assert.equal(patched.codeCrc, crc32mpeg2(code));
  assert.notEqual(patched.codeCrc, fw.codeCrc);
  assert.equal(patched.resCrc, fw.resCrc);
});

test("NUX's image: the initialised RAM, two blocks that join", noOfficial, () => {
  const blocks = regions(parse(official()).code).filter((r) => r.kind === "decompress");
  assert.deepEqual(
    blocks.map((r) => [r.dst, r.data.length]),
    [
      [0x200004b8, 0x20005c60 - 0x200004b8],
      [0x20005c60, 0xa4],
    ],
  );
});
