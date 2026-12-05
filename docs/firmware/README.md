# The pedal and its firmware

NUX's Dual Loop Stereo (NML-3DLS) and its official firmware V2.2.0 ("stock"), as far as the mods
need them: the controls, the hardware, the boot, what runs where. The areas have their own docs:
[drums](drums.md), [loops](loops.md), [input](input.md), [ui](ui.md), [storage](storage.md) and
[the image format](image-format.md). Where the mods change the firmware: the top comments of
`mod/src/*.c` and every address in `mod/hooks.ts`.

## Reading these docs

- **Markers.** [pedal]: confirmed on the pedal, by a test image, a mod in use or a recording.
  [static]: read from the code, not tested. [predicted]: inferred, not yet seen. A section names
  its default on its first line ("Default: [static].") and facts that differ carry their own.
  Test a [static] or [predicted] fact on the pedal before a mod relies on it.
- **Addresses.** Code addresses as Ghidra shows them: file offset − 0x200, linked at 0x0. A
  pointer to a function is its address + 1 (Thumb). RAM from 0x20000000. Resources by their
  container entry ("entry +0x84"), since the section moves with the code's length.
- **Names** are ours, each in [`firmware/v2.2.0/symbols.ld`](../../firmware/v2.2.0/symbols.ld). A
  name followed by an address (`drum_tick` 0x9FFA) is that symbol, a place inside a function is
  "at 0x…", a field an offset (+0x22) of a structure named nearby, a flag a bit
  (`looper_state` bit 0x100), a size in words. A function without a name is given by what it
  does and its address. The C code adds `fw_` (`fw_drum_tick`), library names stay as they are
  (`lv_…` LVGL 8, `f_…` FatFs, `memcpy`).

| Word | Meaning |
|---|---|
| **loop** | one of the two loops, 1 and 2 (A and B on the pedal). The code's names call them tracks |
| **active loop** | the loop whose drum settings the drum engine holds (`active_track`), in A/B SPLIT the selected one |
| **audio block** | 8 samples at 44.1 kHz (0.18 ms), the unit of the audio code and the drum clock |
| **beat, bar line** | the drum clock's beat, and the moment its beat wraps to 0. A loop's beats count from its start |
| **tick** | 1/120 of a beat, the drum parts' time unit |
| **style, part, groove** | a style is 16 drum parts for one meter (ROCK-1, FUNK-2 …), shown as a 4 × 4 grid. The groove byte picks the cell: strength vertical, variation horizontal |
| **kit** | a set of drum sounds in the sample bank. Each part names its kit |
| **record** | a loop's 16 bytes of drum settings (`drum_records`) |
| **memory slot** | one of 99 stored pairs of loops with their drum settings |
| **UI side, audio side** | the code that handles keys and the screen, and the code that runs per audio block (below) |

## The pedal

Default: [pedal].

| Control | Does | Code |
|---|---|---|
| **Footswitch 1, 2** | press: record, play, overdub. Hold: undo, redo. Double press: stop. Press and hold: clear | keys 1, 2 ([input](input.md)) |
| **Footswitch 3, CTRL** | a function per loop mode (CTRL SETTING): STOP/CLEAR, DRUM ON/OFF, TAP, OCT, BOOST, REVERB ON/OFF | key 3 |
| **External footswitch** (TRS) | TIP and RING with functions set in EXP FS SETTING | keys 10–12 |
| **LOOP MODE**, **DRUM/STYLE**, **TAP**, **SAVE** | the loop mode, the drum page (not in GIG), tap tempo, save the memory slot (hold: delete) | keys 4–7 |
| **HOME**, **PARA** encoders | turned: memory slot, menu rows, values. HOME pressed: back, in A/B SPLIT also the active loop | keys 8, 9, 0x100, 0x101 |

- **Loop modes** (`loop_mode` 0x20002F10): **A+B SYNC** (0): both loops play at once on one beat
  grid, footswitch 1 acts on the selected loop, footswitch 2 selects, one drum state for both.
  **A/B SPLIT** (1): one loop at a time, footswitch 1 loop 1, footswitch 2 loop 2, each loop with
  its own drum style, groove and on/off, tempo and meter shared. **GIG** (2): a free-form A/B
  without drums.
- **REC MODE**, how a first loop's recording starts: INSTANT at the press, DETECT at the first
  note over a threshold, PRE-BEAT after a one-bar count-in. A loop recorded while the other plays
  starts at the next bar line of the shared grid ([loops](loops.md)).
- **STOP MODE**: IMMEDIATE, ONE SHOT, LOOP END, FADE OUT. In stock **every loop stop also stops
  the drums** ([drums](drums.md)).
- **Drums**: 29 styles in 4/4 and 13 in 3/4, each a 4 × 4 grid with a default tempo. DRUM ON/OFF
  with a loop playing mutes and unmutes them in time, with none playing it stops them or starts
  them from bar 1.

## Hardware

Default: [static], the memory and flash read on the pedal by a probe [pedal].

- **NXP i.MX RT1042**, Cortex-M7, running from ITCM. Built with Arm Compiler (Keil MDK) on NXP's
  MCUXpresso SDK (SAI, eDMA, USDHC, FlexSPI, LPUART, eLCDIF, PXP) with LVGL 8 and FatFs. A 960 ×
  376 display, audio at 44.1 kHz in 8-sample blocks, USB-MIDI and, in USB mode, mass storage.
- **Flash**: 32 MB serial NOR on FlexSPI at 0x60000000 (XIP). The app image starts at
  0x60040000. Behind it lie the user boot GIF's cache ([image format](image-format.md)), then erased
  flash from about 0x1AA0000, of which 0x1C30000 … 0x1FFFFFF (3.8 MB) lies behind the largest
  possible GIF [pedal]. The bootloader sits below the app [predicted]. The app writes the flash only
  for the user GIF and one erase in `settings_para_press` (`flash_erase` 0x1F460, `flash_program`
  0x1F52C), suspending tasks around it, since audio, drums and pictures read the flash directly.
- **Storage**: an SD card or eMMC behind USDHC, a FAT32 volume `NUX LOOPER` (34 GB), separate from
  the flash [pedal]. Everything is under `NML-3DLS/`: `DATA/SYSTEM.CBD` (settings and memory
  slots, [storage](storage.md)), `WAVE/` (a folder per slot and loop), `GIF/` (the user's boot
  GIF), and the mods' `DRUM/`. FatFs without long file names, and no clock: every file gets the
  same timestamp. **Settings, loops and the boot GIF survive every update and rollback**, since
  the updater writes only the flash [pedal].

**Memory** [pedal] (GPR16 = 0x00200007, GPR17 = 0xAFFFFFFF, GPR14 = 0x00AA0000: the bootloader
configures FlexRAM, the app never writes these registers):

| Region | Use |
|---|---|
| ITCM 0x00000 … 0x4FFFF | the code (`code_len` = 0x4E188), then the mods' blob |
| ITCM 0x50000 … 0x6FFFF (128 KB) | **unused**: power-on noise, and a pattern written there stayed unchanged through recording, overdubs, slot saves and loads, PRE-BEAT and USB mode. The mods keep data here |
| DTCM 0x20000000 … 0x2000F6D0 | initialised and zeroed data (the scatter-load's regions) |
| DTCM 0x2000F6D0 … 0x2000F8D0 | the main stack |
| from 0x200086A8 | the heap: `heap_alloc` (0x1FD9E) only bumps a pointer (bytes used at 0x200086A4, 0x1AE4 after the settings page), no free, no bounds check, 0x15C bytes to spare before `drum_part` (0x2000A2A8) |
| OCRAM2 0x20200000 … 0x2027FE08 | zeroed at boot: the task stacks and large state, `system_cbd` at 0x20276D58 |

ITCM is 448 KB (14 banks), DTCM 64 KB (2), no FlexRAM OCRAM. ITCM is read-write (the MPU's
region 4 maps 512 KB at 0x0), and nothing points at DTCM from 0x20010000 [static].

## The bootloader

Default: [pedal].

The bootloader's update mode is independent of the app, so any image can be replaced, also one
that doesn't start: hold **LOOP MODE + footswitch 2** while plugging in the power. NUX's updater
sends the image over USB-MIDI, the bootloader checks its layout and CRCs and aborts at 1–2 % if
it refuses it, then stays in update mode for another one. The steps:
[building and flashing](../building-and-flashing.md). What it accepts:
[image format](image-format.md).

Other power-on combinations: footswitch 2 + DRUM/STYLE shows the factory test screen, which
names each key pressed. **Footswitch 2 + TAP is a factory reset that deletes every recorded
loop**. Others are untested.

## Boot

Default: [static].

```
Reset_Handler 0x4DBB8   cpsid i; VTOR = 0; MSP = vector[0]; SystemInit(); cpsie i; __main()
SystemInit    0x4C5DC   NXP's: FPU on, watchdogs and SysTick off, I-cache on
__main        0x4DE68   PSP, FPU, then 0x4DE34 → __scatterload 0x4DB14 → probably main, 0x27DF8
```

The vector table sits at the code's start (initial SP 0x2000F8D0). Ghidra's analysis doesn't
apply it, so the reset handler is a function only once `symbols.ld` is imported.

**Initialised RAM is compressed.** `__scatterload` walks a region table at 0x4DC4C … 0x4DC94:
`__scatterload_zeroinit` (0x4DA20) zero-fills 0x20000000 +0x4B8, 0x20005D20 +0x184, 0x20005EA4
+0x982C and 0x20200000 +0x7FE08, `__decompress` (0xC62, armlink's
LZ77) unpacks 0xF15 bytes at 0xCFC to 0x200004B8 (0x57A8 bytes) and 4 bytes at 0x4E184 to
0x20005C60 (0xA4 bytes). So **pointer tables in initialised RAM are not in the raw image**:
`make unpack` writes the RAM images (`tools/scatterload.ts`) to load into Ghidra.

**The boot step** at 0x2020 (reached through a pointer at 0xCB1C) runs the drum init (`drum_init`
0x99CC → `sampler_init`, called at 0x204A), the settings (`settings_load`, [storage](storage.md))
and the UI, calling 0xABD0 at 0x205E and 0xC770 at 0x2080. With r0 = 0x42 it skips the drums and
settings, perhaps for USB mode. The same sequence runs from `settings_para_press` (at 0x86D6) and
at 0x11B72 and 0x11C5E. Mods hook its calls to run at boot [pedal]. The user boot GIF's cache is
checked against `GIF/UserGIF.gif` at boot.

## What runs where

Default: [static].

- **The audio side**: `audio_task` (0x40C24) handles one audio block (0.18 ms) at a time: the
  input ring (`track_ring_write`), the loops' playback with DETECT's scan (`track_play_engine`),
  the drum clock (`drum_tick`), the drum voices (`sampler_mix`) and the effects. The recording
  engine (`track_record_engine` 0xE280) runs per loop, outside this path.
- **The UI side**: the key dispatch ([input](input.md)) and its handlers (`drum_toggle`,
  `ctrl2_press`, the footswitch handling, `track_rec_start`, `track_rec_arm`, `track_play`).
- **Locking**: `critical_enter` (0x1A348) and `critical_exit` (0x1A364) set BASEPRI to 0x40 with
  a nesting count, as FreeRTOS's `taskENTER_CRITICAL`. The UI side changes the drum engine and
  the loops' flags inside such a section, so a block never sees half a change, as long as the
  audio's priority is one BASEPRI 0x40 masks [predicted].
- **Drawing**: `ui_post` (0xB734) posts a message of 0x18 bytes `{callback, data …}`, and the UI
  task calls the callback with it ([ui](ui.md)).

**Rules for a hook** [pedal], which the mods follow:

- Code called from the audio side runs every 0.18 ms: it stays short and never touches files.
- Code on the UI side that changes drum or loop state does it inside the critical section.
- File access (FatFs) only on the UI side or at boot.

## Open questions

- Is `audio_task` an RTOS task or the audio interrupt, at which priority? It decides what a hook
  there may call and whether the critical section keeps it out. The tasks, their stacks and
  priorities.
- The boot task's full sequence and the RTOS start.
- What the bootloader accepts and where it lives: [image format](image-format.md).
