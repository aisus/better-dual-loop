// What the page tests share: the page built from the repository's root and served, a browser, the pedal's drive, clips.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:http";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { homedir, tmpdir } from "node:os";
import { dirname, extname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import type { Page } from "playwright-core";
import { writeMidi } from "../../lib/drum/midi.ts";
import { FILES, patch, sha256 } from "../../lib/patch/index.ts";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const OFFICIAL = {
  Windows: join(ROOT, "firmware", "official", "NUX_DualLoopStereo_FW_V2.2.0_Windows.zip"),
  macOS: join(ROOT, "firmware", "official", "NUX_DualLoopStereo_FW_V2.2.0_macOS.zip"),
  bin: join(ROOT, "firmware", "official", "V2.2.0", "NML-3DLSFirmwareV2.2.0.bin"),
};

// --- The page -------------------------------------------------------------------------------------------

// The site, built in a folder of its own. With a blob other than the release's, and under
// BLOB_PIN=warn also with the release's blob (a picture or a hook changed), the pins are set to the
// build's own blob and output, so the patcher works while the mods change. Otherwise the release's
// pins stay, and the patcher test checks the released image. `overrides` change release.json's
// other fields.
async function build(dir: string, overrides: Record<string, unknown> = {}) {
  for (const name of ["web", "lib", "mod", "release.json", "package.json", "tsconfig.json", "vite.config.ts"]) {
    cpSync(join(ROOT, name), join(dir, name), { recursive: true });
  }
  if (!existsSync(join(ROOT, "build", "mods", "mods.bin"))) {
    throw new Error("run `make blob` first");
  }
  cpSync(join(ROOT, "build", "mods"), join(dir, "build", "mods"), { recursive: true });
  symlinkSync(join(ROOT, "node_modules"), join(dir, "node_modules"));
  const pins = join(dir, "release.json");
  const release = { ...JSON.parse(readFileSync(pins, "utf8")), ...overrides };
  writeFileSync(pins, JSON.stringify(release));
  const mods = createHash("sha256")
    .update(readFileSync(join(dir, "build/mods/mods.bin")))
    .digest("hex");
  if ((mods !== release.mods_sha256 || process.env.BLOB_PIN === "warn") && existsSync(OFFICIAL.bin)) {
    const read = (name: string) =>
      new Uint8Array(readFileSync(join(dir, name.startsWith("mods/") ? "build" : "mod", name)));
    const files = Object.fromEntries(FILES.map((name) => [name, read(name)]));
    const out = await patch(new Uint8Array(readFileSync(OFFICIAL.bin)), files, release, { development: true });
    writeFileSync(pins, JSON.stringify({ ...release, mods_sha256: mods, output_sha256: await sha256(out) }));
  }
  execFileSync("npx", ["vite", "build", "--logLevel", "error"], { cwd: dir, stdio: ["ignore", "ignore", "inherit"] });
  return { site: join(dir, "build", "site"), release: JSON.parse(readFileSync(pins, "utf8")) };
}

const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

function serve(site: string): Promise<Server> {
  const server = createServer((req, res) => {
    const path = new URL(req.url!, "http://x").pathname.replace(/^\/better-dual-loop\//, "");
    const file = join(site, path || "index.html");
    if (!existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done(server)));
}

// --- The browser ----------------------------------------------------------------------------------------

// The newest cached browser of Playwright's.
function cached(name: string, path: string) {
  const cache = join(homedir(), ".cache", "ms-playwright");
  const builds = existsSync(cache) ? readdirSync(cache).filter((d) => new RegExp(`^${name}-\\d+$`).test(d)) : [];
  const last = builds.sort((a, b) => Number(a.split("-")[1]) - Number(b.split("-")[1])).at(-1);
  return last && join(cache, last, path);
}

// Runs in the page before its own scripts: the folder picker removed, wherever Chromium has it.
function noPicker() {
  delete (window as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  delete (Window.prototype as { showDirectoryPicker?: unknown }).showDirectoryPicker;
}

// Everything: {url, release, page(options), close}. `overrides`: as for build().
export async function start(overrides: Record<string, unknown> = {}) {
  const executablePath = cached("chromium", "chrome-linux64/chrome");
  if (!executablePath) throw new Error("no Chromium for Playwright: run `npx playwright-core install chromium` here");
  const dir = mkdtempSync(join(tmpdir(), "page-tests-"));
  const { site, release } = await build(dir, overrides);
  const server = await serve(site);
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/better-dual-loop/`;
  const browser = await chromium.launch({ executablePath });
  const errors: string[] = [];
  return {
    url,
    release,
    errors, // of every page: exceptions, console errors and warnings (the content policy's too)
    // A new page at `hash`; `drive`: with the pedal (below), `clock`: with time standing still (pass),
    // `mobile`: a phone (touch, its viewport rules), `picker: false`: no folder picker, as in Firefox
    // and Safari.
    async page(
      hash: string,
      { width = 1366, height = 640, scale = 1, drive = true, clock = false, mobile = false, picker = true } = {},
    ) {
      const p = await browser.newPage({
        viewport: { width, height },
        deviceScaleFactor: scale,
        isMobile: mobile,
        hasTouch: mobile,
        reducedMotion: "reduce",
      });
      p.setDefaultTimeout(4000);
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("console", (m) => ["error", "warning"].includes(m.type()) && errors.push(m.text()));
      if (clock) {
        // Installed, Playwright's clock still runs in real time: paused, only pass() moves it.
        await p.clock.install();
        await p.clock.pauseAt(Date.now() + 1000);
      }
      if (drive) await p.addInitScript(pedal);
      if (!picker) await p.addInitScript(noPicker);
      await p.goto(url + hash);
      return p;
    },
    async close() {
      await browser.close();
      server.close();
      rmSync(dir, { recursive: true });
    },
  };
}

// Waits until `check` holds. Needed after a click that changes the hash: the click returns before the page
// has changed, since the browser fires hashchange as a task of its own.
export async function eventually(check: () => unknown, what: string | (() => string | Promise<string>), ms = 3000) {
  const end = Date.now() + ms;
  for (;;) {
    const last = Date.now() > end;
    try {
      if (await check()) return;
    } catch (e) {
      if (last) throw e;
    }
    if (last) assert.fail(typeof what === "function" ? await what() : what);
    await sleep(25);
  }
}

// --- The pedal ------------------------------------------------------------------------------------------

// Runs in the page: the pedal's drive in memory behind showDirectoryPicker, and window.pedal to play the
// pedal: `error` (the name of the error every access throws), `looks` (how often the page looked), `picks`,
// file(name, text, bytes or null), status(line, entries), hide(hidden).
export type Pedal = {
  error: string | null;
  looks: number;
  picks: number;
  read: (name: string) => number[];
  file: (name: string, content: string | number[] | null) => void;
  status: (line: string, entries?: string[]) => void;
  hide: (value: boolean) => void;
};
declare global {
  interface Window {
    pedal: Pedal; // the page tests' pedal, in the page
  }
}
// A file or a folder of the fake drive: a file has `data`, a folder `kids` and the handle's methods.
type Entry = { data: Uint8Array; kids: Record<string, Entry> };
type FakeDir = Pick<Entry, "kids"> & Record<string, unknown>;

function pedal() {
  const error = (name: string) => Object.assign(new Error(name), { name });
  const me = { error: null, looks: 0, picks: 0 } as unknown as Pedal;
  window.pedal = me;
  const check = () => {
    if (me.error) throw error(me.error);
  };
  const dir = (name: string, kids: Entry["kids"] = {}): FakeDir => ({
    kind: "directory",
    name,
    kids,
    async getDirectoryHandle(n: string, options?: { create?: boolean }) {
      if (n === "DATA") me.looks++;
      check();
      if (!kids[n]) {
        if (!options?.create) throw error("NotFoundError");
        kids[n] = dir(n) as Entry;
      }
      return kids[n];
    },
    async getFileHandle(n: string, options?: { create?: boolean }) {
      check();
      if (!kids[n]) {
        if (!options?.create) throw error("NotFoundError");
        kids[n] = { data: new Uint8Array() } as Entry;
      }
      const f = kids[n];
      return {
        async getFile() {
          check();
          return new File([f.data as Uint8Array<ArrayBuffer>], n);
        },
        async createWritable() {
          let data: Uint8Array;
          return {
            async write(bytes: Uint8Array) {
              data = new Uint8Array(bytes);
            },
            async close() {
              check();
              f.data = data;
            },
          };
        },
      };
    },
    async removeEntry(n: string) {
      check();
      if (!kids[n]) throw error("NotFoundError");
      delete kids[n];
    },
  });
  const root = dir("NML-3DLS", { DATA: dir("DATA") as Entry });
  (window as unknown as { showDirectoryPicker: () => Promise<FakeDir> }).showDirectoryPicker = async () => {
    me.picks++;
    return root;
  };
  me.read = (name) => [...root.kids.DRUM.kids[name].data];
  me.file = (name, content) => {
    root.kids.DRUM ??= dir("DRUM") as Entry;
    const kids = root.kids.DRUM.kids;
    if (content === null) delete kids[name];
    else {
      kids[name] = {
        data: typeof content === "string" ? new TextEncoder().encode(content) : new Uint8Array(content),
      } as Entry;
    }
  };
  me.status = (line, entries = []) => {
    const lines = [
      "BDL-DRUM-STATUS 1",
      "mod V2.2.0-MOD1.3",
      "patterns-format 1",
      "patterns-room 122880",
      `patterns ${line}`,
    ];
    me.file("STATUS.TXT", [...lines, ...entries.map((e) => `entry ${e}`), ""].join("\r\n"));
  };
  let hidden = false;
  Object.defineProperty(document, "visibilityState", { get: () => (hidden ? "hidden" : "visible") });
  me.hide = (value) => {
    hidden = value;
    document.dispatchEvent(new Event("visibilitychange"));
  };
}

// --- The drum page --------------------------------------------------------------------------------------

// The console's text, after checking that every line fits the screen's 44 columns (PageLayout.vue).
export const COLUMNS = 44;
export async function says(p: Page) {
  const text = await p.innerText(".log");
  for (const line of text.split("\n")) {
    const words = line
      .replace(/^[›✓✗] /, "")
      .replace(/▌$/, "")
      .trim();
    assert.ok(words.length <= COLUMNS, `over ${COLUMNS} columns: ${words}`);
  }
  return text;
}
export const prompt = async (p: Page) => ((await p.locator(".prompt").count()) ? p.innerText(".prompt") : "");
export const key = async (p: Page) => ((await p.locator(".key").count()) ? (await p.innerText(".key")).trim() : "");
export const customs = (p: Page) => p.locator(".cell.custom, .cell.problem").count();
// A cell by its name, "strength.variation".
export const cell = (p: Page, name: string) => p.locator(`.cell[aria-label^="${name}:"]`);

export async function connect(p: Page) {
  await p.getByRole("button", { name: "Connect", exact: true }).click();
  await eventually(async () => (await says(p)).includes("Connected."), "not connected");
}

export async function addClip(p: Page, name: string, bytes: Uint8Array) {
  await cell(p, name).click();
  await give(p, bytes);
}

export const give = (p: Page, bytes: Uint8Array | number[], name = "clip.mid") =>
  p.setInputFiles("#midi", { name, mimeType: "audio/midi", buffer: Buffer.from(bytes) });

// Time passes: more than the page's two seconds between looks at the drive.
export async function pass(p: Page) {
  await p.clock.runFor(2400);
  await p.waitForTimeout(40);
}

// --- Clips ----------------------------------------------------------------------------------------------

// A clip with each of the notes on its own beats.
export function clip(notes: number[], { meter = 4, bars = 2, vel = 100 } = {}) {
  const beats = bars * meter;
  const events = notes.flatMap((note, i) =>
    Array.from({ length: beats }, (_, beat) => ({ tick: beat * 120 + (i % 4) * 30, note, vel })),
  );
  return writeMidi({ tempo: 100, meter, beats, kit: 1, events });
}
export const CLIP = clip([36, 38, 42]);
export const OTHER_CLIP = clip([36, 38, 46]);
export const TALL_CLIP = clip([36, 38, 41, 45, 46, 48, 51, 52, 55], { bars: 4 }); // nine rows
export const FOREIGN_CLIP = clip([23, 33, 34, 36, 45, 58, 61]); // not General MIDI

// What start() gives.
export type Site = Awaited<ReturnType<typeof start>>;
