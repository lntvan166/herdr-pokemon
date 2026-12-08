import test from "node:test";
import assert from "node:assert/strict";
import { LAN_RELAY, LAN_MAX_BYTES, CODE_CHARS, newCode, parseCode, topicOf, rng, fighterOf, clampFighter, encodeMsg, decodeMsg, lanMatch, LAN_MAX_TURNS, withLanResult, lanRecordOf, lanErrorText, lanLine, lanPick, lanPlay, lanResultText, LAN_NOBODY } from "../mods/pokemon-herd/lan.js";
import { sparTurns } from "../mods/pokemon-herd/spar.js";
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
  assert.equal(dirty({ ab: "made-up" }).ab, "blaze");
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

// Its ability one of its kind's slots (its form's own, or its Mega's), else its first slot's: a
// stranger's message never gives a Charizard Drizzle or Neutralizing Gas.
test("clampFighter: an ability only of its species', form's or Mega's slots, else its first", () => {
  const ab = (key, a, look = { dex: parseInt(key, 10) }) => clampFighter({ side: side({ key, ab: a }), look }).side.ab;
  assert.equal(ab(6, "solar-power"), "solar-power", "its hidden one");
  assert.equal(ab(6, "drizzle"), "blaze");
  assert.equal(ab(6, "neutralizing-gas"), "blaze");
  assert.equal(ab(6, ""), "blaze");
  assert.equal(ab("6mX", "tough-claws"), "tough-claws", "its Mega's");
  assert.equal(ab("6mX", "blaze"), "blaze");
  assert.equal(ab("6mX", "drought"), "blaze", "Mega Y's, not X's");
  assert.equal(ab("38f0001", "snow-warning", { dex: 38, form: "0001" }), "snow-warning", "Alolan Ninetales' own");
  assert.equal(ab("38f0001", "drought", { dex: 38, form: "0001" }), "snow-cloak", "not Kanto's");
  assert.equal(ab(38, "drought"), "drought");
  assert.equal(ab(493, "multitype"), "multitype");
  assert.equal(ab(493, "delta-stream"), "multitype");
  // (Clamping what's clamped changes nothing.)
  const once = clampFighter({ side: side({ key: 6, ab: "drizzle" }), look: { dex: 6 } });
  assert.deepEqual(clampFighter(once), once);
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
  const big = [6, 150, 26].map((d) => { // (Megas that exist: base-stats.js FORM_BASE)
    const key = `${d}mX`;
    const mv = learnableOf(key).map((x) => x.name).sort((a, b) => b.length - a.length).slice(0, 4);
    return fighterOf({ dex: d, shiny: true, gender: "f", nick: "n".repeat(12) }, key, side({ key, alpha: true, shadow: true, hearts: 5, size: 1.37, effort: 1.05, nature: "brave", moves: mv, ab: "speed-boost", megaAb: megaAbility(key), held: "assault-vest", nfe: true }));
  });
  const text = encodeMsg({ lan: 1, k: "host", ver: "2.46.3", at: Date.now(), name: "N".repeat(20), team: big, seed: 4294967295 });
  assert.ok(Buffer.byteLength(text) < LAN_MAX_BYTES, `${text.length}`);
  assert.ok(decodeMsg(text));
});

// Winner stays: each side's first out; the one that faints goes, its side's next comes in, the
// winner staying with the health it has left; the side out of its three first loses.
test("lanMatch: winner stays, the same on both screens, Math.random never reached", () => {
  const H = team(), G = [fighter(150, {}, { dex: 150 }), fighter(130, {}, { dex: 130 }), fighter(149, {}, { dex: 149 })];
  const real = Math.random;
  Math.random = () => { throw new Error("Math.random reached"); };
  let a, b, c;
  try {
    a = lanMatch(H, G, 7); b = lanMatch(H, G, 7);
    const dirty = (f) => clampFighter({ side: { ...f.side, hearts: 99, effort: 9, ab: "zz", moves: ["Nope"], held: "zz" }, look: f.look });
    c = lanMatch(H.map(dirty), G.map(dirty), 4294967295);
  } finally { Math.random = real; }
  assert.deepEqual(a, b);
  assert.equal(LAN_MAX_TURNS, 50);
  for (const m of [a, c]) {
    assert.ok(m.meetings.length >= 2 && m.meetings.length <= 5, `${m.meetings.length} meetings`);
    assert.ok(["host", "guest"].includes(m.winner));
    assert.ok(m.left >= 1 && m.left <= 3);
    assert.equal("rounds" in m, false);
    assert.equal("score" in m, false);
    // The first meeting: each side's #1, both at full health.
    assert.deepEqual([m.meetings[0].h, m.meetings[0].g], [0, 0]);
    for (let i = 1; i < m.meetings.length; i++) {
      const p = m.meetings[i - 1], q = m.meetings[i];
      const hostStays = p.result.winner === "a" && p.result.hp.a > 0, guestStays = p.result.winner === "b" && p.result.hp.b > 0;
      assert.equal(q.h, hostStays ? p.h : p.h + 1, `meeting ${i}: the host's`);
      assert.equal(q.g, guestStays ? p.g : p.g + 1, `meeting ${i}: the guest's`);
      // The one staying comes back with the health it had left (its first blow taken from there).
      const stay = hostStays ? "a" : guestStays ? "b" : null;
      if (stay) {
        const firstOn = q.result.turns.find((t) => t.move && t.by !== stay && !t.move.status);
        if (firstOn) assert.ok(firstOn.hp <= p.result.hp[stay] + 1e-9, `meeting ${i}: health carried`);
      }
    }
    const last = m.meetings.at(-1);
    assert.equal(m.winner, last.result.winner === "a" ? "host" : "guest");
    const at = m.winner === "host" ? last.h : last.g;
    assert.equal(m.left, Math.max(1, 3 - at - (last.result.hp[last.result.winner] > 0 ? 0 : 1)));
  }
});

// A meeting at the cap: the lower health leaves; an exact tie, the guest's.
test("lanMatch: each meeting's winner by health left, a tie the guest's to leave", () => {
  const S = [0, 1, 2].map(() => fighter(213, {}, { dex: 213 }));
  for (const seed of [1, 2, 3]) {
    const m = lanMatch(S, S, seed);
    for (const { result: r } of m.meetings) assert.equal(r.winner, r.hp.a > r.hp.b ? "a" : r.hp.b > r.hp.a ? "b" : "a");
  }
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
    if (r) for (const f of r.team) { assert.equal("held" in f.side, false); assert.equal("nature" in f.side, false); assert.ok(f.side.ab && f.side.ab !== "__proto__", f.side.ab); /* (its first slot's) */ assert.equal(f.side.moves, null); }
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
  assert.equal(lanLine({ ...room, phase: "playing", opp: { name: "Mai" } }), null, "nothing over the fight");
  assert.deepEqual(lanLine({ ...room, phase: "matched", opp: { name: "Mai" } }, { raid: true }), { text: "Waiting for the raid…", act: null }, "held by a raid");
  assert.equal(lanLine({ ...room, phase: "playing", opp: { name: "Mai" } }, { raid: true }), null);
  assert.deepEqual(lanLine({ ...room, phase: "done", result: "You won · 2 left · vs Mai 5–3" }), { text: "You won · 2 left · vs Mai 5–3", act: null });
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
  assert.equal(host.left, m.left);
  assert.equal(guest.left, m.left);
  assert.equal(host.mine[0].look.dex, 6);
  assert.equal(guest.mine[0].look.dex, 9);
  // Yours as the friend sees it: clamped (hearts past the most play as the most, on both).
  const over = lanPlay({ role: "host", name: "Ann", team: [fighter(6, { hearts: 999 }), ...h.slice(1)], seed: 7, opp: { name: "Bob", team: g } });
  assert.equal(over.mine[0].side.hearts, MAX_HEARTS);
  assert.equal(lanPlay({ role: "host", name: "Ann", team: h, seed: 7 }), null, "nobody came");
  assert.equal(lanPlay({ role: "host", name: "Ann", team: h, seed: 7, opp: { name: "Bob", team: [] } }), null, "no team");
  assert.equal(lanPlay({ role: "host", name: "Ann", team: h, opp: { name: "Bob", team: g } }), null, "no seed");
});

test("lanResultText: who won, how many left standing (a sweep), your record with them", () => {
  assert.equal(lanResultText({ won: true, left: 2 }, "Mai", [5, 3]), "You won · 2 left · vs Mai 5–3");
  assert.equal(lanResultText({ won: false, left: 1 }, "Mai", [5, 4]), "Mai won · 1 left · vs Mai 5–4");
  assert.equal(lanResultText({ won: true, left: 3 }, "Mai", [6, 3]), "You swept 3–0 · vs Mai 6–3");
  assert.equal(lanResultText({ won: false, left: 3 }, "Mai", [5, 5]), "Mai swept 3–0 · vs Mai 5–5");
});

// A Mega key a fighter may have: only one the game's own data knows (the same on every machine,
// base-stats.js FORM_BASE), never one a stranger made up.
test("clampFighter: a Mega that doesn't exist is no fighter", () => {
  for (const key of ["25m", "3mY", "6m", "6mZ"]) assert.equal(clampFighter({ side: side({ key }), look: { dex: parseInt(key, 10) } }), null, key);
  for (const key of ["6mX", "6mY", "3m", "150mY"]) assert.ok(clampFighter({ side: side({ key }), look: { dex: parseInt(key, 10) } }), key);
});

test("a fighter keyed by an Object prototype name is no fighter", async () => {
  const { clampFighter } = await import("../mods/pokemon-herd/lan.js");
  for (const key of ["__proto__", "constructor", "toString", "hasOwnProperty"]) assert.equal(clampFighter({ side: { key }, look: { dex: 6 } }), null, key);
});

test("winner stays: the one still out keeps all it had (stages, status, lock) till it leaves, and its Intimidate is said once", () => {
  const f = (d, ab, moves = null) => clampFighter(fighterOf({ dex: d }, d, { key: d, hearts: 5, size: 1, effort: 1.05, moves, ab, megaAb: null, nfe: false }));
  let checked = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const m = lanMatch([f(130, "intimidate"), f(10, ""), f(13, "")], [f(10, ""), f(11, ""), f(13, "")], seed);
    const gy = m.meetings.filter((x) => x.h === 0);
    if (gy.length < 2) continue;
    assert.deepEqual(gy[0].result.entry.a, ["intimidate"], "in: Intimidate");
    for (const x of gy.slice(1)) assert.deepEqual(x.result.entry.a, [], "still out: not again");
    checked++;
  }
  assert.ok(checked > 0, "a Gyarados that stayed");
  // A Swords Dance kept: what it rose to it still has against the next.
  const sd = sparTurns({ key: 6, moves: ["Swords Dance"] }, { key: 10 }, rng(3), (x) => x, null, { rounds: 1 });
  const atk = sd.stay.a.ab.st.atk;
  assert.ok(atk > 0, "it rose");
  const next = sparTurns({ key: 6, moves: ["Swords Dance"] }, { key: 11 }, rng(4), (x) => x, null, { rounds: 1, stay: { a: sd.stay.a } });
  assert.ok(next.stay.a.ab.st.atk >= atk, "kept, and on from there");
  assert.equal(sd.stay.a.ab.st.atk, atk, "the one handed in isn't changed");
});

test("both start together: LAN_START_MS after the relay took the guest message; the line counts down", async () => {
  const { lanStartAt, LAN_START_MS } = await import("../mods/pokemon-herd/lan.js");
  assert.equal(lanStartAt(1796032711, 5), 1796032711000 + LAN_START_MS);
  assert.equal(lanStartAt(0, 5000), 5000 + LAN_START_MS, "unknown: from now");
  const room = { phase: "matched", opp: { name: "Mai" }, startAt: 100_000 };
  assert.equal(lanLine(room, { now: 91_200 }).text, "Battling Mai in 9s…");
  assert.equal(lanLine(room, { now: 100_000 }).text, "Battling Mai…", "its time: no count");
  assert.equal(lanLine(room, { now: 99_000, raid: true }).text, "Waiting for the raid…");
});

// Winner stays asleep: the next meeting knows it comes in asleep (`statusStart`, its SLP tag on
// the strip from the start), as the meeting before left it; a fresh one comes in with none.
test("winner stays: the one still out comes in with the status it was left with (statusStart)", () => {
  const f = (d, moves = null) => clampFighter(fighterOf({ dex: d }, d, { key: d, hearts: 2, size: 1, effort: 1.02, moves, ab: "", nfe: false }));
  const m = lanMatch([f(3), f(37), f(133)], [f(97, ["Hypnosis", "Confusion"]), f(25), f(448)], 29);
  const [p, q] = m.meetings;
  assert.equal(q.h, p.h, "Venusaur stayed");
  assert.ok(p.result.turns.some((t) => t.by === "b" && t.effect === "slp"), "put to sleep the meeting before");
  assert.deepEqual(q.result.statusStart, { a: "slp", b: null });
  assert.deepEqual(p.result.statusStart, { a: null, b: null }, "both fresh at first");
  for (let i = 1; i < m.meetings.length; i++) {
    const [x, y] = [m.meetings[i - 1], m.meetings[i]];
    if (x.h !== y.h) assert.equal(y.result.statusStart.a, null);
    if (x.g !== y.g) assert.equal(y.result.statusStart.b, null);
  }
});
