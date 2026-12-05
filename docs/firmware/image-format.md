# The firmware image

The layout of NUX's firmware file (`NML-3DLSFirmwareV2.2.0.bin`, 26,984,448 bytes), the rules
the bootloader holds an image to, and the resource section with its pictures, patterns and
sounds. The code: [`lib/patch/firmware.ts`](../../lib/patch/firmware.ts) (the header and its
checks, the CRCs, the patch's layout), [`tools/firmware.ts`](../../tools/firmware.ts) (info,
unpack, repack, pictures) and [`tools/bmp.ts`](../../tools/bmp.ts) (the pictures' format).

## The download

Default: [static] (the updater read from its strings, not run in a debugger). NUX's zip for Windows
(`NUX_DualLoopStereo_FW_V2.2.0_Windows.zip`) holds the updater `MIDI_DFU_Updater.exe` and the image.
The macOS zip holds the identical image and the same updater as an app. The updater sends the image
over USB-MIDI to the bootloader's update mode and checks nothing itself: the bootloader validates
the image ([below](#what-the-bootloader-accepts)). The image has no encryption and no signature,
only CRCs.

## Layout

Default: [static].

| File offset | Content |
|---|---|
| 0x000 | header, 0x200 bytes |
| 0x200 | the code, `code_len` bytes, loaded at 0x0 (ITCM) |
| `res_offset` | the resource section, to the end of the file |

The file is padded to a multiple of 0x4000, as the official one is. The bootloader drops a
trailing part of less than 0x200 bytes (the pedal's progress stops at 98 % and the rest of the
flash stays erased), so every image must be padded [pedal].

### Header

Little-endian u32 words from 0x20, everything not listed is zero.

| Offset | V2.2.0 | Meaning |
|---|---|---|
| 0x00 | `NUXNML-3DLSFirmware\0` | magic |
| 0x20 | 0x00CE0002 | unknown. Perhaps 206 << 16 \| 2, with 206 the size in 128 KB blocks, but not enforced: larger files are accepted with it unchanged [pedal] |
| 0x24 | 0x200 | code offset |
| 0x28 | 0x4E188 | `code_len` |
| 0x34 | 0x4E400 | `res_offset` |
| 0x38 | 0x196DC00 | resource length, `res_offset` + length = file size |
| 0x44 | 0x22D8A02B | **CRC-32/MPEG-2 of the code** [pedal] |
| 0x48, 0x4C, 0x50 | 0x28, 0x08, 0x05 | unknown |
| 0x54 | 0xCC625AA0 | **CRC-32/MPEG-2 of the resources** [pedal] |
| 0x58 | 0x01 | unknown |
| 0x60 | 0xC01E | unknown, not a CRC-16 or a sum of the header |

**CRC-32/MPEG-2**: polynomial 0x04C11DB7, initial value 0xFFFFFFFF, no reflection, no final
XOR. Plain zlib CRC-32 does not match. `lib/patch/firmware.ts` computes it.

### What the bootloader accepts

Default: [pedal]. Tested with images that moved the code's end and the resources:

- It copies **`code_len` rounded to the nearest 0x200** into ITCM, not the whole slot up to
  `res_offset`. So `code_len` is padded to a multiple of 0x200.
- Header + code up to 0x50000 and `res_offset` up to 0x50000 are accepted. That leaves code up
  to 0x4FE00, **7288 bytes beyond the stock code's end** (0x4E188), 7168 from 0x4E200 where the
  mods' blob starts. Without moving the resources only 0x78 bytes are free (the slot ends at
  0x4E200).
- **The resources start at the code's end rounded up to 0x400, with a gap below 0x200**. Gaps of
  0, 0x68, 0x78 and 0x1F8 were accepted, gaps of 0x200 and 0x1A00 aborted at the code's end. The
  likely reason: the bootloader aborts on a 0x200 block that holds only padding.
- The app finds the resources through header word 0x34, so moving them needs no other change.
- The resource section may grow: a picture appended after the last container file, with a group
  entry pointed at it, showed on the pedal.

`firmware.ts repack` keeps the template's resource offset and unknown words, rewrites only the
lengths and the two CRCs, and refuses a layout outside these rules: it reproduces NUX's image
byte for byte. The patch (`lib/patch/firmware.ts` `build`) pads the code to the resources
instead, so its gap is always 0.

## The code

Default: [static].

- Thumb code for a Cortex-M7, built with Arm Compiler (Keil MDK). Load it into Ghidra as
  `ARM:LE:32:Cortex`, file offset 0x200, length `code_len`, base **0x0**
  ([reverse engineering](../reverse-engineering.md)).
- The vector table, the boot and the RAM initialisation: [boot](README.md#boot). The libraries
  linked in: [hardware](README.md#hardware). The image keeps the drivers' source paths.
- **Strings.** The pedal's UI text is not in the code: menu labels like `STOP/CLEAR` are
  pictures. Strings that do exist and help to find code (file offsets):

| File offset | String |
|---|---|
| 0x47D10 … 0x47E20 | `KeyName:  #00FF00 PEDAL1` … `RING KEY#`: the factory test screen, LVGL recolour markup |
| 0x47E70 … 0x47EC4 | `ExpType: No Pedal / Single Pedal / Dual Pedal / Exp Pedal` |
| 0x4DDE0 | `KeyName:  #00FF00 DRUMSTYPE KEY#` |
| 0xDCDC | `usb device task` |

## The resource section

Default: [static].

The image is mapped in flash at 0x60040000 (XIP), so the resources are at 0x60040000 +
`res_offset` (the code reads `res_offset` back from 0x60040034). The section starts with
`NML-3DLSOtherData`, a count at +0x20 and a table of files from +0x30, 16 bytes each
`{0, offset, size, 0}`, offsets relative to the section. The entries the code reads, by the
offset of their offset field:

| Entry | Content |
|---|---|
| +0x34 | the picture pack (groups of BMPs, below) |
| +0x44 | an external picture pack (a second path in the picture lookup, with a `NoUsed` marker) |
| +0x54 | the default user boot GIF, 960 × 376, copied to `GIF/UserGIF.gif` [pedal] |
| +0x64 | the 3/4 drum patterns [pedal] |
| +0x74 | the 4/4 drum patterns [pedal] |
| +0x84 | the drum sample bank `BankV2.0`, the file with the highest offset, ending at the section's end [pedal] |

Patterns and the sample bank: [drums](drums.md).

**The user boot GIF lives behind the image.** The flash after the image holds only a cache of
`GIF/UserGIF.gif`: a flag sector at (0x60050000 + `res_offset` + the end of the container file
with the highest offset) rounded down to 64 KB, then up to 2 MB of GIF data (0xBCCA computes
it, 0x1F2C8 checks it fits the flash). At boot 0xBF10 compares the file with the cache and
rewrites the cache if they differ. So the area moves with the image's end and refills itself
from the file, and a custom GIF survives flashing and rollback [pedal]. **Data appended to the
resources must lie inside the last container file** (extend its size at entry +0x88), or a GIF
upload erases it [pedal]. The size field is read by nothing else, the offset by the drums.

### Pictures

The picture pack (entry +0x34, 0x400 into the section in V2.2.0) is a group table
`{u32 count; u32 rel[count]}`, and each group is again `{u32 count; u32 rel[count]}`, offsets
relative to the table they sit in. `res_group` (0xB774) and `res_image` (0xB874) look them up.
Entries are Windows BMPs: 4 or 8 bits per pixel with a palette, top-down, uncompressed, RLE4 or
RLE8. One entry (group 0x12, id 0x3D) is an `LVGL` blob instead.

| Group | Count | Content |
|---|---|---|
| 0x00 | 95 | an ASCII font 0x20 … 0x7E, 36 px |
| 0x04 | 14 | 480 × 40 bars |
| 0x05 … 0x0F | 21 each | page artwork (480 × 240, 424 × 340 …), the drum families' pictures among them |
| 0x10 | 60 | 142 × 191 tiles of the settings menu |
| 0x12 | 117 | the settings menu's text and widgets: 0x0B REC MODE …, 0x12 STOP MODE, 0x13 IMMEDIATE, 0x14 ONE SHOT, 0x15 LOOP END, 0x16 FADE OUT, the CTRL functions … |

**Text is drawn as pictures.** 0x14168 wraps one BMP as an LVGL font (it copies the BMP's
0x36-byte header, line height = the height), and the label's text is a single space
(`lv_obj_set_style_text_font` sets the font). Where each picture shows: [ui](ui.md).

**RLE4 as the vendor writes it.** All 263 RLE4 pictures use only byte-aligned records: runs of
an even length, absolute runs of an even number of pixels from 6 up, end of line, a few deltas,
end of bitmap, odd widths padded. `tools/bmp.ts`'s encoder writes the same shapes (no deltas) and
comes out about 3 % smaller. The decoder's limits are unknown, so new pictures stay within these
shapes.

**Changing pictures** [pedal]:

- **In place**: a picture no larger than its slot replaces it, the rest of the slot zeroed. The
  tables and the section's length stay the same, only the resource CRC changes.
- **Repacking neighbours**: group entries may point anywhere in the pack, and an uncompressed
  picture may be stored as RLE4 instead. That frees room for a longer picture without growing
  the section.
- **Appending**: a new picture after the last file, inside the last container file's size, with
  a group entry pointed at it. The mods add their pictures this way.

## Open questions

- The header words 0x20, 0x48 … 0x58 and 0x60.
- Does the bootloader load code beyond 0x50000? ITCM is 448 KB (0x00000 … 0x6FFFF, from the
  FlexRAM bank configuration read on the pedal, [memory](README.md#hardware)), but 0x50000 is the
  largest end tested, and the mods use 0x50000 and up as free RAM.
- The flash address the updater's `0x80000` refers to, and where the bootloader keeps itself.
  The updater shows sizes in units of two bytes (its size field is half the file's), so 0x80000
  would be byte 0x40000, where the app starts.
