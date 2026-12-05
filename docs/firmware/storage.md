# Storage: settings and the memory slots

Where the pedal keeps its global settings and memory slots, and how they get saved. The drive
itself: [storage](README.md#hardware).

## `system.cbd`

Default: [static].

The global settings and the memory slot table are one file, `NML-3DLS/DATA/SYSTEM.CBD` on the
pedal's storage, not in the flash that holds the firmware, so they survive updates [pedal].

- **Size and copy in RAM.** 0x2430 bytes, kept whole in RAM at `system_cbd` (0x20276D58).
- **Layout.** A header of 0x7C bytes (the magic `NUX NML-3DLS`, a date string, `Hardware…`,
  `SoftwareV…` with the version, `WavStreamErrorflag`, 20 bytes at +0x68), then **99 memory slot
  records of 0x5C bytes** (named `W001_1` …), then **32 bytes of global settings at file +0x2410 =
  RAM 0x20279168 … 0x20279187**.
- **Load.** `settings_load` (0xA93C) runs at boot: it opens the file, reads 0x2430 bytes and
  checks the magic. If that fails, `settings_defaults` (0xA82C) writes a new file: the header, 99
  empty slots and the settings from the table at 0xA91C.
- **Save.** `settings_autosave` (0xA788), called from `main_loop` (0x3D88) and
  `settings_para_press`, compares the 32 settings bytes with a shadow copy (0x2000CBAC). After a
  change it counts to 300 (0x2000CBA8) and then writes the whole file again (seek 0, write 0x2430
  bytes, sync). It also saves when the 20 bytes at header +0x68 change. So **any change to a
  settings byte is saved on its own**, and a new setting needs no save code [pedal].
- The version string in the header is written when the autosave writes the file: it shows the
  firmware that last saved settings, not the one that booted last.

## The global settings

Default: [static]. At 0x20279168, file +0x2410. Every byte +0x00 … +0x1E is read somewhere in
the code (a scan of literal and register-relative accesses).

| Byte | RAM | Setting |
|---|---|---|
| +0x00 s16 | 0x20279168 | the memory slot loaded (`memory_slot`) [pedal] |
| +0x09 | 0x20279173 | REC MODE: 0 INSTANT, 1 DETECT, 2 PRE-BEAT [pedal] |
| +0x0A | 0x20279174 | STOP MODE: 0 IMMEDIATE, 1 ONE SHOT, 2 LOOP END, 3 FADE OUT [pedal] |
| +0x1F | 0x20279187 | never accessed by the stock firmware, 0 by default. The mods keep their row bits here (`settings_mods`) [pedal] |

The official firmware ignores +0x1F, so a pedal can go back and forth between the official and
the modded firmware without harm [pedal].

## Open questions

- Not traced yet: the slot records' fields, the loops' audio files, whether bytes after the
  file's 0x2430 would be kept by its load and save.
