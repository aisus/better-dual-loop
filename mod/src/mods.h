/* What the mods' files share. The firmware's side is in fw.h. The functions named mods_* are
   called from the firmware's code, where mod/hooks.ts hooks them in (mods_drum_saved from our
   own assembly; the other functions of mods.h are called by ours only). */
#ifndef MODS_H
#define MODS_H
#include <stdbool.h>
#include "fw.h"

/* The MODS page's rows, one bit each in fw_settings_mods, the settings byte +0x1F that the official
   firmware never reads (saved by its own autosave, docs/firmware/storage.md). 0 is stock, and a bit
   keeps its meaning forever, so the settings carry over between releases and NUX's firmware. */
#define MODS_DRUMS_ON_STOP 0x01
#define MODS_SPLIT_INHERIT_DRUMS 0x02
#define MODS_SYNC_FS_PER_LOOP 0x04
#define MODS_STEP_STRENGTH 0x08               /* under SPLIT: INHERIT DRUMS, only with it on */
#define MODS_STEP_VARIATION 0x10
#define MODS_ROWS 5

static inline bool mods_on(unsigned rows)
{
    return fw_settings_mods & rows;
}

/* DRUMS ON STOP, from the end of saving loop t's drums: with no loop playing, a loop that has a
   recording keeps its drums (`pattern`, `on`: what its record had before the save). */
void drums_keep_loop(unsigned t, unsigned pattern, unsigned on);

/* The drums keep their beat: a recording starts at its bar line (from the recording engine). */
void drum_grid_rec_started(unsigned t);
/* Loop t waits for the next bar line to start playing. */
bool drum_grid_play_waiting(unsigned t);

/* SPLIT: INHERIT DRUMS, where a memory slot is loaded: loop t's record comes from the slot. */
uint64_t mods_slot_load_track(int slot, unsigned t, uint32_t r2, uint32_t r3);

#endif
