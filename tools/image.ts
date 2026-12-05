#!/usr/bin/env node
// Development images: the mod's patch (lib/patch/, mod/hooks.ts) with the blob built from the
// current mod/src/, without the output pin, for pedal tests of changed mods.
//
//   node tools/image.ts [--images dir] <official .bin or NUX zip> <out.bin> [mods dir]
//
// Without [mods dir], it runs `make blob` into build/mods/ first (the toolchain: MODS_TOOLCHAIN,
// env.local, or the Makefile's default). Pictures come from mod/images/, or from --images
// (`node tools/art.ts --version V2.2.0-DEV1.5 --out build/dev-images` marks the boot screen as a
// development build's). Prints whether the result happens to be the released image.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { FILES, patch, sha256 } from "../lib/patch/index.ts";
import { readInput } from "../lib/zip.ts";

const ROOT = join(import.meta.dirname, "..");

const args = process.argv.slice(2);
const option = (name: string) => {
  const at = args.indexOf(name);
  return at < 0 ? undefined : args.splice(at, 2)[1];
};
const images = resolve(option("--images") ?? join(ROOT, "mod", "images"));
const [input, output, modsArg] = args;
if (!input || !output) {
  console.error("usage: node tools/image.ts [--images dir] <official .bin or NUX zip> <out.bin> [mods dir]");
  process.exit(2);
}
if (existsSync(output) && resolve(output) === resolve(input)) throw new Error("refusing to overwrite the input");

const mods = modsArg ?? join(ROOT, "build", "mods");
if (!modsArg) execFileSync("make", ["-s", "-C", ROOT, "blob", `MODS=${mods}`], { stdio: "inherit" });

const release = JSON.parse(readFileSync(join(ROOT, "release.json"), "utf8"));
const file = (name: string) =>
  name.startsWith("mods/")
    ? join(mods, name.slice(5))
    : name.startsWith("images/")
      ? join(images, name.slice(7))
      : join(ROOT, name);
const files = Object.fromEntries(FILES.map((name: string) => [name, new Uint8Array(readFileSync(file(name)))]));
const { image } = await readInput(new Uint8Array(readFileSync(input)));
const out = await patch(image, files, release, { development: true });
mkdirSync(dirname(resolve(output)), { recursive: true });
writeFileSync(output, out);
const digest = await sha256(out);
console.log(`wrote ${output} (${out.length} bytes), mods from ${mods}, pictures from ${images}`);
console.log(
  `sha256 ${digest}${digest === release.output_sha256 ? " = the released image" : " (not the released image)"}`,
);
