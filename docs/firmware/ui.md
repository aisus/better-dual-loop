# UI: screens, the settings menu, pictures, the boot screen

How the firmware draws: the screens and their message callbacks, the main screen's loop rings
and dialogs, the settings menu with its tiles and pages, the drum page's pictures and the boot
screen with the version string. The picture format: [image format](image-format.md). How
drawing is posted to the UI task: [what runs where](README.md#what-runs-where).

## Screens

Default: [static].

LVGL 8 draws everything on a 960 × 376 display [pedal]. `screen` (0x20001F90) points at the
screen object shown, `main_screen` (0x20001FA0) is the looper's main screen, and the drum page's
object is at 0x20001FC4. Each screen has a callback that `ui_post` messages reach, with the phase
or the item in the message. Text is pictures used as one-glyph fonts (`picture_font` 0x14168,
[image format](image-format.md)), so a label's text is a single space.

## The main screen

Default: [static].

`main_screen_ui` (0x266C) is the main screen's callback for every phase: building the screen,
the loop rings, and the save and delete dialog.

**Loop rings.** The main screen's update (at 0x4EEC, through its screen object at 0x20001FA0 +
0xC) calls `loop_display` (0x48D0) for both loops, then `leds`. A ring is drawn by a message of
0x18 bytes `{main_screen_ui, 4 + loop, arc, back colour, colour, state}`, posted only when bytes
8 … 14 changed (`loop_shown_changed` 0x485E). The ring blinks:

- red for a recording waiting to start (flags 0x24),
- green for a playing loop with 0x1000,
- in A/B SPLIT, for a stopped loop while the other loop is next (`looper_state` bit 0x100), green
  with audio and red without.

The mods draw their own waiting state into the same ring, and it blinks on the pedal as these
rules say [pedal].

`main_screen_highlight` (0x4DDC) marks the selected loop in A+B SYNC (states 3 and 4) and the
loop last started in A/B SPLIT (states 1 and 2).

**The save and delete dialog** is phase 7 of `main_screen_ui` [pedal]: a 960 × 376 black layer
at opacity 0xCC (its colour set at 0x2934), a 840 × 280 panel in 0x632C (at 0x297A), a
840 × 60 title bar in 0x52AA (at 0x29B2). Title pictures 0x13/0x0A save and 0x0B delete,
0x0C and 0x0D SAVING and DELETING with a progress bar (when message +0xC bit 0 is set), text
pictures 0x13/0x0E save and 0x0F delete. Message +0xD is 1 for delete. In the stock firmware the
two dialogs look the same apart from their words.

## The settings menu

Default: [static], the mechanics [pedal] (the MODS tile and page are built on them).

**State.** `settings_page` (0x20001F7C): +7 the item, +8 the cursor inside it, +9 0 for the tile
list and 1 inside a page.

**The tile list.** `settings_list_draw` (0x6498) draws a row of tiles, 4 visible, scrolled by
`scroll` (0xC130, a generic scroller: position, scroll, count, visible) with a slider below.
Tiles are 220 × 220, 236 or 237 px apart from x 15, at y 0x60. A tile is picture group 0x11, id
10 + 2 × item, +1 when selected (the large bright one). Items 0 … 12: DISP, REC, DUB, STOP,
PATH, HEADPHONES, EFFECTS, USB, CTRL, EXP FS, EXP PEDAL, MIDI, RESET. One of CTRL and EXP FS is
hidden depending on `exp_mode` (0x2000F3B0, low 3 bits all set), so 12 positions show 13 items
(a 12-byte position map at 0x66B0). `settings_para_knob` (0x88A4) clamps the item with the same
rule. The MODS tile is item 13 ([`menu.c`](../../mod/src/menu.c)).

**Keys** (table 0x4D818, [input](input.md)): HOME press leaves the page
(`settings_home_press` 0x8100). PARA press (`settings_para_press` 0x817C) opens the selected item:
it sets +9, closes the list and posts "create" and "update" to the page's callback. PARA turned
(`settings_para_knob` 0x88A4) moves between items or the cursor inside one. HOME turned runs
`settings_home_knob` (0x8C58).

**Pages.** `settings_draw` (0x6830) is the pages' callback: phase 0 create, 1 destroy, 2 update,
the item at message +5. Its parts:

- **Option lists** (items 1 … 4: 3, 2, 4 and 3 options): LVGL labels with pictures from group
  0x12: item 1 title 0x0B and options 0x0C … 0x0E, item 2 0x0F and 0x10 … 0x11, item 3 (STOP
  MODE) 0x12 and 0x13 … 0x16, item 4 0x17 and 0x18 … 0x1A. Rows are 72 px apart from y 0x50, at
  most 4 rows.
- **Toggle rows** (the MIDI page): each row has 4 pictures, off, off selected, on, on selected
  (IGNORE START&STOP: 0x12/0x68 … 0x6B), shown with `lv_img_create` (0x181C2), `res_image`,
  `img_dsc` and `lv_img_set_src` (0x181D8), placed with `lv_obj_align` (0x15950).

## The drum page's pictures

Default: [static], the axes [pedal].

The drum page's drawing (around 0x55EA … 0x59DA, not a function in Ghidra) picks a picture group
per style family from the style's text record 2 (`style_text`, a `strstr` chain at 0x580A …
0x58A0, first match wins): POP 13, ROCK 15, METAL 12, FUNK 9, ELEC 8, BLUES 6, JAZZ 10, CTRY 7,
REGGAE 14, BALD 5, else 11 (the count-in's metronome pictures). Each style's family is the last
column of the mod's `lib/drum/styles.ts`.

In a family's group: id 0 the kit (480 × 240), 1 and 2 the grid (424 × 340) with the strength or
the variation axis selected, 3 … 18 the lit cells (93 × 72, id = 3 + groove), 19 and 20 names. A
lit cell sits at x = 30 + 99 × (groove & 3), y = 238 − 78 × (groove >> 2) on the grid.
**Strength is vertical (bits 3–2), variation horizontal (bits 1–0).** The grid's own axis labels
are covered by group 4's ids 9 … 12. The cells get darker along both axes, bilinear between the
corners within 4/255 (the mod's `web/drum/colours.ts` keeps the corners).

## The boot screen

Default: [static], the layout [pedal] (a photo of the stock boot screen matches).

`boot_screen_ui` (0xC5E2) is the boot screen's callback, posted by `boot_screen_post` (0xC6F2)
from the boot task (at 0xC8CE) and from `settings_para_press`. It builds a 960 × 376 screen with
an LVGL GIF object (create 0x22B98, set source 0x22BAE). `boot_gif_source` (0xBD56) picks the
source: the user GIF from the flag sector behind the image if it is valid (at most 960 × 376,
checksum) and not overridden, else **picture 3/16**. It copies only 0x1000 bytes of the stock
GIF and decodes from RAM.

- **Stock picture**: the GIF at the bottom centre (y −85), plus `boot_labels` (0xC40C): label 1
  the **logo**, picture 3/14 as a single glyph, top centre at y 96 in white. A 960 × 26 bar at
  the bottom with label 2, picture 3/13 (`V`) right-aligned at x −510, and label 3 at x 450 with
  the version from `version_text` in group 3's digit font.
- **User GIF**: centred, without logo or bar.

**Group 3** holds the boot screen's pictures: 0 space, 1 `%`, 2 … 11 `0` … `9`, 12 `.`, 13 `V`
(26 px high, white), 14 the logo (507 × 144, 4 bpp RLE: "NUX" over "Dual Loop Stereo"), 15 the
word "VERSION" (unused here), 16 the loading animation (a GIF). The font map `glyph_map`
(0xB8B4) maps only `0` … `9`, `.` and `%` for group 3: **letters and `-` have no glyph** there.

**Group 3 is read through a copy in RAM** [pedal]: `res_copy_group3` (0xBBF0) copies 0x19000
bytes from group 3's table into a buffer (its pointer at 0x2000F320), and the pseudo-group 0x1000
(`res_copied_group` 0xB812) means that copy. A table moved elsewhere with negative offsets points
before the buffer and breaks the bar's digits. So a change to group 3 moves it whole: table, the
stock pictures and the new ones together.

## The version string

Default: [static].

`V2.2.0` at 0x2000 is followed by the build's date and time (`Nov 21 2025`, `09:57:58`). It has
two readers, both copying exactly 6 bytes:

- `version_text` (0xC180): fills a template (0xCB3C) with the version and the build date. Its
  only caller is `boot_labels`, for the 6-character version.
- `settings_load`, at 0xAAD6: copies it into the RAM copy of `system.cbd`'s header (+0x38,
  `SoftwareV…`) at every boot. It reaches the file at the next autosave ([storage](storage.md)).

No USB, MIDI or updater code reads or compares the version. The other references to 0x2000 are
a GPIO bit mask. The mods leave this string as it is and mark the release on the boot screen
with their own lines under the logo [pedal].

## Open questions

- Not traced yet: the main screen's other widgets, the remaining settings pages and the USB
  screen.
