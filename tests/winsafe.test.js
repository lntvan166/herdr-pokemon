// Windows: Herdr's fs.writeFile with bytes wrote 0-byte files there (an update emptied the mod),
// and curl behind a TLS-inspecting proxy needs --ssl-no-revoke. Tested with mock file systems.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, copyFileSync } from "node:fs";
import * as fsp from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { register } from "node:module";
import { fileUrl, curlFlags, copyByCurl, moveFile, appendLog, isText } from "../mods/pokemon-herd/files.js";
import { installUpdate } from "../mods/pokemon-herd/update.js";

const io = { ...fsp, exists: (p) => fsp.access(p).then(() => true, () => false) };
// Herdr's fs on Windows: bytes land as an empty file, strings fine.
const broken = { ...io, writeFile: (p, d) => io.writeFile(p, typeof d === "string" ? d : "") };
const copy = async (from, to) => { copyFileSync(from, to); return true; };
const tmp = () => mkdtempSync(join(tmpdir(), "herd-win-"));

test("fileUrl: file:/// with forward slashes, Windows drive paths too, odd characters escaped", () => {
  assert.equal(fileUrl("/home/me/a.png"), "file:///home/me/a.png");
  assert.equal(fileUrl("C:\\Users\\Me\\herdr-app\\a.png"), "file:///C:/Users/Me/herdr-app/a.png");
  assert.equal(fileUrl("C:/Users/Me/a b#1.png"), "file:///C:/Users/Me/a%20b%231.png");
});

test("curl gets --ssl-no-revoke on Windows only", () => {
  assert.deepEqual(curlFlags(true), ["--ssl-no-revoke"]);
  assert.deepEqual(curlFlags(false), []);
});

test("isText: by extension", () => {
  for (const p of ["main.js", "a/b.mjs", "mod.json", "x.md", "extras/y.patch", "gpui-kit.d.ts", "a.svg", "a.txt", "a.css", "a.html", "LICENSE", "pokemon-sidebar/NOTICE"]) assert.equal(isText(p), true, p);
  for (const p of ["sfx/hit.mp3", "art/a.png", "a.gif", "art/sprite"]) assert.equal(isText(p), false, p);
});

test("copyByCurl: curl -s -o dest file:///src, true on exit 0", async () => {
  const calls = [];
  assert.equal(await copyByCurl(async (...a) => { calls.push(a); return { code: 0 }; }, "C:\\x\\a.png", "C:/x/b.png"), true);
  assert.deepEqual(calls, [["curl", ["-s", "-o", "C:/x/b.png", "file:///C:/x/a.png"], { timeout: 30000 }]]);
  assert.equal(await copyByCurl(async () => ({ code: 37 }), "/a", "/b"), false);
  assert.equal(await copyByCurl(async () => { throw new Error("no curl"); }, "/a", "/b"), false);
});

// curl standing in: copies the file named by the file:// URL.
const curlCopy = (log = []) => async (cmd, args) => {
  log.push(args);
  const src = decodeURI(args.at(-1).replace(/^file:\/\//, ""));
  copyFileSync(src, args[args.indexOf("-o") + 1]);
  return { code: 0 };
};

test("moveFile: bytes copied and checked; a broken binary write falls back to curl file://", async () => {
  const d = tmp();
  writeFileSync(join(d, "a.part.png"), Buffer.from([1, 2, 3, 4]));
  await moveFile(io, async () => assert.fail("no fallback needed"), join(d, "a.part.png"), join(d, "a.png"));
  assert.deepEqual([...readFileSync(join(d, "a.png"))], [1, 2, 3, 4]);
  assert.equal(existsSync(join(d, "a.part.png")), false);
  writeFileSync(join(d, "b.part.png"), Buffer.from([9, 8, 7]));
  const used = [];
  await moveFile(broken, curlCopy(used), join(d, "b.part.png"), join(d, "b.png"));
  assert.equal(used.length, 1);
  assert.deepEqual([...readFileSync(join(d, "b.png"))], [9, 8, 7]);
  assert.equal(existsSync(join(d, "b.part.png")), false);
});

test("moveFile: everything fails: no 0-byte final file left (it's fetched again next time)", async () => {
  const d = tmp();
  writeFileSync(join(d, "c.part.png"), Buffer.from([5, 5]));
  await assert.rejects(moveFile(broken, async () => ({ code: 1 }), join(d, "c.part.png"), join(d, "c.png")), /c\.png/);
  assert.equal(existsSync(join(d, "c.png")), false);
});

test("appendLog: a line added, the last 50 kept", async () => {
  const d = tmp();
  const f = join(d, "update.log");
  writeFileSync(f, Array.from({ length: 60 }, (_, i) => `old ${i}`).join("\n") + "\n");
  await appendLog(io, f, "new one");
  const lines = readFileSync(f, "utf8").trim().split("\n");
  assert.equal(lines.length, 50);
  assert.equal(lines.at(-1), "new one");
  assert.equal(lines[0], "old 11");
  const g = join(d, "fresh.log");
  await appendLog(io, g, "first");
  assert.equal(readFileSync(g, "utf8"), "first\n");
});

// A fake Herdr folder: the release (1.9.0) unpacked, one installed copy at 1.6.1.
function fake() {
  const root = tmp();
  const src = join(root, "release", "mods", "pokemon-herd");
  mkdirSync(join(src, "sfx"), { recursive: true });
  writeFileSync(join(src, "main.js"), "// new\n");
  writeFileSync(join(src, "sfx", "hit.mp3"), Buffer.from([1, 2, 3, 255]));
  writeFileSync(join(src, "id.js"), 'export const MOD = "pokemon-herd";\nexport const VERSION = "1.9.0";\nexport const REPO = "lntvan166/herdr-pokemon";\n');
  const dir = join(root, "app", "mods", "pokemon-herd");
  mkdirSync(join(dir, "sfx"), { recursive: true });
  writeFileSync(join(dir, "main.js"), "// old\n");
  writeFileSync(join(dir, "sfx", "hit.mp3"), Buffer.from([7]));
  writeFileSync(join(dir, "id.js"), 'export const MOD = "pokemon-herd";\nexport const VERSION = "1.6.1";\nexport const REPO = "lntvan166/herdr-pokemon";\n');
  return { root, src, dir, app: join(root, "app") };
}
const run = (f, fsys, extra = {}) => installUpdate(fsys, { app: f.app, repo: "lntvan166/herdr-pokemon", running: "1.6.1", src: f.src, ...extra });
const untouched = (f) => {
  assert.equal(readFileSync(join(f.dir, "main.js"), "utf8"), "// old\n");
  assert.match(readFileSync(join(f.dir, "id.js"), "utf8"), /1\.6\.1/);
  assert.deepEqual([...readFileSync(join(f.dir, "sfx", "hit.mp3"))], [7]);
};

test("installUpdate: text files are written as text, so a broken binary write can't empty them", async () => {
  const f = fake();
  const writes = [];
  const spy = { ...broken, writeFile: (p, d) => { writes.push([p.split("/").pop(), typeof d]); return broken.writeFile(p, d); } };
  await run(f, spy, { copy });
  assert.equal(readFileSync(join(f.dir, "main.js"), "utf8"), "// new\n");
  assert.match(readFileSync(join(f.dir, "id.js"), "utf8"), /1\.9\.0/);
  assert.ok(writes.some(([n, t]) => n === "main.js" && t === "string"));
  // The pre-flight found bytes don't write: the mp3 went by the fallback copy.
  assert.deepEqual([...readFileSync(join(f.dir, "sfx", "hit.mp3"))], [1, 2, 3, 255]);
});

test("installUpdate: binary writes broken and no fallback: it stops before a single installed file is written", async () => {
  const f = fake();
  await assert.rejects(run(f, broken), /nothing was changed/);
  untouched(f);
  await assert.rejects(run(f, broken, { copy: async () => false }), /nothing was changed/);
  untouched(f);
});

test("installUpdate: text writes broken: it stops before anything is written", async () => {
  const f = fake();
  const mute = { ...io, writeFile: (p, d) => io.writeFile(p, typeof d === "string" ? "" : d) };
  await assert.rejects(run(f, mute, { copy }), /Herdr can't write files here: nothing was changed/);
  untouched(f);
});

test("installUpdate: a file that reads back wrong gets the fallback once; still wrong: stops, naming it", async () => {
  const f = fake();
  // Probes fine, the mp3 itself truncated.
  const cut = { ...io, writeFile: (p, d) => io.writeFile(p, p.endsWith("hit.mp3") ? d.subarray(0, 1) : d) };
  let used = 0;
  await run(f, cut, { copy: async (a, b) => { used++; return copy(a, b); } });
  assert.equal(used, 1);
  assert.deepEqual([...readFileSync(join(f.dir, "sfx", "hit.mp3"))], [1, 2, 3, 255]);
  const g = fake();
  await assert.rejects(run(g, cut, { copy: async (a, b) => { writeFileSync(b, Buffer.from([0])); return true; } }), /hit\.mp3/);
  assert.equal(readFileSync(join(g.dir, "main.js"), "utf8"), "// old\n"); // main.js, last, never reached
});

test("installUpdate: the pre-flight's probes are cleaned up", async () => {
  const f = fake();
  await run(f, broken, { copy });
  assert.deepEqual((await fsp.readdir(join(f.root, "release", "mods"))).sort(), ["pokemon-herd"]);
});

// updateNow (selfupdate.js) in a fake Herdr home: a failure is logged to data/<MOD>/update.log.
register("./render/loader.mjs", import.meta.url);
const home = tmp();
process.env.POKEMON_TEST_HOME = home;
const H = await import("./render/mocks/herdr.mjs");

test("updateNow: a failed download is logged (time, versions, step, why), and the error points at the log", async () => {
  const calls = [];
  H.__setExec(async (cmd, args) => { calls.push([cmd, args]); return { code: 35, stdout: "", stderr: "curl: (35) schannel: CRYPT_E_NO_REVOCATION_CHECK" }; });
  H.__setPlatform("windows");
  const { updateNow } = await import("../mods/pokemon-herd/selfupdate.js");
  const { MOD, VERSION } = await import("../mods/pokemon-herd/id.js");
  await assert.rejects(updateNow(), /update\.log/);
  assert.ok(calls[0][1].includes("--ssl-no-revoke")); // Windows
  const log = readFileSync(join(home, "data", MOD, "update.log"), "utf8").trim().split("\n");
  assert.equal(log.length, 1);
  assert.match(log[0], new RegExp(`^\\d{4}-\\d\\d-\\d\\dT.* ${VERSION.replace(/\./g, "\\.")}→\\? download: download failed: curl: \\(35\\)`));
  H.__setPlatform("linux");
  calls.length = 0;
  await assert.rejects(updateNow(), /update\.log/);
  assert.ok(!calls[0][1].includes("--ssl-no-revoke"));
  assert.equal(readFileSync(join(home, "data", MOD, "update.log"), "utf8").trim().split("\n").length, 2);
});

test("sprites.js: its curl gets --ssl-no-revoke on Windows, not elsewhere", async () => {
  const calls = [];
  H.__setExec(async (cmd, args) => { calls.push([cmd, args]); return { code: 22, stdout: "", stderr: "" }; });
  const { latestVersion } = await import("../mods/pokemon-herd/sprites.js");
  H.__setPlatform("windows");
  await latestVersion(Date.now(), true);
  assert.equal(calls.at(-1)[0], "curl");
  assert.ok(calls.at(-1)[1].includes("--ssl-no-revoke"));
  H.__setPlatform("linux");
  await latestVersion(Date.now(), true);
  assert.ok(!calls.at(-1)[1].includes("--ssl-no-revoke"));
});

test("cleanup that throws synchronously never turns a good pre-flight or move into a failure", async () => {
  const sync = { ...broken, unlink: (p) => { if (p.includes(".probe-") || p.endsWith(".part.png")) throw new Error("sync unlink"); return io.unlink(p); } };
  const f = fake();
  await run(f, sync, { copy });
  assert.equal(readFileSync(join(f.dir, "main.js"), "utf8"), "// new\n");
  const d = tmp();
  writeFileSync(join(d, "e.part.png"), Buffer.from([1]));
  await moveFile(sync, curlCopy(), join(d, "e.part.png"), join(d, "e.png"));
  assert.deepEqual([...readFileSync(join(d, "e.png"))], [1]);
});

test("updateNow: a long error keeps the log's path within the 200 characters auto-update keeps; 'not newer' is marked, not a failure", async () => {
  const { updateNow, WHY_MAX } = await import("../mods/pokemon-herd/selfupdate.js");
  const { MOD } = await import("../mods/pokemon-herd/id.js");
  const logFile = join(home, "data", MOD, "update.log");
  const before = existsSync(logFile) ? readFileSync(logFile, "utf8") : "";
  H.__setExec(async () => ({ code: 6, stdout: "", stderr: "x".repeat(400) }));
  const e = await updateNow().catch((err) => err);
  assert.ok(e.message.length <= WHY_MAX);
  assert.ok(e.message.endsWith(`(see data/${MOD}/update.log)`));
  // A release that isn't newer: a plain answer marked notNewer, which updateNow passes on unlogged
  // (Node's fs/promises has no exists, so updateNow can't get that far here).
  const f = fake();
  const err = await run(f, io, { running: "1.9.0" }).catch((x) => x);
  assert.match(err.message, /not newer/);
  assert.equal(err.notNewer, true);
  assert.ok(before.length < readFileSync(logFile, "utf8").length);
});
