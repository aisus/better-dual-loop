# Input: keys, footswitches, CTRL, LEDs

How a press reaches the code: the key events, each page's dispatch table, the footswitch
handling per loop mode, the external footswitch, CTRL and its functions, and the footswitch
LEDs. The controls as the player sees them: [the pedal](README.md#the-pedal).

## Key events

Default: [static], the codes [pedal] (the factory test screen shows them).

An event is `{u8 key; …; s16 value at +2}`.

| Code | Key | Code | Key |
|---|---|---|---|
| 1 | footswitch 1 (PEDAL1) | 7 | SAVE |
| 2 | footswitch 2 (PEDAL2) | 8 | HOME press |
| 3 | footswitch 3, CTRL (PEDAL3) | 9 | PARA press |
| 4 | LOOP MODE | 10–12 | the external footswitch (11 TIP, 12 RING) |
| 5 | DRUM/STYLE (DRUMSTYPE) | 15 | no key |
| 6 | TAP (TEMPO) | 0x100, 0x101 | HOME, PARA turned (value = steps) |

For CTRL the value is the press: **0 single, 1 double, 3 hold** (`ctrl2_press`). The
footswitches' handling reads it differently (see "Footswitches 1 and 2"). Events 0x200 …
0x205 go to `evt_0x200` (0x46A8) on every page, among them 0x202 and 0x203, which set the drum
level ([drums](drums.md)). Their source is not traced.

## Dispatch per page

Default: [static].

Each page has a table of 8-byte entries `{u16 lo, u16 hi, u32 handler}` (a range of event codes
and its handler), ended by a word that is not a code address. A mod changes a page's behaviour
by pointing an entry at its own handler [pedal].

| Table | Page | Entries |
|---|---|---|
| 0x4CFC4 | the main screen | 1 → `evt_main_pedal1` 0x37F6, 2 → `evt_main_pedal2` 0x3822, 3 → `evt_ctrl_pedal3` 0x3834, 4 → `evt_main_loopmode` 0x3860, 5 → `evt_main_drumstyle` 0x3938, 6 → `evt_main_tempo` 0x39A6 |
| 0x4D818 | the settings menu | 8 → `settings_home_press` 0x8100 (leave the page), 9 → `settings_para_press` 0x817C, 0x101 → `settings_para_knob` 0x88A4, 0x100 → `settings_home_knob` 0x8C58 [pedal] |
| 0x4D360 | the drum page | PARA turned → `drum_page_knob` 0x5C30 (the groove), HOME turned → 0x5CE0 |
| 0x4D7D0, 0x4D780 | other menus | 1 and 2 → `menu_footswitch` 0x210A |

On **every** page key 3 (CTRL) goes to `evt_ctrl_pedal3`, keys 10–12 to `evt_extfs_tip_ring`
(0xD54E) and events 0x200 … 0x205 to `evt_0x200`. In A/B SPLIT a HOME press on the main screen
switches the active loop (`split_switch_loop` 0x446C) [pedal].

## Footswitches 1 and 2

Default: [static], the behaviour [pedal].

The main screen's entries pass the press on by loop mode:

| Entry | A+B SYNC | A/B SPLIT, GIG |
|---|---|---|
| footswitch 1, `evt_main_pedal1` | the SYNC body, `sync_footswitch` 0x2FCC | the SPLIT body at 0x31A8 with loop 0 |
| footswitch 2, `evt_main_pedal2` | `sync_select` 0x380C: a single press flips the selected loop, nothing else | the SPLIT body with loop 1 |

- **The selected loop** in A+B SYNC is byte +0 of the UI state at `settings_page` (0x20001F7C).
  Byte +5 is the loop last started in A/B SPLIT. The SYNC body, `sync_select`, the LEDs (`leds`
  0x4CC8) and `main_screen_highlight` (0x4DDC) read it. CTRL and MIDI never do: MIDI CC 20 and 21
  address loop 1 and loop 2 directly, and there is no CC that selects a loop.
- **The SYNC body** (`sync_footswitch` 0x2FCC) runs every footswitch gesture on the selected
  loop. A single press records, plays, overdubs or ends a recording or overdub, and starting a
  recording closes one on the other loop first (`track_rec_close`). A second single press while
  the loop's timer runs (+0x51C, set to 1000 by the first press, compared with 0x321) is a double
  press: stop, by STOP MODE [pedal]. An event with value 1 runs undo or redo (`track_undo_redo`
  0x107E6) or `track_hard_stop`, by the loop's byte +0x524 [predicted]. On the pedal a hold is
  undo or redo, so for the footswitches value 1 is probably the hold (see "Open questions").
- **The SPLIT body** (at 0x31A8, loop in r1) is the exclusive A/B logic: one loop at a time, with
  a pending switch kept in `looper_state` (bits 0x100 and 0x700).
- Ghidra puts the footswitch code from 0x2FCC on into `evt_main_pedal1`'s body. Four branches
  lead into the SYNC body and `sync_select` (at 0x3800, 0x382C, 0x990A and 0x992A, a scan of the
  binary).

## The external footswitch

Default: [static], the behaviour [pedal].

`evt_extfs_tip_ring` (0xD54E) runs the function set for TIP (key 11) or RING (key 12) in EXP FS
SETTING, from a list of 10 at 0x4DB40 (also read at 0x9984 and 0x11AF8):

| Entry | Function |
|---|---|
| 0, 1 | 0x97A0, 0x9814: probably GROUP ▲ and ▼ |
| 2 … 7 | as the CTRL functions below (`ctrl2_press` …) |
| 8, 9 | **act as footswitch 1 or 2** (0x98F4, 0x9914), only while the main screen shows (`screen` 0x20001F90 = `main_screen` 0x20001FA0), then the same branches by loop mode as the footswitches |

## CTRL

Default: [static], the functions' meaning [pedal].

```c
setting = (loop_mode == 0) ? ctrl_cfg[0] : ctrl_cfg[1];    // A+B SYNC or A/B SPLIT, at 0x20279181
idx = (unsigned)(setting - 2) < 8 ? setting : 2;
ctrl_table[idx].press(event);                              // 0x4D8A8, 8-byte entries
```

| idx | press | second function | CTRL SETTING |
|---|---|---|---|
| 2 | `ctrl2_press` 0x8F1A | `ctrl2_alt` 0x8F0C | STOP/CLEAR, also the fallback |
| 3 | `ctrl3_press` 0x9444 | `ctrl3_alt` 0x93F8, sets the CTRL LED from the drum flags | DRUM ON/OFF |
| 4 … 7 | `ctrl4_press` … `ctrl7_press` | | TAP, OCT, BOOST, REVERB ON/OFF [predicted], not traced |

The second function of each entry probably refreshes the CTRL LED. `ctrl2_press` handles the
press types: a single press stops the loops by STOP MODE, and stops the drums when no loop plays
any more. A double press runs `track_hard_stop` on both loops and stops the drums, whatever STOP
MODE says. A hold clears both loops [pedal]. Where these stop the drums: [drums](drums.md).

## LEDs

Default: [static], the colours [pedal].

`leds` (0x4CC8) sets the two footswitch LEDs (0x11 footswitch 1, 0x12 footswitch 2) through
`set_led` (0x1D04C, led, rgb), the only writer of these two. `set_led` also drives LEDs 0, 2, 3,
the CTRL LED, the power-on sweep and the factory test. `leds` is called at 0x4FFE, 0x540A,
0x5FBC, 0x643A and 0x8E96, each time right after the other LEDs (0x4CA0, 0x4C24). Ghidra's
references showed only 0x540A, the rest is in code it had not disassembled.

- **A/B SPLIT, GIG**: each LED shows its own loop: recording red (0xFF0000), playing green
  (0x00FF00), overdubbing yellow (0xFFFF00). A loop with audio that is not playing blinks green
  while a switch to it is pending (`looper_state` bit 0x100).
- **A+B SYNC**: LED 0x11 shows the selected loop's state, LED 0x12 the selection (green loop 1,
  red loop 2).
- **Blinking** follows bit 0 of 0x2000F6C4, which the LED task (`led_task` 0x1CF86) toggles every
  50 of its loops.

## Open questions

- The source of events 0x200 … 0x205, which set the drum level.
- `exp_mode` (0x2000F3B0): its low 3 bits all set hide one of the CTRL and EXP FS tiles in the
  settings menu ([ui](ui.md)). Which setting each value stands for.
- The footswitches' press values: CTRL reads 1 as a double press, but the SYNC body runs undo
  and redo on 1, which the pedal does on a hold, and detects a double press from two single
  presses itself.
