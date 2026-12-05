# Reverse engineering

How to find and understand code in NUX's firmware: unpacking the image, the Ghidra project with
our names, the scripts, what Ghidra misses, naming, probes on the pedal, and checking patched
code. Commands run in the repository's root, set up as in [CONTRIBUTING](../CONTRIBUTING.md). What
has been found so far is in the [firmware docs](firmware/README.md).

## Unpack the image

```
node tools/firmware.ts info firmware/official/V2.2.0/NML-3DLSFirmwareV2.2.0.bin
node tools/firmware.ts unpack firmware/official/V2.2.0/NML-3DLSFirmwareV2.2.0.bin build/v2.2.0
```

Short: `make unpack`. `unpack` writes the header, `code.bin` (the code section, loaded at 0x0),
`resources.bin`, and in `ram/` the initialised RAM the boot decompresses: tables of pointers there
are not in the raw image ([boot](firmware/README.md#boot)). `firmware.ts repack` packs the parts
again to the identical image. Pictures: `firmware.ts pictures <image>` lists the groups,
`firmware.ts pictures <image> <group> <folder>` writes a group's pictures as PNGs.

## The Ghidra project

The project is disposable: it is made from the official image and gets every name from
[`firmware/v2.2.0/symbols.ld`](../firmware/v2.2.0/symbols.ld). `make ghidra` unpacks the image,
imports `code.bin` into a new project in `build/ghidra/` (`ARM:LE:32:Cortex`, base 0x0, its
commands in the Makefile) and applies the names, in about a minute. `make names` checks that the
project's names are `symbols.ld`'s. `analyzeHeadless` exits with 0 even when the import fails:
`build/ghidra-import.log` must say `Import succeeded`. The import runs Ghidra's auto-analysis
(about 30 s), which finds about 1370 functions, 69 % of the code. `ImportSymbols` then creates
the functions the analysis misses and names every function and data item. Load the RAM images
into the project at their addresses when you need the pointer tables. The GUI works through WSLg
too (`$GHIDRA_HOME/ghidraRun`).

## The scripts

`node tools/ghidra.ts <Script.java> args …` runs a script from `tools/ghidra/` headless
on the project, read-only, and prints only the script's output. With `GHIDRA_WRITE=1` it saves
the changes. Addresses are Ghidra's. `Refs`, `Decompile`, `Disasm` and `MakeFunctions` also take
a function's address as `symbols.ld` gives it (+ 1, Thumb).

| Script | Does |
|---|---|
| `Refs` | references to each address given, with the function they are in |
| `Decompile` | the functions containing the addresses given, decompiled |
| `Disasm` | disassembles ranges `start:end` |
| `MakeFunctions` | disassembles and creates a function at each address, `0xADDR=name` also names it |
| `FindBitClear` | `bic`/`and` instructions that clear a bit in a value loaded from an address |
| `RegOffsets` | register-relative accesses from a literal: who reads which field of a structure |
| `ImportSymbols` | applies `symbols.ld`'s names (without the C code's `fw_`) |
| `ExportSymbols` | writes the project's names as `symbols.ld` lines, to compare with it |

Decompiles are vendor code: keep them in `build/`, never in the repository.

## What Ghidra misses

- **Code it has not disassembled.** `Refs` only sees references from disassembled code, about
  69 % of it. Before taking a place as a function's only caller, scan `code.bin` for every `bl`,
  `b.w` and conditional `b.w` to the target, and for pointers to it (its address + 1). One
  function had five callers where `Refs` showed one, and a mod that hooked only those would have
  missed four (the LED calls, `mod/src/sync_fs_per_loop.c`). Disassemble the gaps with the
  toolchain's objdump:

  ```
  $MODS_TOOLCHAIN/bin/arm-none-eabi-objdump -D -b binary -marm -Mforce-thumb --adjust-vma=0 \
      --start-address=0x4FF0 --stop-address=0x5010 build/v2.2.0/code.bin
  ```

- **Function bodies.** Ghidra sometimes folds code that is its own function into another one's
  body (the footswitch handling into `evt_main_pedal1`). A name in `symbols.ld` creates the
  function on import.
- **Pointers in initialised RAM**, which only the RAM images show.
- **The vector table**: the reset handler is a function only once `symbols.ld` is imported.

## Naming

A name is ours: what the thing does, in the style of the existing names (`drum_tick`,
`track_rec_arm`, `settings_para_knob`). Ghidra's `FUN_…` names never appear in the docs.

1. Check that the address is a function's entry (or the data's start), not a place inside one.
2. Add it to `firmware/v2.2.0/symbols.ld`, in address order: `fw_` + the name, at the
   address + 1 for a function (Thumb code), the address for data.
3. Apply it to the project with `ImportSymbols`, as under "The Ghidra project".
4. If the mods' C code uses it, declare it in `mod/src/fw.h`.

`tests/unit/docs.test.ts` checks that every name with an address in the docs is `symbols.ld`'s.

Each finding goes into the firmware doc it belongs to, written as
[those docs](firmware/README.md#reading-these-docs) say, with its marker.

## Testing on the pedal

- **A test image** changes one thing and shows the effect: a picture, a constant, a call.
- **A probe** is C code run on the pedal that writes what it finds to a file on the USB drive,
  built and hooked in like a mod for development images only. It shares the blob's region with
  the mods and its little room left ([writing a mod](writing-a-mod.md#how-the-mods-work)), so its
  code stays small and its larger buffers go outside the blob (there, "Variables").
- **Recordings** of the pedal's output measure timing to a tenth of a millisecond.

Every test image ends with a rollback to NUX's image ([building and
flashing](building-and-flashing.md)).

## Checking patched code

A hook whose target only moved with the blob needs no look: the patch takes the address from
`mods.sym`, and the tests check every hook against it. Before an image with a new or changed hook
goes on the pedal, look at what the patch wrote (`<official>` is NUX's `.bin`,
`firmware/official/V2.2.0/NML-3DLSFirmwareV2.2.0.bin`, or its zip):

```
node tools/image.ts <official> build/check/image.bin
node tools/firmware.ts unpack build/check/image.bin build/check
mkdir -p build/ghidra-check
$GHIDRA_HOME/support/analyzeHeadless build/ghidra-check check -overwrite \
    -import build/check/code.bin -processor ARM:LE:32:Cortex -cspec default \
    -loader BinaryLoader -loader-baseAddr 0x0 -noanalysis \
    -scriptPath tools/ghidra -postScript Disasm.java 0x3800:0x3808 0x4E200:0x4E240
```

`Disasm` prints each range among Ghidra's log lines, for example `00003800 4bf0f0be b.w
0x0004f5e4`: footswitch 1's branch in A+B SYNC now jumps into the blob. Check each hooked place:
the branch lands on our function (`build/mods/mods.sym`, from the same build, has their
addresses), the instructions around it are intact, and our code's start reads as intended.