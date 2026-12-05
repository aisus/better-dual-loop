#!/usr/bin/env node
// Preview screens of the modded firmware (development time only):
//
//   node tools/screens.ts <modded image .bin> <out dir>     boot.png, menu.png, mods.png
//
// The boot screen, the settings tile list with MODS selected and the MODS page at the pedal's
// 960x376, from the image's own pictures, laid out as the firmware does (the boot screen's callback
// 0xC5E2 and its labels 0xC40C, `settings_list_draw` 0x6498, `settings_draw` 0x6830, and the mod's
// mod/src/menu.c). Pictures used as fonts (titles, the logo, the bar's digits) are drawn by alpha
// in the label's colour, as LVGL does, tiles and rows as they are. These are previews, not
// screenshots: LVGL's antialiasing and the bar's rounding are approximated.
//
// They contain NUX's artwork (the logo, the stock tiles), as the pedal's screen does: the one
// exception to keeping vendor pixels out of the repository. They belong in the mod's web/screens/
// (the page shows them in a pedal drawn in CSS, the README shows menu.png and mods.png). Render
// them again after changing the art (tools/art.ts), from an image made with `make image`.
import { type Canvas, type Image, type SKRSContext2D, createCanvas, loadImage } from "@napi-rs/canvas";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "../lib/patch/firmware.ts";
import { groups } from "../lib/patch/pictures.ts";
import { readInput } from "../lib/zip.ts";
import { decodeBmp } from "./bmp.ts";

const [W, H] = [960, 376];
const BAR_GREY = "rgb(33, 32, 33)"; // RGB565 0x2104, the title bar
const BOOT_TEAL = [156, 239, 239]; // RGB565 0x9F7D, the boot bar's version
const VERSION_GREY = [140, 140, 140]; // the release in the MODS title bar (menu.c VERSION_GREY)
const WHITE = [255, 255, 255];

type Picture = Canvas;

class Pictures {
  res: Uint8Array;
  groups: number[][];
  constructor(res: Uint8Array) {
    this.res = res;
    this.groups = groups(res) as number[][];
  }

  image(group: number, id: number, colour?: number[]): Picture {
    const { width, height, rgba } = decodeBmp(this.res, this.groups[group][id]);
    if (colour) {
      // a picture used as a font glyph: its grey level is the alpha of the label's colour
      for (let i = 0; i < rgba.length; i += 4) {
        const level = Math.round((rgba[i] * 299 + rgba[i + 1] * 587 + rgba[i + 2] * 114) / 1000);
        rgba.set([...colour, level], i);
      }
    }
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext("2d");
    const data = ctx.createImageData(width, height);
    data.data.set(rgba);
    ctx.putImageData(data, 0, 0);
    return canvas;
  }

  gif(group: number, id: number): Promise<Image> {
    return loadImage(Buffer.from(this.res.subarray(this.groups[group][id])));
  }
}

function screen(): [Picture, SKRSContext2D] {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  return [canvas, ctx];
}

// A settings screen: black, a 960x60 grey bar with the title in its middle.
function withTitleBar(title: Picture): [Picture, SKRSContext2D] {
  const [canvas, ctx] = screen();
  ctx.fillStyle = BAR_GREY;
  ctx.fillRect(0, 0, W, 60);
  ctx.drawImage(title, Math.floor((W - title.width) / 2), Math.floor((60 - title.height) / 2));
  return [canvas, ctx];
}

async function boot(p: Pictures, digits: string): Promise<Picture> {
  const [canvas, ctx] = screen();
  const logo = p.image(3, 17, WHITE); // the stock logo with our release lines, top-middle y 40
  ctx.drawImage(logo, Math.floor((W - logo.width) / 2), 40);
  const dots = await p.gif(3, 16); // the loading dots, bottom-middle y -85
  ctx.drawImage(dots, Math.floor((W - dots.width) / 2), H - 85 - dots.height);
  const barY = H - 26 - 26; // a 960x26 bar, bottom-middle y -26
  const v = p.image(3, 13, BOOT_TEAL); // "V", its right edge at x 450
  ctx.drawImage(v, W - 510 - v.width, barY + Math.floor((26 - v.height) / 2));
  let x = 450; // the digits from x 450 (left-middle)
  for (const ch of digits) {
    const g = p.image(3, ch === "." ? 12 : 2 + Number(ch), BOOT_TEAL);
    ctx.drawImage(g, x, barY + Math.floor((26 - g.height) / 2));
    x += g.width;
  }
  return canvas;
}

function tileList(p: Pictures): Picture {
  const [canvas, ctx] = withTitleBar(p.image(0x11, 0, WHITE));
  // Scrolled to the end, MODS selected: EXP FS, MIDI, RESET, MODS (EXP PEDAL hidden).
  [9, 11, 12, 13].forEach((item, k) => {
    ctx.drawImage(p.image(0x11, 10 + 2 * item + (item === 13 ? 1 : 0)), 15 + 237 * k - (k >= 2 ? 1 : 0), 96);
  });
  const [x, y, w, h] = [210, 340, 540, 10]; // the range bar 0..100, its thumb 70..100
  ctx.fillStyle = BAR_GREY;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, h / 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.roundRect(x + (w * 70) / 100, y, (w * 30) / 100, h, h / 2);
  ctx.fill();
  return canvas;
}

function modsPage(p: Pictures): Picture {
  const [canvas, ctx] = withTitleBar(p.image(0x12, 0x75, WHITE));
  const release = p.image(0x12, 0x76, VERSION_GREY); // top-right (-40, 23)
  ctx.drawImage(release, W - 40 - release.width, 23);
  // DRUMS ON STOP on and selected, SPLIT: INHERIT DRUMS and SYNC: FS PER LOOP off, STRENGTH +1
  // dimmed (INHERIT DRUMS is off), the scroll bar at the top: menu.c's rows by bit 0, 1, 3, the bar
  // at x + 259 from the middle.
  [0x77 + 3, 0x77 + 4, 0x8b].forEach((id, k) => {
    const row = p.image(0x12, id);
    ctx.drawImage(row, Math.floor((W - row.width) / 2), 82 + 96 * k);
  });
  for (const id of [0x93, 0x94]) {
    const bar = p.image(0x12, id);
    ctx.drawImage(bar, W / 2 + 259 - Math.floor(bar.width / 2), 90);
  }
  return canvas;
}

if (import.meta.main) {
  const [input, out] = process.argv.slice(2);
  if (!input || !out) {
    console.error("usage: node tools/screens.ts <modded image .bin> <out dir>");
    process.exit(2);
  }
  const { image } = await readInput(new Uint8Array(readFileSync(input)));
  const p = new Pictures(parse(image).resources);
  const release = JSON.parse(readFileSync(join(import.meta.dirname, "..", "release.json"), "utf8"));
  mkdirSync(out, { recursive: true });
  const screens: [string, Picture][] = [
    ["boot", await boot(p, release.official.replace(/^V/, ""))],
    ["menu", tileList(p)],
    ["mods", modsPage(p)],
  ];
  for (const [name, canvas] of screens) {
    writeFileSync(join(out, `${name}.png`), await canvas.encode("png"));
    console.log(`${join(out, name)}.png`);
  }
}
