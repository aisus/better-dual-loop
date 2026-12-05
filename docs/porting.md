# Porting to a new official firmware

What to do when NUX releases a firmware after V2.2.0: compare it, decide whether to port, and
carry the names, the hooks and the pins over. No port has been done yet, so this is the plan the
tools are built for. Commands run in the repository's root.

The first sign is usually a failure of the weekly check (`.github/workflows/official.yml`): NUX's
product page names a firmware other than V2.2.0, or NUX's V2.2.0 zips no longer download as
`firmware/SHA256SUMS` lists them.

The mod supports one official firmware at a time. A port replaces V2.2.0: once it is released,
the page takes only the new official image.

## What a port depends on

The mods rely on V2.2.0 in these places, each listed with what to check in a new version:

| Relies on | In V2.2.0 | Check |
|---|---|---|
| Code addresses of every hook | the patterns of `make patterns` (`build/patterns.tsv`) | find each pattern in the new code |
| Firmware functions and data the C code uses | [`firmware/v2.2.0/symbols.ld`](../firmware/v2.2.0/symbols.ld) | find each again, by its callers and what it does |
| Room for the blob after the code | code ends at 0x4E188, the blob from 0x4E200 to 0x4FE00 (7168 bytes) | the new `code_len`: the blob must still end by 0x4FE00 (header + code below file offset 0x50000, [what the bootloader accepts](firmware/image-format.md#what-the-bootloader-accepts)) |
| Unused ITCM from 0x50000 | the drum patterns' pool | a probe on the pedal: nothing but the mods writes it during a long session ([memory](firmware/README.md#hardware)) |
| The drum clock and parts | `drum_tick`, the part format, the stop sites | the drum code ([drums](firmware/drums.md)), the part format of the stock parts |
| Picture groups and ids | groups 3, 0x11, 0x12 | `firmware.ts pictures` on the new image |
| The settings byte +0x1F | unused by V2.2.0 | still unused (a scan for accesses, as in [storage](firmware/storage.md)) |
| The pins | `release.json` | a new input pin, then the blob and output pins after the pedal test |

## 1. Compare

```
node tools/firmware.ts info <new image>
node tools/firmware.ts unpack <new image> build/<version>
```

Put the new download in `firmware/official/<version>/` and its SHA-256 into
`firmware/SHA256SUMS`. Then check the table above: the code's length and the room left, the
resources' layout, and the header's unknown words. Make a Ghidra project of the new code
([reverse engineering](reverse-engineering.md)).

## 2. Decide

Staying on V2.2.0 is an option: the pedal can always be flashed with V2.2.0 and the mods. A port
is worth it when the new firmware fixes or adds what players want. Weigh that against the work:
every hook, every firmware function the mods call, and a full pedal test.

While the port is underway, the page says so: set `newer_official` in `release.json` to the new
version (`"V2.3.0"`, `null` otherwise) and merge it without a tag, as a change of the page alone.
Every page then shows that NUX has released it, that the patcher still takes V2.2.0 for anyone
who has its zip, and that pedals with the mod keep working with the drum patterns
(`web/components/NewerOfficial.vue`, `tests/page/newer.test.ts`). While it is set, CI only warns
when V2.2.0's zips don't download (NUX may take them down), and the weekly check expects the new
version on NUX's page. The port's release sets it back to `null`.

## 3. Find the hooks again

Each row of the patterns (`make patterns`, from V2.2.0) is a pattern from V2.2.0's code that
contains one change. Search the new code for each: where it occurs exactly once, the change goes
there, `offset` bytes into it. Patterns that contain a branch (`bl`, `b.w`) don't survive a rebuild
of the firmware: their offsets change. Search for the bytes before and after the branch, then check
the place in Ghidra by what the code does. For the first pass, write a small script over the
patterns and the new `code.bin` (none is kept here).

## 4. Replace V2.2.0

- `firmware/<version>/symbols.ld` replaces `firmware/v2.2.0/`: every name found again in the new
  code, the same names where the function is the same. With it the addresses in `mod/hooks.ts`
  and the `STOCK` table of `tests/official/mods.test.ts`. The C code stays the same as long as
  the functions behave the same: it uses only `fw.h`'s names.
- The places that name V2.2.0: `git grep -i 'v2\.2\.0'` finds them. The Makefile (`NAMES`,
  `OFFICIAL`, `UNPACKED`, the downloads in `OFFICIAL_ZIPS`, the Ghidra project's name, also in
  `tools/ghidra.ts`), `firmware/SHA256SUMS`, `release.json` (`official` and the input pin), the
  tests' paths to NUX's files, the patcher page's rollback file name, `CONTRIBUTING.md`'s setup
  and the README.
- The docs then describe the new version: what differs is updated as any finding is.

## 5. Test

The full pedal test of every mod, row by row, then the rollback to NUX's new image
([building and flashing](building-and-flashing.md)). The release follows
([releasing](releasing.md)), with `newer_official` back to `null`. The drum patterns' format
stays the same unless the new firmware's styles change. Then a new format (2) with the editor
reading both.
