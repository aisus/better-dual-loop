# The drum machine

How NUX's firmware V2.2.0 plays drums: the engine and its clock, how drums start, stop and
restart, the per-loop drum settings, the patterns and the sample bank. The drums as the player
sees them: [the pedal](README.md#the-pedal). Which of this runs on the audio side and which on the
UI side: [what runs where](README.md#what-runs-where). The drum page's pictures: [ui](ui.md).

## At a glance

| What | Where |
|---|---|
| Engine flags | `drum_flags` 0x2000EE20 |
| Clock: beat length, position, beat | `drum_clock` 0x2000EE40 (engine +0x20) |
| Per-loop drum settings | `drum_records` 0x2000EE5C (engine +0x3C), 2 × 16 bytes |
| Loop whose settings the engine holds | `active_track` 0x20001F81 |
| The clock, once per audio block | `drum_tick` 0x9FFA |
| DRUM ON/OFF | `drum_toggle` 0x38A6 |
| Engine ↔ loop settings | `drum_save_track` 0x9F70, `drum_load_track` 0x9F02 |
| Part playing, its state | `drum_part` 0x2000A2A8 (0x400 words), `drum_part_state` 0x2000F4A8 |
| Part loader | `part_load` 0x9A1E |
| Patterns in the image | resource container entries +0x74 (4/4) and +0x64 (3/4) |
| Sounds | the sample bank, container entry +0x84 |
| Sampler | `sampler_init` 0x19C98, `sampler_note_on` 0x1A0CE, `sampler_mix` 0x19DF8 |

## The engine

Default: [static].

### Flags (`drum_flags`)

| Bit | Meaning |
|---|---|
| 0x01 | drums on (the clock runs the pattern) [pedal] |
| 0x40 | audible [pedal] |
| 0x200 | the tick is paused |

Voices fire only when **both 0x01 and 0x40** are set. The clock itself never stops (see "The
clock"). So "drums playing" is `(drum_flags & 0x41) == 0x41`, and a mute keeps the drums in time
[pedal].

### Clock (`drum_clock`, engine +0x20)

The clock counts **audio blocks of 8 samples** (44.1 kHz). The mods read and set the fields below
except +0x20 and work as expected on the pedal [pedal].

| Offset | Type | Field |
|---|---|---|
| +0x20 | u16 | the beat length from the next beat on [static] |
| +0x22 | u16 | the beat length, in blocks |
| +0x24 | u16 | the position in the beat, in blocks |
| +0x26 | s8 | beats per bar (4 or 3) |
| +0x27 | s8 | the beat in the bar, from 0 |

### Other engine fields

| Offset | Field | Set from the loop's record |
|---|---|---|
| +0x34 | style, index in the meter's pattern set (1 … the set's count) [pedal] | +0x8 |
| +0x35 | groove: bits 3–2 strength − 1, bits 1–0 variation − 1 [pedal] | +0x9 |
| +0x38 | meter: 0 = 4/4, 1 = 3/4 (selects the pattern set) | +0xE |
| +0x39 … +0x3B | drum level: +0x3B target, +0x39 ramps to it, +0x3A scaled (`drum_level` 0x9C70) | +0xC |

`style_clamp` (0x9BDA) puts a style that is out of range for the meter back to 1.

## The clock: `drum_tick`

Default: [static].

`audio_task` calls `drum_tick` once per audio block (at 0x40D7A, when its mode byte +0x101 is 2).
Unless flag 0x200 is set, every call:

1. counts the position on, and at the beat length wraps it to 0 and counts the beat on. At
   beats per bar the beat wraps to 0: a **bar line**. At each bar line the part's bar counter
   counts on (see "The part's bar") [pedal].
2. at a bar line while a first recording runs (looper state 0x700 with one loop recording),
   applies the other loop's record: its drum on/off if it has audio, otherwise it clears 0x41
   (at 0xA084 to 0xA0E0). Not seen to act on the pedal (see "Open questions").
3. reloads the part when the part state asks for it (`drum_part_state` +0x12 bit 0, at 0xA1EA).
   `part_load`'s only caller is here, at 0xA256 [pedal].
4. plays the events due at this tick, **only if `(drum_flags & 0x41) == 0x41`**.

Since the clock never stops, a loop stop that left bit 0 set would keep the drums in time [pedal].
The stock firmware clears it at every stop instead (next section).

## Starting and stopping

Default: [static].

### DRUM ON/OFF (`drum_toggle` 0x38A6)

```c
if (!(track0.flags & 1) && !(track1.flags & 1)) {      // not while recording
    critical_enter();
    if (track0.flags & 0x100 || track1.flags & 0x100)  // a loop plays
        drum_flags ^= 0x40;                            //   mute or unmute, in time with the loop
    else if ((drum_flags & 0x41) == 0x41)
        drum_flags &= ~0x41;                           // drums alone: off
    else {
        drum_flags |= 0x41;                            // start from bar 1
        drum_clock.pos = drum_clock.beat_len - 1;      //   the next tick is a bar line
        drum_clock.beat = 10; ...
    }
    critical_exit();
}
drum_save_track(...);                                  // at 0x391C (A+B SYNC: both), 0x392E (one)
```

So with a loop playing DRUM ON/OFF only mutes, and the drums stay with the loop. With no loop
playing it stops or starts them, and a start is always from bar 1 [pedal].

### Where loop stops stop the drums

The compiler clears bit 0 with `ldr rX,[drum]; lsrs rX,rX,#1; lsls rX,rX,#1; str rX,[drum]`.
There are 13 such sites, each with a unique byte pattern in V2.2.0 (`make patterns`). The 11
loop-stop sites are [pedal]: patches that kept bit 0 at them left the drums running at every kind
of loop stop.

| `lsrs` at | In | When |
|---|---|---|
| 0x3040 | footswitch 1/2 handling | single press, pending stop cleared, other loop idle |
| 0x315E | footswitch 1/2 handling | double press, after `track_hard_stop` |
| 0x31FE | footswitch 1/2 handling | pending stop cleared on both loops |
| 0x3754 | footswitch 1/2 handling | loop stopped (clears 0x1100) |
| 0x379A | footswitch 1/2 handling | `track_hard_stop`, setting byte 1 or 3 |
| 0x9024 | `ctrl2_press` | CTRL in A+B SYNC, single press, no loop playing |
| 0x9200 | `ctrl2_press` | CTRL in A/B SPLIT, single press, pending stop |
| 0x9394 | `ctrl2_press` | CTRL in A/B SPLIT, single press, loop stopped |
| 0x93EE | `ctrl2_press` | CTRL double press |
| 0xF0FE | the audio engine's loop end (0xEFF4) | STOP MODE LOOP END completes |
| 0x107CE | CTRL's immediate stop (0x10774) | CTRL single press |
| 0x862A | `settings_para_press` | both loops' flags zeroed (memory load or reset) [static] |
| 0x11BEE | unresolved function | the same pattern as 0x862A [static] |

Ghidra puts the footswitch handling into `evt_main_pedal1`'s body. With STOP MODE = LOOP END the
drums stop at 0xF0FE, when the loop has played to its end, not in the footswitch handlers
[pedal]. A CTRL double press runs `track_hard_stop` (0x10808) on both loops and so ignores STOP
MODE [pedal]. Most sites go on to `drum_silence_voices` (0x1A2A8), which zeroes byte +0x15 of
each 0x18-byte voice: it cuts the hits sounding now.

### Where the drums' bar restarts

Default: [pedal].

A loop that starts while the other loop neither plays nor records restarts the drums' bar at the
press. The restart sets the beat to 10 and the position past the beat's end, so the next tick
is bar 1, beat 1, and sets `drum_part_state` +0x12 bit 1 (the part from its first bar).

| Path | Where | Restart |
|---|---|---|
| REC, INSTANT | `track_rec_arm` 0x100BC, at 0x10128 | at the press, recording from that bar line (flags 0x21) |
| REC, PRE-BEAT | `track_rec_arm`, at 0x10112 | at the press, then the count-in (below) |
| REC, DETECT | `track_play_engine` 0xF1CC, `detect_restart` 0xF290 | at the first note over the threshold |
| PLAY | `track_play` 0x105B4, `play_alone_restart` 0x1063A | after `play_prefetch` (0x10510) has read the loop ahead, so the delay from the press varies |
| PLAY, A/B SPLIT footswitch | its own copy of that block, 0x3604–0x36EC (restart at 0x3690) | the same |
| PLAY, A/B SPLIT other press | its own copy, 0x11906–0x119C8 | the same [static] |
| PLAY, CTRL starting both loops in A+B SYNC | its own copy, 0x9086–0x9166 | the same [static] |
| DRUM ON/OFF from stopped | `drum_toggle` | from bar 1 (above) |

A loop that joins a loop already playing or recording keeps the drums' position (`play_join`
0x106F6). With an external MIDI clock nothing restarts the drums' bar [static]. The loop side of
all these paths (REC MODE, the read-ahead, DETECT, the external clock): [loops](loops.md).

**PRE-BEAT's count-in** is a drum part (style 0 of the meter's set, see "Patterns").
`track_rec_arm` sets `count_in` (0x20005C5C) to 2 and the part state's bits 0 and 1, holds the
loop (flags 5) and restarts the drums. While a loop is held this way and the other is idle, the
part reload at 0xA1EA picks style 0, part 0 (the count-in) instead of the drums' style. At each
bar line (at 0xA13E) the count goes down. At 0 the drums' own part comes back from bar 1 (part
bits 0 and 1) and the loop starts recording on that bar line.

## Loops and their drum records

Default: [static].

Each loop has a 16-byte record in `drum_records` (loop *t* at 0x2000EE5C + 16·*t*):

| Record | Engine | What |
|---|---|---|
| +0x0 u32 | | the tick rate, from the tempo (its unit is not traced) |
| +0x4 u32 | +0x20 | blocks per beat (the tempo) [pedal] |
| +0x8 u8 | +0x34 | style [pedal] |
| +0x9 u8 | +0x35 | groove [pedal] |
| +0xC u8 | +0x3B | drum level target |
| +0xD u8 | +0x26 | beats per bar |
| +0xE u8 | +0x38 | meter |
| +0xF u8 | flag 0x40 | the drums are on for this loop [pedal] |

**`drum_save_track(t)`** (0x9F70) writes the engine into the records: style, groove and on/off
always into record *t* only, tempo and meter into record *t* in GIG and into both records
otherwise. It has 40 call sites (a scan of the binary): DRUM ON/OFF, the drum style button, TAP
(`tap_tempo` 0x9D46), tempo changes, the drum page, CTRL stops and `drum_tick`. Every write of a
record at run time goes through it, with one exception: the drum page's DRUM 1/2 tab sets 0x40
and writes +0xF = 1 itself (at 0x5D42) [pedal]. In A+B SYNC the callers save both records, which
keeps one drum state. The level target (+0xC) is written only by events 0x202 and 0x203
(`evt_0x200`: in A+B SYNC both records, in A/B SPLIT 0x202 the first and 0x203 the second).

**`drum_load_track(t)`** (0x9F02) loads record *t* into the engine (tempo, style, the 0x40 bit,
silencing the voices when it clears it) and makes *t* the `active_track`. It runs when a
footswitch starts a loop that has audio (at 0x3632), when a pending stop completes in
`track_play_engine` (at 0xF61A), at bar lines while recording (`drum_tick`) and from the menu
pages.

How the loop modes use the records:

- **A+B SYNC** never loads a record at a loop's start (the SYNC body, `sync_footswitch` 0x2FCC,
  has no `drum_load_track`). `track_play` with the other loop idle restarts the bar and sets bit
  0 only, so 0x40 stays as it was left: one global drum switch.
- **A/B SPLIT** loads the loop's record at every start and every switch (at 0x3632, 0x10EE8,
  0xE7E6 and 0xF61A) [pedal].
- A **first recording** from stopped loads no record (the load at 0x3616 needs audio), so it
  records with the drums as they are, and its close saves them into its record.
- **DRUM ON/OFF with no loop playing** takes the "drums alone: off" path and saves that, into
  both records in A+B SYNC and into the `active_track`'s (the loop last started) in A/B SPLIT.
  The loop then starts again without drums [pedal]. With no loop playing, opening the drum page
  with the drum style button turns the active loop's drums on the same way (`evt_main_drumstyle`
  0x3938 sets 0x41 and saves).
- A **memory slot save** (around 0x4180 in 0x3D88) stores +0x4, +0x8, +0xC and +0xE of each
  loop, and each loop's drum on/off from the engine's flag 0x40 (at 0x41A8). That flag is the
  loop's own only when the save loaded the loop's record first (a changed loop in A/B SPLIT). A
  loop saved again unchanged gets the selected loop's on/off [pedal].

## Patterns

Default: [pedal]. Drum test images that replaced parts played as the format below says, and so
do user parts loaded by the mod. A reader of this format, run over every stock part, gives back
exactly the stored hits (tick, note, velocity) after a round trip through MIDI.

### Pattern sets

The resource container holds two pattern sets: entry +0x74 for 4/4 and +0x64 for 3/4. The
engine's meter (+0x38) picks one (0 → +0x74). A set is `{u32 count; u32 rel[count]}`, offsets
relative to the set. `drum_init` (0x99CC) stores both sets' style counts in `style_counts`
(0x2000F580) [static].

- **Entry 0 is PRE-BEAT's count-in**: a 0x200-byte style `{1, 0x100, "44" | "43"}` with one part
  at +0x100 (kit 99, 120 BPM, 4 bars long, drumstick clicks). Only the count-in uses it.
- **Entries 1 … are the styles**, in the order of the drum page: 29 in 4/4 (ROCK-1 …
  ELEC-TRIPLET-4), 13 in 3/4 (ROCK-1 … WALTZ). The mod's `lib/drum/styles.ts` lists them with their
  kit, tempo and length.

### A style

A style is `{u32 16; u32 rel[16]}`: its 16 parts, then 16 text records of 32 bytes from +0x44.
Record 0 is the name (the drum page shows it as text), record 1 `102  <bpm>` the default tempo,
record 2 `103 <genre>`, then `104` and `201` … `404`. `style_text` (0x9B3C) returns a record
[static].

The 16 parts are the grid: **part = 4 × (strength − 1) + (variation − 1)**, which is the groove
byte itself (bits 3–2 strength − 1, bits 1–0 variation − 1). A cell's label is
`<strength><variation>`, 11 … 44.

### A part

A part is converted MIDI (no `MThd`/`MTrk` anywhere):

- a header of 6 u32: length in words (header included), 6 (the first event's index), default
  BPM, time signature as bytes `dd, nn` (`02 04` = 4/4, `02 03` = 3/4), length in beats (0x20 =
  8 bars of 4/4, 0x18 = 8 bars of 3/4), kit number (low 7 bits).
- events of 2 u32: `{tick | 0x80000000, note | velocity << 8}`, at **120 ticks per beat**, tick =
  tick in beat + 120 × beat + 120 × beats per bar × bar.
- the last event `{(beats × 120 − 1) | 0x80000000, 0x7FFFFFFF}`.

Notes are General MIDI drum notes (36 kick, 38 snare, 42/44/46 hats, 49/57 crash, 51 ride …)
plus a few below 35. A part loops over its length, and its kit is its own (a part with another
kit switches the kit, and the next part switches back). The engine adds no fills: any fill is in
the part data. About 22 % of the stock hits use a note the part's kit has no sample for, and
those play as the kit's first note (see "Sounds") [static].

### Loading and playing a part

`part_load(meter, sel)` (0x9A1E), `sel = {style, part}`, copies the part into `drum_part`
(0x2000A2A8, at most 0x400 words, a longer part is cut and terminated again). It makes `sel`
valid first: style 0 always gets part 0. Its only caller is `drum_tick` at 0xA256, which ignores
the return value, then parses the buffer (`part_parse` 0x1FA68) and sets the kit (`part_kit`
0x1FA8A → `sampler_set_kit` 0x1A2A2). A part copied over `drum_part` right after `part_load`
plays as if it were the stock one.

### The part's bar

`drum_part_state` (0x2000F4A8):

| Offset | Field |
|---|---|
| +0x08 | part length in beats [static] |
| +0x0C | the bar in the part, counted on by `drum_tick` at each bar line, wrapped at length / beats per bar |
| +0x12 | flags: bit 0 reload the part at the next tick, bit 1 the part from bar 0 at the same beat, bit 2 seek again without changing the bar [static] |

`part_events` (0x1FB1A) runs on each tick boundary (1/120 beat). It takes bit 1 as "bar = 0, then
seek" (`part_seek` 0x1FAC2, to tick in beat + 120 × beat of bar 0) and bit 2 as "seek". Setting
bit 1 at a bar line makes that bar the part's first **without moving the drum clock**. The stock
firmware sets it only together with a clock restart, and so keeps one invariant that a change
must keep too: **a loop's beat 0 is the part's bar 0**.

## Sounds

Default: [static].

### The sample bank

The resource container's entry +0x84 is the sample bank `BankV2.0` (0x1555C00 bytes in V2.2.0).
`drum_init` passes its flash address (0x60040000 + resource offset + entry) to `sampler_init`,
which checks the magic and keeps the pointer. All offsets in the bank are relative to its start.

| Bank offset | Content |
|---|---|
| +0x00 | `BankV2.0` |
| +0x08 u32 | unknown, not read by the sampler |
| +0x0C u32 | 0x1C |
| +0x10 u32 | the bank's size |
| +0x18 u32 | the sample rate, 44100 |
| +0x1C u8 | kit count (11), then the kit numbers (0–9, 99), padded to 4, then a u32 offset per kit |
| a kit | `u8 n; u8 note[n]`, padded to 4, `u32 offset[n]` (one per note, ascending) |
| a note | `u8 zones; u8 ?; u16 0`, then `zones` × 12 bytes |
| a zone | `u32 offset; u32 length (samples); u8 vel_lo; u8 vel_hi; u8 gain; u8 0x10` [pedal] |
| 0x1000 … | 185 samples, raw signed 16-bit mono, back to back |

A test image that pointed one kit's snare zones at another kit's samples played the other snare,
so a zone may point at any sample in the bank [pedal]. Every sample offset is a multiple of
0x100, every length a multiple of 0x80 samples. 221 zones use 185 samples, and no kit shares a
sample with another. The samples are normalised close to full scale, and the zone gain does the
dynamics.

**Kits and their notes** [pedal]. Kits 1–9 have 22, 26, 36, 38, 40, 41, 42, 45, 46, 48, 51, 52
and 55. Kit 0 has 44 and 49 instead of 26 and 42. Kit 99 (the count-in's) has 36–39, four clicks.
By ear in kits 0 and 1: 22 closed hat, 26 open hat, 36 kick, 38 snare, 40 rimshot, 41/45/48
toms, 42 and 44 closed hat, 46 open hat, 49 a heavy ride or crash hit, 51 ride, 52 and 55
crashes. Which style uses which kit: the mod's `lib/drum/styles.ts`.

### The sampler

`sampler_init` (0x19C98) gets a 0x1800-byte heap buffer, 20 voices and 8-sample blocks. It
copies only the bank's top header there (the copy limit is 0, `movs r1, #0` at 0x9A16), so the
kit tables, like the samples, are read straight from flash.

`drum_tick` sets the kit from the part's header and calls **`sampler_note_on(note, velocity, …)`**
(0x1A0CE). It finds the note in the current kit, or falls back to the **kit's first note** (22 in
every kit but 99), and starts a voice for **every** zone whose velocity range holds the velocity:
pointer = bank + zone offset (read straight from flash), length in bytes = 2 × length, level =
gain × velocity / 64. `sampler_voice` (0x1A01A) picks the voice and steals the quietest when all
20 sound. `sampler_mix` (0x19DF8, from `audio_task`) adds each voice's next block,
`level × sample >> 1`, into one mono 32-bit bus and scales the bus by the drum volume. A voice
ends when its position reaches its length.

## Open questions

- **The time base.** The clock counts 8-sample blocks per beat, and the parts count 120 ticks
  per beat. How `part_events` gets from one to the other is not traced, nor how a tempo in BPM
  becomes the beat length in blocks, nor the unit of the record's tick rate (+0x0).
- The `drum_tick` branch that clears 0x41 at a bar line during a first recording when the other
  loop is empty (at 0xA0A4 and 0xA0E0) has not been seen to act on the pedal. A guess: the
  engine starts the second loop and leaves state 0x700 before the clock reaches the bar line.
- The function with the stop site 0x11BEE is not resolved.
- The bank's word +0x08 and each note record's second byte (0x2D–0x48, perhaps the pan) are not
  read by the code traced so far.
