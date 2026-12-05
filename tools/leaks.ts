#!/usr/bin/env node
// The leak check: no personal details and no vendor material in what git tracks.
//
//   node tools/leaks.ts [--extra patterns.txt] [folder]     every file git tracks under the folder
//                                                           (default: the repository), and the untracked
//                                                           ones it does not ignore
//   node tools/leaks.ts [--extra patterns.txt] --sample <name> < data    one file's content
//
// Banned in every file: personal paths, e-mail addresses (apart from GitHub's noreply ones), the
// names a decompiler gives (FUN_ plus an address, param_N, uVarN ...). Banned files: binaries
// other than pictures and fonts, and anything over SIZE_LIMIT. --extra adds patterns (one regular
// expression a line) that must not be committed themselves, such as personal names, except in
// LICENSE, whose copyright line names the author. The check is a quick net, not the safeguard:
// review the diff before every commit.
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";

export const SIZE_LIMIT = 1 << 20;
const BINARY_OK = new Set([".bmp", ".png", ".webp", ".jpg", ".gif", ".ico", ".ttf", ".woff2"]);
const LEAKS = [
  String.raw`/(home|Users)/|/mnt/[a-z]/Users|[A-Za-z]:\\\\?Users`,
  String.raw`\b(FUN|DAT|LAB|PTR|thunk_FUN)_[0-9a-fA-F]{6,}`,
  String.raw`\b(param|local|auStack|extraout|unaff)_[0-9a-fA-F]+\b|\b[a-z]{1,2}Var[0-9]+\b`,
  String.raw`[\w.+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b`,
];
const MAIL_OK = /@users\.noreply\.github\.com$|^noreply@|^git@github\.com$/i;

const pattern = (extra: string[]) => new RegExp([...LEAKS, ...extra].join("|"), "g");

// Findings for one file, as "name:line: what".
export function checkFile(name: string, data: Uint8Array, extra: string[] = []): string[] {
  const found: string[] = [];
  if (data.length > SIZE_LIMIT) found.push(`${name}: ${data.length} bytes, over the limit of ${SIZE_LIMIT}`);
  if (data.subarray(0, 8192).includes(0)) {
    if (!BINARY_OK.has(extname(name).toLowerCase())) {
      found.push(`${name}: a binary file that is not a picture or a font`);
    }
    return found;
  }
  const text = Buffer.from(data).toString("latin1");
  for (const m of text.matchAll(pattern(name === "LICENSE" ? [] : extra))) {
    if (m[0].includes("@") && MAIL_OK.test(m[0])) continue;
    const line = text.slice(0, m.index).split("\n").length;
    found.push(`${name}:${line}: ${JSON.stringify(m[0])}`);
  }
  return found;
}

function tracked(folder: string): string[] {
  let out: Buffer;
  try {
    const args = ["-C", folder, "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", "."];
    out = execFileSync("git", args, { stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    console.error(`${folder} is not in a git checkout: the leak check reads what git tracks (clone the repository)`);
    process.exit(2);
  }
  const paths = new Set(out.toString().split("\0").filter(Boolean));
  return [...paths]
    .map((p) => join(folder, p))
    .filter((p) => statSync(p, { throwIfNoEntry: false })?.isFile())
    .sort();
}

export function check(folder: string, extra: string[] = []): string[] {
  const found: string[] = [];
  for (const path of tracked(folder)) {
    const name = relative(folder, path);
    for (const m of name.matchAll(pattern(extra))) found.push(`${name}: path contains ${JSON.stringify(m[0])}`);
    found.push(...checkFile(name, new Uint8Array(readFileSync(path)), extra));
  }
  return found;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const take = (flag: string) => (args.includes(flag) ? args.splice(args.indexOf(flag), 2)[1] : undefined);
  const extraFile = take("--extra");
  const extra = extraFile ? readFileSync(extraFile, "utf8").split("\n").filter(Boolean) : [];
  const sample = take("--sample");
  const folder = args[0] ?? join(import.meta.dirname, "..");
  const found = sample !== undefined ? checkFile(sample, new Uint8Array(readFileSync(0)), extra) : check(folder, extra);
  if (found.length) {
    console.error(`leak check failed:\n  ${found.join("\n  ")}`);
    process.exitCode = 1;
  } else if (sample === undefined) {
    console.log(`${tracked(folder).length} files, leak check passed`);
  }
}
