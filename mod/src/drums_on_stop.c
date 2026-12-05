/* DRUMS ON STOP (row, bit 0): stopping a loop no longer stops the drums, and stopping the drums
   no longer changes the loops.

   The player: no loop stop stops the drums, not CTRL's STOP, not a double press on footswitch 1
   or 2, not the end of a LOOP END, ONE SHOT or FADE OUT stop. Only DRUM ON/OFF starts and stops
   them, and STOP MODE works as in stock, FADE OUT included. Each recorded loop keeps its drums:
   started again, it plays with them as it last played. A loop not recorded yet starts with the
   drums as they are.

   The stop sites: the firmware clears the drums' bit 0 at 13 places (docs/firmware/drums.md,
   "Where loop stops stop the drums"). The 11 loop stops call ours instead, which clear it only
   while the row is off. mods_drum_stop then cuts the hits still sounding (drum_silence_voices),
   as the stock code there did. mods_drum_stop_only only clears the bit: at its three places (a
   double press, a hard stop, CTRL's double press) the stock code lets the hits ring out. Each
   call sits where the firmware called a function or right before a return, with neither lr nor
   the flags used after it, so both are ordinary C calls. The two places that zero both loops'
   flags (0x862A, 0x11BEE) stay stock.

   The loops keep their drums: with the drums playing on, DRUM ON/OFF is how they stop, and the
   firmware saves every drum change into a loop's record, with no loop playing into the loop that
   played last (A/B SPLIT) or both (A+B SYNC). A stop of the drums became an edit of the loop. So:
   - the record save (its tail, shared with split_inherit_drums.c) puts back the on/off of a loop
     that has audio while no loop plays or records, and on the looper's screen also its drum set
     and groove (the drum page edits a chosen loop on purpose). Tempo and meter are saved as
     before. One place covers every control. A first recording's own saves happen while it
     records, so they pass.
   - the drum page's DRUM 1/2 tab writes a loop's on/off outside the save: through ours, which
     keeps a recorded loop's. The tab's preview of the drums stays.
   - A+B SYNC applies no record when a loop starts, so the drums came back as they were left:
     the restart in track_play goes through ours, which applies the loop's audible bit with the row
     on in A+B SYNC. A/B SPLIT loads the record before anyway.
   - the memory slot save takes each loop's own on/off (split_inherit_drums.c).
   The addresses: the section "DRUMS ON STOP" of mod/hooks.ts. */
#include "mods.h"

/* Where the firmware stops the drums and cuts their sounds. */
void mods_drum_stop(void)
{
    if (!mods_on(MODS_DRUMS_ON_STOP)) {
        fw_drum_flags &= ~FW_DRUMS_ON;
        fw_drum_silence_voices();
    }
}

/* Where it only stops them: the hits sounding ring out. */
void mods_drum_stop_only(void)
{
    if (!mods_on(MODS_DRUMS_ON_STOP))
        fw_drum_flags &= ~FW_DRUMS_ON;
}

static bool loop_active(void)
{
    for (unsigned u = 0; u < FW_TRACKS; u++)
        if (fw_tracks[u].flags & (FW_TRACK_RECORDING | FW_TRACK_PLAYING))
            return true;
    return false;
}

void drums_keep_loop(unsigned t, unsigned pattern, unsigned on)
{
    if (!mods_on(MODS_DRUMS_ON_STOP) || fw_tracks[t].audio == 0 || loop_active())
        return;
    fw_drum_records[t].on = on;
    if (fw_screen == fw_main_screen)
        fw_drum_records[t].pattern = pattern;
}

/* The drum page's DRUM 1/2 tab, turned with no loop playing or recording (code at 0x5D3A, after
   it loaded that loop's record and made the drums heard): the firmware then set the loop's record
   to drums on, outside the record save. With DRUMS ON STOP, a loop that has a recording keeps its
   on/off; the drums still play on the page. */
void mods_drum_tab(void)
{
    unsigned t = fw_settings_page.track;
    if (!mods_on(MODS_DRUMS_ON_STOP) || fw_tracks[t].audio == 0)
        fw_drum_records[t].on = 1;
}

/* A loop starting with no other loop playing (code at 0x10650, in its critical section), where
   the firmware restarts the drums: in A+B SYNC their on/off then comes from the loop's record. */
__attribute__((used)) static void play_drums(volatile fw_track *t)
{
    fw_drum_flags |= FW_DRUMS_ON;
    if (!mods_on(MODS_DRUMS_ON_STOP) || fw_loop_mode != FW_LOOP_SYNC)
        return;
    if (fw_drum_records[fw_track_index(t)].on) {
        fw_drum_flags |= FW_DRUMS_AUDIBLE;
    } else if (fw_drum_flags & FW_DRUMS_AUDIBLE) {
        fw_drum_flags &= ~FW_DRUMS_AUDIBLE;
        fw_drum_silence_voices();
    }
}

/* In place of `ldr r1,[r5]; orr r1,#1; str r1,[r5]` (r5 = &fw_drum_flags), with r7 = the loop. */
__attribute__((naked)) void mods_play_drums(void)
{
    __asm volatile(
        "mov   r0, r7\n"
        "b.w   play_drums\n");
}
