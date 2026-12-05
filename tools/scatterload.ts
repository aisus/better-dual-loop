// The initialised RAM that Arm Compiler's __scatterload creates at boot, rebuilt from the code
// section: a table of regions, each one decompressed (armlink's LZ77) or zero-filled by a handler.
// The table's bounds are two self-relative words at TABLE_PTR. Handlers are recognised by their
// first bytes, an unknown one is an error. How the boot runs it: docs/firmware/README.md, "Boot".

const TABLE_PTR = 0x4db24;

// The first 8 bytes of each handler, so another build's handlers are recognised.
const HANDLERS: Record<string, "decompress" | "zero"> = {
  f0b4024610689568: "decompress", // push {r4-r7}; mov r2,r0; ldr r0,[r2]; ldr r5,[r2,#8]
  "30b4002412e050f8": "zero", // push {r4,r5}; movs r4,#0; b ...; ldr.w ...
};

export type Region =
  | { kind: "decompress"; entry: number; src: number; length: number; dst: number; data: Uint8Array }
  | { kind: "zero"; entry: number; dst: number; size: number };

const u32 = (code: Uint8Array, at: number) =>
  new DataView(code.buffer, code.byteOffset, code.byteLength).getUint32(at, true);
const s32 = (code: Uint8Array, at: number) => u32(code, at) | 0;
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

// armlink's LZ77 RW-data decompressor (a port of __decompress).
export function decompress(code: Uint8Array, src: number, length: number): Uint8Array {
  const out: number[] = [];
  let p = src;
  const end = src + length;
  while (p !== end) {
    const token = code[p++];
    let literals = token & 3;
    if (literals === 0) literals = code[p++] + 3;
    let match = token >> 4;
    if (match === 15) match = code[p++] + 15;
    for (let i = 0; i < literals - 1; i++) out.push(code[p++]);
    if (match) {
      let high = (token >> 2) & 3;
      const low = code[p++];
      if (high === 3) high = code[p++];
      const start = out.length - (low + high * 256);
      if (start < 0) throw new Error(`back-reference before the start of the output at 0x${p.toString(16)}`);
      for (let i = 0; i < match + 2; i++) out.push(out[start + i]);
    }
  }
  return Uint8Array.from(out);
}

export function regions(code: Uint8Array, tablePtr = TABLE_PTR): Region[] {
  const out: Region[] = [];
  const start = tablePtr + s32(code, tablePtr);
  const end = tablePtr + 4 + s32(code, tablePtr + 4);
  let entry = start;
  while (entry < end) {
    const handler = (entry + s32(code, entry)) & ~1;
    const kind = HANDLERS[hex(code.subarray(handler, handler + 8))];
    if (!kind) throw new Error(`unknown scatter-load handler at 0x${handler.toString(16)}`);
    const args = entry + 4;
    if (kind === "decompress") {
      const src = args + s32(code, args);
      const [lengthFlag, dst] = [u32(code, args + 4), u32(code, args + 8)];
      if (lengthFlag & 1) throw new Error(`0x${entry.toString(16)}: an r9-relative destination is not supported`);
      const data = decompress(code, src, lengthFlag >>> 1);
      out.push({ kind, entry, src, length: lengthFlag >>> 1, dst, data });
      entry = args + 12;
    } else {
      let p = args;
      for (let size; (size = u32(code, p)) !== 0; p += 8) out.push({ kind, entry, dst: u32(code, p + 4), size });
      entry = p + 4;
    }
  }
  return out;
}
