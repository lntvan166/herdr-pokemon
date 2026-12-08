// Batch 6 of the abilities: forms and transformations (abilities.js formIn, formMove, formEnd, onHit's
// Disguise / Ice Face / Illusion, onContact's Gulp Missile, keyNow, lookOf); spars seeded (a friend's
// battle's `stay` keeps a form), react.js duel's `looks`, dex.js dressAs drawing a look.
import test from "node:test";
import assert from "node:assert/strict";
import { newSide, onHit, onContact, canStatus, moldOff, works, keyNow, lookOf, formIn, formMove, formEnd, formWeather, gulpAfter, illusionIn, weatherIn } from "../mods/pokemon-herd/abilities.js";
import { pickMove, movesetOf } from "../mods/pokemon-herd/moves.js";
import { statsFull, typesOf, hpAt } from "../mods/pokemon-herd/trainer.js";
import { sparTurns } from "../mods/pokemon-herd/spar.js";
import { duel } from "../mods/pokemon-herd/react.js";
import { dressAs } from "../mods/pokemon-herd/dex.js";

const mv = (type, more = {}) => ({ type, name: more.name ?? "X", physical: more.physical ?? false, stab: false, eff: more.eff ?? 1, crit: false, miss: false, mul: 1, power: more.power ?? 80, ...(more.status ? { status: true } : {}) });
const seeded = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
const noRandom = (fn) => { const real = Math.random; Math.random = () => { throw new Error("Math.random reached"); }; try { return fn(); } finally { Math.random = real; } };
const never = () => { throw new Error("rolled"); };
const at = (ab, key, hp = 1, more = {}) => ({ ...newSide(ab, hp, { key }), ...more });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≉ ${b}`);
const TACKLE = mv("normal", { name: "Tackle", physical: true, power: 40 });
const SWIFT = mv("normal", { name: "Swift", power: 60 });

test("every batch-6 ability works (no 'No effect here'); RKS System not (no Memories)", () => {
  for (const k of ["zen-mode", "stance-change", "schooling", "disguise", "ice-face", "shields-down", "power-construct", "hunger-switch", "gulp-missile", "zero-to-hero", "forecast", "tera-shift", "imposter", "illusion"]) assert.ok(works(k), k);
  assert.ok(!works("rks-system"));
});

test("keyNow and lookOf: its form's key over its own; how a key is drawn", () => {
  const s = at("stance-change", 681);
  assert.equal(keyNow(s), 681);
  assert.deepEqual(lookOf("681f0001"), { dex: 681, form: "0001" });
  assert.deepEqual(lookOf(681), { dex: 681, form: null });
  assert.deepEqual(lookOf("6mX"), { dex: 6, form: null });
  assert.equal(lookOf("774c"), null, "Minior's Core: no sprite");
  assert.deepEqual(statsFull("774c"), [60, 100, 60, 100, 60, 120]);
  assert.deepEqual(typesOf("774c"), ["rock", "flying"]);
});

test("Stance Change: Blade as it uses a damaging move (said), not a status one; a Mega never", () => {
  const s = at("stance-change", 681);
  assert.deepEqual(formMove(s, mv("normal", { name: "Swords Dance", status: true })), []);
  assert.deepEqual(formMove(s, TACKLE), ["stance-change"]);
  assert.equal(keyNow(s), "681f0001");
  assert.deepEqual(s.look, { dex: 681, form: "0001" });
  assert.deepEqual(formMove(s, TACKLE), [], "once");
  assert.deepEqual(formMove(at("stance-change", "681m"), TACKLE), []);
  assert.deepEqual(formMove(at("stance-change"), TACKLE), [], "no key: nothing");
});

test("Zen Mode: half or less at the round's end, Zen (its Fire/Psychic stats); above, back; the Galarian one stays", () => {
  const d = at("zen-mode", 555, 0.5);
  assert.deepEqual(formEnd(d).said, ["zen-mode"]);
  assert.equal(keyNow(d), "555f0001");
  assert.deepEqual(typesOf(keyNow(d)), ["fire", "psychic"]);
  d.hp = 0.6;
  assert.deepEqual(formEnd(d).said, ["zen-mode"]);
  assert.equal(keyNow(d), 555);
  assert.equal(d.look, null, "its own again");
  assert.deepEqual(formEnd(at("zen-mode", "555f0002", 0.2)).said, [], "Galarian: no Zen form here");
  assert.deepEqual(formEnd(at("zen-mode", 555, 0)).said, [], "down: nothing");
});

test("Schooling and Shields Down: by its health, as it comes in and as the round ends", () => {
  const w = at("schooling", 746, 1);
  assert.deepEqual(formIn(w, at("", 25)), ["schooling"]);
  assert.equal(keyNow(w), "746f0001");
  w.hp = 0.25;
  assert.deepEqual(formEnd(w).said, ["schooling"]);
  assert.equal(keyNow(w), 746);
  assert.deepEqual(formIn(at("schooling", 746, 0.2), at("", 25)), [], "a quarter or less: Solo");
  // Minior: Meteor above half (no status), Core at half or less (its stats, no sprite of its own).
  const m = at("shields-down", 774, 1);
  assert.equal(canStatus(m, "par", ["rock", "flying"]), false);
  assert.equal(canStatus(m, "cnf", ["rock", "flying"]), true, "confusion still");
  m.hp = 0.5;
  assert.deepEqual(formEnd(m).said, ["shields-down"]);
  assert.equal(keyNow(m), "774c");
  assert.equal(m.look ?? null, null, "drawn as it was");
  assert.equal(canStatus(m, "par", ["rock", "flying"]), true, "Core: it can be");
});

test("Power Construct: half or less, Complete; its health's share rises as its max HP does", () => {
  const z = at("power-construct", 718, 0.4);
  const out = formEnd(z);
  assert.deepEqual(out.said, ["power-construct"]);
  assert.equal(keyNow(z), "718f0002");
  const h0 = hpAt(statsFull(718)[0]), h1 = hpAt(statsFull("718f0002")[0]);
  near(out.hp, (0.4 * h0 + h1 - h0) / h1);
  near(z.hp, out.hp);
  assert.equal(formEnd(z).hp, undefined, "once");
});

test("Hunger Switch flips each round's end; a Hangry Morpeko's Aura Wheel is Dark (the AI sees it)", () => {
  const m = at("hunger-switch", 877);
  formEnd(m); assert.equal(keyNow(m), "877f0001");
  formEnd(m); assert.equal(keyNow(m), 877);
  const full = pickMove(877, 94, seeded(1), { moves: ["Aura Wheel"] }), hangry = pickMove("877f0001", 94, seeded(1), { moves: ["Aura Wheel"] });
  assert.equal(full.type, "electric");
  assert.equal(hangry.type, "dark");
  assert.equal(hangry.eff, 2, "super effective on Gengar");
});

test("Disguise: the first damaging hit does nothing, an eighth lost, Busted; Mold Breaker gets through", () => {
  const m = at("disguise", 778), a = at("", 6);
  const r = onHit(a, m, TACKLE, {}, never);
  assert.equal(r.mul, 0);
  near(r.chip, 1 / 8);
  assert.ok(r.form && r.said.def.includes("disguise"));
  assert.equal(keyNow(m), "778f0001");
  assert.ok(onHit(a, m, TACKLE, {}, never).mul > 0, "Busted: hit as any");
  const m2 = at("disguise", 778), mb = at("mold-breaker", 6);
  const undo = moldOff(mb, m2, TACKLE);
  try { assert.ok(onHit(mb, m2, TACKLE, {}, never).mul > 0); } finally { undo(); }
  assert.equal(keyNow(m2), 778);
  assert.equal(onHit(a, at("disguise", 778), mv("ghost", { name: "Shadow Ball", eff: 0 }), {}, never).chip, undefined, "nothing to stop");
});

test("Ice Face: a physical hit does nothing, Noice; a special one hits; back as snow starts or coming in in snow", () => {
  const e = at("ice-face", 875), a = at("", 68);
  assert.ok(onHit(a, e, SWIFT, {}, never).mul > 0, "special: no shield");
  const r = onHit(a, e, TACKLE, {}, never);
  assert.equal(r.mul, 0); assert.equal(r.chip, undefined);
  assert.equal(keyNow(e), "875f0001");
  assert.ok(statsFull("875f0001")[5] > statsFull(875)[5], "Noice: faster");
  assert.deepEqual(formEnd(e, null).said, []);
  assert.deepEqual(formEnd(e, "snow").said, ["ice-face"], "snow started");
  assert.equal(keyNow(e), 875);
  onHit(a, e, TACKLE, {}, never);
  assert.deepEqual(formEnd(e, "snow").said, [], "snowing all along: not again");
  const e2 = at("ice-face", 875); e2.formKey = "875f0001";
  assert.deepEqual(formIn(e2, a, "snow"), ["ice-face"], "in, in snow");
});

test("Gulp Missile: Surf catches its prey; hit, the attacker loses a quarter and its Defense (or is paralysed at half or less)", () => {
  const c = at("gulp-missile", 845);
  gulpAfter(c, mv("water", { name: "Hydro Pump" }));
  assert.equal(c.gulp, undefined);
  gulpAfter(c, mv("water", { name: "Surf" }));
  assert.equal(c.gulp, "def");
  const a = at("", 68);
  const oc = onContact(a, c, TACKLE, { landed: true, rnd: never });
  near(oc.gulp, 1 / 4);
  assert.deepEqual(oc.gulpStages, [["def", -1]]);
  assert.equal(a.st.def, -1);
  assert.equal(c.gulp, null, "spat out");
  assert.equal(onContact(a, c, TACKLE, { landed: true, rnd: never }).gulp, undefined);
  const g = at("gulp-missile", 845, 0.4); gulpAfter(g, mv("water", { name: "Dive", physical: true }));
  assert.equal(g.gulp, "par");
  const b = at("", 68);
  const o2 = onContact(b, g, SWIFT, { landed: true, attTypes: ["fighting"], rnd: never });
  assert.equal(o2.attStatus, "par");
  assert.equal(b.status, "par");
  const mg = at("magic-guard", 35); const h = at("gulp-missile", 845); h.gulp = "def";
  assert.equal(onContact(mg, h, TACKLE, { landed: true, rnd: never }).gulp, undefined, "Magic Guard: no chip");
});

test("Zero to Hero, Tera Shift, Forecast as they come in", () => {
  const p = at("zero-to-hero", 964);
  assert.deepEqual(formIn(p, at("", 25)), [], "first time in: Zero");
  p.hero = true;
  assert.deepEqual(formIn(p, at("", 25)), ["zero-to-hero"]);
  assert.equal(keyNow(p), "964f0001");
  const t = at("tera-shift", 1024);
  assert.deepEqual(formIn(t, at("", 25)), ["tera-shift"]);
  assert.equal(keyNow(t), "1024f0001");
  assert.equal(t.ab, "tera-shell");
  const c = at("forecast", 351);
  assert.deepEqual(formIn(c, at("", 25), "rain"), ["forecast"]);
  assert.deepEqual(typesOf(keyNow(c)), ["water"]);
  assert.deepEqual(formWeather(c, "sunny"), ["forecast"]);
  assert.deepEqual(typesOf(keyNow(c)), ["fire"]);
  assert.deepEqual(formEnd(c, weatherIn(null, "sunny", c, at("cloud-nine", 54))).said, ["forecast"], "Cloud Nine: no weather");
  assert.equal(keyNow(c), 351);
  formEnd(c, "snow"); assert.deepEqual(typesOf(keyNow(c)), ["ice"]);
});

test("Imposter: it becomes the other as they meet (its key, look, ability, stages, type)", () => {
  const d = at("imposter", 132), z = at("intimidate", 130, 1, { st: { atk: 1, def: 0, spa: 0, spd: 2, spe: 0 } });
  z.look = { dex: 130, form: null };
  assert.deepEqual(formIn(d, z), ["imposter"]);
  assert.equal(keyNow(d), 130);
  assert.equal(d.ab, "intimidate");
  assert.deepEqual(d.st, z.st);
  assert.notEqual(d.st, z.st, "a copy");
  assert.deepEqual(d.look, { dex: 130, form: null });
  assert.deepEqual(formIn(d, z), [], "once");
  const r = at("imposter", 132), arc = at("multitype", 493, 1, { typeAs: "fire" });
  formIn(r, arc, null, { otherLook: { dex: 493, form: "0006" } });
  assert.equal(r.typeAs, "fire");
  assert.deepEqual(r.look, { dex: 493, form: "0006" });
});

test("Illusion: it looks like another till a damaging hit lands on it; a status move doesn't", () => {
  const z = at("illusion", 571), a = at("", 68);
  illusionIn(z, { dex: 25, form: null });
  assert.deepEqual(z.look, { dex: 25, form: null });
  const r = onHit(a, z, TACKLE, {}, never);
  assert.ok(r.said.def.includes("illusion"));
  assert.equal(z.look, null);
  assert.equal(z.illusion, null);
});

test("dressAs draws a look: another form of its own, or another Pokémon (Imposter)", () => {
  assert.deepEqual(dressAs({ dex: 681, shiny: true }, 0, { dex: 681, form: "0001" }), { dex: 681, shiny: true, form: "0001" });
  assert.deepEqual(dressAs({ dex: 555, form: "0001" }, 0, { dex: 555, form: null }), { dex: 555 });
  assert.deepEqual(dressAs({ dex: 132, abil: 2 }, 0, { dex: 6, form: null }), { dex: 6, abil: 2 });
});

test("spars: Stance Change as it moves, Disguise as the blow lands, Imposter from the start (looks, lookStart); seeded", () => {
  noRandom(() => {
    const ae = sparTurns({ key: 681, ab: "stance-change", moves: ["Shadow Claw"] }, { key: 25, moves: ["Thunder Shock"] }, seeded(5));
    const own = ae.turns.find((t) => t.by === "a" && t.move && !t.move.status);
    assert.deepEqual(own.looks, [{ k: "a", look: { dex: 681, form: "0001" }, when: "move" }]);
    assert.ok(own.abil.includes("stance-change"));
    assert.equal(ae.stay.a.ab.formKey, "681f0001");
    const mi = sparTurns({ key: 778, ab: "disguise" }, { key: 6, moves: ["Flamethrower"] }, seeded(5));
    const first = mi.turns.find((t) => t.by === "b" && t.move && !t.move.miss);
    assert.equal(first.dmg, 0);
    near(first.hp, 7 / 8);
    assert.deepEqual(first.looks, [{ k: "a", look: { dex: 778, form: "0001" }, when: "hit" }]);
    const di = sparTurns({ key: 132, ab: "imposter" }, { key: 6, moves: ["Flamethrower"] }, seeded(5));
    assert.deepEqual(di.lookStart.a, { dex: 6, form: null });
    assert.deepEqual(di.entry.a, ["imposter"]);
    assert.ok(di.turns.filter((t) => t.by === "a" && t.move).every((t) => (t.move.base ?? t.move.name) === "Flamethrower"), "the other's moves (risen now and then, as any)");
    // Hunger Switch: Hangry after the first round: its Aura Wheel Dark.
    const mo = sparTurns({ key: 877, ab: "hunger-switch", moves: ["Aura Wheel"] }, { key: 143, moves: ["Rest"] }, seeded(2));
    const aw = mo.turns.filter((t) => t.by === "a" && t.move?.name === "Aura Wheel").map((t) => t.move.type);
    assert.deepEqual(aw.slice(0, 2), ["electric", "dark"]);
    // The same seed, the same spar (the friend's battle replays it on both screens).
    for (const [A, B] of [[{ key: 681, ab: "stance-change" }, { key: 6 }], [{ key: 778, ab: "disguise" }, { key: 448 }], [{ key: 132, ab: "imposter" }, { key: 149 }], [{ key: 746, ab: "schooling" }, { key: 25 }],
      [{ key: 555, ab: "zen-mode" }, { key: 130 }], [{ key: 875, ab: "ice-face" }, { key: 68 }], [{ key: 845, ab: "gulp-missile", moves: ["Surf"] }, { key: 68 }], [{ key: 351, ab: "forecast" }, { key: 25 }], [{ key: 774, ab: "shields-down" }, { key: 9 }], [{ key: 1024, ab: "tera-shift" }, { key: 445 }]]) {
      for (const sd of [1, 2, 3]) assert.deepEqual(sparTurns(A, B, seeded(sd), (m) => m, "rain"), sparTurns(A, B, seeded(sd), (m) => m, "rain"));
    }
  });
});

test("spars: Zen Mode at the round's end; Power Construct's health; Gulp Missile; a friend's battle keeps a Busted one Busted", () => {
  noRandom(() => {
    const z = sparTurns({ key: 555, ab: "zen-mode" }, { key: 143, moves: ["Rest"] }, seeded(4), (m) => m, null, { hp: { a: 0.4, b: 1 } });
    const end = z.turns.find((t) => t.looks?.some((l) => l.when === "end"));
    assert.deepEqual(end.looks.find((l) => l.k === "a").look, { dex: 555, form: "0001" });
    assert.equal(z.stay.a.ab.formKey, "555f0001");
    const pc = sparTurns({ key: 718, ab: "power-construct", moves: ["Protect"] }, { key: 143, moves: ["Rest"] }, seeded(4), (m) => m, null, { hp: { a: 0.4, b: 1 } });
    const done = pc.turns.flatMap((t) => t.ends ?? []).find((e) => e.e === "complete");
    assert.ok(done && done.hp > 0.4, JSON.stringify(done));
    const cr = sparTurns({ key: 845, ab: "gulp-missile", moves: ["Surf"] }, { key: 68, moves: ["Close Combat"] }, seeded(9));
    const spat = cr.turns.find((t) => t.more?.some((x) => x.e === "gulp"));
    assert.ok(spat, "spat at it");
    assert.ok(spat.abil.includes("gulp-missile"));
    // A friend's battle: the one still out comes in Busted (its Disguise gone).
    const r1 = sparTurns({ key: 778, ab: "disguise", moves: ["Shadow Claw"] }, { key: 6, moves: ["Flamethrower"] }, seeded(5), (m) => m, null, { rounds: 1 });
    assert.equal(r1.stay.a.ab.formKey, "778f0001");
    const r2 = sparTurns({ key: 778, ab: "disguise", moves: ["Shadow Claw"] }, { key: 6, moves: ["Flamethrower"] }, seeded(6), (m) => m, null, { hp: r1.hp, stay: { a: r1.stay.a } });
    assert.deepEqual(r2.lookStart.a, { dex: 778, form: "0001" });
    const tb = r2.turns.find((t) => t.by === "b" && t.move && !t.move.miss);
    assert.ok(tb.dmg > 0, "no Disguise left");
  });
});

test("duel: a form's look timed (as it moves, as the blow lands, as the round ends)", () => {
  const S = { has: new Set(["Attack", "SpAttack", "Hurt", "Dance"]), msOf: () => 600, icon: "⭐" };
  const a = { x: 100 }, b = { x: 200 };
  const fight = [1, 2, 3, 4, 5, 6, 7, 8].map((sd) => sparTurns({ key: 681, ab: "stance-change", moves: ["Shadow Claw"] }, { key: 778, ab: "disguise", moves: ["Swords Dance"] }, seeded(sd))).find((f) => f.turns.some((t) => t.by === "a" && t.move && !t.move.miss));
  duel(a, b, S, S, 0, fight);
  const shot = a.react.shots.find((s) => !s.move.status);
  const blade = (a.react.looks ?? []).find((l) => l.look?.form === "0001");
  assert.ok(blade && blade.at < shot.at, "Blade before its move flies");
  const busted = (b.react.looks ?? []).find((l) => l.look?.form === "0001");
  assert.ok(busted, "Busted");
  assert.ok(a.react.shots.some((s) => s.until === busted.at), "as the blow lands");
});
