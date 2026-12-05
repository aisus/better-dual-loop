// Every change the patch makes to NUX's firmware V2.2.0. Code addresses are offsets in the code
// section, which runs at address 0, so they are also the addresses the mods' sources use. `mods`
// maps the names of our functions in mods.bin to their addresses.
import { bl, bw, nops, pointer } from "../lib/patch/thumb.ts";

// Where mods.bin goes: right after NUX's code, which ends at 0x4E188 (src/mods.ld links it here).
export const MODS_BASE = 0x4e200;

// Our functions' addresses in mods.bin, by name (mods.sym).
export type Mods = Record<string, number>;
// A change to NUX's code: [address, new bytes, what for].
export type Change = [at: number, bytes: number[], what: string];
// One of our pictures: its group, its id, its file in images/, and the stock picture it is stacked
// under (`under`), if any.
export type Picture = { group: number; id: number; file: string; under?: number };

// Changes to NUX's code: [address, new bytes, what for].
export const codeChanges = (mods: Mods): Change[] => [
  ...MENU(mods),
  ...DRUMS_ON_STOP(mods),
  ...SPLIT_INHERIT_DRUMS(mods),
  ...DELETE_DIALOG(mods),
  ...SYNC_FS_PER_LOOP(mods),
  ...SYNC_REC_START(mods),
  ...SPLIT_REC_START(mods),
  ...DRUM_PATTERNS(mods),
  ...DRUM_GRID(mods),
  ...BOOT_SCREEN,
];

// --- The MODS page ---------------------------------------------------------------------------------
// The settings menu's tile list, page drawing, knobs and button go through our code, which adds a
// MODS tile after RESET and its page, and passes everything else on unchanged.
const MENU = (mods: Mods): Change[] => [
  [0x6820, pointer(mods.mods_settings_list_draw), "settings menu opens: draw the tile list with ours"],
  [0x8c4c, pointer(mods.mods_settings_list_draw), "settings menu keys: draw the tile list with ours"],
  [0x8880, pointer(mods.mods_settings_draw), "settings menu keys: draw a page with ours"],
  [0x9624, pointer(mods.mods_settings_draw), "settings menu keys: draw a page with ours"],
  [0x997c, pointer(mods.mods_settings_draw), "CTRL settings: draw a page with ours"],
  [0x88c4, [13], "PARA knob on the tile list: last tile 12 -> 13 (compare)"],
  [0x88c8, [13], "PARA knob on the tile list: last tile 12 -> 13 (limit)"],
  [0x4d824, pointer(mods.mods_settings_para_press), "settings key table: PARA press -> ours"],
  [0x4d82c, pointer(mods.mods_settings_para_knob), "settings key table: PARA knob -> ours"],
  [0x4d834, pointer(mods.mods_settings_home_knob), "settings key table: HOME knob -> ours"],
];

// --- DRUMS ON STOP ---------------------------------------------------------------------------------
// The 11 places where stopping a loop also stops the drums call ours instead, which stop them only
// while DRUMS ON STOP is off. At most places the stop is followed by a call that silences the drum
// voices: mods_drum_stop replaces both and does both. Elsewhere mods_drum_stop_only only stops them.
// A loop starting with no other loop playing restarts the drums through ours, which in A+B SYNC
// also apply the loop's drum on/off. The drum page's DRUM 1/2 tab sets the loop's drums on
// through ours. (The loops keeping their drums: the record save, below.)
const DRUMS_ON_STOP = (mods: Mods): Change[] => {
  const stopAndSilence = (at: number, what: string): Change => [
    at,
    [...nops(4), ...bl(at + 8, mods.mods_drum_stop)],
    what,
  ];
  const stopOnly = (at: number, what: string): Change => [at, [...bl(at, mods.mods_drum_stop_only), ...nops(2)], what];
  return [
    stopAndSilence(0x303e, "footswitch press: pending stop cleared"),
    stopOnly(0x315c, "footswitch double press: stop"),
    stopAndSilence(0x31fc, "footswitch: pending stops cleared on both tracks"),
    stopAndSilence(0x3752, "footswitch: track stopped"),
    stopOnly(0x3798, "footswitch: stop by the STOP MODE setting"),
    [0x9022, nops(4), "CTRL press in A+B SYNC, no track playing (goes on to 0x939A)"],
    stopAndSilence(0x91fe, "CTRL press in A/B SPLIT: pending stop"),
    stopAndSilence(0x9392, "CTRL press in A/B SPLIT: track stopped"),
    stopOnly(0x93ec, "CTRL double press"),
    stopAndSilence(0xf0fc, "loop end reached in LOOP END or ONE SHOT mode"),
    [0x107cc, nops(4), "CTRL immediate stop (its jump follows at 0x107D8)"],
    [0x107d8, bw(0x107d8, mods.mods_drum_stop), "CTRL immediate stop: jump to ours instead"],
    [
      0x5d3a,
      [...bl(0x5d3a, mods.mods_drum_tab), ...bw(0x5d3e, 0x5df2), ...nops(2)],
      "drum page, DRUM 1/2 tab with nothing playing: the loop's drums on through ours",
    ],
    [
      0x10650,
      [...bl(0x10650, mods.mods_play_drums), ...nops(2)],
      "a loop starts alone: the drums restart through ours",
    ],
  ];
};

// --- SPLIT: INHERIT DRUMS --------------------------------------------------------------------------
// Each loop's drum settings are saved through our code, which passes the drum on/off, drum set and
// groove on to the loops not recorded yet; a choice made on an empty loop is remembered as its own.
// With DRUMS ON STOP and no loop playing, it keeps the drums of loops that have a recording.
// Saving a memory slot takes each loop's drum on/off from our code; loading one forgets the choices.
const SPLIT_INHERIT_DRUMS = (mods: Mods): Change[] => [
  [0x392e, bw(0x392e, mods.mods_drum_toggle_save), "DRUM ON/OFF in A/B mode: save the loop's drums with ours"],
  [0x9ff0, bw(0x9ff0, mods.mods_drum_save_tail), "end of saving a loop's drums: continue in ours"],
  [0x41a8, [...bl(0x41a8, mods.mods_slot_drum_on), ...nops(2)], "saving a memory slot: a loop's drum on/off from ours"],
  // Loading a memory slot restores each loop's drum record: through ours, which forget the choices.
  ...[0x4552, 0x4572, 0xde5c, 0x1164e, 0x1166e].map((at): Change => [
    at,
    bl(at, mods.mods_slot_load_track),
    "loading a memory slot, a loop's drum record: through ours",
  ]),
];

// --- Delete dialog (always on) ---------------------------------------------------------------------
// The memory slot's save and delete confirmations share one dialog; ours paints the delete one red.
const DELETE_DIALOG = (mods: Mods): Change[] => [
  [0x2934, bl(0x2934, mods.mods_dialog_bg), "save/delete dialog: the dim around it, through ours"],
  [0x29b2, bl(0x29b2, mods.mods_dialog_bg), "save/delete dialog: its title bar, through ours"],
];

// --- SYNC: FS PER LOOP ----------------------------------------------------------------------------
// In A+B SYNC, footswitch 1 and 2 (and an external footswitch acting as either) jump to ours, which
// let each footswitch work on its own loop. Every update of the footswitch LEDs goes through ours,
// which then show each footswitch's loop.
const SYNC_FS_PER_LOOP = (mods: Mods): Change[] => [
  [0x3800, bw(0x3800, mods.mods_sync_footswitch1), "footswitch 1 in A+B SYNC: jump to ours"],
  [0x382c, bw(0x382c, mods.mods_sync_footswitch2), "footswitch 2 in A+B SYNC: jump to ours"],
  [0x990a, bw(0x990a, mods.mods_sync_footswitch1), "external footswitch as footswitch 1, A+B SYNC: jump to ours"],
  [0x992a, bw(0x992a, mods.mods_sync_footswitch2), "external footswitch as footswitch 2, A+B SYNC: jump to ours"],
  ...[0x4ffe, 0x540a, 0x5fbc, 0x643a, 0x8e96].map((at): Change => [
    at,
    bl(at, mods.mods_leds),
    "footswitch LEDs update: ours",
  ]),
];

// --- A+B SYNC: recording start (always on) --------------------------------------------------------
// When a recording starts at a bar line while the other loop plays, the recording engine ends its
// critical section through ours, which give the recording the other loop's beat at that bar line.
const SYNC_REC_START = (mods: Mods): Change[] => [
  [0xe2f0, bl(0xe2f0, mods.mods_rec_bar_start), "recording starts at a bar line: its first beat from ours"],
];

// --- A/B SPLIT: recording start (always on) -------------------------------------------------------
// When a press records an empty loop at once while the other has just come round, that start ends
// its critical section through ours, which make the new loop the active one.
const SPLIT_REC_START = (mods: Mods): Change[] => [
  [0x3444, bl(0x3444, mods.mods_split_rec_start), "A/B SPLIT, recording starts at once: the active loop from ours"],
];

// --- Drum patterns (always on) ---------------------------------------------------------------------
// At the end of a normal boot, ours read the Drum patterns page's file from the pedal's drive. The drum
// clock loads each part through ours, which put the user's part over the stock one.
const DRUM_PATTERNS = (mods: Mods): Change[] => [
  [0x2080, bl(0x2080, mods.mods_boot_end), "end of the boot: through ours, which read the drum patterns file"],
  [0xa256, bl(0xa256, mods.mods_part_load), "drum clock, a part loads: through ours (the user's part)"],
];

// --- The drums keep their beat (always on) --------------------------------------------------------
// With no other loop playing or recording, REC (INSTANT) and PLAY restarted the drums' bar at the
// press. Ours decide there whether the drums keep running instead; the drum clock calls ours at
// each bar line, where a waiting loop starts and the drum part goes back to its first bar.
const DRUM_GRID = (mods: Mods): Change[] => [
  [
    0x100f8,
    [...bw(0x100f8, mods.mods_rec_arm), ...nops(1)],
    "REC, no other loop playing: the drum restart through ours",
  ],
  [
    0xf28a,
    [...bw(0xf28a, mods.mods_detect), ...nops(1)],
    "DETECT, the first note, no other loop playing: the drum restart through ours",
  ],
  [0x105fa, bw(0x105fa, mods.mods_play_alone), "PLAY, no other loop playing: ours first (joins the drums)"],
  [0x10636, bw(0x10636, mods.mods_play_wait), "PLAY, no other loop playing, read ahead: the drum restart through ours"],
  [
    0x3650,
    bw(0x3650, mods.mods_split_play),
    "A/B SPLIT footswitch, a loop starts alone: through PLAY (ours) if the drums keep their beat",
  ],
  [0x11960, bw(0x11960, mods.mods_event_play), "A/B SPLIT, the other press starting a loop alone: the same"],
  [
    0x90fe,
    bw(0x90fe, mods.mods_ctrl_play),
    "CTRL in A+B SYNC starting both loops: through PLAY (ours) if the drums keep their beat",
  ],
  [0x4f58, bl(0x4f58, mods.mods_loop_display), "main screen, loop 1's ring: through ours (a waiting loop blinks)"],
  [0x4f5e, bl(0x4f5e, mods.mods_loop_display), "main screen, loop 2's ring: through ours"],
  [0xa11e, bl(0xa11e, mods.mods_beat), "drum clock at the end of a beat: the beat it counts on from, from ours"],
  // movs r4,#0; strb.w r4,[r7,#39] (the beat back to 0, as the firmware's code did through r0); bl ours
  [
    0xa134,
    [0x00, 0x24, 0x87, 0xf8, 0x27, 0x40, ...bl(0xa13a, mods.mods_bar_line)],
    "drum clock at a bar line: ours first",
  ],
];

// --- Boot screen -----------------------------------------------------------------------------------
// The NUX logo moves up and shows picture 3/17 instead of 3/14: the logo with the release lines.
const BOOT_SCREEN: Change[] = [
  [0xc42a, [40], "boot logo: y 96 -> 40, making room for the release lines"],
  [0xc440, [17], "boot logo: picture 3/14 -> 3/17"],
];

// --- Pictures --------------------------------------------------------------------------------------
// Our pictures (files in images/), added to the firmware's picture groups as the next ids.
// The rows by bit; then the two step rows dimmed (INHERIT DRUMS off), then the MODS page's scroll bar.
// Ids never move: a new row's pictures go after the scroll bar (docs/writing-a-mod.md, step 6).
const ROWS = ["drums_on_stop", "split_inherit_drums", "sync_fs_per_loop", "strength_step", "variation_step"];
const DIM_ROWS = ["strength_step_dim", "variation_step_dim"];
const STATES = ["off", "off_selected", "on", "on_selected"];

export const PICTURES: Picture[] = [
  // Settings tiles, group 0x11: id 10 + 2 x page (+1 selected); MODS is page 13.
  { group: 0x11, id: 36, file: "mods_tile.bmp" },
  { group: 0x11, id: 37, file: "mods_tile_selected.bmp" },
  // Page titles and rows, group 0x12: the MODS page's title, the release shown at its right end,
  // four pictures per row (row r is bit r of the MODS setting), the dimmed steps, the scroll bar.
  { group: 0x12, id: 0x75, file: "mods_page_title.bmp" },
  { group: 0x12, id: 0x76, file: "mods_page_release.bmp" },
  ...[...ROWS, ...DIM_ROWS].flatMap((row, r) =>
    STATES.map((state, s) => ({ group: 0x12, id: 0x77 + 4 * r + s, file: `${row}_${state}.bmp` })),
  ),
  { group: 0x12, id: 0x93, file: "scroll_track.bmp" },
  { group: 0x12, id: 0x94, file: "scroll_thumb.bmp" },
  // Boot screen, group 3: NUX's logo (3/14) with our release lines stacked under it.
  { group: 3, id: 17, file: "boot_release_lines.bmp", under: 14 },
];
