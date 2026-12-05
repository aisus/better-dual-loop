/* A+B SYNC: a loop recorded while the other loop plays starts where it was recorded. Always on.

   The stock bug: the pedal records all the time, and a recording that waits for the bar starts
   at a bar line. The recording engine waits until the drums are in a bar's first beat, then cuts
   the recording from that bar's line, so a REC press slightly late, in the bar's first beat,
   starts on the bar line just passed. In A+B SYNC the recording also gets the other loop's beat
   where its audio begins (tracks +0x50C), and playback places it there. The firmware sets that
   beat at the press, to the other loop's next bar line: a late press puts the audio one bar late
   (recorded A C G D plays as D A C G against the other loop).

   The engine (at 0xE2F0, in its critical section, right after it has set where the recording
   begins) calls here instead of ending the critical section. With the other loop playing in A+B
   SYNC, the beat becomes the other loop's beat at the bar line the recording starts on,
       (((beat + len) * L + pos + L/2 - recorded) / L) mod len
   with the other loop's beat (+0x4B4), position in it (+0x4B8), beat length L (+0x10), length len
   (+0x4E0) and the samples recorded so far (+0x518). It rounds to the nearest beat, since the
   loop and the drum clock may be an audio block apart. A press before the bar line keeps the
   firmware's beat. Both callers of track_rec_start pass through here, the footswitch and the
   handler of events 20 and 24 (perhaps MIDI). The handover sets its own start. */
#include "mods.h"

/* The engine's pointer at that point: the recording loop's fields from 0x49C on. */
#define ENGINE_FIELDS 0x49C

void mods_rec_bar_start(volatile uint8_t *fields)
{
    volatile fw_track *t = (volatile fw_track *)(fields - ENGINE_FIELDS);
    volatile fw_track *other = &fw_tracks[!fw_track_index(t)];
    uint32_t beat_len = other->beat_len, length = other->length;

    drum_grid_rec_started(fw_track_index(t));
    if (fw_loop_mode == FW_LOOP_SYNC && (other->flags & FW_TRACK_PLAYING) && beat_len && length) {
        uint32_t beat, at;
        do {                                    /* beat and position from the same audio block */
            beat = other->beat;
            at = other->beat_pos;
        } while (beat != other->beat);
        /* The other loop's position now, less the audio recorded since the bar line, rounded to
           the nearest beat (the loops and the drums may be one audio block apart). */
        uint32_t samples = (beat + length) * beat_len + at + beat_len / 2 - t->rec_samples;
        t->rec_start = samples / beat_len % length;
    }
    fw_critical_exit();
}
