// A port's patterns (tools/patterns.ts) can be made: every change mod/hooks.ts makes is in a
// section of it and has a pattern that occurs exactly once in NUX's code.
import assert from "node:assert/strict";
import { test } from "node:test";
import { codeChanges } from "../../mod/hooks.ts";
import { make } from "../../tools/patterns.ts";
import { OFFICIAL, noOfficial } from "./official.ts";

test("a unique pattern for every change of the code", noOfficial, async () => {
  const rows = await make(OFFICIAL);
  assert.equal(rows.length, codeChanges(new Proxy({}, { get: () => 0x4e201 })).length);
});
