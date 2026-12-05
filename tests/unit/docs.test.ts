// The docs: every `name` followed by an address names a symbol of firmware/v2.2.0/symbols.ld at that
// address, every link (in docs/ and the root's .md files) leads to a file or folder and to a
// heading of it where it names one, every certainty marker is one of the three.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";

const ROOT = join(import.meta.dirname, "..", "..");
const DOCS = join(ROOT, "docs");
const NAMES = join(ROOT, "firmware", "v2.2.0", "symbols.ld");
// `name` 0x1234 or `name` (0x1234). `name` at 0x1234 is not a pair: a place inside a function.
const PAIR = /`([A-Za-z_]\w*)`\s*\(?(0x[0-9A-Fa-f]+)\b/g;
const MARKER = /\[(pedal|static|predicted)\]|\[([a-z]+)\](?![([])/g; // not a link
const CODE_BLOCK = /^```.*?^```/gms;
const INLINE_CODE = /`[^`\n]*`/g;

// Our names (without the C code's fw_) and their addresses (a function's without the Thumb bit).
function names(): Map<string, number> {
  const out = new Map<string, number>();
  for (const [, name, value] of readFileSync(NAMES, "utf8").matchAll(/^(\w+) = (0x[0-9A-F]+);/gm)) {
    const address = parseInt(value, 16);
    out.set(name.replace(/^fw_/, ""), address < 0x20000000 ? address & ~1 : address);
  }
  return out;
}

const docs = () =>
  readdirSync(DOCS, { recursive: true, encoding: "utf8" })
    .filter((p) => p.endsWith(".md"))
    .map((p) => [p, readFileSync(join(DOCS, p), "utf8").replace(CODE_BLOCK, "")] as const);

// The docs and the root's .md files, by their path from the root.
const linking = () => [
  ...readdirSync(ROOT)
    .filter((p) => p.endsWith(".md"))
    .map((p) => [p, readFileSync(join(ROOT, p), "utf8").replace(CODE_BLOCK, "")] as const),
  ...docs().map(([p, text]) => [join("docs", p), text] as const),
];

// A heading's anchor, as GitHub makes it.
const anchors = (file: string) =>
  [
    ...readFileSync(file, "utf8")
      .replace(CODE_BLOCK, "")
      .matchAll(/^#+ (.+)$/gm),
  ].map(([, heading]) =>
    heading
      .toLowerCase()
      .replace(/[^\p{L}\p{N} _-]/gu, "")
      .replace(/ /g, "-"),
  );

test("a name followed by an address is that name's address", () => {
  const known = names();
  let found = 0;
  for (const [path, text] of docs()) {
    for (const [, name, address] of text.matchAll(PAIR)) {
      const where = `${path}: \`${name}\` ${address}`;
      assert.ok(known.has(name), `${where}: not in symbols.ld`);
      assert.equal(
        known.get(name),
        parseInt(address, 16),
        `${where}: symbols.ld has 0x${known.get(name)!.toString(16)}`,
      );
      found++;
    }
  }
  assert.ok(found > 20);
});

test("links lead somewhere", () => {
  let found = 0;
  for (const [path, text] of linking()) {
    for (const [, target, anchor] of text.matchAll(/\]\(([^)#\s]*)(?:#([^)\s]*))?\)/g)) {
      if (/^[a-z]+:/.test(target)) continue; // a web address
      const file = target ? join(ROOT, dirname(path), target) : join(ROOT, path);
      assert.ok(existsSync(file), `${path}: ${target}`);
      if (anchor && file.endsWith(".md")) assert.ok(anchors(file).includes(anchor), `${path}: ${target}#${anchor}`);
      found++;
    }
  }
  assert.ok(found > 50);
});

test("certainty markers are [pedal], [static] or [predicted]", () => {
  for (const [path, text] of docs()) {
    for (const m of text.replace(INLINE_CODE, "").matchAll(MARKER)) assert.equal(m[2], undefined, `${path}: [${m[2]}]`);
  }
});
