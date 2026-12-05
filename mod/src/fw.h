/* The parts of NUX's firmware V2.2.0 the mods use: functions and data, declared for C. Their
   addresses are in firmware/v2.2.0/symbols.ld, with every other name we have given. Structures
   show only the fields used. */
#ifndef MODS_FW_H
#define MODS_FW_H
#include <stdint.h>

/* --- LVGL 8, the firmware's UI library ---------------------------------------------------------- */

typedef struct _lv_obj_t lv_obj_t;
typedef int16_t lv_coord_t;
typedef uint16_t lv_color_t;                    /* RGB565 */

typedef struct lv_font_t {
    void (*get_glyph_dsc)(void);                /* callbacks (their arguments do not matter here) */
    void (*get_glyph_bitmap)(void);
    lv_coord_t line_height;
    lv_coord_t base_line;
    uint8_t subpx;
    int8_t underline_position;
    int8_t underline_thickness;
    const void *dsc;
    const struct lv_font_t *fallback;
    void *user_data;
} lv_font_t;

enum { LV_ALIGN_TOP_MID = 2, LV_ALIGN_TOP_RIGHT = 3 };
enum { LV_ANIM_OFF = 0 };
#define LV_PART_MAIN 0

lv_obj_t *lv_label_create(lv_obj_t *parent);
void lv_label_set_text(lv_obj_t *label, const char *text);
void lv_obj_set_style_bg_color(lv_obj_t *obj, lv_color_t color, uint32_t selector);
void lv_obj_set_style_text_color(lv_obj_t *obj, lv_color_t color, uint32_t selector);
void lv_obj_set_style_text_font(lv_obj_t *obj, const lv_font_t *font, uint32_t selector);
void lv_obj_align(lv_obj_t *obj, uint8_t align, lv_coord_t x, lv_coord_t y);
lv_obj_t *lv_img_create(lv_obj_t *parent);
void lv_img_set_src(lv_obj_t *img, const void *src);
void lv_bar_set_value(lv_obj_t *bar, int32_t value, int anim);
void lv_bar_set_start_value(lv_obj_t *bar, int32_t value, int anim);

/* --- The settings menu -------------------------------------------------------------------------- */

/* A key or knob event: a knob turned by `value` steps (negative: to the left), or a press (0). For
   footswitches 1 and 2, `value` is the kind of press (0 a single press, others for a hold). */
typedef struct {
    uint8_t key;
    uint8_t _pad;
    int16_t value;
} fw_event;

/* A message for the UI task: fw_ui_post() copies it and calls `callback` with it there. */
typedef struct fw_msg {
    void (*callback)(const struct fw_msg *m);
    uint8_t phase;                              /* UI_CREATE, UI_DESTROY or UI_UPDATE */
    uint8_t item;                               /* settings page */
    uint8_t cursor;                             /* selected row */
    uint8_t value[17];
} fw_msg;

enum { UI_CREATE = 0, UI_DESTROY = 1, UI_UPDATE = 2 };

typedef struct {
    uint8_t sync_track;                         /* A+B SYNC: footswitch 1's loop (footswitch 2 flips it) */
    uint8_t _0[4];
    uint8_t track;                              /* the active loop (A/B SPLIT), set by the drums */
    uint8_t _1;
    uint8_t item;                               /* the page (tile) chosen */
    uint8_t cursor;                             /* the selected row on it */
    uint8_t in_page;                            /* nonzero while a page is open */
} fw_settings_page_t;

void fw_settings_list_draw(const fw_msg *m);    /* draws the tile list */
void fw_settings_draw(const fw_msg *m);         /* draws a page */
int fw_settings_para_press(const fw_event *e);  /* the menu's key and knob handlers */
int fw_settings_para_knob(const fw_event *e);
int fw_settings_home_knob(const fw_event *e);
void fw_ui_post(const fw_msg *m, unsigned size);
void fw_scroll(unsigned pos, uint16_t *scroll, int count, int visible);   /* keeps pos visible */
extern volatile fw_settings_page_t fw_settings_page;
extern lv_obj_t *fw_ui_objs[];                  /* the current screen's objects */
extern uint16_t fw_list_scroll;                 /* the first tile position shown */
extern volatile uint8_t fw_exp_mode;            /* & 7 == 7: tile 9 hidden, else tile 10 */
extern volatile uint8_t fw_settings_mods;       /* a spare byte saved with the settings */
extern void *volatile fw_screen;                /* the screen shown: fw_main_screen on the looper's */
extern uint8_t fw_main_screen[];

/* --- Drums and loops ---------------------------------------------------------------------------- */

#define FW_TRACKS 2

typedef struct {
    uint8_t _0[4];
    uint32_t beat_len;                          /* the tempo: audio blocks per beat (low half) */
    uint16_t pattern;                           /* drum set (low byte) and groove (high byte) */
    uint8_t _1[5];
    uint8_t on;                                 /* the drums play with this loop */
} fw_drum_record;                               /* a loop's drum settings */

typedef struct {
    uint8_t _0[0x10];
    uint32_t beat_len;                          /* samples per beat */
    uint8_t _1[0x298 - 0x14];
    uint32_t audio;                             /* the recording; 0 while the loop is empty */
    uint8_t _2[0x4B4 - 0x29C];
    uint32_t beat;                              /* playing: the beat, from the loop's start */
    uint32_t beat_pos;                          /* samples into that beat */
    uint8_t _3[0x4E0 - 0x4BC];
    uint32_t length;                            /* beats */
    uint8_t _4[0x4E8 - 0x4E4];
    uint32_t flags;
    uint8_t _5[0x4F0 - 0x4EC];
    uint32_t ring_size;                         /* the input ring, recording all the time (samples) */
    uint32_t ring_write;                        /* where the next audio block goes */
    uint8_t _5a[0x500 - 0x4F8];
    uint32_t ring_bar;                          /* where the last bar line's block ended */
    uint8_t _5b[0x50C - 0x504];
    uint32_t rec_start;                         /* A+B SYNC: the beat a new recording starts on */
    uint32_t rec_offset;                        /* samples into the beat at the recording's start */
    uint8_t _6[0x518 - 0x514];
    uint32_t rec_samples;                       /* samples recorded */
    uint8_t _7[0x524 - 0x51C];
    uint8_t stream;                             /* the audio's reading: 1 starts it with the loop */
    uint8_t _8[0x538 - 0x525];
} fw_track;
_Static_assert(sizeof(fw_track) == 0x538, "fw_track: one loop, as the firmware's");

#define FW_TRACK_RECORDING 0x01                 /* fw_track flags */
#define FW_TRACK_REC_HELD 0x04                  /* recording, held (PRE-BEAT's count-in) */
#define FW_TRACK_REC_ENDING 0x08                /* recording, to end at the next bar */
#define FW_TRACK_REC_AT_BAR 0x20                /* recording, to start at the next bar line */
#define FW_TRACK_PLAYING 0x100
#define FW_TRACK_STARTING 0x200                 /* playing from the next audio block on */
#define FW_TRACK_START_CLEARS 0x1000            /* a start clears it, as the firmware's */
#define FW_TRACK_DUBBING 0x10000
enum { FW_LOOP_SYNC = 0, FW_LOOP_SPLIT = 1, FW_LOOP_GIG = 2 };   /* fw_loop_mode: A+B SYNC, A/B SPLIT, GIG */
#define FW_DRUMS_ON 0x01                        /* fw_drum_flags: playing */
#define FW_DRUMS_AUDIBLE 0x40                   /* heard (both bits: the drums sound) */

/* The drums' clock, counted in audio blocks of 8 samples. */
typedef struct {
    uint16_t beat_len_next;                     /* the beat length from the next beat on */
    uint16_t beat_len;                          /* blocks per beat */
    uint16_t pos;                               /* blocks into the beat */
    int8_t beats;                               /* beats per bar */
    int8_t beat;                                /* the beat in the bar, from 0 */
} fw_drum_clock_t;

/* The drum part playing. */
typedef struct {
    uint8_t _0[0x12];
    uint8_t flags;
} fw_drum_part_state_t;

#define FW_PART_RELOAD 0x01                     /* the part is read again (PRE-BEAT: its count-in) */
#define FW_PART_FIRST_BAR 0x02                  /* the part goes on from its first bar, same beat */

void fw_drum_silence_voices(void);              /* cuts the drum sounds playing */
void fw_drum_save_track(unsigned t);            /* saves the drums' state to loop t's record */
void fw_drum_load_track(unsigned t);            /* loop t's record into the drums, t the active loop */
/* Restores loop t's drum record (and its audio's place) from memory slot `slot`; r2, r3 passed on. */
uint64_t fw_slot_load_track(int slot, unsigned t, uint32_t r2, uint32_t r3);
extern volatile uint32_t fw_drum_flags;
extern volatile fw_drum_clock_t fw_drum_clock;
extern volatile fw_drum_part_state_t fw_drum_part_state;
extern volatile uint8_t fw_midi_clock;          /* an external MIDI clock's port (0-2), 0xFF none */
extern volatile uint8_t fw_count_in;            /* PRE-BEAT: bar lines until its recording starts */
extern volatile fw_drum_record fw_drum_records[FW_TRACKS];
extern volatile fw_track fw_tracks[FW_TRACKS];
extern volatile int16_t fw_memory_slot;         /* the memory slot loaded */
extern volatile uint8_t fw_loop_mode;           /* FW_LOOP_* */
void fw_track_play(unsigned t);                 /* PLAY: starts loop t, reading its audio ahead first */
void fw_critical_enter(void);                   /* starts a critical section (nested) */
void fw_critical_exit(void);                    /* ends a critical section (nested) */

static inline unsigned fw_track_index(volatile fw_track *t)
{
    return t != &fw_tracks[0];
}

/* --- Footswitches and their LEDs ---------------------------------------------------------------- */

int fw_sync_footswitch(const fw_event *e);      /* A+B SYNC: footswitch 1 on loop sync_track */
int fw_sync_select(const fw_event *e);          /* A+B SYNC: footswitch 2, flips sync_track */
void fw_leds(void);                             /* sets both footswitch LEDs from the loops */
void fw_set_led(unsigned led, uint32_t rgb);    /* FW_LED_1, FW_LED_2; 0xRRGGBB, 0 off */
extern volatile uint32_t fw_looper_state;
extern volatile uint8_t fw_led_blink;           /* bit 0: the blink phase */

#define FW_LED_1 0x11                           /* footswitch 1's LED, 0x12 footswitch 2's */
#define FW_SWITCH_PENDING 0x100                 /* fw_looper_state: A/B SPLIT, the other loop is next */

/* --- The main screen's loops ---------------------------------------------------------------------- */

/* What the main screen shows of a loop, as a message for the UI task (fw_ui_post, its size). */
typedef struct {
    void (*draw)(void);                         /* fw_main_screen_ui */
    uint8_t which;                              /* FW_LOOP_SHOWN + the loop */
    uint8_t _0[3];
    int16_t ring;                               /* the ring's arc, 0-360 degrees (+1) */
    uint16_t back, colour;                      /* RGB565 */
    uint8_t state;                              /* FW_SHOWN_*; 0x7F hidden (a blink's off phase) */
    uint8_t _1[9];
} fw_loop_shown;
_Static_assert(sizeof(fw_loop_shown) == 0x18, "fw_loop_shown: the firmware's message");

#define FW_LOOP_SHOWN 4                         /* which: loop 1, 5 loop 2 */
#define FW_SHOWN_STOPPED 2                      /* states: a stopped loop with a recording */
#define FW_SHOWN_PLAYING 3
#define FW_SHOWN_HIDDEN 0x7F
#define FW_RGB565_GREEN 0x07E0
#define FW_RGB565_RING_BACK 0x39E7

void fw_loop_display(unsigned t);               /* updates the main screen's loop t (screen tick) */
void fw_main_screen_ui(void);                    /* the main screen's UI callback, every message phase */
/* 1 if `m` differs from what loop t's ring shows (then remembered as shown). */
int fw_loop_shown_changed(const fw_loop_shown *m, unsigned t);

/* --- Pictures ----------------------------------------------------------------------------------- */

/* A picture shown as a label's text: an LVGL font whose one glyph is the BMP. */
typedef struct {
    const uint8_t *bmp;                         /* the cache key */
    uint32_t tag;                               /* 0xFFFFFFFF, as the firmware sets it */
    lv_font_t font;
} fw_picture_font;

const uint8_t *fw_res_group(unsigned group);    /* a picture group: {count, offset[count]} */
const uint8_t *fw_res_image(unsigned group, unsigned id);   /* a picture (BMP) */
void *fw_img_dsc(const uint8_t *bmp);           /* an LVGL image of a BMP */
fw_picture_font *fw_font_cache(const uint8_t *bmp, int *found);   /* a BMP's cache entry */
void fw_glyph_dsc(void);                        /* callbacks of picture fonts */
void fw_glyph_bitmap(void);

/* --- The drum patterns ------------------------------------------------------------------------- */

/* A part (one cell of a style's 4 x 4 grid), as the firmware stores it: a header of 6 words
   {words, 6, tempo, time signature 0x0402 | 0x0302, beats, kit}, then events {tick | 0x80000000,
   note | velocity << 8} at 120 ticks per beat, the last one {(beats * 120 - 1) | 0x80000000,
   0x7FFFFFFF}. */
#define FW_PART_WORDS 0x400                     /* the most fw_drum_part holds */

/* Copies the part sel = {style, part} of the 4/4 (meter 0) or 3/4 pattern set into fw_drum_part,
   after making sel valid in place: a style out of range becomes 0 (the count-in), as does the part
   of style 0, and a part out of range. */
void fw_part_load(int meter, uint8_t sel[2]);
extern uint32_t fw_drum_part[FW_PART_WORDS];

/* --- Files: the firmware's FatFs, on the pedal's USB drive -------------------------------------- */

typedef struct {
    uint32_t _[0x228 / 4];
} fw_file;                                      /* FatFs FIL */

#define FW_FA_READ 0x01
#define FW_FA_WRITE 0x02
#define FW_FA_CREATE_ALWAYS 0x08
#define FW_FR_NO_FILE 4
#define FW_FR_NO_PATH 5

int f_open(fw_file *f, const char *path, unsigned mode);
int f_read(fw_file *f, void *buf, unsigned n, unsigned *done);
int f_write(fw_file *f, const void *buf, unsigned n, unsigned *done);
int f_close(fw_file *f);
unsigned fw_path_prefix(char *dst);             /* writes the firmware's folder, returns its length */

/* --- Boot --------------------------------------------------------------------------------------- */

/* A step at the end of the boot (0x2080): kind is 2 on a normal boot, 1 on the boot that skips the
   drum and settings set-up. The other arguments are passed on as they come. */
int fw_boot_end(void *a, unsigned kind, unsigned c, unsigned d);

/* --- The C library ------------------------------------------------------------------------------ */

void *memcpy(void *dst, const void *src, unsigned n);
void fw_zero(void *dst, unsigned n);            /* Arm's __aeabi_memclr (GCC would call memset) */

#endif
