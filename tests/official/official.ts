// NUX's V2.2.0 image for the tests that need it (they skip without it).
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..", "..");
export const OFFICIAL = join(ROOT, "firmware", "official", "V2.2.0", "NML-3DLSFirmwareV2.2.0.bin");
export const noOfficial = { skip: !existsSync(OFFICIAL) && "NUX's V2.2.0 image is not in firmware/official/" };

// The image, checked against release.json's input pin.
export function official(): Uint8Array {
  const image = new Uint8Array(readFileSync(OFFICIAL));
  const { input_sha256 } = JSON.parse(readFileSync(join(ROOT, "release.json"), "utf8"));
  assert.equal(
    createHash("sha256").update(image).digest("hex"),
    input_sha256,
    "NUX's image is not release.json's input",
  );
  return image;
}

// Whether the Arm toolchain is there: the compiler that make would use (env.local, the environment
// or the Makefile's default) runs.
export function hasToolchain(): boolean {
  const cross = execFileSync("make", ["-s", "--no-print-directory", "-C", ROOT, "print-CROSS"], {
    encoding: "utf8",
  }).trim();
  return spawnSync(`${cross}gcc`, ["--version"]).status === 0;
}
