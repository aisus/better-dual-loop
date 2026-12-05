# Contributing

How to set up, and the rules for work here: the pedal's safety, NUX's material, the docs, the
code, the tests, the commits and pull requests. The steps are in [the docs](docs/README.md).

## Setup

| For | Needs |
|---|---|
| Building images | Linux, or WSL on Windows. Node 24.4+ with npm, GNU make, git, the Arm GNU Toolchain 14.2.rel1 (`arm-none-eabi`) |
| Flashing | a Windows computer (or a Mac) for NUX's updater, a USB-C cable |
| Analysis | Java 21 and Ghidra 12.1.4. Optional: poppler (`pdftoppm`) and tesseract for NUX's PDFs, a DAW for recordings |

1. **NUX's files.** `make fetch-official` downloads NUX's V2.2.0 zips into `firmware/official/`
   and unpacks the image and the updater from the Windows zip, each file checked against
   `firmware/SHA256SUMS`. By hand, if NUX's links change: the Windows zip (optionally the macOS
   one and the PDFs) from NUX's Dual Loop Stereo page,
   <https://nuxaudio.com/product/dualloopstereo/>, put where `firmware/SHA256SUMS` says:

   ```
   mkdir -p firmware/official/V2.2.0
   cp <download>/NUX_DualLoopStereo_FW_V2.2.0_*.zip firmware/official/
   cp <download>/NUX_*.pdf firmware/official/          # optional
   unzip -j firmware/official/NUX_DualLoopStereo_FW_V2.2.0_Windows.zip '*.bin' '*.exe' \
       -d firmware/official/V2.2.0/
   make check-official
   ```

   Every file must say `OK`: the tools and the patch accept only this exact image.
2. **The Arm toolchain.** From
   [Arm's downloads](https://developer.arm.com/downloads/-/arm-gnu-toolchain-downloads), version
   14.2.rel1, the x86_64 Linux host's bare-metal package
   (`arm-gnu-toolchain-14.2.rel1-x86_64-arm-none-eabi.tar.xz`). Check it against Arm's SHA-256 and
   unpack it. `make` finds it in `~/tools/arm-gnu-toolchain-14.2.rel1-x86_64-arm-none-eabi`, at
   `MODS_TOOLCHAIN` or on the `PATH`. The blob is pinned by its SHA-256, so another compiler
   version builds a different blob.
3. **Node packages** and the Chromium for the page's tests: `make setup`.
4. **Ghidra** (for analysis only): a JDK 21 (your distribution's, such as `openjdk-21-jdk`), then
   Ghidra 12.1.4 from its [releases](https://github.com/NationalSecurityAgency/ghidra/releases),
   unpacked. `make` and `tools/ghidra.ts` find it in `~/tools/ghidra_12.1.4_PUBLIC` or at
   `GHIDRA_HOME`.

If the toolchain or Ghidra are elsewhere, copy `env.example` to `env.local` and set their folders
there (or export the variables). `make` alone lists the targets. Then `make blob` and `make test`
should pass. The tests on NUX's files include the repack of the official image to the same bytes
and the build of the released image from a fresh blob, byte for byte.

## The pedal's safety

- Flash only images made by these tools from NUX's official image, and only through NUX's updater
  with its settings as they are, its address field (0x80000) included: another address could make
  the bootloader overwrite itself.
- Before an image is flashed, `make test` passes with NUX's files in place, apart from the pins
  of unreleased mods ([releasing](docs/releasing.md#the-pins-between-releases)). It repacks NUX's
  image byte for byte and checks the bootloader's layout rules, the stock code under every hook
  and every hook's function in the blob.
- Every test on the pedal ends with flashing NUX's image back and checking that the pedal starts
  as stock, with its loops and settings
  ([building and flashing](docs/building-and-flashing.md)).
- Nothing may write the flash from our code. The firmware's own flash functions serve the user
  GIF, and that stays so.

## NUX's material

- NUX's files (the zips, the image, the updater, the PDFs) and anything made from them (unpacked
  sections, decompiles, the Ghidra project, built images, extracted samples or parts) are never
  committed. They live in `firmware/official/`, `firmware/patched/` and `build/`, which git
  ignores. No vendor pixels in the repository either, except the screen renders in
  `web/screens/`.
- In docs and code a firmware function is named by its `symbols.ld` name or by what it does and
  its address. No decompiler output (Ghidra's `FUN_` names, its `param_N` and `uVarN`
  variables), no copied code.
- `make leaks` before every commit: personal paths, e-mail addresses, decompiler names, and
  binaries that are not our pictures or fonts. Your own names go in a file outside the
  repository, named by `LEAKS_EXTRA` in `env.local`.

## Docs

- A finding goes into the firmware doc of its area, with its marker and names as
  [the firmware docs](docs/firmware/README.md#reading-these-docs) say. A new name goes into
  `symbols.ld` first ([reverse engineering](docs/reverse-engineering.md), "Naming").
- A mod is documented in its C file's top comment, its addresses in `mod/hooks.ts`.
- Docs describe the firmware and the mods as they are, impersonal: no dates, no history of how
  it was found. Decisions go to [decisions](docs/decisions.md), one line with the reason, open
  questions to the doc's "Open questions".
- Plain words: short sentences, examples first, facts rather than claims. No selling words, no
  calls to action, no promises. In prose, a full stop or a comma rather than a semicolon.
- Lines wrap at 100 characters, tables may be longer. `tests/unit/docs.test.ts` checks names
  with addresses, links and markers.

## Code

- **C** (`mod/src/`): one file per mod. Firmware functions and data only through `fw.h`, with
  their names in `symbols.ld`. Warnings are errors. Off by default means exactly stock.
- **The patch** (`mod/hooks.ts`): one section per mod, every change `[address, bytes, what]` with
  the "what" in plain words.
- **TypeScript** everywhere outside `mod/src/` (but `eslint.config.js`), checked by
  `npm run typecheck` (one `tsconfig.json`), linted by ESLint and Prettier (`make lint`). Node
  runs it as it is, so only syntax it can strip (`erasableSyntaxOnly`: no enums, no namespaces, no
  parameter properties), type-only imports as `import type`, imports with their `.ts`.
  Dependencies go into `package.json`, pinned, never system-wide.
- **Settings and pictures**: a row's bit is never reused (`mod/src/mods.h`), and new pictures get
  new ids at the end of their group, so a pedal can go between releases.

## Tests

- While working: the tests of what changed. A single one:
  `node --test --test-name-pattern '<name>' tests/official/<file>.test.ts`.
- Before a commit: `make test` and `make lint`, plus `make test-page` when the page changed.
- The page's screenshots, to compare a change by eye: `node tools/shots.ts [WxH …]` writes each
  page into `build/shots/`.
- The drum patterns on the pedal: `node tools/drum_vectors.ts build/drum` writes a test
  `PATTERNS.BIN` for the drive, the `STATUS.TXT` the mod must write for it and what each cell
  must play.
- `tests/unit/` needs none of NUX's files, `tests/official/` runs on them and skips without them
  (those that build the blob also without the Arm toolchain). CI downloads NUX's files
  (`make fetch-official`) and runs every test, the page tests included.

## Commits

- One change per commit, with what changed in the first line and why in the body. Say whether it
  was tested on the pedal.
- The pins in `release.json` change only for a release. Until then a changed blob fails the
  tests that compare it with them, as it should
  ([releasing](docs/releasing.md#the-pins-between-releases)).

## Pull requests

- An issue first for a change that takes something scarce: a new mod or MODS row, a settings bit,
  picture ids, code space (little is left). Docs, page changes and fixes can come as a pull request
  directly.
- A pull request goes to `main`. It says what changed and why, and whether it was tested on the
  pedal with the rollback to NUX's image. Docs and the page need no pedal.
- CI builds the blob, lints and runs the tests, those on NUX's files included. A change for a
  release then moves to the release's branch and reaches `main` with it, after the maintainer's
  pedal test. Docs and page changes that leave the blob and the image as they are merge into
  `main` directly ([branches](docs/releasing.md#branches)).
- A hobby project with one maintainer: reviews are best effort, and not every change fits. A
  change of direction is better as a fork, whose images and page say they are the fork's.
- Contributions are under the repository's MIT licence ([LICENSE](LICENSE)).
