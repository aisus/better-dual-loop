// Tests of web/drum/drive.ts on a made-up drive (the File System Access API's folders).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readDrive, writeDrive } from "../../web/drum/drive.ts";

const failure = (name: string) => Object.assign(new Error(name), { name });

// `state.error`: what every access fails with, as on a drive that is gone or can't be read.
type State = { error?: string | null };
type File = { bytes: Uint8Array };
type Kids = Record<string, Folder | File>;
interface Folder {
  kids: Kids;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<Folder>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<unknown>;
  removeEntry(name: string): Promise<void>;
}

// The made-up folder as the drive's code takes it.
const handle = (f: Folder) => f as unknown as FileSystemDirectoryHandle;
const sub = (f: Folder, name: string) => f.kids[name] as Folder;

function folder(state: State, kids: Kids = {}): Folder {
  const access = () => {
    if (state.error) throw failure(state.error);
  };
  const get = <T extends Folder | File>(name: string, create?: boolean, make?: () => T): T => {
    access();
    if (!kids[name] && !create) throw failure("NotFoundError");
    return (kids[name] ??= make!()) as T;
  };
  return {
    kids,
    getDirectoryHandle: async (name: string, options?: { create?: boolean }): Promise<Folder> =>
      get<Folder>(name, options?.create, () => folder(state)),
    async getFileHandle(name: string, options?: { create?: boolean }) {
      const file = get<File>(name, options?.create, () => ({ bytes: new Uint8Array() }));
      return {
        async getFile() {
          access();
          return new Blob([file.bytes as Uint8Array<ArrayBuffer>]);
        },
        async createWritable() {
          let written: Uint8Array;
          return {
            write: async (bytes: Uint8Array) => (written = bytes),
            close: async () => (file.bytes = written),
          };
        },
      };
    },
    async removeEntry(name: string) {
      get(name);
      delete kids[name];
    },
  };
}

const text = (s: string) => new TextEncoder().encode(s);

test("reads both files; a missing file or DRUM folder is null", async () => {
  const state: State = {};
  const root = folder(state, { DATA: folder(state) });
  assert.deepEqual(await readDrive(handle(root)), { patterns: null, status: null });
  root.kids.DRUM = folder(state, { "STATUS.TXT": { bytes: text("status") } });
  assert.deepEqual(await readDrive(handle(root)), { patterns: null, status: "status" });
  sub(root, "DRUM").kids["PATTERNS.BIN"] = { bytes: text("parts") };
  assert.deepEqual(await readDrive(handle(root)), { patterns: text("parts"), status: "status" });
});

test("a drive that is gone, or goes while it's read, is not an empty one", async () => {
  const state: State = { error: "NotFoundError" };
  const root = folder(state, { DATA: folder(state), DRUM: folder(state) });
  await assert.rejects(readDrive(handle(root)), /disconnected/);
  state.error = "NotReadableError";
  await assert.rejects(readDrive(handle(root)), { name: "NotReadableError" });
  state.error = null;
  const drum = sub(root, "DRUM");
  root.getDirectoryHandle = async (name: string) => {
    if (name === "DRUM") return drum;
    throw failure("NotFoundError");
  };
  await assert.rejects(readDrive(handle(root)), /disconnected/);
});

test("a write stores the parts and removes STATUS.TXT; no parts remove the file", async () => {
  const state: State = {};
  const root = folder(state, { DATA: folder(state) });
  await writeDrive(handle(root), text("parts"));
  sub(root, "DRUM").kids["STATUS.TXT"] = { bytes: text("status") };
  await writeDrive(handle(root), text("other"));
  assert.deepEqual(await readDrive(handle(root)), { patterns: text("other"), status: null });
  await writeDrive(handle(root), null);
  assert.deepEqual(await readDrive(handle(root)), { patterns: null, status: null });
});
