import test from "node:test";
import assert from "node:assert/strict";
import { LAN_RELAY, LAN_MAX_BYTES, CODE_CHARS, newCode, parseCode, topicOf, rng, fighterOf, clampFighter, encodeMsg, decodeMsg, lanMatch, withLanResult, lanRecordOf } from "../mods/pokemon-herd/lan.js";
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
