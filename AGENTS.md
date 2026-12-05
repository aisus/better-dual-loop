# AGENTS.md

Guidance for coding agents in this repository: Better Dual Loop, an unofficial mod of NUX's Dual
Loop Stereo (NML-3DLS) looper firmware V2.2.0, the page that makes it, and the tools to analyse the
firmware. There is no vendor source code: the work is analysis of NUX's binary, our C code in
`mod/src/`, the patch (`lib/patch/`, `mod/hooks.ts`), the page (`web/`) and the tools (`tools/`),
all TypeScript. The folders are listed in [README.md](README.md), "Repository", the rules are in
[CONTRIBUTING.md](CONTRIBUTING.md), the reference and the how-tos in [docs/](docs/README.md).

## Hard constraints

A summary. The rules in full are in [CONTRIBUTING.md](CONTRIBUTING.md) ("The pedal's safety",
"NUX's material"): a change goes there first, then here.

- **The pedal must always stay recoverable with NUX's updater and image.** Make and propose only
  images in NUX's app-image format, built by these tools from the official image. Nothing may
  write the flash from our code. Every pedal test ends with the user flashing NUX's image back
  and checking the pedal.
- **The updater's settings stay as NUX ships them**, its address field (0x80000) included. Never
  propose changing them: another address could make the bootloader overwrite itself.
- **NUX's files are read-only and never committed** (`firmware/official/`). Everything made from
  them goes to `build/` or `firmware/patched/`. No decompiles, no copied vendor code, no vendor
  pixels in the repository (except the screen renders in `web/screens/`). Patches are our bytes
  at known addresses.
- **Before an image is flashed, `make test` passes with NUX's files in place**, apart from the
  pins of unreleased mods ([releasing](docs/releasing.md#the-pins-between-releases)). It repacks
  NUX's image byte for byte and checks the bootloader's layout rules, the stock code under every
  hook and every hook's function in the blob.
- **No personal details** in anything committed: `make leaks` before every commit.

## Commands

In the repository's root (`make` lists the targets, `env.local` the local folders):

```
make setup                 # the Node packages, the page tests' Chromium
make fetch-official        # NUX's zips from NUX's server, the image and the updater unpacked
make check-official        # NUX's files against firmware/SHA256SUMS
make blob                  # the mods blob (build/mods/), pinned in release.json
make test                  # the tests (those on NUX's files skip without them)
make test-page             # the page in a browser (~20 s)
make lint                  # ESLint and Prettier, then the leak check
make image OUT=firmware/patched/<name>.bin [DEV=V2.2.0-DEV1.5]   # a development image
make unpack                # build/v2.2.0/: header, code.bin, resources.bin, RAM images
make ghidra                # a new Ghidra project (build/ghidra/) with symbols.ld's names
make names                 # the project's names against symbols.ld
make patterns              # build/patterns.tsv: the patch's changes with patterns, for a port
make art                   # the mod's pictures (mod/images/)
make clean                 # the blob's build only (build/mods/)
```

Each tool's first comment lines give its usage (`node tools/<tool>.ts …`). Ghidra scripts:
`node tools/ghidra.ts <Script.java> args …` (read-only, `GHIDRA_WRITE=1` to save). Redirect large
decompiles into `build/`. The page: `npm run dev`, `npm run build` (after `make blob`).

## Where to look first

- **Names**: `firmware/v2.2.0/symbols.ld` is the single source of every firmware name, read by
  the linker and the Ghidra import. The Ghidra project is disposable (`make ghidra`).
- **A mod**: the top comment of its `mod/src/*.c`, its changes in its section of `mod/hooks.ts`
  ([the list](docs/README.md#the-mods)).
- **Ghidra misses about 31 % of the code**: before taking a place as a function's only caller,
  scan the binary ([reverse engineering](docs/reverse-engineering.md), "What Ghidra misses").
- **Before flashing a changed hook**, check the patched code in a separate Ghidra project
  ([reverse engineering](docs/reverse-engineering.md), "Checking patched code").
- **The bootloader's layout rules** and the blob's room:
  [image format](docs/firmware/image-format.md), [writing a mod](docs/writing-a-mod.md).
