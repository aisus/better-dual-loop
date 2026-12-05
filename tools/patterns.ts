#!/usr/bin/env node
// The byte patterns of every change the patch makes to the code, for a port to another firmware
// version (docs/porting.md): each pattern is the original code around a change, grown until
// it occurs exactly once in the code section. The mod a change belongs to is the section of
// mod/hooks.ts it is listed in. Made on demand from NUX's image, so never out of date.
//
//   node tools/patterns.ts <official .bin or NUX zip> [out.tsv]      (default: build/patterns.tsv)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parse } from "../lib/patch/firmware.ts";
import { readInput } from "../lib/zip.ts";
import { codeChanges } from "../mod/hooks.ts";

const HOOKS = join(import.meta.dirname, "..", "mod", "hooks.ts");
const OUT = join(import.meta.dirname, "..", "build", "patterns.tsv");
const MIN = 8; // context for a port: a branch alone is unique only by its offset, which moves
const MAX = 48;

type Change = [number, number[], string];
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

function count(code: Buffer, pattern: Buffer): number {
  let n = 0;
  for (let at = code.indexOf(pattern); at >= 0; at = code.indexOf(pattern, at + 1)) n++;
  return n;
}

// The mod of each address: the "// --- Name ---" section of mod/hooks.ts that names it.
function sections(source: string) {
  const heads = [...source.matchAll(/^\/\/ --- (.+?) -+$/gm)].map((m) => ({ at: m.index, name: m[1].trim() }));
  return (address: number) => {
    const m = new RegExp(`\\b0x0*${address.toString(16)}\\b`, "i").exec(source);
    if (!m) throw new Error(`hooks.ts does not name 0x${address.toString(16)}`);
    return heads.filter((h) => h.at < m.index).at(-1)!.name;
  };
}

// One row per change: the shortest pattern from the change on (whole halfwords, at least MIN
// bytes) that is unique, grown backwards only if forwards is not enough.
function rows(code: Uint8Array, changes: Change[], source: string): string[] {
  const buf = Buffer.from(code);
  const modOf = sections(source);
  return changes
    .toSorted((a, b) => a[0] - b[0])
    .map(([address, bytes, what]) => {
      let [start, end] = [address, address + Math.max(bytes.length, MIN)];
      while (count(buf, buf.subarray(start, end)) > 1) {
        if (end - address < MAX) end += 2;
        else if (address - start < MAX) start -= 2;
        else throw new Error(`no unique pattern at 0x${address.toString(16)}`);
      }
      const original = hex(buf.subarray(address, address + bytes.length));
      const at = `0x${address.toString(16).padStart(5, "0")}`;
      return [at, bytes.length, address - start, hex(buf.subarray(start, end)), original, modOf(address), what].join(
        "\t",
      );
    });
}

// The changes' addresses and lengths do not depend on where our functions are.
const anyAddress = new Proxy({}, { get: () => 0x4e201 });

export async function make(input: string): Promise<string[]> {
  const { image } = await readInput(new Uint8Array(readFileSync(input)));
  return rows(parse(image).code, codeChanges(anyAddress), readFileSync(HOOKS, "utf8"));
}

if (import.meta.main) {
  const [input, out = OUT] = process.argv.slice(2);
  if (!input) {
    console.error("usage: node tools/patterns.ts <official .bin or NUX zip> [out.tsv]");
    process.exit(2);
  }
  const head = [
    "# Every change the patch (mod/hooks.ts) makes to the code of NUX's firmware V2.2.0, for a port:",
    "# the change of `length` bytes starts `offset` bytes into `pattern`, which occurs exactly once in",
    "# the code section, and replaces `original`. Made by tools/patterns.ts. Pictures and the resource",
    "# container: mod/hooks.ts, lib/patch/firmware.ts.",
    "address\tlength\toffset\tpattern\toriginal\tmod\twhat",
  ];
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, [...head, ...(await make(input))].join("\n") + "\n");
  console.log(`wrote ${out}`);
}
