# Documentation

How NUX's Dual Loop Stereo (NML-3DLS) and its firmware V2.2.0 work, as far as the mods need it,
and how to build, test and release mods. The firmware is a vendor binary with no source code:
everything here comes from reading it and testing on the pedal, and each fact says which
([markers](firmware/README.md#reading-these-docs)). The pedal can always be restored with NUX's
updater and image. Read [building and flashing](building-and-flashing.md) before flashing
anything. Setting up: [CONTRIBUTING](../CONTRIBUTING.md).

To start on a mod, read [writing a mod](writing-a-mod.md), the top comment of a mod close to
yours ([the list](#the-mods)), and only the firmware doc of the area it changes. The other area
docs are reference, for when a hook leads there.

| Doc | What |
|---|---|
| [`firmware/`](firmware/README.md) | the pedal, the hardware, the boot, what runs where, the markers and words. Then by area: |
| [`firmware/drums.md`](firmware/drums.md) | the drum engine and clock, starts, stops and restarts, the loops' drum records, patterns, the sample bank |
| [`firmware/loops.md`](firmware/loops.md) | the loops in RAM, the input ring, starting a recording or playback, the external MIDI clock, STOP MODE |
| [`firmware/input.md`](firmware/input.md) | key events, dispatch per page, the footswitches, the external footswitch, CTRL, the LEDs |
| [`firmware/ui.md`](firmware/ui.md) | screens, the main screen's rings and dialog, the settings menu, the drum page, the boot screen |
| [`firmware/storage.md`](firmware/storage.md) | `system.cbd`, the global settings and their autosave |
| [`firmware/image-format.md`](firmware/image-format.md) | the header and CRCs, what the bootloader accepts, the resources, pictures |
| [`building-and-flashing.md`](building-and-flashing.md) | development images, flashing, the pedal test, the rollback |
| [`reverse-engineering.md`](reverse-engineering.md) | unpacking, the Ghidra project and scripts, what Ghidra misses, naming, probes, checking patched code |
| [`writing-a-mod.md`](writing-a-mod.md) | how the mods work, the kinds of hooks, from an idea to a mod |
| [`porting.md`](porting.md) | a new official firmware: compare, decide, carry over |
| [`releasing.md`](releasing.md) | the branches, the version, the pins, the release candidate, publishing |
| [`decisions.md`](decisions.md) | the design decisions with their reasons |

## The mods

Each mod is described at the top of its C file: what the player sees, what the firmware did, how
it hooks in, its traps. Every change it makes to NUX's code is in its section of
[`mod/hooks.ts`](../mod/hooks.ts).

| Mod | On | Since | Source |
|---|---|---|---|
| The MODS page | always | MOD1.0 | [`menu.c`](../mod/src/menu.c) |
| DRUMS ON STOP | row, bit 0 | MOD1.0 | [`drums_on_stop.c`](../mod/src/drums_on_stop.c) |
| SPLIT: INHERIT DRUMS, STRENGTH +1, VARIATION +1 | rows, bits 1, 3, 4 | MOD1.0, steps MOD1.3 | [`split_inherit_drums.c`](../mod/src/split_inherit_drums.c) |
| SYNC: FS PER LOOP | row, bit 2 | MOD1.2 | [`sync_fs_per_loop.c`](../mod/src/sync_fs_per_loop.c) |
| A+B SYNC: recording start | always | MOD1.2 | [`sync_rec_start.c`](../mod/src/sync_rec_start.c) |
| A/B SPLIT: recording start | always | MOD1.2 | [`split_rec_start.c`](../mod/src/split_rec_start.c) |
| The red delete dialog | always | MOD1.1 | [`delete_dialog.c`](../mod/src/delete_dialog.c) |
| Drum patterns from a file | always, with the file | MOD1.3 | [`drum_patterns.c`](../mod/src/drum_patterns.c) |
| The drums keep their beat | always | MOD1.4 | [`drum_grid.c`](../mod/src/drum_grid.c) |
| The release on the boot screen | always | MOD1.0 | [writing a mod](writing-a-mod.md#how-the-mods-work) |
