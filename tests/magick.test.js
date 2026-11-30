// ImageMagick found where Homebrew puts it: Herdr opened from macOS's Dock has a bare PATH, so
// `magick` by name fails though `brew install imagemagick` put it in /opt/homebrew/bin.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

register("./render/loader.mjs", import.meta.url);
const H = await import("./render/mocks/herdr.mjs");

test("magick missing from PATH is found in /opt/homebrew/bin, and a later install is seen", async () => {
  let installed = false;
  H.__setExec(async (cmd) => {
    if (installed && cmd === "/opt/homebrew/bin/magick") return { code: 0, stdout: "Version: ImageMagick 7", stderr: "" };
    throw new Error(`cannot run ${cmd}: program not found`);
  });
  const { imageMagick } = await import("../mods/pokemon-herd/sprites.js");
  assert.equal(await imageMagick(), false);
  installed = true; // the user runs brew install; the next check (each minute) finds it
  const t = await imageMagick();
  assert.deepEqual(t.convert, ["/opt/homebrew/bin/magick"]);
  assert.deepEqual(t.mogrify, ["/opt/homebrew/bin/magick", "mogrify"]);
});
