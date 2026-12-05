/* SYNC: FS PER LOOP (row, bit 2): in A+B SYNC, footswitch 1 works on loop 1 and footswitch 2 on
   loop 2.

   In A+B SYNC the firmware's footswitch 1 does everything (record, play, dub, stop, undo, clear)
   for the selected loop, and footswitch 2 only switches the selection. An external footswitch
   set to act as footswitch 1 or 2 does the same. With the row on, each footswitch selects its own
   loop and then runs the SYNC body (sync_footswitch), the firmware's own code for every gesture,
   so every press works as before, on that footswitch's loop. With the row off ours do what the
   stock branch did. The firmware reaches these branches only in A+B SYNC.

   The LEDs then show each footswitch's own loop in A/B SPLIT's colours, instead of the selected
   loop and the selection. A trap: Ghidra showed one of the five calls of leds, the other four are
   in code it had not disassembled (docs/reverse-engineering.md, "What Ghidra misses"). mods_leds
   also blinks the LED of a loop waiting to start (drum_grid.c).
   The addresses: the section "SYNC: FS PER LOOP" of mod/hooks.ts. */
#include "mods.h"

#define RED     0xFF0000
#define GREEN   0x00FF00
#define YELLOW  0xFFFF00

/* Footswitch 1 in A+B SYNC. */
int mods_sync_footswitch1(const fw_event *e)
{
    if (mods_on(MODS_SYNC_FS_PER_LOOP))
        fw_settings_page.sync_track = 0;
    return fw_sync_footswitch(e);
}

/* Footswitch 2 in A+B SYNC. */
int mods_sync_footswitch2(const fw_event *e)
{
    if (!mods_on(MODS_SYNC_FS_PER_LOOP))
        return fw_sync_select(e);
    fw_settings_page.sync_track = 1;
    return fw_sync_footswitch(e);
}

/* A loop's LED colour, as the firmware shows it in A/B SPLIT: red recording (blinking while it
   waits for the bar to end it), green playing, yellow dubbing, otherwise off (blinking while the
   other loop is to follow, which never happens in A+B SYNC). */
static uint32_t colour(unsigned t)
{
    uint32_t flags = fw_tracks[t].flags;
    bool blink = fw_led_blink & 1;

    if (!(flags & (FW_TRACK_RECORDING | FW_TRACK_PLAYING))) {
        if (!(fw_looper_state & FW_SWITCH_PENDING) || !blink)
            return 0;
        return fw_tracks[t].audio ? GREEN : RED;
    }
    if (flags & FW_TRACK_RECORDING)
        return (flags & FW_TRACK_REC_ENDING) && !blink ? 0 : RED;
    return flags & FW_TRACK_DUBBING ? YELLOW : GREEN;
}

/* Wherever the firmware updates the footswitch LEDs (also on every screen tick). A loop waiting for
   its bar line to start (drum_grid.c) blinks green on its footswitch: in A+B SYNC without the row
   footswitch 1's LED shows the loop selected. */
void mods_leds(void)
{
    bool per_loop = fw_loop_mode != FW_LOOP_SYNC || mods_on(MODS_SYNC_FS_PER_LOOP);
    if (fw_loop_mode != FW_LOOP_SYNC || !mods_on(MODS_SYNC_FS_PER_LOOP))
        fw_leds();
    else
        for (unsigned t = 0; t < FW_TRACKS; t++)
            fw_set_led(FW_LED_1 + t, colour(t));
    for (unsigned t = 0; t < FW_TRACKS; t++)
        if (drum_grid_play_waiting(t) && (per_loop || t == fw_settings_page.sync_track))
            fw_set_led(FW_LED_1 + (per_loop ? t : 0), fw_led_blink & 1 ? GREEN : 0);
}
