/* Every name we have given in NUX's firmware V2.2.0, in address order: the mod's C code uses them
   (declared in fw.h), and Ghidra's import reads them. Our names with fw_ in front, apart from
   the libraries' own (lv_ LVGL 8, f_ FatFs, memcpy). Below 0x20000000 the code, linked at 0x0: a
   function is Thumb code, its address + 1. From 0x20000000 RAM. A function without a name is one
   that Ghidra's own analysis misses, listed so that the import creates it.

   A new name goes here, in address order (a function by its entry, a place inside one only where
   the C code goes on at it), then into Ghidra with the import. Unused names cost the blob nothing. */

fw___decompress = 0x00000C63;
fw_menu_footswitch = 0x0000210B;
/* 0x0000213D: a function Ghidra's analysis misses */
fw_main_screen_ui = 0x0000266D;
fw_sync_footswitch = 0x00002FCD;
fw_split_play_go = 0x00003655;
fw_split_play_end = 0x000036ED;
fw_evt_main_pedal1 = 0x000037F7;
fw_sync_select = 0x0000380D;
fw_evt_main_pedal2 = 0x00003823;
fw_evt_ctrl_pedal3 = 0x00003835;
fw_evt_main_loopmode = 0x00003861;
fw_drum_toggle = 0x000038A7;
fw_evt_main_drumstyle = 0x00003939;
fw_evt_main_tempo = 0x000039A7;
fw_main_loop = 0x00003D89;
fw_split_switch_loop = 0x0000446D;
/* 0x000044CD: a function Ghidra's analysis misses */
/* 0x0000461F: a function Ghidra's analysis misses */
fw_evt_0x200 = 0x000046A9;
/* 0x000047BD: a function Ghidra's analysis misses */
/* 0x000047F3: a function Ghidra's analysis misses */
fw_loop_shown_changed = 0x0000485F;
fw_loop_display = 0x000048D1;
/* 0x00004C25: a function Ghidra's analysis misses */
/* 0x00004CA1: a function Ghidra's analysis misses */
fw_leds = 0x00004CC9;
fw_main_screen_highlight = 0x00004DDD;
/* 0x00005309: a function Ghidra's analysis misses */
/* 0x00005387: a function Ghidra's analysis misses */
/* 0x00005ADD: a function Ghidra's analysis misses */
/* 0x00005BDD: a function Ghidra's analysis misses */
fw_drum_page_knob = 0x00005C31;
/* 0x00005CE1: a function Ghidra's analysis misses */
/* 0x00005E85: a function Ghidra's analysis misses */
/* 0x00006217: a function Ghidra's analysis misses */
/* 0x00006241: a function Ghidra's analysis misses */
/* 0x00006245: a function Ghidra's analysis misses */
/* 0x00006397: a function Ghidra's analysis misses */
fw_settings_list_draw = 0x00006499;
/* 0x000066FD: a function Ghidra's analysis misses */
/* 0x0000678B: a function Ghidra's analysis misses */
fw_settings_draw = 0x00006831;
fw_settings_home_press = 0x00008101;
fw_settings_para_press = 0x0000817D;
fw_settings_para_knob = 0x000088A5;
fw_settings_home_knob = 0x00008C59;
fw_ctrl2_alt = 0x00008F0D;
fw_ctrl2_press = 0x00008F1B;
fw_ctrl_play_go = 0x00009103;
fw_ctrl_play_end = 0x000093F5;
fw_ctrl3_alt = 0x000093F9;
fw_ctrl3_press = 0x00009445;
fw_ctrl4_alt = 0x00009471;
fw_ctrl4_press = 0x000094B1;
fw_ctrl7_alt = 0x00009539;
fw_ctrl7_press = 0x0000957D;
fw_ctrl5_alt = 0x00009629;
fw_ctrl5_press = 0x00009651;
fw_ctrl6_alt = 0x000096E9;
fw_ctrl6_press = 0x0000970F;
/* 0x000099A1: a function Ghidra's analysis misses */
fw_drum_init = 0x000099CD;
fw_part_load = 0x00009A1F;
fw_style_text = 0x00009B3D;
/* 0x00009B97: a function Ghidra's analysis misses */
/* 0x00009BB3: a function Ghidra's analysis misses */
fw_style_clamp = 0x00009BDB;
fw_drum_level = 0x00009C71;
fw_tap_tempo = 0x00009D47;
fw_drum_load_track = 0x00009F03;
fw_drum_save_track = 0x00009F71;
fw_drum_tick = 0x00009FFB;
fw_path_prefix = 0x0000A3ED;
/* 0x0000A419: a function Ghidra's analysis misses */
/* 0x0000A431: a function Ghidra's analysis misses */
/* 0x0000A459: a function Ghidra's analysis misses */
/* 0x0000A6ED: a function Ghidra's analysis misses */
/* 0x0000A701: a function Ghidra's analysis misses */
fw_settings_autosave = 0x0000A789;
fw_settings_defaults = 0x0000A82D;
fw_settings_load = 0x0000A93D;
/* 0x0000ABD1: a function Ghidra's analysis misses */
fw_slot_load_track = 0x0000B379;
fw_ui_post = 0x0000B735;
fw_res_group = 0x0000B775;
fw_res_copied_group = 0x0000B813;
fw_res_image = 0x0000B875;
fw_glyph_map = 0x0000B8B5;
/* 0x0000BB29: a function Ghidra's analysis misses */
/* 0x0000BBBB: a function Ghidra's analysis misses */
/* 0x0000BBC3: a function Ghidra's analysis misses */
/* 0x0000BBC9: a function Ghidra's analysis misses */
fw_res_copy_group3 = 0x0000BBF1;
/* 0x0000BC3B: a function Ghidra's analysis misses */
/* 0x0000BC55: a function Ghidra's analysis misses */
fw_boot_gif_source = 0x0000BD57;
/* 0x0000BE29: a function Ghidra's analysis misses */
/* 0x0000BF11: a function Ghidra's analysis misses */
/* 0x0000C099: a function Ghidra's analysis misses */
fw_scroll = 0x0000C131;
fw_version_text = 0x0000C181;
fw_boot_labels = 0x0000C40D;
fw_boot_screen_ui = 0x0000C5E3;
fw_boot_screen_post = 0x0000C6F3;
/* 0x0000C739: a function Ghidra's analysis misses */
fw_boot_end = 0x0000C771;
fw_evt_extfs_tip_ring = 0x0000D54F;
fw_track_ring_take = 0x0000E1F7;
fw_track_record_engine = 0x0000E281;
fw_track_stop_engine = 0x0000EFF5;
fw_track_ring_write = 0x0000F12B;
fw_track_play_engine = 0x0000F1CD;
fw_detect_restart = 0x0000F291;
fw_detect_external = 0x0000F2CB;
fw_detect_started = 0x0000F317;
fw_track_rec_arm = 0x000100BD;
fw_rec_arm_restart = 0x000100FF;
fw_rec_arm_wait = 0x0001014D;
fw_rec_arm_held = 0x0001016B;
fw_track_rec_start = 0x00010199;
fw_track_rec_close = 0x0001024F;
fw_play_end = 0x00010467;
/* 0x0001046F: a function Ghidra's analysis misses */
fw_play_prefetch = 0x00010511;
fw_track_play = 0x000105B5;
fw_play_alone_prefetch = 0x000105FF;
fw_play_alone_restart = 0x0001063B;
fw_play_join = 0x000106F7;
fw_ctrl_stop_now = 0x00010775;
fw_track_undo_redo = 0x000107E7;
fw_track_hard_stop = 0x00010809;
fw_event_play_go = 0x00011965;
fw_event_play_end = 0x000119C9;
lv_label_create = 0x00012ED5;
lv_label_set_text = 0x00012EEB;
lv_obj_set_style_bg_color = 0x00013CCF;
/* 0x00013D07: a function Ghidra's analysis misses */
lv_obj_set_style_text_color = 0x00013D1D;
lv_obj_set_style_text_font = 0x00013D29;
fw_glyph_dsc = 0x00013D3D;
fw_glyph_bitmap = 0x00013E73;
fw_picture_font = 0x00014169;
/* 0x00014F71: a function Ghidra's analysis misses */
lv_obj_align = 0x00015951;
lv_img_create = 0x000181C3;
lv_img_set_src = 0x000181D9;
fw_font_cache = 0x00018AE1;
fw_img_dsc = 0x00018BAD;
lv_bar_set_value = 0x000190F7;
lv_bar_set_start_value = 0x0001912D;
fw_sampler_init = 0x00019C99;
fw_sampler_mix = 0x00019DF9;
fw_sampler_voice = 0x0001A01B;
fw_sampler_note_on = 0x0001A0CF;
fw_sampler_set_kit = 0x0001A2A3;
fw_drum_silence_voices = 0x0001A2A9;
fw_critical_enter = 0x0001A349;
fw_critical_exit = 0x0001A365;
memcpy = 0x0001A3B9;
/* 0x0001B497: a function Ghidra's analysis misses */
f_open = 0x0001B779;
f_read = 0x0001B95B;
f_write = 0x0001BABB;
f_sync = 0x0001BC99;
f_close = 0x0001BD31;
f_lseek = 0x0001BD5B;
f_opendir = 0x0001BEA9;
f_readdir = 0x0001BF39;
f_mkdir = 0x0001C1CB;
/* 0x0001C3E9: a function Ghidra's analysis misses */
fw_led_task = 0x0001CF87;
fw_set_led = 0x0001D04D;
fw_zero = 0x0001D0D1;
/* 0x0001D3B5: a function Ghidra's analysis misses */
/* 0x0001DE31: a function Ghidra's analysis misses */
/* 0x0001E027: a function Ghidra's analysis misses */
fw_flash_erase = 0x0001F461;
fw_flash_program = 0x0001F52D;
fw_part_parse = 0x0001FA69;
fw_part_kit = 0x0001FA8B;
fw_part_seek = 0x0001FAC3;
fw_part_events = 0x0001FB1B;
fw_heap_alloc = 0x0001FD9F;
/* 0x0002AC17: a function Ghidra's analysis misses */
/* 0x0003023F: a function Ghidra's analysis misses */
fw_audio_task = 0x00040C25;
fw_octave_mix = 0x000423ED;
fw_octave_block = 0x00042515;
fw_pv_in_write = 0x00042607;
fw_octave_delayline = 0x00042641;
fw_octave_onset = 0x000427DD;
fw_biquad = 0x0004296D;
fw_pv_ola = 0x00042E8D;
fw_octave_pv_frame = 0x00042F21;
fw_pv_upsample6 = 0x00043121;
fw_octave_pv_task = 0x00043243;
fw_factory_test = 0x0004738B;
fw_SystemInit = 0x0004C5DD;
fw___scatterload_zeroinit = 0x0004DA21;
fw___scatterload = 0x0004DB15;
fw_Reset_Handler = 0x0004DBB9;
fw___main = 0x0004DE69;
fw_Default_Handler = 0x0004E181;
fw_settings_page = 0x20001F7C;
fw_active_track = 0x20001F81;
fw_screen = 0x20001F90;
fw_main_screen = 0x20001FA0;
fw_loop_mode = 0x20002F10;
fw_looper_state = 0x20002F14;
fw_midi_clock = 0x20002F60;
fw_count_in = 0x20005C5C;
fw_drum_part = 0x2000A2A8;
fw_tracks = 0x2000B2A8;
fw_ui_objs = 0x2000EA60;
fw_drum_flags = 0x2000EE20;
fw_drum_clock = 0x2000EE40;
fw_drum_records = 0x2000EE5C;
fw_exp_mode = 0x2000F3B0;
fw_drum_part_state = 0x2000F4A8;
fw_list_scroll = 0x2000F4E4;
fw_style_counts = 0x2000F580;
fw_led_blink = 0x2000F6C4;
fw_system_cbd = 0x20276D58;
fw_memory_slot = 0x20279168;
fw_settings_mods = 0x20279187;
