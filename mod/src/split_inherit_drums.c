/* SPLIT: INHERIT DRUMS (row, bit 1), STRENGTH +1 (bit 3) and VARIATION +1 (bit 4): in A/B SPLIT,
   a loop not recorded yet follows the drums: on/off, drum set and groove.

   The player: in A/B SPLIT each loop has its own drums (on/off, drum set, groove, the tempo
   shared). With the row on, a loop not recorded yet takes over the drums as they are when it is
   recorded, so the drums go on from the first loop into the second unchanged. To start an empty
   loop differently, select it and press DRUM ON/OFF or choose another drum set or groove before
   recording it: that explicit choice is kept for all of its drums until it has been recorded,
   the memory slot changes or the pedal is switched off. STRENGTH +1 and VARIATION +1 (rows under
   it, dimmed while it is off, and switching one on switches it on): once the other loop has a
   recording or records, the fresh loop gets its groove one cell up, one cell right or both, as
   a chorus after a verse. A step past the grid's edge stays at the edge, a loop without a drum
   set gets none. While both loops are empty they share one groove.

   A fresh loop: no audio (tracks +0x298 = 0), not recording, no explicit choice. Every save of a
   drum change ends in the record save's tail, which jumps here (mods_drum_save_tail): DRUMS ON
   STOP first keeps a recorded loop's drums, then the saved record's on/off, drum set and groove
   go into every other fresh loop. The explicit choices are DRUM ON/OFF on an empty selected loop
   and a save that changes the drum set or groove while that loop is empty and the active one
   (the check for the active loop keeps the meter cursor's double save from marking the other).
   The marks are forgotten when a loop gets audio and at every memory slot load, the same slot
   included (the slot loads' calls of slot_load_track), not at the reload after a save or at boot.

   The slot save: the firmware stores each loop's drum on/off from the drums playing at that
   moment, which is that loop's own only when the save has just loaded its record. A loop saved
   again unchanged got the selected loop's on/off. With this row on in A/B SPLIT, or DRUMS ON STOP
   on in either mode, it comes from the loop's own record (mods_slot_drum_on).

   Not changed: a slot reload still gives the second loop the first loop's drum state in some
   cases, as in stock. The rows act only in A/B SPLIT: A+B SYNC has one drum state anyway.
   The addresses: the section "SPLIT: INHERIT DRUMS" of mod/hooks.ts. */
#include "mods.h"

static uint8_t explicit_tracks;             /* bit t: empty track t has an explicit drum choice */
static int16_t explicit_slot;               /* memory slot the bits belong to */

static bool track_empty(unsigned t)
{
    return fw_tracks[t].audio == 0 && !(fw_tracks[t].flags & FW_TRACK_RECORDING);
}

/* The groove one cell further in the directions switched on: bits 3-2 of the groove byte are the
   strength - 1, bits 1-0 the variation - 1 (part = 4 x (strength - 1) + (variation - 1)). */
static unsigned stepped(unsigned pattern)
{
    unsigned set = pattern & 0xFF, strength = pattern >> 10 & 3, variation = pattern >> 8 & 3;
    if (set == 0)
        return pattern;
    if (mods_on(MODS_STEP_STRENGTH) && strength < 3)
        strength++;
    if (mods_on(MODS_STEP_VARIATION) && variation < 3)
        variation++;
    return set | strength << 10 | variation << 8;
}

/* The explicit choices belong to the memory slot loaded: forget them when it changes, and when a
   slot is loaded (mods_slot_load_track), even the same one again. */
static void check_slot(void)
{
    if (explicit_slot != fw_memory_slot) {
        explicit_slot = fw_memory_slot;
        explicit_tracks = 0;
    }
}

/* Loading a memory slot (by the knob, a MIDI program change or the change waiting for the loops'
   end; not the re-load after a save) restores loop t's record from it: what was chosen before is
   gone, so is the mark. */
uint64_t mods_slot_load_track(int slot, unsigned t, uint32_t r2, uint32_t r3)
{
    explicit_tracks &= ~(1u << t);
    return fw_slot_load_track(slot, t, r2, r3);
}

/* DRUM ON/OFF in A/B SPLIT mode saves the active loop's record through here. */
void mods_drum_toggle_save(unsigned t)
{
    check_slot();
    if (mods_on(MODS_SPLIT_INHERIT_DRUMS) && track_empty(t))
        explicit_tracks |= 1u << t;
    fw_drum_save_track(t);
}

/* After loop t's drum record has been saved, with the drum set and groove and the on/off it had
   before (DRUMS ON STOP may put them back first). A changed pattern counts as a
   choice only for the active loop: the meter page saves both records, and the inactive one then
   just takes the active loop's pattern. */
void mods_drum_saved(unsigned t, unsigned old_pattern, unsigned old_on)
{
    drums_keep_loop(t, old_pattern, old_on);
    check_slot();
    bool inherit = mods_on(MODS_SPLIT_INHERIT_DRUMS);
    if (inherit && t == fw_settings_page.track && track_empty(t)
        && fw_drum_records[t].pattern != old_pattern)
        explicit_tracks |= 1u << t;
    for (unsigned u = 0; u < FW_TRACKS; u++) {
        if (!track_empty(u)) {
            explicit_tracks &= ~(1u << u);
        } else if (u != t && inherit && !(explicit_tracks >> u & 1)) {
            unsigned pattern = fw_drum_records[t].pattern;
            fw_drum_records[u].on = fw_drum_records[t].on;
            fw_drum_records[u].pattern = track_empty(t) ? pattern : stepped(pattern);
        }
    }
}

/* Called by the slot save in place of its `ldrb.w r12, [r6]; lsls.w r3, r12, #25`, which put the
   drums' audible flag (0x40 of fw_drum_flags; r6 = &fw_drum_flags) into N for the following
   `ite mi`. Returns N the same way, with r3 and r12 changed as there; r9 = the loop's record +
   0xC, so its on/off is at [r9, #3]. Flags survive the return. The record also with DRUMS ON STOP,
   in both loop modes: there the drums playing are often not a loop's. */
_Static_assert(MODS_DRUMS_ON_STOP == 0x01, "the stub tests bit 0");
_Static_assert(MODS_SPLIT_INHERIT_DRUMS == 0x02, "the stub tests bit 1");
__attribute__((naked))
void mods_slot_drum_on(void)
{
    __asm volatile(
        "ldr    r3, =fw_settings_mods\n"
        "ldrb   r3, [r3]\n"
        "lsls.w r12, r3, #31\n"           /* MODS_DRUMS_ON_STOP into N */
        "bmi    2f\n"
        "lsls   r3, r3, #30\n"             /* MODS_SPLIT_INHERIT_DRUMS into N */
        "bpl    1f\n"
        "ldr    r3, =fw_loop_mode\n"
        "ldrb   r3, [r3]\n"
        "cmp    r3, #1\n"                  /* A/B SPLIT */
        "bne    1f\n"
        "2:\n"
        "ldrb.w r12, [r9, #3]\n"           /* the loop's own on/off (0 or 1) */
        "lsls.w r3, r12, #31\n"
        "bx     lr\n"
        "1:\n"
        "ldrb.w r12, [r6]\n"               /* as the firmware */
        "lsls.w r3, r12, #25\n"
        "bx     lr\n"
        ".ltorg\n");
}

/* The end of the firmware's record save jumps here (from 0x9FF0): its last instructions (stores
   of the on/off and the pattern, return) moved here, then mods_drum_saved(t, old pattern, old
   on/off), returning to the original caller. The firmware addresses loop t's record through
   r0 = &fw_drum_flags + 16 t, its on/off through r1 = r0 + 0x49 (at +2), with r2 = &fw_drum_flags
   and r3 = the new on/off. */
__attribute__((naked))
void mods_drum_save_tail(void)
{
    __asm volatile(
        "ldrb  r12, [r1, #2]\n"            /* the on/off before the save */
        "strb  r3, [r1, #2]\n"
        "ldrh  r1, [r0, #0x44]\n"          /* the pattern before the save */
        "ldrh  r2, [r2, #0x34]\n"
        "strh  r2, [r0, #0x44]\n"
        "pop   {r4, r5, r6, r7, lr}\n"
        "mov   r2, r12\n"
        "ldr   r3, =fw_drum_flags\n"
        "subs  r0, r0, r3\n"
        "lsrs  r0, r0, #4\n"                /* t = (r0 - &fw_drum_flags) / 16 */
        "b.w   mods_drum_saved\n"
        ".ltorg\n");
}
