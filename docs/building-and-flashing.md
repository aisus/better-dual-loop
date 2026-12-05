# Building and flashing

How to make a development image of changed mods, flash it, test it on the pedal and get back to
NUX's firmware. Commands run in the repository's root, set up as in
[CONTRIBUTING](../CONTRIBUTING.md).

## Build a development image

```
make image OUT=firmware/patched/<name>.bin DEV=V2.2.0-DEV1.5
```

It builds the blob from `mod/src/`, runs the patch on NUX's image and writes the result. `DEV`
marks the build on its boot screen and in the MODS page's title bar, so it can't be taken for a
release. The tool says whether the result is the released image (`release.json`) and makes it
anyway: the page makes only the released one. It runs `tools/art.ts` (the pictures with the
`DEV` version) and `tools/image.ts`, whose first comment lines give their options.
`tools/image.ts` takes NUX's `.bin` or zip, and without `--images` it uses the release's pictures.
Before flashing a changed hook, check the patched code in Ghidra
([reverse engineering](reverse-engineering.md), "Checking patched code").

## Flash

The same steps install any image, the official one included, also after an image that doesn't
start.

1. Unplug the pedal's power.
2. Hold the **LOOP MODE button** (the leftmost of the four small buttons) **and footswitch 2**,
   then plug the power back in. The screen shows "Device Firmware Update".
3. Connect USB-C and open NUX's `MIDI_DFU_Updater.exe` (in the official zip).
4. Choose `MIDI-DFU` as both *MIDI Device Out* and *MIDI Device In*. Leave the other settings as
   they are.
5. Click `file...` and pick the image. From WSL, Windows reaches the Linux files as
   `\\wsl.localhost\<distribution>\<path>`.
6. Click `Start Update`, wait for it to finish, then unplug the power to restart.

The progress reaches 100 %. If the bootloader refuses an image it aborts at 1–2 % and stays in
update mode, ready for another one. An image that stops at 98 % was not padded to 0x200 bytes,
so it was not made by these tools ([image format](firmware/image-format.md)).

## Test on the pedal

1. **The boot screen** shows the release lines under NUX's logo (`V2.2.0-DEV…` for a marked
   build), the bottom bar still V2.2.0.
2. **The MODS page** (settings, the tile after RESET) shows its rows and switches them.
3. **The change itself**, by a test plan written before flashing: each case, what to do, what to
   expect, and what must stay as before. For timing, record the pedal's output against a click
   or a synthesizer (drums on one track, the loop on the other, 44.1 kHz) and measure.
4. **What must not break**: a loop recorded, overdubbed, stopped and played in both loop modes,
   the drums started and stopped, a memory slot saved and loaded, the rows after a power cycle.
5. **Rollback**: flash `firmware/official/V2.2.0/NML-3DLSFirmwareV2.2.0.bin`. The boot screen
   shows no lines, the stored loops play, the settings are as they were. Only then is a change
   done.
