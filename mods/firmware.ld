/* Addresses in NUX's firmware V2.2.0 of what fw.h declares, in the same order (functions are Thumb
   code: address + 1). */

/* LVGL 8 */
lv_label_create = 0x00012ED5;
lv_label_set_text = 0x00012EEB;
lv_obj_set_style_bg_color = 0x00013CCF;
lv_obj_set_style_text_color = 0x00013D1D;
lv_obj_set_style_text_font = 0x00013D29;
lv_obj_align = 0x00015951;
lv_img_create = 0x000181C3;
lv_img_set_src = 0x000181D9;
lv_bar_set_value = 0x000190F7;
lv_bar_set_start_value = 0x0001912D;

/* The settings menu */
fw_settings_list_draw = 0x00006499;
fw_settings_draw = 0x00006831;
fw_settings_para_press = 0x0000817D;
fw_settings_para_knob = 0x000088A5;
fw_settings_home_knob = 0x00008C59;
fw_ui_post = 0x0000B735;
fw_scroll = 0x0000C131;
fw_settings_page = 0x20001F7C;
fw_ui_objs = 0x2000EA60;
fw_list_scroll = 0x2000F4E4;
fw_exp_mode = 0x2000F3B0;
fw_settings_mods = 0x20279187;
fw_screen = 0x20001F90;
fw_main_screen = 0x20001FA0;

/* Drums and loops */
fw_drum_silence_voices = 0x0001A2A9;
fw_drum_save_track = 0x00009F71;
fw_drum_load_track = 0x00009F03;
fw_slot_load_track = 0x0000B379;
fw_drum_flags = 0x2000EE20;
fw_drum_clock = 0x2000EE40;
fw_drum_part_state = 0x2000F4A8;
fw_midi_clock = 0x20002F60;
fw_count_in = 0x20005C5C;
fw_drum_records = 0x2000EE5C;
fw_tracks = 0x2000B2A8;
fw_memory_slot = 0x20279168;
fw_loop_mode = 0x20002F10;
fw_track_play = 0x000105B5;
fw_critical_enter = 0x0001A349;
fw_critical_exit = 0x0001A365;

/* Footswitches and their LEDs */
fw_sync_footswitch = 0x00002FCD;
fw_sync_select = 0x0000380D;
fw_leds = 0x00004CC9;
fw_set_led = 0x0001D04D;
fw_looper_state = 0x20002F14;
fw_led_blink = 0x2000F6C4;

/* The main screen's loops */
fw_loop_display = 0x000048D1;
fw_loop_draw = 0x0000266D;
fw_loop_shown_changed = 0x0000485F;

/* Pictures */
fw_res_group = 0x0000B775;
fw_res_image = 0x0000B875;
fw_img_dsc = 0x00018BAD;
fw_font_cache = 0x00018AE1;
fw_glyph_dsc = 0x00013D3D;
fw_glyph_bitmap = 0x00013E73;

/* Drum patterns */
fw_part_load = 0x00009A1F;
fw_drum_part = 0x2000A2A8;

/* Files */
f_open = 0x0001B779;
f_read = 0x0001B95B;
f_write = 0x0001BABB;
f_close = 0x0001BD31;
fw_path_prefix = 0x0000A3ED;

/* Boot */
fw_boot_end = 0x0000C771;

/* Memory */
memcpy = 0x0001A3B9;
fw_zero = 0x0001D0D1;

/* Places in the firmware's code our assembly goes on at (drum_grid.c; Thumb: address + 1) */
fw_rec_arm_restart = 0x000100FF;
fw_rec_arm_wait = 0x0001014D;
fw_rec_arm_held = 0x0001016B;
fw_detect_restart = 0x0000F291;
fw_detect_external = 0x0000F2CB;
fw_detect_started = 0x0000F317;
fw_play_alone_prefetch = 0x000105FF;
fw_play_alone_restart = 0x0001063B;
fw_play_join = 0x000106F7;
fw_play_end = 0x00010467;
fw_split_play_go = 0x00003655;
fw_split_play_end = 0x000036ED;
fw_event_play_go = 0x00011965;
fw_event_play_end = 0x000119C9;
fw_ctrl_play_go = 0x00009103;
fw_ctrl_play_end = 0x000093F5;
