// What the patch does to NUX's image, on a development image from a fresh build of the blob
// (tools/image.ts): the stock code it replaces is what the hooks expect, nothing else in the stock
// code moves, and the resources keep the rules of docs/firmware/image-format.md. That the blob and
// the image are the released ones: release.test.ts. Needs NUX's image and the toolchain.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { codeChanges } from "../../mod/hooks.ts";
import { groups } from "../../lib/patch/pictures.ts";
import { bl } from "../../lib/patch/thumb.ts";
import { decodeBmp } from "../../tools/bmp.ts";
import { parse } from "../../lib/patch/firmware.ts";
import { OFFICIAL, hasToolchain, official } from "./official.ts";

const ROOT = join(import.meta.dirname, "..", "..");
const IMAGES = join(ROOT, "mod", "images");
const skip = !existsSync(OFFICIAL) ? "NUX's image is missing" : !hasToolchain() && "the Arm toolchain is missing";
const MODS_BASE = 0x4e200;
const FILE_ALIGN = 0x4000;
const COPIED_GROUP = [3, 0x19000]; // read through a RAM copy of this size, so it moves whole

const u32 = (b: Uint8Array, at: number) => new DataView(b.buffer, b.byteOffset).getUint32(at, true);
const hex = (b: ArrayLike<number>) => Buffer.from(Uint8Array.from(b)).toString("hex");

// The stock code each hook replaces, as the hooks were written against it: bytes, or a `bl` to an
// address. Every change of mod/hooks.ts has an entry that covers all its bytes.
const STOCK: [number, string | number][] = [
  // The MODS page: the pointers to settings_list_draw and settings_draw, the tile list's last tile
  // (cmp r2,#12 and movgt r1,#12), the settings key table's settings_para_press, settings_para_knob
  // and settings_home_knob.
  ...[0x6820, 0x8c4c].map((at): [number, string] => [at, "99640000"]),
  ...[0x8880, 0x9624, 0x997c].map((at): [number, string] => [at, "31680000"]),
  [0x88c4, "0c2a"],
  [0x88c8, "0c21"],
  [0x4d824, "7d810000"],
  [0x4d82c, "a5880000"],
  [0x4d834, "598c0000"],
  // DRUMS ON STOP: the 11 loop stops that clear drum_flags bit 0 (ldr, lsrs #1, lsls #1, str), some
  // with their bl drum_silence_voices, and the b.w drum_silence_voices after the CTRL one.
  [0x303e, "086840084000086017f02ff9"],
  [0x315c, "0868400840000860"],
  [0x31fc, "086840084000086017f050f8"],
  [0x3752, "016849084900016016f0a5fd"],
  [0x3798, "0168490849000160"],
  [0x9022, "0168490849000160"],
  [0x91fe, "016849084900016011f04ff8"],
  [0x9392, "026852085200026010f085ff"],
  [0x93ec, "0868400840000860"],
  [0xf0fc, "08684008400008600bf0d0f8"],
  [0x107cc, "0868400840000860"],
  [0x107d8, "09f066bd"],
  [0x392e, "06f01fbb"], // DRUM ON/OFF in A/B SPLIT: b.w drum_save_track
  // SYNC: FS PER LOOP: footswitch 1 and 2 (beq.w sync_footswitch, beq.w sync_select), the external
  // footswitch as either (b.w to the same), the footswitch LEDs (bl leds).
  [0x3800, "fff7e4bb"],
  [0x382c, "fff7eebf"],
  [0x990a, "f9f75fbb"],
  [0x992a, "f9f76fbf"],
  ...[0x4ffe, 0x540a, 0x5fbc, 0x643a, 0x8e96].map((at): [number, number] => [at, 0x4cc8]),
  [0xc42a, "6023"], // the boot logo's y: movs r3,#96
  [0xc440, "0e21"], // the boot logo's picture: movs r1,#14
  [0x5d3a, "6379012005eb0311c87355e0"], // the drum page's DRUM 1/2 tab
  [0x10650, "296841f001012960"], // drums on
  [0x9ff0, "8b70928ea0f84420f0bd"], // the record save's tail: on/off and pattern stored, the pop
  [0x41a8, "96f800c05fea4c63"], // a slot's drum on/off
  ...[0x4552, 0x4572, 0xde5c, 0x1164e, 0x1166e].map((at): [number, number] => [at, 0xb378]), // a slot's records loaded
  [0x2934, 0x13cce], // the save/delete dialog's colours
  [0x29b2, 0x13cce],
  [0xe2f0, 0x1a364], // recording start, A+B SYNC
  [0x3444, 0x1a364], // recording start, A/B SPLIT
  [0x2080, 0xc770], // the end of the boot
  [0xa256, 0x9a1e], // the drum clock: part load
  [0x4f58, 0x48d0], // the main screen: a loop's ring
  [0x4f5e, 0x48d0],
  [0x90fe, 0x1a348], // CTRL: critical section
  // The drums keep their beat: REC's restart (ldrb r0,[r4]; cmp r0,#2; ble 0x1014C), DETECT (ldrb
  // r5,[r2]; cmp r5,#3; blt), PLAY before its read-ahead (ldr r5,=drums; movs r3,#200) and after it
  // (movs r1,#0; str r1,[r4,#24]), the other PLAYs (ldrh r1,[r5,#34]; movs r3,#200), the beat
  // (ldrb.w r0,[r7,#39]) and the bar line (movs r0,#0; strb.w r0,[r7,#39]; movs r0,#0; movs r4,r0).
  [0x100f8, "2078022826dd"],
  [0xf28a, "1578032d1cdb"],
  [0x105fa, "9e4dc823"],
  [0x10636, "0021a161"],
  [0x3650, "698cc823"],
  [0x11960, "698cc823"],
  [0xa11e, "97f82700"],
  [0xa134, "002087f8270000200400"],
];

let dir: string;
let stock: ReturnType<typeof parse>;
let fw: ReturnType<typeof parse>;
let blob: Uint8Array;

before(() => {
  if (skip) return;
  dir = mkdtempSync(join(tmpdir(), "mods-"));
  execFileSync("make", ["-s", "-B", "-C", ROOT, "blob", `MODS=${dir}`]);
  execFileSync("node", [join(ROOT, "tools", "image.ts"), OFFICIAL, join(dir, "image.bin"), dir]);
  stock = parse(official());
  fw = parse(new Uint8Array(readFileSync(join(dir, "image.bin"))));
  blob = new Uint8Array(readFileSync(join(dir, "mods.bin")));
});

after(() => dir && rmSync(dir, { recursive: true }));

test("every change of the code has its stock code in the table", () => {
  const covered = new Map(STOCK.map(([at, there]) => [at, typeof there === "number" ? 4 : there.length / 2]));
  for (const [at, bytes, what] of codeChanges(new Proxy({}, { get: () => MODS_BASE + 1 }))) {
    assert.ok((covered.get(at) ?? 0) >= bytes.length, `0x${at.toString(16)} (${what}): not in STOCK`);
  }
});

test("the stock code each hook replaces", { skip }, () => {
  for (const [at, there] of STOCK) {
    const expected = typeof there === "number" ? bl(at, there) : Buffer.from(there, "hex");
    assert.equal(hex(stock.code.subarray(at, at + expected.length)), hex(expected), `0x${at.toString(16)}`);
  }
});

test("the code: the blob after NUX's, zeros around it, the resources right after it", { skip }, () => {
  const [code, end] = [fw.code, stock.code.length];
  assert.deepEqual(code.subarray(MODS_BASE, MODS_BASE + blob.length), blob);
  assert.ok(code.subarray(end, MODS_BASE).every((b) => b === 0));
  assert.ok(code.subarray(MODS_BASE + blob.length).every((b) => b === 0));
  assert.equal(fw.padding.length, 0);
  assert.equal((0x200 + code.length) % 0x400, 0);
});

test("the user's boot GIF goes behind everything appended", { skip }, () => {
  // The function at 0xBCCA: flag sector = (0x60050000 + resource offset + the end of the file with
  // the highest offset) & ~0xFFFF, the GIF follows it. It must lie beyond the whole resources.
  const [res, offset] = [fw.resources, 0x200 + fw.code.length];
  const files = (r: Uint8Array) =>
    Array.from({ length: r[0x20] | (r[0x21] << 8) }, (_, i) => [u32(r, 0x24 + 16 * i), u32(r, 0x28 + 16 * i)]);
  const last = files(res).reduce((a, b) => (b[0] > a[0] ? b : a));
  assert.equal(last[0] + last[1], res.length);
  assert.ok(((0x60050000 + offset + res.length) & 0xffff0000) >>> 0 >= 0x60040000 + offset + res.length);
  assert.deepEqual(
    files(res).filter((f) => f[0] !== last[0]),
    files(stock.resources).filter((f) => f[0] !== last[0]),
  );
});

test("the file is whole blocks: the bootloader drops a partial last one", { skip }, () => {
  assert.equal((0x200 + fw.code.length + fw.resources.length) % FILE_ALIGN, 0);
});

test("the resources: the stock ones as they were, our pictures added", { skip }, () => {
  const [old, now] = [stock.resources, fw.resources];
  const top = u32(old, 0x34);
  const allowed = new Set([
    ...[3, 0x11, 0x12].flatMap((g) => [0, 1, 2, 3].map((k) => top + 4 + 4 * g + k)), // the group tables
    ...[0, 1, 2, 3].map((k) => 0x24 + 16 * 6 + 4 + k), // the container's file 6, its size
  ]);
  for (let i = 0; i < old.length; i++) if (old[i] !== now[i]) assert.ok(allowed.has(i), `0x${i.toString(16)} changed`);
  const [before, after] = [groups(old) as number[][], groups(now) as number[][]];
  const [copied, window] = COPIED_GROUP;
  before.forEach((ids, g) => {
    if (g === copied) {
      // moved whole, the same pictures, inside the RAM copy
      const table = top + u32(now, top + 4 + 4 * g);
      ids.forEach((o, i) => assert.equal(after[g][i] - after[g][0], o - ids[0]));
      assert.ok(after[g].every((o) => o - table > 0 && o - table < window));
    } else {
      assert.deepEqual(after[g].slice(0, ids.length), ids);
    }
    assert.equal(after[g].length, ids.length + ({ 3: 1, 0x11: 2, 0x12: 32 }[g] ?? 0), `group ${g}`);
  });
  const rows = [
    "drums_on_stop",
    "split_inherit_drums",
    "sync_fs_per_loop",
    "strength_step",
    "variation_step",
    "strength_step_dim",
    "variation_step_dim",
  ];
  const states = ["off", "off_selected", "on", "on_selected"];
  const ours: [number, number, string][] = [
    [0x11, 36, "mods_tile"],
    [0x11, 37, "mods_tile_selected"],
    [0x12, 0x75, "mods_page_title"],
    [0x12, 0x76, "mods_page_release"],
    ...rows.flatMap((row, r) =>
      states.map((s, k): [number, number, string] => [0x12, 0x77 + 4 * r + k, `${row}_${s}`]),
    ),
    [0x12, 0x93, "scroll_track"],
    [0x12, 0x94, "scroll_thumb"],
  ];
  for (const [g, id, name] of ours) {
    const bmp = new Uint8Array(readFileSync(join(IMAGES, `${name}.bmp`)));
    assert.ok(after[g][id] >= old.length, name);
    assert.deepEqual(now.subarray(after[g][id], after[g][id] + bmp.length), bmp, name);
  }
  // The boot logo 3/17: the stock logo's rows, then the strip's.
  const logo = decodeBmp(old, before[3][14]);
  const strip = decodeBmp(new Uint8Array(readFileSync(join(IMAGES, "boot_release_lines.bmp"))));
  const stacked = decodeBmp(now, after[3][17]);
  assert.deepEqual([stacked.width, stacked.height], [507, 144 + strip.height]);
  assert.deepEqual(stacked.rgba, Uint8Array.from([...logo.rgba, ...strip.rgba]));
});

// A function's disassembly in mods.lst.
const listing = (name: string) => readFileSync(join(dir, "mods.lst"), "utf8").split(`<${name}>:`)[1].split("\n\n")[0];

test("the record save's tail replays the code it replaces", { skip }, () => {
  const body = listing("mods_drum_save_tail");
  for (const line of [
    "strb\tr3, [r1, #2]",
    "ldrh\tr2, [r2, #52]",
    "strh.w\tr2, [r0, #68]",
    "ldmia.w\tsp!, {r4, r5, r6, r7, lr}",
  ]) {
    assert.ok(body.includes(line), line);
  }
  assert.match(body, /b\.w\t[0-9a-f]+ <mods_drum_saved>/);
});

test("a slot's drum on/off replays the code it replaces, and reads the record's", { skip }, () => {
  const body = listing("mods_slot_drum_on");
  for (const line of [
    "ldrb.w\tip, [r6]",
    "movs.w\tr3, ip, lsl #25",
    "ldrb.w\tip, [r9, #3]",
    "movs.w\tr3, ip, lsl #31",
  ]) {
    assert.ok(body.includes(line), line);
  }
});
