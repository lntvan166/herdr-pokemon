import test from "node:test";
import assert from "node:assert/strict";
import { LAN_RELAY, LAN_MAX_BYTES, CODE_CHARS, newCode, parseCode, topicOf, rng, fighterOf, clampFighter, encodeMsg, decodeMsg, lanMatch, withLanResult, lanRecordOf, lanErrorText, lanLine, lanPick, lanPlay, lanResultText, LAN_NOBODY } from "../mods/pokemon-herd/lan.js";
import { MAX_HEARTS } from "../mods/pokemon-herd/picks.js";
import { EFFORT_PER_HEART } from "../mods/pokemon-herd/trainer.js";
import { learnableOf } from "../mods/pokemon-herd/moves.js";
import { megaAbility } from "../mods/pokemon-herd/abilities.js";

const side = (o = {}) => ({ key: 6, alpha: false, shadow: false, hearts: 2, size: 1, effort: 1.02, moves: null, ab: "", megaAb: null, held: undefined, nfe: false, ...o });
const fighter = (key = 6, o = {}, pick = { dex: 6 }) => fighterOf(pick, key, side({ key, ...o }));
const team = () => [fighter(6), fighter(25, {}, { dex: 25 }), fighter(9, {}, { dex: 9 })];

test("room codes", () => {
  assert.equal(LAN_RELAY, "https://ntfy.sh");
  for (let i = 0; i < 1000; i++) { const c = newCode(); assert.equal(c.length, 6); assert.ok([...c].every((ch) => CODE_CHARS.includes(ch))); }
  assert.equal(parseCode(" k7f-2qx "), "K7F2QX");
  assert.equal(parseCode("K7F2Q0"), null);
  assert.equal(parseCode("K7F2Q"), null);
  assert.equal(topicOf("K7F2QX"), "pkmn-lan-k7f2qx");
});

test("rng: seeded, same sequence, in [0,1)", () => {
  const a = rng(42), b = rng(42);
  for (let i = 0; i < 10; i++) { const x = a(); assert.equal(x, b()); assert.ok(x >= 0 && x < 1); }
});

test("clampFighter keeps a stranger's numbers inside the game's", () => {
  const moves = learnableOf(6).map((m) => m.name);
  const dirty = (o) => clampFighter({ side: side({ key: 6, ...o }), look: { dex: 6 } }).side;
  assert.equal(dirty({ hearts: 999 }).hearts, MAX_HEARTS);
  assert.equal(dirty({ effort: 9 }).effort, 1 + 5 * EFFORT_PER_HEART);
  assert.equal(dirty({ size: 3 }).size, 1.5);
  assert.equal(dirty({ size: 0.1 }).size, 0.5);
  assert.equal("nature" in dirty({ nature: "evil" }), false);
  assert.equal(dirty({ nature: "brave" }).nature, "brave");
  assert.equal("held" in dirty({ held: "rare-candy-9000" }), false);
  assert.equal(dirty({ held: "life-orb" }).held, "life-orb");
  assert.equal(dirty({ ab: "made-up" }).ab, "");
  assert.equal(dirty({ ab: "blaze" }).ab, "blaze");
  assert.deepEqual(dirty({ moves: [moves[0], "Nope"] }).moves, [moves[0]]);
  assert.equal(dirty({ moves: moves.slice(0, 9) }).moves.length <= 4, true);
  assert.equal(dirty({ megaAb: "huge-power" }).megaAb, megaAbility(6));
  assert.equal(clampFighter({ side: side({ key: 99999 }), look: { dex: 6 } }), null);
  assert.equal(clampFighter({ side: side({ key: "6mX" }), look: { dex: 6 } }).side.key, "6mX");
  assert.equal(clampFighter({ side: side({ key: "6mX" }), look: { dex: 6 } }).look.mega, "X");
  assert.equal(clampFighter({ side: side({ key: "3m" }), look: { dex: 3 } }).look.mega, "");
  assert.equal(clampFighter(null), null);
});

test("fighterOf: look comes from the pick and key", () => {
  const f = fighterOf({ dex: 6, shiny: true, gender: "m", nick: "Zard" }, "6mY", side({ key: "6mY", alpha: true, size: 1.2 }));
  assert.deepEqual(f.look, { dex: 6, shiny: true, gender: "m", nick: "Zard", alpha: true, size: 1.2, mega: "Y" });
  assert.equal(fighter(6).look.mega, undefined);
});

test("messages: encode/decode is stable and strict", () => {
  const m = { lan: 1, k: "host", ver: "2.46.3", at: 1000, name: "Mai", team: team(), seed: 12345 };
  const back = decodeMsg(encodeMsg(m));
  assert.deepEqual(back, { ...m, team: m.team.map(clampFighter) });
  assert.deepEqual(decodeMsg(encodeMsg(back)), back);
  assert.deepEqual(decodeMsg('{"lan":1,"k":"cancel"}'), { lan: 1, k: "cancel" });
  assert.equal(decodeMsg("{"), null);
  assert.equal(decodeMsg(JSON.stringify({ ...m, lan: 2 })), null);
  assert.equal(decodeMsg(JSON.stringify({ ...m, k: "zzz" })), null);
  assert.equal(decodeMsg(JSON.stringify({ ...m, team: m.team.slice(0, 2) })), null);
  assert.equal(decodeMsg(JSON.stringify({ ...m, team: [...m.team.slice(0, 2), { side: { key: 99999 }, look: {} }] })), null);
  assert.equal(decodeMsg("x".repeat(4000)), null);
  const long = decodeMsg(encodeMsg({ ...m, name: "N".repeat(40), team: m.team.map((f) => ({ ...f, look: { ...f.look, nick: "n".repeat(30) } })) }));
  assert.equal(long.name.length, 20);
  assert.equal(long.team[0].look.nick.length, 12);
});

test("the biggest team fits in one message", () => {
  const big = [6, 3, 9].map((d) => {
    const key = `${d}mX`;
    const mv = learnableOf(key).map((x) => x.name).sort((a, b) => b.length - a.length).slice(0, 4);
    return fighterOf({ dex: d, shiny: true, gender: "f", nick: "n".repeat(12) }, key, side({ key, alpha: true, shadow: true, hearts: 5, size: 1.37, effort: 1.05, nature: "brave", moves: mv, ab: "speed-boost", megaAb: megaAbility(key), held: "assault-vest", nfe: true }));
  });
  const text = encodeMsg({ lan: 1, k: "host", ver: "2.46.3", at: Date.now(), name: "N".repeat(20), team: big, seed: 4294967295 });
  assert.ok(Buffer.byteLength(text) < LAN_MAX_BYTES, `${text.length}`);
  assert.ok(decodeMsg(text));
});

test("lanMatch: same on both screens, 3 rounds, a winner by 2", () => {
  const H = team(), G = [fighter(150, {}, { dex: 150 }), fighter(130, {}, { dex: 130 }), fighter(149, {}, { dex: 149 })];
  const a = lanMatch(H, G, 7), b = lanMatch(H, G, 7);
  assert.deepEqual(a, b);
  assert.equal(a.rounds.length, 3);
  assert.equal(a.score[0] + a.score[1], 3);
  assert.equal(a.winner, a.score[0] >= 2 ? "host" : "guest");
  const dirty = (f) => clampFighter({ side: { ...f.side, hearts: 99, effort: 9, ab: "zz", moves: ["Nope"], held: "zz" }, look: f.look });
  const c = lanMatch(H.map(dirty), G.map(dirty), 4294967295);
  assert.equal(c.score[0] + c.score[1], 3);
});

test("records by trainer name", () => {
  let r = withLanResult({}, "Mai", true);
  r = withLanResult(r, "Mai", false);
  r = withLanResult(r, "Bo", true);
  assert.deepEqual(lanRecordOf(r, "Mai"), [1, 1]);
  assert.deepEqual(lanRecordOf(r, "Bo"), [1, 0]);
  assert.deepEqual(lanRecordOf(r, "Zed"), [0, 0]);
  assert.deepEqual(lanRecordOf(undefined, "Zed"), [0, 0]);
});

test("hardening: strangers' text never throws", () => {
  assert.doesNotThrow(() => decodeMsg('{"lan":1,"k":"cancel","x":"\\ud800"}'));
  assert.equal(decodeMsg("\ud800"), null);
  const ok = { lan: 1, k: "host", ver: "1", at: 1, name: "Mai", team: team(), seed: 1 };
  assert.equal(decodeMsg(JSON.stringify({ ...ok, name: "   " })), null);
  assert.equal(decodeMsg(JSON.stringify({ ...ok, k: "guest", id: "x", name: "" })), null);
  const hostile = [
    { ...ok, team: [null, null, null] },
    { ...ok, team: [1, "a", []] },
    { ...ok, team: ok.team.map((f) => ({ ...f, side: { ...f.side, moves: { 0: "Tackle", length: 1 }, held: "__proto__", nature: "__proto__", ab: "__proto__" } })) },
    { ...ok, team: ok.team.map((f) => ({ ...f, side: { ...f.side, held: "constructor", nature: "constructor", moves: ["__proto__"] }, look: { ...f.look, form: "__proto__", nick: 5 } })) },
    { ...ok, name: { a: 1 }, seed: "x" },
  ];
  for (const h of hostile) {
    let r;
    assert.doesNotThrow(() => { r = decodeMsg(JSON.stringify(h)); });
    if (r) for (const f of r.team) { assert.equal("held" in f.side, false); assert.equal("nature" in f.side, false); assert.equal(f.side.ab, ""); assert.equal(f.side.moves, null); }
  }
});

test("hardening: records under prototype-ish names", () => {
  for (const n of ["__proto__", "constructor", "toString"]) {
    let r = withLanResult({}, n, true);
    r = withLanResult(r, n, false);
    assert.deepEqual(lanRecordOf(r, n), [1, 1]);
    assert.equal(Object.getPrototypeOf(r), Object.prototype);
    assert.deepEqual(lanRecordOf(withLanResult(JSON.parse(JSON.stringify(r)), n, true), n), [2, 1]);
  }
  assert.deepEqual(lanRecordOf({}, "__proto__"), [0, 0]);
  assert.deepEqual(lanRecordOf({}, "constructor"), [0, 0]);
});

// On the strip (main.js): what its line says, by phase and by what went wrong.
test("lanErrorText and lanLine: the strip's words", () => {
  const err = (name, o = {}) => Object.assign(new Error("x"), { name, ...o });
  assert.equal(lanErrorText(err("RoomMissing")), "No room with that code");
  assert.equal(lanErrorText(err("RoomTaken")), "Someone's already in that room");
  assert.equal(lanErrorText(err("RoomCancelled")), "That room was closed");
  assert.equal(lanErrorText(err("VersionMismatch", { mine: "2.47.0", theirs: "2.46.1" })), "You both need the same version (you 2.47.0, them 2.46.1)");
  assert.equal(lanErrorText(err("RelayBusy")), "The relay is busy, try again later");
  assert.equal(lanErrorText(err("RelayTimeout")), "Lost touch with the other side");
  assert.equal(lanErrorText(new TypeError("fetch failed")), "Lost touch with the other side", "the network gone: as good as lost");
  assert.equal(lanErrorText(err("__proto__")), "Lost touch with the other side");
  assert.equal(LAN_NOBODY, "No one came in 10 minutes");
  const room = { role: "host", code: "K7F2QX", phase: "open" };
  assert.deepEqual(lanLine(room), { text: "Opening room…", act: "Cancel" }, "the code only once the room is up");
  assert.deepEqual(lanLine({ ...room, posted: true }), { text: "Waiting · K7F2QX", act: "Cancel" });
  assert.deepEqual(lanLine({ ...room, role: "guest", phase: "joining" }), { text: "Joining K7F2QX…", act: null });
  assert.deepEqual(lanLine({ ...room, phase: "error", error: "That room was closed" }), { text: "That room was closed", act: "OK" });
  assert.deepEqual(lanLine({ ...room, phase: "playing", opp: { name: "Mai" } }), { text: "Battling Mai…", act: null });
  assert.deepEqual(lanLine({ ...room, phase: "done", result: "You won 2–1 · vs Mai 5–3" }), { text: "You won 2–1 · vs Mai 5–3", act: null });
  assert.equal(lanLine(null), null);
  assert.equal(lanLine({ phase: "what" }), null);
});

// A stranger's look, drawn: a form its species doesn't have (even "__proto__") is its plain sprite.
test("lanPick: a look as the strip draws it, safely", () => {
  assert.deepEqual(lanPick({ dex: 37, form: "0001", shiny: true, nick: "Vee" }), { dex: 37, form: "0001", shiny: true, nick: "Vee", mega: "off" });
  for (const form of ["__proto__", "constructor", "0009"]) assert.deepEqual(lanPick({ dex: 37, form }), { dex: 37, mega: "off" }, form);
  assert.deepEqual(lanPick({ dex: 6, mega: "X", size: 1.2, alpha: true }), { dex: 6, alpha: true, size: 1.2, mega: "on", megaKind: "X" });
  assert.deepEqual(lanPick({ dex: 3, mega: "" }), { dex: 3, mega: "on" });
  assert.deepEqual(lanPick({ dex: 25 }), { dex: 25, mega: "off" });
});

// Each screen plays the same match: both teams through decodeMsg (yours too), the host side a.
test("lanPlay: the same match on both screens, each its own result", () => {
  const h = team(), g = [fighter(9, {}, { dex: 9 }), fighter(6), fighter(25, {}, { dex: 25 })];
  const host = lanPlay({ role: "host", name: "Ann", team: h, seed: 7, opp: { name: "Bob", team: g } });
  const guest = lanPlay({ role: "guest", name: "Bob", team: g, seed: 7, opp: { name: "Ann", team: h } });
  const m = lanMatch(decodeMsg(encodeMsg({ lan: 1, k: "host", name: "A", team: h, seed: 7 })).team, decodeMsg(encodeMsg({ lan: 1, k: "guest", name: "B", team: g, id: "x" })).team, 7);
  assert.deepEqual(host.match, m);
  assert.deepEqual(guest.match, m);
  assert.equal(host.won, m.winner === "host");
  assert.equal(guest.won, m.winner === "guest");
  assert.deepEqual(host.score, m.score);
  assert.deepEqual(guest.score, [m.score[1], m.score[0]]);
  assert.equal(host.mine[0].look.dex, 6);
  assert.equal(guest.mine[0].look.dex, 9);
  // Yours as the friend sees it: clamped (hearts past the most play as the most, on both).
  const over = lanPlay({ role: "host", name: "Ann", team: [fighter(6, { hearts: 999 }), ...h.slice(1)], seed: 7, opp: { name: "Bob", team: g } });
  assert.equal(over.mine[0].side.hearts, MAX_HEARTS);
  assert.equal(lanPlay({ role: "host", name: "Ann", team: h, seed: 7 }), null, "nobody came");
  assert.equal(lanPlay({ role: "host", name: "Ann", team: h, seed: 7, opp: { name: "Bob", team: [] } }), null, "no team");
  assert.equal(lanPlay({ role: "host", name: "Ann", team: h, opp: { name: "Bob", team: g } }), null, "no seed");
});

test("lanResultText: who won, the score, your record with them", () => {
  assert.equal(lanResultText({ won: true, score: [2, 1] }, "Mai", [5, 3]), "You won 2–1 · vs Mai 5–3");
  assert.equal(lanResultText({ won: false, score: [0, 2] }, "Mai", [5, 4]), "Mai won 2–0 · vs Mai 5–4");
});
