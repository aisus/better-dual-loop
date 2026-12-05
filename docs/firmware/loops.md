# Loops: recording, playing, stopping

How the firmware keeps the two loops, how a loop starts recording or playing in each REC MODE,
and how STOP MODE stops it. The loops' effect on the drums is in [drums](drums.md).

## The loops in RAM

Default: [static].

`tracks` (0x2000B2A8) holds the two loops, 0x538 bytes each. Fields the mods use are [pedal].

| Offset | Field |
|---|---|
| +0x10 | the beat length, in samples [pedal] |
| +0x298 | the loop's audio: a chain of layers, 0 while the loop is empty [pedal]. A layer: `[0]` start beat in the loop's timeline, `[1]` beats covered, `[2]` beat length. An overdub adds a layer |
| +0x4B4 | while playing: the beat, from the loop's start [pedal] |
| +0x4B8 | samples into that beat [pedal] |
| +0x4E0 | the loop's length, in beats [pedal] |
| +0x4E8 | **flags**, below [pedal] |
| +0x4EC … +0x4F8 | the input ring: buffer, size, write position, commit position (where a recording is taken from) |
| +0x500 | the ring position of the last bar line [pedal] |
| +0x50C | A+B SYNC: the beat a new recording starts on [pedal] |
| +0x510 | samples into the beat at the recording's start |
| +0x514 | the target length |
| +0x518 | samples recorded [pedal] |
| +0x524 | the audio's reading: 1 starts it with the loop [pedal] |
| +0x536 | a mode byte, 3 after a hard stop |

**Flags** (+0x4E8):

| Bit | Meaning |
|---|---|
| 0x01 | recording |
| 0x04 | recording, held (PRE-BEAT's count-in, DETECT waiting for a note) |
| 0x08 | recording, to end at the next bar |
| 0x20 | recording, to start at the next bar line |
| 0x100 | playing |
| 0x200 | playing from the next audio block on |
| 0x1000 | a start clears it. With 0x100: a stop pending (STOP MODE LOOP END and the like) |
| 0x10000 | overdubbing |

Common combinations: 0x21 recording from the next bar line, 5 recording held, 0x1100 playing
with a stop pending.

**Other state.** `loop_mode` (0x20002F10): 0 A+B SYNC, 1 A/B SPLIT, 2 GIG [pedal]. `looper_state`
(0x20002F14): the low 3 bits a state, bits 8–10 more (0x700 during a first recording while the
other loop has none, 0x100 in A/B SPLIT when the other loop is next [pedal]). `active_track`
(0x20001F81): the loop selected or last started.

## The input ring

Default: [static].

**The pedal records all the time.** `track_ring_write` (0xF12A, every audio block) writes the
input into each loop's ring and, when the drum clock is at beat 0, position 0, sets +0x500 to the
write position. A recording is cut out of the ring, so its start can be backdated to a bar line
already passed [pedal].

## Starting a recording

Default: [pedal].

**REC MODE** is the settings byte 0x20279173 ([storage](storage.md)): 0 INSTANT, 1 DETECT, 2
PRE-BEAT, forced to 0 in GIG.

**The other loop plays: `track_rec_start`** (0x10198). The loop gets flags 0x21 and +0x50C = the
other loop's next bar line, `(other.beat / beats per bar + 1) × beats per bar`, or 0 if that
reaches the other's length. The recording engine (`track_record_engine` 0xE280) waits for the
drums' beat 0 (at 0xE2B8), clears 0x20, backdates the start to the bar line (+0x4F8 = +0x500, at
0xE2DC to 0xE2EE) and gives the first layer the start beat +0x50C.

A+B SYNC keeps both loops on one beat grid: a loop starting to play while the other plays takes
beat = the other's beat modulo its own length (`track_play`, and the end of a recording in the
engine), and `track_rec_close` (0x1024E) forces a second loop's length to a divisor or a multiple
of the first's.

**Stock bug** (fixed by the mods, [`sync_rec_start.c`](../../mod/src/sync_rec_start.c)): a
press during the first beat of a bar gives the new loop a start beat one bar late. +0x50C is the
next bar line, but the engine sees beat 0 at once and backdates to the current one, so the loop
plays one bar off on the shared grid.

**The other loop does not play: `track_rec_arm`** (0x100BC). This includes the handover, a
loop started while the other still records its first take (both then start on the same bar
line). When the other loop neither plays nor records and no external MIDI clock runs, it
restarts the drums' bar at the press ([drums](drums.md), "Where the drums' bar restarts").
Per REC MODE:

| REC MODE | Where | The loop |
|---|---|---|
| INSTANT | at 0x1013C | flags 0x21: recording from the bar line the restart makes |
| PRE-BEAT | at 0x10112 | flags 5 (held), `count_in` (0x20005C5C) = 2: the recording starts after the count-in |
| DETECT | | flags 5 (held): the recording starts at the first note |

**DETECT.** `track_play_engine` scans each block (at 0xF1E0) while `flags & 5 == 5` and REC MODE
is 1. At the first sample over the threshold it clears the flags' low byte, then without an
external clock restarts the drums' bar (`detect_restart` 0xF290): +0x510 = 0, flags 0x21. With
an external clock it goes on as "External MIDI clock" says. Both paths continue at
`detect_started` (0xF316, flags |= 1). The note's attack before the threshold
falls before the new bar line, so it is not in the loop, and the seam fade softens what remains
[predicted].

## Starting playback

Default: [pedal].

**`track_play`** (0x105B4). With the other loop neither playing nor recording (`& 0x101 == 0`)
it reads the loop ahead first (`play_prefetch` 0x10510, then polling with 1-tick delays), then
sets the loop's beat to 0 and restarts the drums' bar (`play_alone_restart` 0x1063A). The delay
from the press varies with the read-ahead. With the other loop recording it takes `play_join`
(0x106F6): it reads ahead at the drums' position and sets the loop's beat to the drums', so the
drums go on without a jump.

Three places start a loop with their own copy of that "play alone" block instead of calling
`track_play`: A/B SPLIT's footswitch (0x3604–0x36EC), A/B SPLIT's other press (0x11906–0x119C8)
[static] and CTRL starting both loops in A+B SYNC (0x9086–0x9166) [static].

## External MIDI clock

Default: [static].

`midi_clock` (0x20002F60) holds the port an external MIDI clock arrives on (0–2, written at
0x108F8), or 0xFF after about 200 ms without one (at 0x10958). With an external clock:

- nothing restarts the drums' bar. INSTANT waits for the next beat 0 (`rec_arm_wait` 0x1014C,
  flags 0x21). PRE-BEAT counts in from the running drums (at 0x10150: a count of 1 for a press
  in a bar's first beat, else 2).
- DETECT (`detect_external` 0xF2CA) waits for the bar line in a bar's last beat, moves the loop's
  start back to the beat when the note is within 0.2 s of it, and otherwise starts the loop that
  far into the beat (+0x510).

## Stopping: STOP MODE

Default: [static].

STOP MODE is the settings byte 0x20279174: 0 IMMEDIATE, 1 ONE SHOT, 2 LOOP END, 3 FADE OUT
[pedal]. It is read in six places:

| Read at | Test | Meaning |
|---|---|---|
| 0x373A (footswitch), 0x9370 (CTRL), 0x10786 (`ctrl_stop_now`) | `== 0 \|\| == 1` | IMMEDIATE and ONE SHOT stop now, anything else sets the pending stop 0x1100 |
| 0xF01C (`track_stop_engine`) | `== 3` with 0x1100 | FADE OUT: fades the loop's volume (a counter at +0x530), then clears 0x1100 and stops the drums |
| 0xF0A2 (`track_stop_engine`) | `== 1`, or `== 2` with 0x1100 | ONE SHOT and LOOP END complete at the loop's end, then clear the flags and stop the drums (at 0xF0FE) |
| 0x9CB0 (`drum_level`) | `== 3` | the drum volume follows the loop's fade |

`track_hard_stop` (0x10808) stops a loop at once, whatever STOP MODE says: a double press on its
footswitch, and CTRL's double press for both loops [pedal]. Every stop also stops the drums
([drums](drums.md), "Where loop stops stop the drums").

## Open questions

- Not traced yet: overdubs, undo and redo, the loops' audio files, the memory slot load.
