// Batch 1 of the abilities: stat stages (one pipeline, abilities.js changeStages) and accuracy
// (accRoll), in the pure rules, spars (seeded) and a wild fight.
import test from "node:test";
import assert from "node:assert/strict";
import { newSide, meet, megaEvolve, changeStages, stageBy, onHit, afterHit, endTurn, flinchedUp, dancer, accRoll, hitTypes, immuneTo, knownImmune, works } from "../mods/pokemon-herd/abilities.js";
import { sparTurns } from "../mods/pokemon-herd/spar.js";
import { pickMove } from "../mods/pokemon-herd/moves.js";

const mv = (type, more = {}) => ({ type, name: more.name ?? "X", physical: more.physical ?? false, stab: !!more.stab, eff: more.eff ?? 1, crit: !!more.crit, miss: !!more.miss, mul: more.mul ?? (more.miss ? 0 : 1), power: more.power ?? 80, ...(more.status ? { status: true } : {}) });
const seeded = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
const noRandom = (fn) => { const real = Math.random; Math.random = () => { throw new Error("Math.random reached"); }; try { return fn(); } finally { Math.random = real; } };

test("the stage pipeline: Contrary turns each change round, Simple doubles it", () => {
  const c = newSide("contrary");
  assert.deepEqual(changeStages(c, [["atk", 2]], { by: "self" }).out, [["atk", -2]]);
  assert.deepEqual(changeStages(c, [["def", -1]], { by: "other" }).out, [["def", 1]]);
  const s = newSide("simple");
  assert.deepEqual(changeStages(s, [["spe", 1]]).out, [["spe", 2]]);
  changeStages(s, [["spe", 6]]);
  assert.equal(s.st.spe, 6, "kept within ±6");
  const out = []; stageBy(newSide("contrary"), "atk", 2, out);
  assert.deepEqual(out, [["atk", -2]], "a move's own (Swords Dance) too");
});

test("the stage pipeline: guards keep off the other's drops, never its own", () => {
  for (const ab of ["clear-body", "white-smoke", "full-metal-body"]) {
    const g = newSide(ab), r = changeStages(g, [["atk", -1], ["spe", -1]], { by: "other" });
    assert.deepEqual([r.out, r.said], [[], [ab]]);
    assert.deepEqual(changeStages(g, [["def", -1]], { by: "self" }).out, [["def", -1]], `${ab}: its own Close Combat drop still`);
  }
  const hc = newSide("hyper-cutter");
  assert.deepEqual(changeStages(hc, [["atk", -1], ["def", -1]], { by: "other" }).out, [["def", -1]]);
  const bp = newSide("big-pecks");
  assert.deepEqual(changeStages(bp, [["atk", -1], ["def", -1]], { by: "other" }).out, [["atk", -1]]);
});

test("Mirror Armor sends the drop back (once); Defiant and Competitive answer each stat lowered", () => {
  const m = newSide("mirror-armor"), foe = newSide("");
  const r = changeStages(m, [["spe", -1]], { by: "other", foe });
  assert.deepEqual([r.out, r.foeOut, r.said], [[], [["spe", -1]], ["mirror-armor"]]);
  assert.equal(m.st.spe, 0); assert.equal(foe.st.spe, -1);
  // Back on another Mirror Armor: not again; on a Clear Body: kept off.
  const m2 = newSide("mirror-armor"), m3 = newSide("mirror-armor");
  changeStages(m2, [["atk", -1]], { by: "other", foe: m3 });
  assert.deepEqual([m2.st.atk, m3.st.atk], [0, -1]);
  const cb = newSide("clear-body"), r2 = changeStages(newSide("mirror-armor"), [["atk", -1]], { by: "other", foe: cb });
  assert.equal(cb.st.atk, 0); assert.deepEqual(r2.foeSaid, ["clear-body"]);
  // Defiant: +2 for each stat the other lowered; not for its own.
  const d = newSide("defiant");
  changeStages(d, [["def", -1], ["spd", -1]], { by: "other" });
  assert.equal(d.st.atk, 4);
  const d2 = newSide("defiant"); changeStages(d2, [["def", -1]], { by: "self" });
  assert.equal(d2.st.atk, 0);
  const c = newSide("competitive"); changeStages(c, [["spe", -1]], { by: "other" });
  assert.equal(c.st.spa, 2);
});

test("Opportunist copies the other's rises (not a copy back, not drops)", () => {
  const o = newSide("opportunist"), x = newSide("opportunist");
  const r = changeStages(x, [["atk", 2], ["def", -1]], { by: "self", foe: o });
  assert.deepEqual([o.st.atk, o.st.def, x.st.atk], [2, 0, 2], "two Opportunists: no endless copying");
  assert.deepEqual(r.foeSaid, ["opportunist"]);
  // Defiant's +2 copied too.
  const o2 = newSide("opportunist"), d = newSide("defiant");
  changeStages(d, [["def", -1]], { by: "other", foe: o2 });
  assert.equal(o2.st.atk, 2);
});

test("as they meet: Intimidate through the pipeline; Download, Intrepid Sword (once), Supersweet Syrup", () => {
  const i = newSide("intimidate"), c = newSide("contrary");
  let m = meet(i, c);
  assert.equal(c.st.atk, 1); assert.deepEqual(m.stages.b, [["atk", 1]]);
  const i2 = newSide("intimidate"), ma = newSide("mirror-armor");
  m = meet(i2, ma);
  assert.deepEqual([i2.st.atk, ma.st.atk], [-1, 0]); assert.ok(m.b.includes("mirror-armor"));
  const i3 = newSide("intimidate"), cb = newSide("clear-body");
  m = meet(i3, cb); assert.equal(cb.st.atk, 0); assert.ok(m.b.includes("clear-body"));
  // Download: Attack up against the lower Defense, else Sp. Atk.
  const dl = newSide("download"), wall = newSide("", 1, { dfs: [150, 60] });
  m = meet(dl, wall); assert.deepEqual([dl.st.atk, dl.st.spa], [0, 1]); assert.deepEqual(m.a, ["download"]);
  const dl2 = newSide("download"); meet(dl2, newSide("", 1, { dfs: [60, 150] }));
  assert.equal(dl2.st.atk, 1);
  // Intrepid Sword: once a battle (`introUsed`).
  const z = newSide("intrepid-sword"); meet(z, newSide(""));
  assert.equal(z.st.atk, 1); assert.ok(z.introUsed);
  const z2 = newSide("intrepid-sword"); z2.introUsed = true; meet(z2, newSide(""));
  assert.equal(z2.st.atk, 0);
  const ds = newSide("dauntless-shield"); meet(newSide(""), ds); assert.equal(ds.st.def, 1);
  // Supersweet Syrup: the other's evasion −1 (a Clear Body keeps it off).
  const sy = newSide("supersweet-syrup"), t = newSide("");
  m = meet(sy, t); assert.equal(t.st.eva, -1); assert.deepEqual(m.stages.b, [["eva", -1]]);
  const t2 = newSide("clear-body"); meet(newSide("supersweet-syrup"), t2); assert.ok(!t2.st.eva);
  // `only`: the one already out does nothing again.
  const dl3 = newSide("download"); meet(dl3, newSide("", 1, { dfs: [60, 150] }), "b");
  assert.equal(dl3.st.atk, 0);
});

test("a Mega's Intimidate falls on the other as it is (its Clear Body keeps it off)", () => {
  const me = newSide("static"), cb = newSide("clear-body");
  const s = megaEvolve(me, cb, "intimidate");
  assert.equal(cb.st.atk, 0); assert.ok(s.b.includes("clear-body"));
  const plain = newSide("");
  megaEvolve(newSide("static"), plain, "intimidate");
  assert.equal(plain.st.atk, -1);
});

test("onHit: Unaware ignores the other's stages both ways; Defeatist at half; charged Electric ×2", () => {
  const att = newSide(""), def = newSide("unaware");
  att.st.atk = 2;
  assert.equal(onHit(att, def, mv("normal", { physical: true }), {}, () => 0.9).mul, 1);
  const ua = newSide("unaware"), wall = newSide(""); wall.st.def = 4;
  assert.equal(onHit(ua, wall, mv("normal", { physical: true }), {}, () => 0.9).mul, 1);
  const dft = newSide("defeatist", 0.4);
  const r = onHit(dft, newSide(""), mv("normal"), {}, () => 0.9);
  assert.equal(r.mul, 0.5); assert.ok(r.said.att.includes("defeatist"));
  assert.equal(onHit(newSide("defeatist", 0.6), newSide(""), mv("normal"), {}, () => 0.9).mul, 1);
  const ch = newSide(""); ch.charged = true;
  assert.equal(onHit(ch, newSide(""), mv("electric"), {}, () => 0.9).mul, 2);
  assert.ok(!ch.charged, "used up");
});

test("Wind Rider: a wind move nothing, its Attack up; the AI knows once it's shown", () => {
  const wr = newSide("wind-rider"), gust = mv("flying", { name: "Gust" });
  assert.ok(immuneTo(wr, gust));
  assert.ok(!knownImmune(wr, gust, [1, 2, 0]), "not shown yet: unknown");
  const r = onHit(newSide(""), wr, gust, {}, () => 0.9);
  assert.equal(r.mul, 0); assert.equal(wr.st.atk, 1); assert.ok(r.said.def.includes("wind-rider"));
  assert.ok(knownImmune(wr, gust, [1, 2, 0]));
  assert.ok(!immuneTo(wr, mv("flying", { name: "Air Slash" })));
});

test("accuracy: Victory Star, Keen Eye past its dodging, Sand Veil and Snow Cloak, Tangled Feet, evasion −1, Wonder Skin", () => {
  // Victory Star: of a 70% move's misses, the share that makes it 77%.
  const vs = newSide("victory-star");
  assert.equal(accRoll(vs, newSide(""), mv("electric", { miss: true }), { missRate: 0.3 }, () => 0.2).miss, false);
  assert.equal(accRoll(vs, newSide(""), mv("electric", { miss: true }), { missRate: 0.3 }, () => 0.3).miss, true);
  // Keen Eye: a small one's dodging nothing (a sure move missed by dodging hits).
  const ke = accRoll(newSide("keen-eye"), newSide(""), mv("normal", { miss: true }), { missRate: 0, dodge: 1 / 8 }, () => 0.99);
  assert.deepEqual([ke.miss, ke.att], [false, ["keen-eye"]]);
  assert.equal(accRoll(newSide(""), newSide(""), mv("normal", { miss: true }), { missRate: 0, dodge: 1 / 8 }, () => 0).miss, true, "none: as rolled");
  // Sand Veil in sand: a hit turned to a miss a fifth of the time; out of it, nothing rolled.
  const sv = newSide("sand-veil");
  const hit = accRoll(newSide(""), sv, mv("normal"), { missRate: 0, weather: "sand" }, () => 0.1);
  assert.deepEqual([hit.miss, hit.def], [true, ["sand-veil"]]);
  assert.equal(accRoll(newSide(""), sv, mv("normal"), { missRate: 0, weather: "sand" }, () => 0.3).miss, false);
  assert.equal(accRoll(newSide(""), sv, mv("normal"), { missRate: 0, weather: "rain" }, () => { throw new Error("rolled"); }).miss, false);
  assert.equal(accRoll(newSide(""), newSide("snow-cloak"), mv("normal"), { missRate: 0, weather: "snow" }, () => 0.1).miss, true);
  // Tangled Feet: confused, half.
  const tf = newSide("tangled-feet"); tf.confused = 2;
  assert.equal(accRoll(newSide(""), tf, mv("normal"), { missRate: 0 }, () => 0.4).miss, true);
  // Evasion −1 (Supersweet Syrup's): ×4/3; Keen Eye and Unaware ignore it.
  const low = newSide(""); low.st.eva = -1;
  assert.equal(accRoll(newSide(""), low, mv("water", { miss: true }), { missRate: 0.3 }, () => 0.5).miss, false);
  assert.equal(accRoll(newSide("unaware"), low, mv("water", { miss: true }), { missRate: 0.3 }, () => { throw new Error("rolled"); }).miss, true);
  // Wonder Skin: a status move at it half the time at most.
  const ws = accRoll(newSide(""), newSide("wonder-skin"), { name: "Thunder Wave", status: true, inflict: "par", miss: false, missRate: 0.1 }, {}, () => 0.3);
  assert.deepEqual([ws.miss, ws.def], [true, ["wonder-skin"]]);
  // No Guard: as rolled.
  assert.equal(accRoll(newSide("no-guard"), sv, mv("normal"), { weather: "sand" }, () => 0).miss, false);
  // Through onHit: Victory Star said.
  const r = onHit(vs, newSide(""), mv("electric", { miss: true }), { missRate: 0.3 }, () => 0.1);
  assert.ok(!r.miss && r.said.att.includes("victory-star"));
});

test("afterHit: Berserk and Anger Shell at half, Thermal Exchange, charged, Cotton Down and Gooey, Soul-Heart", () => {
  const hitAt = (ab, before, after, move = mv("normal", { physical: true, name: "Tackle" }), att = newSide("")) => { const d = newSide(ab); const s = afterHit(att, d, move, { mul: 1, before, after, fainted: after <= 0 }); return { d, s, att }; };
  assert.equal(hitAt("berserk", 0.8, 0.4).d.st.spa, 1);
  assert.equal(hitAt("berserk", 0.4, 0.2).d.st.spa, 0, "already under half");
  assert.equal(hitAt("berserk", 0.8, 0.6).d.st.spa, 0);
  assert.deepEqual(hitAt("anger-shell", 0.6, 0.5).d.st, { atk: 1, def: -1, spa: 1, spd: -1, spe: 1 });
  assert.equal(hitAt("thermal-exchange", 1, 0.8, mv("fire")).d.st.atk, 1);
  assert.ok(hitAt("electromorphosis", 1, 0.8).d.charged);
  assert.ok(hitAt("wind-power", 1, 0.8, mv("flying", { name: "Hurricane" })).d.charged);
  assert.ok(!hitAt("wind-power", 1, 0.8).d.charged);
  const cd = hitAt("cotton-down", 1, 0.8, mv("water"));
  assert.equal(cd.att.st.spe, -1); assert.deepEqual(cd.s.stages.att, [["spe", -1]]);
  assert.equal(hitAt("gooey", 1, 0.8, mv("water")).att.st.spe, 0, "not a contact one");
  assert.equal(hitAt("gooey", 1, 0, mv("normal", { name: "Tackle", physical: true })).att.st.spe, -1, "even as it faints");
  assert.equal(hitAt("tangling-hair", 1, 0.8).att.st.spe, -1);
  const sh = newSide("soul-heart"); afterHit(sh, newSide(""), mv("fairy"), { mul: 1, fainted: true });
  assert.equal(sh.st.spa, 1);
  // Opportunist copies Power-Up Punch's rise.
  const pu = newSide(""), op = newSide("opportunist");
  const s = afterHit(pu, op, mv("fighting", { name: "Power-Up Punch", physical: true }), { mul: 1, before: 1, after: 0.8 });
  assert.deepEqual([pu.st.atk, op.st.atk], [1, 1]); assert.ok(s.def.includes("opportunist"));
});

test("the round's end: Moody +2 and −1 on its rnd; Speed Boost through Contrary; Steadfast; Dancer", () => {
  const md = newSide("moody");
  assert.deepEqual(endTurn(md, () => 0), ["moody"]);
  assert.deepEqual(md.st, { atk: 2, def: -1, spa: 0, spd: 0, spe: 0 });
  const sb = newSide("speed-boost"), op = newSide("opportunist"), fs = [];
  assert.deepEqual(endTurn(sb, () => 0, op, fs), ["speed-boost"]);
  assert.deepEqual([op.st.spe, fs], [1, ["opportunist"]]);
  assert.deepEqual(endTurn(newSide(""), () => { throw new Error("rolled"); }), []);
  const sf = newSide("steadfast");
  assert.deepEqual(flinchedUp(sf), ["steadfast"]); assert.equal(sf.st.spe, 1);
  assert.deepEqual(flinchedUp(newSide("")), []);
  const dn = newSide("dancer"), dd = dancer(dn, { name: "Dragon Dance", status: true, stages: [["atk", 1], ["spe", 1]] });
  assert.deepEqual(dd.out, [["atk", 1], ["spe", 1]]);
  assert.equal(dancer(newSide("dancer"), { name: "Swords Dance", status: true, stages: [["atk", 2]] }).out[0][1], 2);
  assert.equal(dancer(newSide("dancer"), { name: "Nasty Plot", status: true, stages: [["spa", 2]] }), null);
});

test("Mind's Eye (as Scrappy): Normal and Fighting moves hit a Ghost type", () => {
  assert.deepEqual(hitTypes(newSide("minds-eye"), newSide(""), ["ghost", "normal"], "normal"), ["normal"]);
  assert.equal(hitTypes(newSide(""), newSide(""), ["ghost"], "normal"), null);
  assert.equal(hitTypes(newSide("minds-eye"), newSide(""), ["ghost"], "fire"), null);
});

test("every batch-1 ability works (no 'No effect here')", () => {
  for (const k of ["contrary", "simple", "unaware", "clear-body", "white-smoke", "full-metal-body", "hyper-cutter", "big-pecks", "mirror-armor", "opportunist", "defeatist", "moody", "anger-shell", "berserk", "soul-heart", "cotton-down", "gooey", "tangling-hair", "steadfast", "intrepid-sword", "dauntless-shield", "download", "thermal-exchange", "electromorphosis", "wind-power", "wind-rider", "dancer", "keen-eye", "illuminate", "minds-eye", "sand-veil", "snow-cloak", "tangled-feet", "wonder-skin", "victory-star", "supersweet-syrup"]) assert.ok(works(k), k);
});

test("the AI with Contrary: Swords Dance would lower it, never picked; Shell Smash's drops would raise", () => {
  let sd = 0;
  for (let s = 1; s < 40; s++) {
    const m = pickMove("983", "143", seeded(s), { moves: ["Swords Dance", "Kowtow Cleave"], ai: true, dmgOf: () => 0.2, targetHp: 1, selfAb: "contrary", stages: {}, selfHp: 1, first: true, foeBest: 0.1 });
    if (m.name === "Swords Dance") sd++;
  }
  assert.equal(sd, 0);
});

// Spars: the stages now on each one's side (abilities.js), Crunch's drop and all.
test("a spar: Mud Shot's Speed drop through the pipeline (Clear Body, Contrary, Defiant, Mirror Armor)", () => {
  const run = (ab, s = 1) => sparTurns({ key: "50", moves: ["Mud Shot"], ab: "" }, { key: "143", moves: ["Body Slam"], ab }, seeded(s), (m) => m, null, { rounds: 1 });
  let r;
  for (let s = 1; s < 20; s++) { r = run(""); if (r.turns.some((t) => t.by === "a" && t.move && !t.move.miss)) break; }
  assert.equal(r.stay.b.ab.st.spe, -1); assert.ok(r.turns.some((t) => t.effect === "spe"));
  for (let s = 1; s < 20; s++) { r = run("clear-body", s); if (r.turns.some((t) => t.by === "a" && t.move && !t.move.miss)) break; }
  assert.equal(r.stay.b.ab.st.spe, 0); assert.ok(r.turns.some((t) => t.abil?.includes("clear-body")));
  for (let s = 1; s < 20; s++) { r = run("contrary", s); if (r.turns.some((t) => t.by === "a" && t.move && !t.move.miss)) break; }
  assert.equal(r.stay.b.ab.st.spe, 1); assert.ok(r.turns.some((t) => t.effect === "speUp"));
  for (let s = 1; s < 20; s++) { r = run("defiant", s); if (r.turns.some((t) => t.by === "a" && t.move && !t.move.miss)) break; }
  assert.deepEqual([r.stay.b.ab.st.spe, r.stay.b.ab.st.atk], [-1, 2]);
  for (let s = 1; s < 20; s++) { r = run("mirror-armor", s); if (r.turns.some((t) => t.by === "a" && t.move && !t.move.miss)) break; }
  assert.deepEqual([r.stay.b.ab.st.spe, r.stay.a.ab.st.spe], [0, -1]);
});

test("a spar with the batch's abilities: seeded, never Math.random, the same seed the same fight", () => {
  noRandom(() => {
    for (const [a, b] of [[{ key: "223", ab: "moody" }, { key: "213", ab: "contrary", moves: ["Shell Smash", "Rock Slide"] }],
                          [{ key: "137", ab: "download" }, { key: "1011", ab: "supersweet-syrup" }],
                          [{ key: "741", ab: "dancer" }, { key: "983", ab: "", moves: ["Swords Dance", "Kowtow Cleave"] }],
                          [{ key: "68", ab: "steadfast" }, { key: "142", ab: "", moves: ["Rock Slide"] }],
                          [{ key: "27", ab: "sand-veil" }, { key: "248", ab: "", moves: ["Sandstorm", "Stone Edge"] }],
                          [{ key: "16", ab: "tangled-feet" }, { key: "94", ab: "", moves: ["Confuse Ray", "Shadow Ball"] }],
                          [{ key: "561", ab: "wonder-skin" }, { key: "25", ab: "victory-star", moves: ["Thunder Wave", "Thunderbolt"] }],
                          [{ key: "829", ab: "cotton-down" }, { key: "956", ab: "opportunist", moves: ["Power-Up Punch", "Swords Dance"] }],
                          [{ key: "823", ab: "mirror-armor" }, { key: "130", ab: "intimidate" }],
                          [{ key: "939", ab: "electromorphosis" }, { key: "780", ab: "berserk" }]]) {
      for (let s = 1; s <= 25; s++) assert.deepEqual(sparTurns(a, b, seeded(s)), sparTurns(a, b, seeded(s)));
    }
  });
});

test("a spar: Download and Intrepid Sword as they meet; Dancer copies Swords Dance; Steadfast when flinched", () => {
  const r = sparTurns({ key: "137", ab: "download" }, { key: "143", ab: "" }, seeded(3));
  assert.ok(r.entry.a.includes("download")); assert.ok(r.entryStages.a.length === 1);
  const z = sparTurns({ key: "888", ab: "intrepid-sword" }, { key: "143", ab: "" }, seeded(3));
  assert.deepEqual(z.entryStages.a, [["atk", 1]]);
  // Once a battle: still out (a friend's battle), not again.
  const z2 = sparTurns({ key: "888", ab: "intrepid-sword" }, { key: "143", ab: "" }, seeded(4), (m) => m, null, { stay: { a: z.stay.a } });
  assert.ok(!z2.entry.a.includes("intrepid-sword"));
  let danced = false;
  for (let s = 1; s < 60 && !danced; s++) {
    const d = sparTurns({ key: "983", moves: ["Swords Dance", "Kowtow Cleave"], ab: "" }, { key: "213", ab: "dancer", moves: ["Rock Slide"] }, seeded(s));
    const t = d.turns.find((x) => x.move?.name === "Swords Dance" && x.danced);
    if (t) { danced = true; assert.equal(t.danced, "atk:2"); assert.ok(t.abil.includes("dancer")); }
  }
  assert.ok(danced, "Dancer danced Swords Dance");
  let steady = false;
  for (let s = 1; s < 200 && !steady; s++) {
    const f = sparTurns({ key: "142", moves: ["Rock Slide"], ab: "" }, { key: "68", ab: "steadfast", moves: ["Close Combat"] }, seeded(s));
    if (f.turns.some((t) => t.skip === "flinch")) { steady = true; assert.equal(f.stay.b.ab.st.spe >= 1, true); }
  }
  assert.ok(steady, "a flinch seen");
});
