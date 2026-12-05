# Writing a mod

How the mods change NUX's firmware, and the steps from an idea to a mod that passes on the pedal.
Each existing mod is described at the top of its C file ([the list](README.md#the-mods)). The
smallest one, a worked example of every step below, is the red delete dialog:
[`delete_dialog.c`](../mod/src/delete_dialog.c), its section of `mod/hooks.ts` and its `STOCK`
entry in `tests/official/mods.test.ts`. Commands run in the repository's root.

## How the mods work

- **The C code** (`mod/src/`): one file per mod, `mods.h` (the row bits, what the mods' files
  share), `fw.h` (the firmware's functions and data as C, `fw_` + the name), linked against
  `firmware/v2.2.0/symbols.ld` by `mod/src/mods.ld`.
- **The blob**: `make blob` (warnings are errors, no C library, no gc-sections) builds
  `build/mods/mods.bin`, linked at **0x4E200** right after NUX's code, and `mods.sym`. The
  bootloader loads code up to 0x4FE00, so the blob has **7168 bytes**, of which
  MOD1.4 uses 5988, leaving 1180 ([image format](firmware/image-format.md)). The size of
  `build/mods/mods.bin` is what a build uses.
- **The patch** (`mod/hooks.ts`, run by the page and by `tools/image.ts`): every change to NUX's
  code as `[address, bytes, what]`, one section per mod, at fixed addresses since the input is
  pinned by its SHA-256 (`release.json`). It pads the code to the resources, appends the
  pictures and fixes the CRCs. `make patterns` writes each change with a unique pattern around
  it, for a [port](porting.md).
- **Variables** are plain C. `mods.ld` keeps `.data` and `.bss` in the blob, which the bootloader
  copies into read-write ITCM at every boot, so they start with their initial values without
  start-up code. Larger buffers go into the unused ITCM from 0x50000 (`drum_pool` in `mods.ld`),
  whose content is undefined at power-on ([firmware](firmware/README.md)).
- **Settings**: one bit per row in the settings byte +0x1F (`settings_mods`), saved by the
  firmware's own autosave. The bits and their rule are in `mod/src/mods.h`.
- **Pictures**: made by `tools/art.ts` into `mod/images/` (Open Sans Bold, to the stock pictures'
  measures) and appended as the next ids of their groups (`PICTURES` in `mod/hooks.ts`): the
  group tables move to the resources' end, the old entries keep pointing at the stock pictures.
  Everything appended must lie inside the container's last file, or a user boot GIF upload erases
  it.
- **The release on the boot screen**: `Better Dual Loop` and `V2.2.0-MOD1.x · unofficial mod by
  aisus` under NUX's logo. Picture 3/17 is the stock logo's RLE4 records, read from the user's
  own image, followed by our lines (`under: 14` in `PICTURES`), so no stock pixel is in the
  repository. Two constants move the logo up (at 0xC42A, y 96 → 40) and switch to picture 17 (at
  0xC440). Group 3 is read through a copy in RAM, so it moves whole ([ui](firmware/ui.md)).

## Kinds of hooks

- **A call replaced**: a `bl` to a firmware function becomes a `bl` to ours, which calls the
  original where needed. Most hooks.
- **Instructions replaced by a call**: a few instructions become `bl ours` plus `nop`s, where no
  register or flag they set is used later. Ours does what they did, or not.
- **A jump to ours**: a `b.w`, and ours ends as the replaced code would, by returning for the
  function or by jumping back. Needed in leaf functions (they return with `bx lr` and save no
  `lr`), where a `bl` would overwrite the return address.
- **A pointer replaced**: in a page's key table or a literal pool that holds a callback. Ours
  handles its case and passes everything else to the stock function.
- **A constant changed**: an immediate in an instruction.

## 1. Decide what it does

- **What the player sees**, case by case, including what must stay as in stock. This becomes the
  test plan on the pedal.
- **A row or always on.** A row is off by default, and off behaves exactly as stock. A fix of a
  stock bug, or a change nobody would want off, can be always on.
- **The budget**: the room left in the blob ([above](#how-the-mods-work)). A large buffer takes
  room from the drum patterns' pool, whose promised 120 KB must still fit.

## 2. Find the place

With [reverse engineering](reverse-engineering.md): the function that does what is to change,
every caller of it (Ghidra misses some), and whether it runs on the audio or the UI side
([what runs where](firmware/README.md#what-runs-where)). Then choose the hook:

- Prefer replacing a `bl` or a pointer: ours calls the stock function and adds to it.
- Where instructions are replaced, check what reads their results: registers, the flags, `lr`.
- Change as few places as possible, and with the row off do exactly what the replaced code did.

## 3. The firmware's functions and data

Everything the C code uses needs its name in `firmware/v2.2.0/symbols.ld`
([reverse engineering](reverse-engineering.md), "Naming") and its declaration in `mod/src/fw.h`,
with what it does in a comment (data as structures with the known fields, offsets checked by
`_Static_assert`).

## 4. The C code

- One file, `mod/src/<name>.c` (`make blob` compiles every one), beginning with a comment: what
  the player sees, what the firmware did, how ours hooks in, the traps and limits. That comment
  is the mod's documentation.
- Every function a hook calls is named `mods_…`, not `static`, and stays in its file: `mods.sym`
  gives its address to `mod/hooks.ts`. A `static` function that only assembly calls needs
  `__attribute__((used))`. Functions other files call are declared in `mod/src/mods.h`.
- A row: a new `MODS_…` bit in `mods.h`, the next free one. `mods_on(MODS_…)` tells whether it is
  on.
- Where registers must be exact, a `naked` function in assembly does the minimum and calls C for
  the rest. `memcpy` is the firmware's.

## 5. The patch

In `mod/hooks.ts`: a section of its own (`// --- <name> ---` and a few lines on what the hooks do)
with its changes as `[address, bytes, what]`, built with `bl`, `bw`, `nops` and `pointer` from
`lib/patch/thumb.ts` and our addresses from `mods.sym`. Add it to `codeChanges`.

A place another mod already hooks is not hooked twice: that mod's function calls yours, declared
in `mods.h`. For example, a mod that colours the save dialog would be asked for its colour by the
delete dialog's function, which already handles both dialogs. Say so in both mods' top comments
and in the hooking mod's section of `mod/hooks.ts`.

## 6. A row on the MODS page

- **The bit**: the next free `MODS_…` in `mod/src/mods.h`, `MODS_ROWS` one up, and the row's
  place on the page in `ROW_BITS` (`mod/src/menu.c`).
- **The picture ids**: four per row (off, off selected, on, on selected). `menu.c` finds bits 0
  to 4 at `MODS_ROW_ID + 4 × bit`, and the ids after them are taken (the dimmed steps, then the
  scroll bar up to 0x94). A new row's pictures go after the last id in use, in a list of their own
  at the end of group 0x12 in `PICTURES` (`mod/hooks.ts`), and `menu.c` takes the row's id from
  there. Every existing id stays, so a pedal can go between releases.
- **The scroll bar** shows 3 of `MODS_ROWS` rows: the thumb's height (`THUMB_HEIGHT` in
  `tools/art.ts`) and its travel (`BAR_TRAVEL` in `menu.c`) follow the number of rows.
- **The pictures**: the row's text in `ROWS` in `tools/art.ts`, then `make art`. It redraws every
  picture, and the committed ones were rendered before this renderer, with slightly different
  edges (`node tools/art.ts --check` lists them all). Commit only the new pictures and those that
  changed, until a release re-renders them all.
- **The page and the docs**: the row in `web/pages/HomePage.vue`'s list, in the README's table and
  in [the list of mods](README.md#the-mods).
- **The screen renders**, from an image built without `DEV` (a marked one shows its version in
  the MODS page's title bar): `make image OUT=build/screens.bin`, then
  `node tools/screens.ts build/screens.bin web/screens`. Commit only the renders that changed on
  purpose: the renderer may change the others' bytes too.

## 7. Tests

- `tests/official/mods.test.ts` builds the image from a fresh blob and checks the code's and the
  resources' rules. Add each new hook's stock code to its `STOCK` table, written from the
  disassembly, so a hook at a wrong address fails there. A change without an entry fails too.
- A new row's pictures: the ids and counts in `mods.test.ts` ("the resources …") and group 0x12's
  count in `tests/unit/patch.test.ts`.
- The compiled code, where a check helps: `mods.test.ts` reads functions from
  `build/mods/mods.lst` (as for the record save's tail). `tests/unit/` is for TypeScript.
- Until the release, the tests that compare the blob with `release.json`'s pin fail, as they
  should ([releasing](releasing.md#the-pins-between-releases)).

## 8. On the pedal

Build a marked development image, check the patched code in Ghidra, flash, run the test plan,
then flash NUX's image and check the rollback ([building and flashing](building-and-flashing.md)).
Every firmware fact found on the way goes into its firmware doc, and a [static] fact the mod relies
on becomes [pedal] once the test shows it. For the players: the `README.md`'s rows, and a line in
`CHANGELOG.md`'s `## Unreleased` section at the top (start it if there is none), in plain words.
Then the [release](releasing.md).
