/* The drums keep their beat when a loop starts on its own. Always on.

   With no other loop playing or recording, the firmware restarted the drums' bar where the loop
   started: at the REC press (INSTANT), at the first note played (DETECT), at the press for
   PRE-BEAT's count-in, and at PLAY. The drums jumped by however far that was from the beat, and a
   player still on the old beat was off by as much, in the loop too.

   With the drums playing and heard, ours keep the drums' beat instead and start the loop on the
   nearest beat: a press (or DETECT's note) in a beat's first half on that beat (a recording is cut
   from the beat's start, playback joins the drums where they are), a later one on the next beat.
   PRE-BEAT's count-in bar starts there (a late press misses its first hit, which would sound
   late). The drums' bar starts there too, as the restart made it: the drum part's bar 1 plays with
   the loop's first beat, so the next start from stopped (a restart) lines them up the same way.
   A PLAY waiting for its beat blinks its ring and footswitch LED green. There is no cancel of a
   waiting start (the wait is at most half a beat), and in A/B SPLIT the other loop's press during
   the wait takes it over. ON_BEAT 0 keeps the drums' bar instead: REC (INSTANT) and PLAY start on
   the bar line just passed (a press in a bar's first beat) or the next, PRE-BEAT and DETECT as
   before.

   As before: drums stopped or silent, a loop whose drum tempo differs from the drums playing, a
   loop that plays without drums, and PLAY with an external MIDI clock (with one, the firmware
   already lets REC wait for the bar line). Measured on the pedal in recordings: the drums' bar
   phase holds within 0.1 ms across every start, a loop replays its take within 0.2 ms. Not
   measured: a PLAY pressed within the read-ahead's time before a beat, which starts a beat late.
   The addresses: the section "The drums keep their beat" of mod/hooks.ts. */
#include <stddef.h>
#include "mods.h"

#define ON_BEAT 1                               /* the nearest beat, 0: the bar line */
#define REC_INSTANT 0                           /* REC MODE, as the firmware passes it */
#define REC_PRE_BEAT 2
#define CLOCK_EXTERNAL_MAX 2                    /* fw_midi_clock: a port, so an external clock */
#define BLOCK 8                                 /* samples per audio block */

static volatile uint8_t bar_next;               /* the next beat becomes a bar line */
static volatile uint8_t rec_waiting;            /* loop + 1: its recording (count-in) starts the part */
static volatile uint8_t play_waiting;           /* bit t: loop t starts on the next beat */
static int16_t play_slot;                       /* the memory slot at that press */

static bool drums_heard(void)
{
    return (fw_drum_flags & (FW_DRUMS_ON | FW_DRUMS_AUDIBLE)) == (FW_DRUMS_ON | FW_DRUMS_AUDIBLE);
}

static void first_bar(void)
{
    fw_drum_part_state.flags |= FW_PART_FIRST_BAR;
}

static bool active(unsigned t)
{
    return fw_tracks[t].flags & (FW_TRACK_RECORDING | FW_TRACK_PLAYING);
}

/* In the first half of a beat: the press was late for this beat. */
static bool late_in_beat(void)
{
    return 2u * fw_drum_clock.pos < fw_drum_clock.beat_len;
}

/* The beat playing becomes the first beat of the drum part's first bar, from where it is. */
static void bar_here(void)
{
    fw_drum_clock.beat = 0;
    first_bar();
}

/* A recording starting now is cut from the start of the beat playing. */
static void cut_at_beat(volatile fw_track *loop)
{
    loop->ring_bar = (loop->ring_write + loop->ring_size - BLOCK * fw_drum_clock.pos) % loop->ring_size;
    loop->rec_offset = 0;
}

/* Loop t's recording waits for the next beat, which becomes a bar line (mods_bar_line). */
static void wait_for_beat(unsigned t)
{
    rec_waiting = t + 1;
    bar_next = 1;
}

/* A recording (or its count-in) still waits: the loop's REC was not undone meanwhile. */
static bool rec_still_waiting(void)
{
    return rec_waiting && (fw_tracks[rec_waiting - 1].flags & FW_TRACK_RECORDING);
}

/* --- REC --------------------------------------------------------------------------------------- */

static volatile fw_track *loop_of(volatile uint32_t *flags)
{
    return (volatile fw_track *)((volatile uint8_t *)flags - offsetof(fw_track, flags));
}

/* REC on loop t with no other loop playing or recording and no external MIDI clock (code at
   0x100F8, the firmware's REC set-up, in its caller's critical section), before the restart:
   0 = the restart, otherwise none, and the recording waits for beat 0 as with an external clock
   (2: held until the next beat, which becomes a bar line, mods_bar_line). The firmware's recording
   engine starts a recording waiting for beat 0 as soon as the drums are in it, cut from the last
   bar line: for a late press, the beat playing becomes beat 0, and the bar line is its start.
   3 = PRE-BEAT: the recording is held through the count-in, as the firmware's; its count-in
   starts on the beat playing (fw_count_in counts the bar line just made) or the next. DETECT
   waits for its note (mods_detect) as before, so it takes the restart's way, which has none. */
__attribute__((used)) static int rec_keeps_beat(volatile uint32_t *flags, int mode)
{
    if (!drums_heard() || (mode != REC_INSTANT && (mode != REC_PRE_BEAT || !ON_BEAT)))
        return 0;
    volatile fw_track *loop = loop_of(flags);
    unsigned t = fw_track_index(loop);
    if (mode == REC_PRE_BEAT) {
        if (late_in_beat()) {
            bar_here();
            fw_drum_part_state.flags |= FW_PART_RELOAD;   /* the count-in, from where it is */
            fw_count_in = 1;
        } else {
            wait_for_beat(t);
            fw_count_in = 2;
        }
        return 3;
    }
    if (!ON_BEAT) {
        rec_waiting = t + 1;
        return 1;
    }
    if (late_in_beat()) {
        cut_at_beat(loop);
        bar_here();
        return 1;
    }
    wait_for_beat(t);
    return 2;
}

/* In place of `ldrb r0,[r4]; cmp r0,#2; ble` (r4 = &fw_midi_clock), r1 = &the loop's flags,
   r2 = REC MODE; the firmware's code goes on at its restart, at its branch for an external clock,
   or where it stores the flags held. That function saves no lr, so this is reached by a jump. */
__attribute__((naked)) void mods_rec_arm(void)
{
    __asm volatile(
        "ldrb  r0, [r4]\n"
        "cmp   r0, #2\n"
        "ble   1f\n"
        "push  {r1, r2, r3, lr}\n"
        "mov   r0, r1\n"
        "mov   r1, r2\n"
        "bl    rec_keeps_beat\n"
        "pop   {r1, r2, r3, lr}\n"
        "cbnz  r0, 2f\n"
        "b.w   fw_rec_arm_restart\n"
        "2:\n"
        "cmp   r0, #3\n"
        "bne   3f\n"
        "b.w   fw_rec_arm_held\n"                /* the loop's flags |= recording, held */
        "3:\n"
        "cmp   r0, #2\n"
        "it    eq\n"
        "orreq r3, r3, #4\n"                     /* r3: the loop's flags, to be stored: held */
        "1:\n"
        "b.w   fw_rec_arm_wait\n");
}

/* DETECT: the first note on loop t, armed with no other loop playing or recording (code at 0xF28A,
   the audio task, the loop's flags cleared but for the higher bits; no external MIDI clock), before
   the restart: 0 = the restart, 1 = none, the loop records from the nearest beat. Not held, as a
   held loop listens for its note again: the next beat becomes beat 0, so the recording waits for
   it, and in the bar's first beat the bar line moves on to the next beat at once. */
__attribute__((used)) static int detect_keeps_beat(volatile uint32_t *flags)
{
    volatile fw_track *loop = loop_of(flags);
    unsigned t = fw_track_index(loop);
    if (!ON_BEAT || !drums_heard() || active(!t))
        return 0;
    if (late_in_beat()) {
        cut_at_beat(loop);
        bar_here();
    } else {
        loop->rec_offset = 0;
        rec_waiting = t + 1;
        if (fw_drum_clock.beat == 0)
            fw_drum_clock.beat = (int8_t)(fw_drum_clock.beats - 1);
        else
            bar_next = 1;
    }
    *flags |= FW_TRACK_REC_AT_BAR;
    return 1;
}

/* In place of `ldrb r5,[r2]; cmp r5,#3; blt` (r2 = &fw_midi_clock), r4 = the loop + 0x4E0. Goes on at
   the external clock's branch, the restart, or where the firmware marks the loop recording. */
__attribute__((naked)) void mods_detect(void)
{
    __asm volatile(
        "ldrb  r5, [r2]\n"
        "cmp   r5, #3\n"
        "blt   1f\n"
        "push  {r0, r1, r3, lr}\n"
        "add   r0, r4, #8\n"
        "bl    detect_keeps_beat\n"
        "mov   r2, r0\n"
        "pop   {r0, r1, r3, lr}\n"
        "cbnz  r2, 2f\n"
        "b.w   fw_detect_restart\n"
        "1:\n"
        "b.w   fw_detect_external\n"
        "2:\n"
        "b.w   fw_detect_started\n");
}

/* A recording starts at its bar line (the recording engine, mods_rec_bar_start). */
void drum_grid_rec_started(unsigned t)
{
    if (!ON_BEAT && rec_waiting == t + 1) {     /* pressed in the bar's first beat */
        rec_waiting = 0;
        first_bar();
    }
}

/* --- PLAY -------------------------------------------------------------------------------------- */

static bool play_keeps_beat(unsigned t)
{
    if (fw_midi_clock <= CLOCK_EXTERNAL_MAX || !drums_heard())
        return false;
    if ((uint16_t)fw_drum_records[t].beat_len != fw_drum_clock.beat_len)
        return false;                           /* the loop's tempo is not the drums' */
    /* A+B SYNC with DRUMS ON STOP: a loop without drums silences them at its start (as before). */
    return !(mods_on(MODS_DRUMS_ON_STOP) && fw_loop_mode == FW_LOOP_SYNC && !fw_drum_records[t].on);
}

/* PLAY on loop t with no other loop playing or recording (code at 0x105FA, before the firmware
   reads the loop's start ahead): 1 = a late press, so it joins the drums where they are, as the
   firmware starts a loop while the other records (0x106F6), on the beat playing as beat 0 (ON_BEAT
   0: in the bar's first beat). */
__attribute__((used)) static int play_joins(volatile fw_track *loop)
{
    /* Not while the other loop waits in A+B SYNC (CTRL starting both): they start together. */
    if (!play_keeps_beat(fw_track_index(loop)) || (play_waiting && fw_loop_mode != FW_LOOP_SPLIT))
        return 0;
    fw_critical_enter();
    play_waiting = 0;                           /* A/B SPLIT: this press takes over */
    bool late = ON_BEAT ? late_in_beat() : fw_drum_clock.beat == 0;
    if (late)
        bar_here();
    fw_critical_exit();
    return late;
}

/* In place of `ldr r5,=fw_drum_flags; movs r3,#200`, r7 = the loop. */
__attribute__((naked)) void mods_play_alone(void)
{
    __asm volatile(
        "mov   r0, r7\n"
        "bl    play_joins\n"
        "cbnz  r0, 1f\n"
        "ldr   r5, =fw_drum_flags\n"
        "movs  r3, #200\n"
        "b.w   fw_play_alone_prefetch\n"
        "1:\n"
        "b.w   fw_play_join\n"
        ".ltorg\n");
}

/* The same press, its start read ahead, in its critical section, before the restart (0x10636):
   1 = the loop starts on the next beat, which becomes a bar line (mods_bar_line). */
__attribute__((used)) static int play_waits(volatile fw_track *loop)
{
    unsigned t = fw_track_index(loop);
    if (!play_keeps_beat(t))
        return 0;
    /* A/B SPLIT plays one loop at a time: the other loop's press during the wait takes it over. */
    play_waiting = (fw_loop_mode == FW_LOOP_SPLIT ? 0 : play_waiting) | 1u << t;
    play_slot = fw_memory_slot;
    bar_next = ON_BEAT;
    return 1;
}

/* In place of `movs r1,#0; str r1,[r4,#24]` (the loop's beat 0), r7 = the loop. Goes on at the
   restart, or at the end of the firmware's function (which ends the critical section). */
__attribute__((naked)) void mods_play_wait(void)
{
    __asm volatile(
        "movs  r1, #0\n"
        "str   r1, [r4, #24]\n"
        "mov   r0, r7\n"
        "bl    play_waits\n"
        "cbnz  r0, 1f\n"
        "b.w   fw_play_alone_restart\n"
        "1:\n"
        "b.w   fw_play_end\n");
}

/* The firmware's other ways to start a stopped loop with no other loop playing, each a copy of
   PLAY's: A/B SPLIT's footswitch (0x3650) and its other press (0x11960), after loading the loop's
   drums, and CTRL in A+B SYNC starting both loops (0x90FE). With the drums keeping their beat,
   they go through PLAY instead (fw_track_play: ours above), 1; otherwise on as they were, 0. */
__attribute__((used)) static int split_play(unsigned t)
{
    if (!play_keeps_beat(t) || active(!t))
        return 0;
    fw_track_play(t);
    return 1;
}

__attribute__((used)) static int ctrl_play_both(void)
{
    bool any = false;
    for (unsigned t = 0; t < FW_TRACKS; t++) {
        if (!fw_tracks[t].audio)
            continue;
        if (!play_keeps_beat(t))
            return 0;
        any = true;
    }
    if (!any)
        return 0;
    for (unsigned t = 0; t < FW_TRACKS; t++)
        if (fw_tracks[t].audio)
            fw_track_play(t);
    return 1;
}

/* In place of `ldrh r1,[r5,#34]; movs r3,#200` (r5 = &fw_drum_flags), r4 = the loop. */
__attribute__((naked)) void mods_split_play(void)
{
    __asm volatile(
        "mov   r0, r4\n"
        "bl    split_play\n"
        "cbnz  r0, 1f\n"
        "ldrh  r1, [r5, #34]\n"
        "movs  r3, #200\n"
        "b.w   fw_split_play_go\n"
        "1:\n"
        "b.w   fw_split_play_end\n");
}

/* The same in the other press, r9 = the loop. */
__attribute__((naked)) void mods_event_play(void)
{
    __asm volatile(
        "mov   r0, r9\n"
        "bl    split_play\n"
        "cbnz  r0, 1f\n"
        "ldrh  r1, [r5, #34]\n"
        "movs  r3, #200\n"
        "b.w   fw_event_play_go\n"
        "1:\n"
        "b.w   fw_event_play_end\n");
}

/* In place of CTRL's `bl` that starts its critical section before the restart. */
__attribute__((naked)) void mods_ctrl_play(void)
{
    __asm volatile(
        "bl    ctrl_play_both\n"
        "cbnz  r0, 1f\n"
        "bl    fw_critical_enter\n"
        "b.w   fw_ctrl_play_go\n"
        "1:\n"
        "b.w   fw_ctrl_play_end\n");
}

/* Starts loop t as the firmware's PLAY does after its restart. */
static void start(unsigned t)
{
    volatile fw_track *loop = &fw_tracks[t];
    loop->beat = 0;
    loop->flags = (loop->flags & ~FW_TRACK_START_CLEARS) | FW_TRACK_PLAYING | FW_TRACK_STARTING;
    loop->stream = 1;
}

/* --- The beat and the bar line ------------------------------------------------------------------ */

/* The drum clock at the end of a beat (code at 0xA11E, the audio task), in place of its reading of
   the beat it counts on from: a loop waiting for the next beat makes it a bar line. */
unsigned mods_beat(void)
{
    if (bar_next) {
        bar_next = 0;
        if (rec_still_waiting() || play_waiting)
            return (unsigned)fw_drum_clock.beats - 1;
    }
    return (uint8_t)fw_drum_clock.beat;
}

/* The drum clock at a bar line (code at 0xA134, the audio task), before the part's bar counts on
   and before this block's drum hits and loops play. */
void mods_bar_line(void)
{
    if (rec_waiting) {
        volatile fw_track *loop = &fw_tracks[rec_waiting - 1];
        rec_waiting = 0;
        uint32_t rec = loop->flags & (FW_TRACK_RECORDING | FW_TRACK_REC_HELD | FW_TRACK_REC_AT_BAR);
        if (rec & FW_TRACK_REC_AT_BAR && rec & FW_TRACK_RECORDING) {
            loop->flags &= ~FW_TRACK_REC_HELD;   /* the engine starts it now, cut from here */
            first_bar();
        } else if (rec == (FW_TRACK_RECORDING | FW_TRACK_REC_HELD)) {
            /* PRE-BEAT: its count-in starts (the firmware counts this bar line next). */
            fw_drum_part_state.flags |= FW_PART_RELOAD | FW_PART_FIRST_BAR;
        }
    }
    unsigned waiting = play_waiting;
    if (waiting) {
        play_waiting = 0;
        /* Only if nothing changed meanwhile: the same memory slot, the drums still heard, each
           loop still stopped with its audio, a loop not waiting still stopped too. */
        bool started = false;
        for (unsigned t = 0; t < FW_TRACKS; t++)
            if ((waiting & 1u << t) && fw_memory_slot == play_slot && drums_heard() && !active(t)
                && fw_tracks[t].audio && ((waiting & 1u << !t) || !active(!t))) {
                start(t);
                started = true;
            }
        if (started)
            first_bar();
    }
}

/* --- While a loop waits -------------------------------------------------------------------------- */

bool drum_grid_play_waiting(unsigned t)
{
    return play_waiting & 1u << t;
}

/* The main screen's loop t, on every screen tick (code at 0x4F58, 0x4F5E): a loop waiting for its
   beat shows as the firmware shows a stopped loop that is to start next, its full green ring
   blinking; the LEDs blink with it (mods_leds). */
void mods_loop_display(unsigned t)
{
    if (!drum_grid_play_waiting(t)) {
        fw_loop_display(t);
        return;
    }
    fw_loop_shown m;                            /* the rest unset, as the firmware's */
    m.draw = fw_main_screen_ui;
    m.which = FW_LOOP_SHOWN + t;
    m.ring = 360;
    m.back = FW_RGB565_RING_BACK;
    m.colour = FW_RGB565_GREEN;
    m.state = fw_led_blink & 1 ? FW_SHOWN_PLAYING : FW_SHOWN_HIDDEN;
    if (fw_loop_shown_changed(&m, t))
        fw_ui_post((const fw_msg *)&m, sizeof m);
}
