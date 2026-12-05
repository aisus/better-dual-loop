// The page's modules on the official zips and the committed release: a fresh blob, patched into
// the official image from each zip, gives the released image (needs the Arm toolchain, for make
// blob), and each zip repacks with another image in it. The blob's own pin is checked in
// tests/unit/patch.test.ts. BLOB_PIN=warn turns another image into a skip with a warning, as it
// does there for another blob.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { FILES, patch, sha256 } from "../../lib/patch/index.ts";
import type { Files } from "../../lib/patch/index.ts";
import { readInput, repackZip } from "../../lib/zip.ts";
import { hasToolchain } from "./official.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const release = JSON.parse(readFileSync(join(ROOT, "release.json"), "utf8"));
const zipOf = (os: string) => join(ROOT, "firmware", "official", `NUX_DualLoopStereo_FW_V2.2.0_${os}.zip`);
const noZip = (os: string) => !existsSync(zipOf(os)) && `NUX's ${os} zip is missing`;
const noToolchain = !hasToolchain() && "the Arm toolchain is missing";

// The blob as CI builds it (`make blob`, into build/mods/), and the pictures: made once, for the
// first patch test that runs.
let files: Files | undefined;
function built(): Files {
  if (!files) {
    execFileSync("make", ["-s", "-C", ROOT, "blob"], { stdio: ["ignore", "ignore", "ignore"] });
    files = Object.fromEntries(
      FILES.map((name) => [
        name,
        new Uint8Array(readFileSync(join(ROOT, name.startsWith("mods/") ? "build" : "mod", name))),
      ]),
    );
  }
  return files;
}

for (const os of ["Windows", "macOS"]) {
  test(
    `the patch turns the official ${os} zip's image into the released one`,
    { skip: noZip(os) || noToolchain },
    async (t) => {
      const { image } = await readInput(new Uint8Array(readFileSync(zipOf(os))));
      const hash = await sha256(await patch(image, built(), release, { development: true }));
      if (hash !== release.output_sha256 && process.env.BLOB_PIN === "warn") {
        return t.skip(
          `warning: the image (${hash.slice(0, 8)}) is not the release's (${release.output_sha256.slice(0, 8)})`,
        );
      }
      assert.equal(hash, release.output_sha256);
    },
  );
}

for (const os of ["Windows", "macOS"]) {
  test(`repacks the official ${os} zip`, { skip: noZip(os) }, async () => {
    const input = await readInput(new Uint8Array(readFileSync(zipOf(os))));
    const modded = Uint8Array.from({ length: 1 << 20 }, (_, i) => (i * 31) % 251);
    const rename = (n: string) => n.replace(".bin", "-mod.bin");
    const repacked = await repackZip(input.zip!, modded, rename);
    const out = await readInput(repacked);
    assert.deepEqual(out.image, modded);
    const [before, after] = [Object.values(input.zip!.archive.files), Object.values(out.zip!.archive.files)];
    assert.deepEqual(
      after.map((e) => e.name),
      before.map((e) => rename(e.name)),
    );
    for (const [a, b] of before.map((e, i) => [e, after[i]])) {
      if (a === input.zip!.bin) continue;
      for (const k of ["dir", "date", "unixPermissions", "dosPermissions"] as const) {
        assert.deepEqual(b[k], a[k], `${a.name} ${k}`);
      }
      if (!a.dir) assert.deepEqual(await b.async("uint8array"), await a.async("uint8array"), a.name);
    }
    const dir = mkdtempSync(join(tmpdir(), "repack-"));
    try {
      writeFileSync(join(dir, "out.zip"), repacked);
      execFileSync("unzip", ["-tq", join(dir, "out.zip")]); // throws unless every entry tests OK
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
}
