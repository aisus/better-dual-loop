# Releasing

How a release of Better Dual Loop is made: the branches, the version, the pedal test of the
release candidate, the pins, the notes, and the tag and GitHub release. Commands run in the
repository's root.

## What a release is

A version `V2.2.0-MOD1.x` (the official firmware it builds on, then ours) and three SHA-256 pins
in `release.json`:

| Pin | What |
|---|---|
| `input_sha256` | NUX's official image, the only input the page accepts |
| `mods_sha256` | the blob built from `mod/src/`, which the page's build refuses otherwise |
| `output_sha256` | the patched image the page makes |

The page makes exactly the pinned image from the user's own NUX download, and nothing else: no
firmware binary is ever distributed. A change of the page alone, without a new blob or image, is
released by merging it without a tag.

## Branches

- **`main` is the latest release**: its blob and its image are the pinned ones, and a push to it
  deploys the page.
- **A release collects on `release/<version>`**, made from `main`: the maintainer's own work and
  the pull requests that go into it. A pull request opened against `main` moves there by a change
  of its base, and is merged with a merge commit.
- **Docs and page changes that leave the blob and the image as they are** merge into `main`
  directly, without a tag. A change players notice gets its line in the next release's
  CHANGELOG entry.
- **A fix while a release branch is open**: `release/<fix version>` from `main`, released as
  below, then `main` merged into the open release branch.

## The pins between releases

Between releases the mods change and the pins don't, so a changed blob fails these, as it should:
the test "the built blob is the release's" (`tests/unit/patch.test.ts`), the tests "the patch
turns the official Windows / macOS zip's image into the released one"
(`tests/official/release.test.ts`) and the page's build (`npm run build`). The release tests also
fail on a changed picture or hook with the release's blob. `npm run dev` only warns.
`BLOB_PIN=warn` turns these tests and the build into warnings, and the page tests take the
build's own pins: CI sets it for pull requests, except a release branch's. A release branch's
pull request and `main` stay strict, so nothing unpinned is deployed.

CI downloads NUX's zips (`make fetch-official`) for the tests on them, strict where it is strict
about the pins. Elsewhere, and while a port is underway ([porting](porting.md#2-decide)), a failed
download only warns and those tests skip.

## Steps

On the release branch:

1. **The version.** Set `version` in `release.json`. The boot screen's lines and the MODS page's
   title bar show it (the pictures: `node tools/art.ts`), and the blob carries it (`STATUS.TXT` of
   the drum patterns names it), so the version changes the blob.
2. **The release candidate.** Every change already passed on the pedal as development images.
   Build the candidate with the release's pictures (`tools/image.ts` without `--images`), flash
   it, play it in both loop modes with the rows on and off, then roll back to NUX's image
   ([building and flashing](building-and-flashing.md)).
3. **The pins.** Set `mods_sha256` and `output_sha256` to the candidate's blob and image.
   `tests/unit/patch.test.ts` checks the blob's, `tests/official/release.test.ts` the image's,
   from a fresh build and from both of NUX's zips.
4. **Through the page.** Build the page (`make blob`, `npm run build`), serve it locally
   (`npx vite preview`, on <http://localhost:4173/>), patch NUX's zip with it and check that the
   image is the pinned one: the candidate's bytes, already tested on the pedal, so it needs no
   flash of its own.
5. **The words.** `CHANGELOG.md`'s `## Unreleased` section becomes the release's entry,
   `## V2.2.0-MOD1.x (date)`: each change in plain words, from the player's side, and one line for
   changes to the page that players notice. The `README.md`'s rows and the list of always-on
   changes follow the mods, and the blob's size in
   [writing a mod](writing-a-mod.md#how-the-mods-work) follows the new `build/mods/mods.bin`.
   Screens: re-render after art changes ([writing a mod](writing-a-mod.md), step 6). Stored loops
   and settings must have survived every flash and rollback.
6. **All tests**: `make test` (with NUX's files in place), `make lint` (the leak check included)
   and `make test-page`.

## Publishing

- A pull request from the release branch to `main`. Its CI (`.github/workflows/pages.yml`)
  builds the blob with the same toolchain, lints, runs the tests with NUX's zips and builds the
  page, strict about the pins ([above](#the-pins-between-releases)).
- Merged with a merge commit, the push to `main` deploys the page.
- An annotated tag `V2.2.0-MOD1.x` on the release commit, the one CI tested.
- A GitHub release from the tag: the CHANGELOG section and the pins as a table, with no files
  attached:

  ```
  | File | SHA-256 |
  |---|---|
  | Input (official V2.2.0): | 996a3fe7… |
  | Output (V2.2.0-MOD1.x): | … |
  | Mods blob: | … |
  ```

- After the release, the live page's output is checked against the pin once more: it must make
  the same image as the local build.

## Versions

Each release counts the minor number up (MOD1.1, MOD1.2 …). A major update goes to the next
major number (MOD2.0), which also comes before a two-digit minor (MOD1.10) where it can.
