#!/usr/bin/env node
// The pictures the mods add to the firmware, rendered into mod/images/ (development time only).
//
//   node tools/art.ts                 write mod/images/*.bmp
//   node tools/art.ts --check         compare with the committed files, write nothing (exit 1 on a difference)
//   node tools/art.ts --preview out.png               also write a contact sheet of all pictures
//   node tools/art.ts --version V2.2.0-DEV1.5 --out build/dev-images   a development build's pictures
//                                     (the release lines say that version instead of release.json's)
//
// All pictures are our own: text in Open Sans Bold (fonts/, OFL 1.1, Google Fonts commit 8b0a1d0)
// with +0.75 px letter spacing, shapes drawn here. Geometry and colours follow the stock settings
// pictures they sit next to (rows: 490x80, text cap height 22 px at x=16, rounded 12 px; switch
// 72x36 with a 28 px knob; tiles: 220x220, unselected 160x160 at half brightness). The canvas
// (@napi-rs/canvas, pinned: the rendering depends on its Skia) only rasterises text and shapes into
// coverage masks; they are combined here as Pillow did, which rendered the art up to MOD1.4.
// The patch only inserts these files (mod/hooks.ts names them).
import { GlobalFonts, createCanvas, type SKRSContext2D } from "@napi-rs/canvas";
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { GREY_RAMP, decodeBmp, makeBmp4Rle, makeBmp8Rle, png } from "./bmp.ts";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, "mod", "images");
const RELEASE = join(ROOT, "release.json");
const FAMILY = "Better Dual Loop Art";
GlobalFonts.registerFromPath(join(ROOT, "tools", "art", "fonts", "OpenSans[wdth,wght].ttf"), FAMILY);

type Colour = [number, number, number];
const TRACK = 0.75; // letter spacing (px) matching the stock text widths
const SS = 4; // supersampling of drawn shapes
const WHITE: Colour = [255, 255, 255];
const BLACK: Colour = [0, 0, 0];
const ROW_SELECTED: Colour = [102, 102, 102];
const [SWITCH_OFF, SWITCH_ON]: Colour[] = [
  [51, 51, 51],
  [159, 238, 235],
];
const [DIM_TEXT, DIM_TEXT_SELECTED]: Colour[] = [
  [115, 115, 115],
  [165, 165, 165],
];
const [DIM_SWITCH_ON, DIM_KNOB]: Colour[] = [
  [72, 108, 107],
  [150, 150, 150],
];
const STEP_INDENT = 52; // the rows under SPLIT: INHERIT DRUMS, after a hook
const [HOOK, HOOK_SELECTED]: Colour[] = [
  [110, 110, 110],
  [170, 170, 170],
];
const [SCROLL_TRACK, SCROLL_THUMB]: Colour[] = [
  [51, 51, 51],
  [190, 190, 190],
];
const [SCROLL_HEIGHT, THUMB_HEIGHT] = [264, 158]; // 3 of 5 rows shown (mod/src/menu.c places them)
const TILE_COLOUR: Colour = [0x9f, 0xee, 0xeb]; // the switch teal, an unselected tile at half brightness
const SPLASH_WIDTH = 507; // the stock boot logo's width (the strip is stacked under it)
const SPLASH_HEIGHT = 76; // screen y 184..260, above the loading dots at 273
const NAME = "Better Dual Loop"; // the splash's first line, as the page calls the project
const CREDIT = "unofficial mod by aisus"; // after the release on its second line
const VERSION_CAP = 13; // the MODS page title bar's version (mod/src/menu.c places it)

// --- coverage masks and RGB pictures, combined as Pillow does ---------------------------------------

type Mask = { w: number; h: number; a: Uint8Array };
type Rgb = { w: number; h: number; p: Uint8Array }; // 3 bytes a pixel

const mask = (w: number, h: number): Mask => ({ w, h, a: new Uint8Array(w * h) });
const div255 = (v: number) => (v + 128 + ((v + 128) >> 8)) >> 8;
const blend = (dst: number, src: number, m: number) => div255(src * m + dst * (255 - m));
// Python's round(): halves to even.
const round = (x: number) => (Math.abs(x % 1) === 0.5 ? 2 * Math.round(x / 2) : Math.round(x));

function rgb(w: number, h: number, [r, g, b]: Colour): Rgb {
  const p = new Uint8Array(w * h * 3);
  for (let i = 0; i < p.length; i += 3) p.set([r, g, b], i);
  return { w, h, p };
}

// Pillow's paste of a colour (or a level, for a mask) through `m` at (x, y).
function fill(im: Rgb | Mask, m: Mask, colour: Colour | number, x = 0, y = 0) {
  for (let my = 0; my < m.h; my++) {
    for (let mx = 0; mx < m.w; mx++) {
      const [ix, iy] = [x + mx, y + my];
      if (ix < 0 || iy < 0 || ix >= im.w || iy >= im.h) continue;
      const k = m.a[my * m.w + mx];
      if ("a" in im) im.a[iy * im.w + ix] = blend(im.a[iy * im.w + ix], colour as number, k);
      else {
        for (let c = 0; c < 3; c++) {
          im.p[3 * (iy * im.w + ix) + c] = blend(im.p[3 * (iy * im.w + ix) + c], (colour as Colour)[c], k);
        }
      }
    }
  }
}

// What `draw` paints in white on a w x h canvas, as a mask.
function paint(w: number, h: number, draw: (ctx: SKRSContext2D) => void): Mask {
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  draw(ctx);
  const data = ctx.getImageData(0, 0, w, h).data;
  const m = mask(w, h);
  for (let i = 0; i < m.a.length; i++) m.a[i] = data[4 * i + 3];
  return m;
}

// Shapes drawn by `draw(ctx, scale)`, supersampled without antialiasing (a pixel is in or out, so
// a shape's edge has 17 levels: few colours for a palette), and box-filtered down.
function shape(w: number, h: number, draw: (ctx: SKRSContext2D, s: number) => void): Mask {
  const big = paint(w * SS, h * SS, (ctx) => draw(ctx, SS));
  const m = mask(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let dy = 0; dy < SS; dy++) {
        for (let dx = 0; dx < SS; dx++) sum += big.a[(y * SS + dy) * big.w + x * SS + dx] >= 128 ? 255 : 0;
      }
      m.a[y * w + x] = Math.round(sum / (SS * SS));
    }
  }
  return m;
}

const roundedRect = (w: number, h: number, [x0, y0, x1, y1]: number[], r: number) =>
  shape(w, h, (ctx, s) => {
    ctx.beginPath();
    ctx.roundRect(x0 * s, y0 * s, (x1 - x0) * s, (y1 - y0) * s, r * s);
    ctx.fill();
  });

// Pillow's ellipse and rectangle take the last pixel inclusive.
function ellipse(ctx: SKRSContext2D, x0: number, y0: number, x1: number, y1: number) {
  ctx.beginPath();
  ctx.ellipse((x0 + x1 + 1) / 2, (y0 + y1 + 1) / 2, (x1 - x0 + 1) / 2, (y1 - y0 + 1) / 2, 0, 0, 2 * Math.PI);
  ctx.fill();
}

function inkBox(m: Mask, threshold = 0): [number, number, number, number] | null {
  let [x0, y0, x1, y1] = [m.w, m.h, 0, 0];
  for (let y = 0; y < m.h; y++) {
    for (let x = 0; x < m.w; x++) {
      if (m.a[y * m.w + x] > threshold) {
        [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x + 1), Math.max(y1, y + 1)];
      }
    }
  }
  return x1 ? [x0, y0, x1, y1] : null;
}

function crop(m: Mask, [x0, y0, x1, y1]: number[]): Mask {
  const out = mask(x1 - x0, y1 - y0);
  for (let y = y0; y < y1; y++) out.a.set(m.a.subarray(y * m.w + x0, y * m.w + x1), (y - y0) * out.w);
  return out;
}

// --- text ------------------------------------------------------------------------------------------

const font = (size: number, weight: number) => `${weight} ${size}px "${FAMILY}"`;

// Where the cap of an "H" drawn at y=20 starts, with its ink above half coverage.
function capTop(size: number, weight: number, w = 300, h = 200): [number, number] {
  const m = paint(w, h, (ctx) => {
    ctx.font = font(size, weight);
    ctx.textBaseline = "top";
    ctx.fillText("H", 10, 20);
  });
  const box = inkBox(m, 128)!;
  return [box[1], box[3] - box[1]];
}

// The smallest font size whose "H" is `cap` pixels tall, its exact cap height rounded as a hinting
// rasteriser snaps it (the sizes Pillow chose up to MOD1.4). The canvas rounds the bounds it
// measures up to whole pixels, so the cap's share of the size is measured at 4096 px.
function sizeForCap(cap: number, weight: number): number {
  const ctx = createCanvas(1, 1).getContext("2d");
  ctx.font = font(4096, weight);
  const ratio = ctx.measureText("H").actualBoundingBoxAscent / 4096;
  for (let size = 8; size < 120; size++) if (Math.round(size * ratio) >= cap) return size;
  throw new Error(`no size for cap height ${cap}`);
}

// The coverage of `text`, cropped to its ink, and the row of the cap's top in it. Letters are
// placed one by one at their advance plus `track`.
function textMask(text: string, cap: number, track = TRACK, weight = 700): [Mask, number] {
  const size = sizeForCap(cap, weight);
  const measure = createCanvas(1, 1).getContext("2d");
  measure.font = font(size, weight);
  const width = Math.trunc(measure.measureText(text).width + track * text.length) + 80;
  const height = 4 * cap + 40;
  const m = paint(width, height, (ctx) => {
    ctx.font = font(size, weight);
    ctx.textBaseline = "top";
    let x = 20;
    [...text].forEach((ch, i) => {
      ctx.fillText(ch, x, 20);
      const next = text.slice(i + 1, i + 2);
      x += measure.measureText(text.slice(i, i + 2)).width - (next ? measure.measureText(next).width : 0) + track;
    });
  });
  const box = inkBox(m)!;
  return [crop(m, box), capTop(size, weight, width, height)[0] - box[1]];
}

// --- the pictures ----------------------------------------------------------------------------------

// A settings toggle row, `state` 0 off, 1 off selected, 2 on, 3 on selected. `dim`: it has no
// effect now (a step row while INHERIT DRUMS is off).
function toggleRow(text: string, state: number, indent = 0, dim = false): Rgb {
  const [on, selected] = [state >= 2, state & 1];
  const im = rgb(490, 80, BLACK);
  if (selected) fill(im, roundedRect(490, 80, [0, 0, 490, 80], 12), ROW_SELECTED);
  fill(im, roundedRect(490, 80, [407, 22, 479, 58], 18), on ? (dim ? DIM_SWITCH_ON : SWITCH_ON) : SWITCH_OFF);
  const kx = on ? 461 : 425;
  fill(
    im,
    shape(490, 80, (ctx, s) => ellipse(ctx, (kx - 14) * s, 26 * s, (kx + 14) * s, 54 * s)),
    dim ? DIM_KNOB : WHITE,
  );
  if (indent) {
    // a hook from the row above: └─, its foot level with the text's middle
    const colour = selected ? HOOK_SELECTED : HOOK;
    fill(im, roundedRect(490, 80, [26, 18, 29, 42], 1), colour);
    fill(im, roundedRect(490, 80, [26, 39, 52, 42], 1), colour);
  }
  const [m, top] = textMask(text, 22);
  if (16 + indent + m.w > 380) throw new Error(`"${text}" is too long for a row`);
  fill(im, m, dim ? (selected ? DIM_TEXT_SELECTED : DIM_TEXT) : WHITE, 16 + indent, 30 - top);
  return im;
}

// The MODS page's scroll bar, its track or its thumb: 4 px wide, rounded.
function scrollBar(height: number, colour: Colour): Rgb {
  const im = rgb(4, height, BLACK);
  fill(im, roundedRect(4, height, [0, 0, 4, height], 2), colour);
  return im;
}

// Three mixer faders on the 220x220 tile, `scale` around the centre.
function slidersIcon(scale: number): Mask {
  const s = (v: number) => 110 + (v - 110) * scale;
  return shape(220, 220, (ctx, k) => {
    const [top, bottom, hw, kr] = [s(42), s(134), 3 * scale, 13 * scale];
    for (const [fx, ky] of [
      [78, 70],
      [110, 108],
      [142, 58],
    ]) {
      const [x0, x1] = [(s(fx) - hw) * k, (s(fx) + hw) * k];
      ctx.fillRect(x0, top * k, x1 - x0 + 1, (bottom - top) * k + 1);
      ellipse(ctx, (s(fx) - kr) * k, (s(ky) - kr) * k, (s(fx) + kr) * k, (s(ky) + kr) * k);
    }
  });
}

// The tile colour's coverage: the rounded square minus the icon and the label.
function tileCoverage(selected: boolean): Mask {
  const [inset, scale] = selected ? [0, 1] : [30, 160 / 220];
  const cov = roundedRect(220, 220, [inset, inset, 220 - inset, 220 - inset], selected ? 12 / scale : 12);
  const ink = mask(220, 220);
  fill(ink, slidersIcon(scale), 255);
  const [label, top] = textMask("MODS", selected ? 30 : 21);
  fill(ink, label, 255, 110 - Math.floor(label.w / 2), (selected ? 161 : 148) - top);
  for (let i = 0; i < cov.a.length; i++) cov.a[i] = blend(cov.a[i], 0, ink.a[i]);
  return cov;
}

const bgrx = (colours: Colour[]) => Uint8Array.from(colours.flatMap(([r, g, b]) => [b, g, r, 0]));

// 8 bpp RLE8 like the stock tiles: 7 fixed colours, black, then 248 shades of the tile colour.
function tileBmp(selected: boolean): Uint8Array {
  const colour = selected ? TILE_COLOUR : (TILE_COLOUR.map((c) => round(c / 2)) as Colour);
  const levels = 248;
  const fixed: Colour[] = [
    WHITE,
    [255, 255, 0],
    [255, 0, 255],
    [255, 0, 0],
    [0, 255, 255],
    [0, 255, 0],
    [0, 0, 255],
    BLACK,
  ];
  const shades = Array.from({ length: levels }, (_, k) => colour.map((c) => round((c * (k + 1)) / levels)) as Colour);
  const cov = tileCoverage(selected);
  const rows = Array.from({ length: 220 }, (_, y) =>
    Array.from({ length: 220 }, (_, x) => 7 + round((cov.a[y * 220 + x] * levels) / 255)),
  );
  return makeBmp8Rle(rows, bgrx([...fixed, ...shades]));
}

// An RGB picture as RLE8 with its own colours, sorted, as its palette.
function rgbBmp8(im: Rgb): Uint8Array {
  const key = (i: number) => (im.p[i] << 16) | (im.p[i + 1] << 8) | im.p[i + 2];
  const colours = [...new Set(Array.from({ length: im.w * im.h }, (_, i) => key(3 * i)))].sort((a, b) => a - b);
  if (colours.length > 256) throw new Error(`${colours.length} colours`);
  const index = new Map(colours.map((c, i) => [c, i]));
  const rows = Array.from({ length: im.h }, (_, y) =>
    Array.from({ length: im.w }, (_, x) => index.get(key(3 * (y * im.w + x)))!),
  );
  return makeBmp8Rle(rows, bgrx(colours.map((c) => [c >> 16, (c >> 8) & 255, c & 255])));
}

// White on black in the vendor's 16-level grey palette (titles, pictures used as fonts), RLE4.
const greyBmp4 = (m: Mask) =>
  makeBmp4Rle(
    Array.from({ length: m.h }, (_, y) => Array.from({ length: m.w }, (_, x) => round(m.a[y * m.w + x] / 17))),
    GREY_RAMP,
  );

// The page title, 24 rows like the stock titles (cap height 22 from row 2).
function title(): Mask {
  const [m, top] = textMask("MODS", 22);
  const im = mask(m.w, 24);
  fill(im, m, 255, 0, 2 - top);
  return im;
}

// The release in the MODS page's title bar: one blank row above the cap, as a glyph of a label.
function versionLabel(version: string): Mask {
  const [m, top] = textMask(version, VERSION_CAP, 0.5, 600);
  const im = mask(m.w, VERSION_CAP + 3);
  fill(im, m, 255, 0, 1 - top);
  return im;
}

// The lines under the boot logo (stacked under it at patch time): screen y 184 + row. The
// project's name, then the release and who made it. Each line must fit the logo's width.
function splashStrip(version: string): Mask {
  const im = mask(SPLASH_WIDTH, SPLASH_HEIGHT);
  const [line, lineTop] = textMask(NAME, 22);
  fill(im, line, 255, Math.floor(SPLASH_WIDTH / 2) - Math.floor(line.w / 2), 11 - lineTop);
  const [by, byTop] = textMask(`${version}  ·  ${CREDIT}`, 15, 0.5);
  fill(im, by, 255, Math.floor(SPLASH_WIDTH / 2) - Math.floor(by.w / 2), 49 - byTop);
  if (Math.max(line.w, by.w) > SPLASH_WIDTH) throw new Error(`a splash line is wider than the logo`);
  return im;
}

// The MODS page's rows, in order (row r is bit r of the MODS setting), and their four states. By
// bit (mod/src/mods.h), the order of their pictures, then the step rows dimmed, then the scroll bar.
const ROWS: [string, string, number][] = [
  ["drums_on_stop", "DRUMS ON STOP", 0],
  ["split_inherit_drums", "SPLIT: INHERIT DRUMS", 0],
  ["sync_fs_per_loop", "SYNC: FS PER LOOP", 0],
  ["strength_step", "STRENGTH +1", STEP_INDENT],
  ["variation_step", "VARIATION +1", STEP_INDENT],
];
const STATES = ["off", "off_selected", "on", "on_selected"];

export function pictures(version?: string): Record<string, Uint8Array> {
  version ??= JSON.parse(readFileSync(RELEASE, "utf8")).version as string;
  const out: Record<string, Uint8Array> = {
    "mods_tile.bmp": tileBmp(false),
    "mods_tile_selected.bmp": tileBmp(true),
    "mods_page_title.bmp": greyBmp4(title()),
    "mods_page_release.bmp": greyBmp4(versionLabel(version)),
    "boot_release_lines.bmp": greyBmp4(splashStrip(version)),
  };
  for (const [name, text, indent] of ROWS) {
    STATES.forEach((s, i) => (out[`${name}_${s}.bmp`] = rgbBmp8(toggleRow(text, i, indent))));
  }
  for (const [name, text, indent] of ROWS.filter((r) => r[2])) {
    STATES.forEach((s, i) => (out[`${name}_dim_${s}.bmp`] = rgbBmp8(toggleRow(text, i, indent, true))));
  }
  out["scroll_track.bmp"] = rgbBmp8(scrollBar(SCROLL_HEIGHT, SCROLL_TRACK));
  out["scroll_thumb.bmp"] = rgbBmp8(scrollBar(THUMB_HEIGHT, SCROLL_THUMB));
  return out;
}

// All pictures under each other, with a magenta line between them.
function preview(images: Uint8Array[]): Uint8Array {
  const decoded = images.map((b) => decodeBmp(b));
  const width = Math.max(...decoded.map((d) => d.width));
  const rows: number[] = [];
  for (const { width: w, height: h, rgba } of decoded) {
    for (let y = 0; y < h; y++) {
      rows.push(
        ...rgba.subarray(4 * w * y, 4 * w * (y + 1)),
        ...Array(width - w)
          .fill([0x40, 0x40, 0x40, 0xff])
          .flat(),
      );
    }
    for (let k = 0; k < 2; k++) rows.push(...Array(width).fill([0xff, 0, 0xff, 0xff]).flat());
  }
  return png({ width, height: rows.length / (4 * width), rgba: Uint8Array.from(rows) });
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const option = (name: string) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const images = pictures(option("--version"));
  const out = option("--out") ?? OUT;
  const preview_ = option("--preview");
  if (preview_) writeFileSync(preview_, preview(Object.values(images)));
  if (args.includes("--check")) {
    const differs = Object.keys(images).filter(
      (n) => !existsSync(join(OUT, n)) || Buffer.compare(readFileSync(join(OUT, n)), images[n]) !== 0,
    );
    const extra = readdirSync(OUT).filter((n) => n.endsWith(".bmp") && !(n in images));
    for (const name of [...differs, ...extra].sort()) console.log(`differs: ${name}`);
    process.exitCode = differs.length || extra.length ? 1 : 0;
  } else {
    mkdirSync(out, { recursive: true });
    for (const [name, data] of Object.entries(images)) writeFileSync(join(out, name), data);
    for (const name of readdirSync(out)) if (name.endsWith(".bmp") && !(name in images)) unlinkSync(join(out, name));
    console.log(
      Object.entries(images)
        .map(([n, b]) => `${n} ${b.length}`)
        .join("\n"),
    );
  }
}
