#!/usr/bin/env node
// NUX's image on the command line: check it, unpack it for analysis, repack it exactly, look at its
// pictures. Takes the .bin or NUX's zip. The layout: docs/firmware/image-format.md.
//
//   node tools/firmware.ts info <image>              header fields, CRCs (exit 1 if one is wrong)
//   node tools/firmware.ts unpack <image> <dir>      header.bin, code.bin, resources.bin,
//                                                    manifest.json, ram/ (the initialised RAM)
//   node tools/firmware.ts repack <dir> <out.bin>    the image again, in NUX's own layout
//   node tools/firmware.ts pictures <image>          the picture groups
//   node tools/firmware.ts pictures <image> <group> <dir>   a group's pictures as PNGs
//
// `repack` keeps the template's resource offset and unknown header words and rewrites only the
// lengths and CRCs, so it reproduces NUX's image byte for byte (tests/official/firmware.test.ts).
// The patch lays an image out its own way (lib/patch/firmware.ts `build`), both are read with
// lib/patch/firmware.ts `parse`.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import {
  CODE_CRC,
  CODE_LENGTH,
  CODE_OFFSET,
  HEADER_SIZE,
  RES_ALIGN,
  RES_CRC,
  RES_LENGTH,
  RES_OFFSET,
  crc32mpeg2,
  parse,
  setU32,
  u32,
} from "../lib/patch/firmware.ts";
import { groups } from "../lib/patch/pictures.ts";
import { readInput } from "../lib/zip.ts";
import { decodeBmp, png } from "./bmp.ts";
import { regions } from "./scatterload.ts";

const UNKNOWN = [0x20, 0x48, 0x4c, 0x50, 0x58, 0x60]; // words of unknown meaning, kept as they are

const hex = (n: number, width = 0) => `0x${n.toString(16).padStart(width, "0")}`;

// NUX's layout, as the bootloader takes it [pedal]: the resources at the code's end rounded up to
// 0x400, less than 0x200 bytes after it (test images with a gap of 0x200 or more were aborted at
// the end of their code, gaps of 0, 0x68, 0x78 and 0x1F8 were accepted).
export function repack(header: Uint8Array, code: Uint8Array, resources: Uint8Array): Uint8Array {
  const resOffset = u32(header, RES_OFFSET);
  const codeEnd = HEADER_SIZE + code.length;
  if (resOffset !== Math.ceil(codeEnd / RES_ALIGN) * RES_ALIGN || resOffset - codeEnd >= 0x200) {
    throw new Error(`code ends at ${hex(codeEnd)}, resources at ${hex(resOffset)}: the bootloader needs the
resources at the code's end rounded up to 0x400, less than 0x200 bytes after it`);
  }
  const image = new Uint8Array(resOffset + resources.length);
  image.set(header);
  image.set(code, HEADER_SIZE);
  image.set(resources, resOffset);
  setU32(image, CODE_OFFSET, HEADER_SIZE);
  setU32(image, CODE_LENGTH, code.length);
  setU32(image, RES_LENGTH, resources.length);
  setU32(image, CODE_CRC, crc32mpeg2(code));
  setU32(image, RES_CRC, crc32mpeg2(resources));
  return image;
}

const read = async (path: string) => (await readInput(new Uint8Array(readFileSync(path)))).image as Uint8Array;

function info(image: Uint8Array, name: string): number {
  const fw = parse(image);
  const codeOk = crc32mpeg2(fw.code) === fw.codeCrc;
  const resOk = crc32mpeg2(fw.resources) === fw.resCrc;
  const padOk = fw.padding.every((b) => b === 0);
  const ok = (good: boolean) => (good ? "OK" : "MISMATCH");
  console.log(`file          ${name} (${image.length.toLocaleString("en")} bytes)`);
  console.log(`code          offset ${hex(HEADER_SIZE)}  length ${hex(fw.code.length)}`);
  console.log(`resources     offset ${hex(u32(image, RES_OFFSET))}  length ${hex(fw.resources.length)}`);
  console.log(`code CRC      ${hex(fw.codeCrc, 8)}  ${ok(codeOk)}`);
  console.log(`resource CRC  ${hex(fw.resCrc, 8)}  ${ok(resOk)}`);
  console.log(`code padding  ${fw.padding.length} bytes, ${padOk ? "all zero" : "NOT ZERO"}`);
  console.log(`vectors       initial SP ${hex(u32(fw.code, 0), 8)}  reset ${hex(u32(fw.code, 4), 8)}`);
  for (const at of UNKNOWN) console.log(`unknown @${hex(at, 2)}  ${hex(u32(image, at), 8)}`);
  return codeOk && resOk && padOk ? 0 : 1;
}

function unpack(image: Uint8Array, name: string, dir: string) {
  const fw = parse(image);
  if (fw.padding.some((b) => b)) throw new Error("the code's padding is not zero: a repack would differ");
  mkdirSync(join(dir, "ram"), { recursive: true });
  writeFileSync(join(dir, "header.bin"), fw.header);
  writeFileSync(join(dir, "code.bin"), fw.code);
  writeFileSync(join(dir, "resources.bin"), fw.resources);
  const manifest = {
    source: name,
    code_offset: HEADER_SIZE,
    code_len: fw.code.length,
    res_offset: u32(image, RES_OFFSET),
    res_len: fw.resources.length,
    code_crc: hex(fw.codeCrc, 8),
    res_crc: hex(fw.resCrc, 8),
    unknown: Object.fromEntries(UNKNOWN.map((at) => [hex(at, 2), hex(u32(image, at), 8)])),
  };
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log(`${dir}: header.bin, code.bin (${hex(fw.code.length)}), resources.bin, manifest.json`);
  for (const r of regions(fw.code)) {
    if (r.kind === "zero") {
      console.log(`  ${hex(r.entry)}: zero-fill ${hex(r.dst, 8)} +${hex(r.size)}`);
      continue;
    }
    const file = `ram_${hex(r.dst, 8)}.bin`;
    writeFileSync(join(dir, "ram", file), r.data);
    console.log(`  ${hex(r.entry)}: decompress ${hex(r.src)} (${hex(r.length)} B) -> ram/${file}`);
  }
}

function pictures(image: Uint8Array, group?: string, dir?: string) {
  const res = parse(image).resources;
  const all = groups(res) as number[][];
  if (group === undefined || dir === undefined) {
    all.forEach((offsets, g) => {
      const sizes = offsets.slice(0, 4).map((o) => {
        const p = decodeBmp(res, o);
        return `${p.width}x${p.height}`;
      });
      console.log(`group ${hex(g, 2)}: ${String(offsets.length).padStart(3)} pictures, sizes ${sizes.join(" ")} ...`);
    });
    return;
  }
  mkdirSync(dir, { recursive: true });
  all[Number(group)].forEach((o, i) => {
    writeFileSync(join(dir, `${String(i).padStart(3, "0")}_${hex(i, 2)}.png`), png(decodeBmp(res, o)));
  });
}

if (import.meta.main) {
  const [command, ...args] = process.argv.slice(2);
  try {
    if (command === "info" && args.length === 1) {
      process.exitCode = info(await read(args[0]), basename(args[0]));
    } else if (command === "unpack" && args.length === 2) {
      unpack(await read(args[0]), basename(args[0]), args[1]);
    } else if (command === "repack" && args.length === 2) {
      const part = (name: string) => new Uint8Array(readFileSync(join(args[0], name)));
      const image = repack(part("header.bin"), part("code.bin"), part("resources.bin"));
      parse(image);
      writeFileSync(args[1], image);
      console.log(`${args[1]} (${image.length.toLocaleString("en")} bytes)`);
    } else if (command === "pictures" && (args.length === 1 || args.length === 3)) {
      pictures(await read(args[0]), args[1], args[2]);
    } else {
      console.error(
        readFileSync(import.meta.filename, "utf8")
          .split("\n")
          .slice(1, 11)
          .join("\n"),
      );
      process.exitCode = 2;
    }
  } catch (e) {
    console.error(`error: ${(e as Error).message}`);
    process.exitCode = 2;
  }
}
