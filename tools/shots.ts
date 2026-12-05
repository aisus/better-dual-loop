// Screenshots of the pages into build/shots/: node tools/shots.ts [WxH ...] (1366x640 without any).
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { FOREIGN_CLIP, ROOT, TALL_CLIP, addClip, connect, start } from "../tests/page/helpers.ts";

const sizes = process.argv.length > 2 ? process.argv.slice(2) : ["1366x640"];
const out = join(ROOT, "build", "shots");
mkdirSync(out, { recursive: true });

// Each page by its hash, and a clip added to cell 1.1.
const PAGES: Record<string, string | [hash: string, clip: Uint8Array]> = {
  home: "",
  patcher: "#/patcher",
  midi: "#/midi",
  drums: "#/drums",
  "drums-clip": ["#/drums", TALL_CLIP],
  "drums-foreign": ["#/drums", FOREIGN_CLIP],
};
const at = await start();
for (const size of sizes) {
  const [width, height] = size.split("x").map(Number);
  for (const [name, page] of Object.entries(PAGES)) {
    const [hash, bytes] = typeof page === "string" ? [page] : page;
    const p = await at.page(hash, { width, height });
    if (bytes) {
      await connect(p);
      await addClip(p, "1.1", bytes);
      await p.mouse.move(0, 0);
    }
    await p.waitForTimeout(250);
    await p.screenshot({ path: join(out, `${size}-${name}.png`) });
    await p.close();
  }
}
await at.close();
console.log(out, at.errors);
