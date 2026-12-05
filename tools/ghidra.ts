#!/usr/bin/env node
// Run a script from tools/ghidra/ against the Ghidra project of V2.2.0 (make ghidra), read-only.
//
//   node tools/ghidra.ts Refs.java 0x47b10
//   node tools/ghidra.ts Decompile.java 0x4dbb8 0x1a374 > build/decompiled.c
//   GHIDRA_WRITE=1 node tools/ghidra.ts MakeFunctions.java 0x4dbb8=Reset_Handler    saves changes
//
// GHIDRA_HOME is Ghidra's folder, GHIDRA_PROJECT the project's: from the environment, else from the
// Makefile (env.local or its defaults). Prints the script's own output and Ghidra's errors, without
// the rest of Ghidra's log.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const [script, ...args] = process.argv.slice(2);
if (!script) {
  console.error("usage: node tools/ghidra.ts <Script.java> [args ...]");
  process.exit(2);
}
const fromMake = (name: string) =>
  execFileSync("make", ["-s", "--no-print-directory", "-C", ROOT, `print-${name}`], { encoding: "utf8" }).trim();
const ghidra = process.env.GHIDRA_HOME || fromMake("GHIDRA_HOME");
if (!existsSync(join(ghidra, "support", "analyzeHeadless"))) {
  console.error(`no Ghidra at ${ghidra}: set GHIDRA_HOME in env.local or the environment (CONTRIBUTING.md)`);
  process.exit(2);
}
const project = process.env.GHIDRA_PROJECT || fromMake("GHIDRA_PROJECT");
const run = spawnSync(
  join(ghidra, "support", "analyzeHeadless"),
  [
    project,
    "nml3dls_v2.2.0",
    "-process",
    "code.bin",
    "-noanalysis",
    ...(process.env.GHIDRA_WRITE ? [] : ["-readOnly"]),
    "-scriptPath",
    join(ROOT, "tools", "ghidra"),
    "-postScript",
    script,
    ...args,
  ],
  { encoding: "utf8", maxBuffer: 1 << 28 },
);
if (run.error) throw run.error;

// A script's lines start with "INFO  <Script>.java> " and its last one ends with " (GhidraScript)".
const SCRIPT_LINE = /^INFO {2}[A-Za-z]+\.java> /;
let inside = false;
for (const line of (run.stdout + run.stderr).split("\n")) {
  if (line.startsWith("ERROR")) {
    console.log(line);
    continue;
  }
  let text = line;
  if (SCRIPT_LINE.test(text)) {
    text = text.replace(SCRIPT_LINE, "");
    inside = true;
  }
  if (!inside) continue;
  const end = / \(GhidraScript\) *$/;
  if (end.test(text)) {
    console.log(text.replace(end, ""));
    inside = false;
  } else console.log(text);
}
process.exitCode = run.status ?? 1;
