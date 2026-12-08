// Batch 2 of the abilities: statuses, touching and being hit (abilities.js canStatus, onContact,
// selfHurt, roundEnd), in the pure rules, spars (seeded) and a wild fight.
import test from "node:test";
import assert from "node:assert/strict";
import { newSide, onHit, onContact, selfHurt, roundEnd, canStatus, statusSkip, statusMoveAt, knownImmune, immuneTo, drainSign, debrisIn, seenStatus, badDreams, powerNow, moveFails, charmGender, loveSkip, puppet, works, contact, afterHit } from "../mods/pokemon-herd/abilities.js";
import { sparTurns } from "../mods/pokemon-herd/spar.js";
import { pickMove } from "../mods/pokemon-herd/moves.js";

const mv = (type, more = {}) => ({ type, name: more.name ?? "X", physical: more.physical ?? false, stab: !!more.stab, eff: more.eff ?? 1, crit: !!more.crit, miss: !!more.miss, mul: more.mul ?? (more.miss ? 0 : 1), power: more.power ?? 80, ...(more.status ? { status: true } : {}), ...(more.inflict ? { inflict: more.inflict } : {}) });
const seeded = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
const noRandom = (fn) => { const real = Math.random; Math.random = () => { throw new Error("Math.random reached"); }; try { return fn(); } finally { Math.random = real; } };
const lo = () => 0.01, hi = () => 0.99;
const side = (ab, more = {}) => ({ ...newSide(ab), ...more });

test("every batch-2 ability works (no 'No effect here')", () => {
  for (const k of ["insomnia", "vital-spirit", "sweet-veil", "overcoat", "pastel-veil", "damp", "comatose", "soundproof", "shed-skin", "hydration",
    "early-bird", "leaf-guard", "cute-charm", "aroma-veil", "shield-dust", "effect-spore", "poison-touch", "toxic-chain", "poison-puppeteer",
    "toxic-boost", "flare-boost", "merciless", "corrosion", "magic-bounce", "good-as-gold", "cursed-body", "rough-skin", "iron-barbs",
    "aftermath", "innards-out", "liquid-ooze", "long-reach", "mummy", "lingering-aroma", "wandering-spirit", "perish-body", "spicy-spray", "toxic-debris"]) assert.ok(works(k), k);
});

test("canStatus: Leaf Guard in the sun, Corrosion on a Steel type, Soundproof on a sound move", () => {
  assert.equal(canStatus(side("leaf-guard"), "brn", [], null, { weather: "sunny" }), false);
  assert.equal(canStatus(side("leaf-guard"), "brn", [], null, { weather: "rain" }), true);
  assert.equal(canStatus(side(""), "psn", ["steel"]), false);
  assert.equal(canStatus(side(""), "psn", ["steel"], "Toxic", { by: side("corrosion") }), true);
  assert.equal(canStatus(side(""), "brn", ["fire"], null, { by: side("corrosion") }), false, "poison only");
  assert.equal(canStatus(side("soundproof"), "slp", [], "Sing"), false);
  assert.equal(moveFails({ name: "Rest" }, { selfAb: "leaf-guard", weather: "sunny", selfHp: 0.5 }), "rest");
});

test("Early Bird: its sleep counted down twice as fast", () => {
  const turns = (ab, n) => { const s = { ...side(ab), status: "slp", sleep: n }; let lost = 0; while (statusSkip(s) === "slp") lost++; return lost; };
  assert.deepEqual([1, 2, 3].map((n) => turns("", n)), [1, 2, 3]);
  assert.deepEqual([1, 2, 3].map((n) => turns("early-bird", n)), [0, 1, 1]);
  assert.equal(turns("early-bird", 2), 1, "Rest's two: one");
});

test("Static and the like, Effect Spore: touched, a status on the one that hit; Long Reach never touches", () => {
  const a = side(""), r = onContact(a, side("static"), { name: "Tackle" }, { landed: true, rnd: lo });
  assert.deepEqual([r.attStatus, a.status, r.said.def], ["par", "par", ["static"]]);
  assert.equal(onContact(side(""), side("static"), { name: "Flamethrower" }, { landed: true, rnd: lo }).attStatus, null, "no contact");
  assert.equal(onContact(side("long-reach"), side("static"), { name: "Tackle" }, { landed: true, rnd: lo }).attStatus, null);
  assert.equal(contact(side("long-reach"), { name: "Tackle" }), false);
  assert.equal(onContact(side(""), side("static"), { name: "Tackle" }, { landed: true, rnd: hi }).attStatus, null, "7 in 10 nothing");
  // Effect Spore: under 11 asleep, 21 paralysed, 30 poisoned (of 100).
  const spore = (x, types = [], ab = "") => { const s = side(ab); return onContact(s, side("effect-spore"), { name: "Tackle" }, { landed: true, rnd: () => x, attTypes: types }).attStatus; };
  assert.deepEqual([spore(0.05), spore(0.15), spore(0.25), spore(0.35)], ["slp", "par", "psn", null]);
  assert.equal(spore(0.05, ["grass"]), null, "a Grass type spared");
  assert.equal(spore(0.05, [], "overcoat"), null, "Overcoat spared");
  // Its holder down: no status from it.
  assert.equal(onContact(side(""), side("flame-body"), { name: "Tackle" }, { landed: true, defDown: true, rnd: lo }).attStatus, null);
});

test("Cute Charm: the two of opposite genders, 3 in 10 in love; Oblivious, Aroma Veil spared; one move in two lost", () => {
  const m = side("", { gender: "m" }), r = onContact(m, side("cute-charm", { gender: "f" }), { name: "Tackle" }, { landed: true, rnd: lo });
  assert.ok(r.infatuated && m.infatuated);
  assert.equal(onContact(side("", { gender: "f" }), side("cute-charm", { gender: "f" }), { name: "Tackle" }, { landed: true, rnd: lo }).infatuated, false);
  assert.equal(onContact(side("oblivious", { gender: "m" }), side("cute-charm", { gender: "f" }), { name: "Tackle" }, { landed: true, rnd: lo }).infatuated, false);
  assert.equal(onContact(side("aroma-veil", { gender: "m" }), side("cute-charm", { gender: "f" }), { name: "Tackle" }, { landed: true, rnd: lo }).infatuated, false);
  assert.equal(loveSkip(m, () => 0.4), true); assert.equal(loveSkip(m, () => 0.6), false);
  assert.equal(loveSkip(side(""), () => 0), false);
  // Out of battle: a Cute Charm lead, 2 in 3 the other gender.
  const lead = { ab: "cute-charm", pick: { gender: "m" } };
  assert.equal(charmGender(lead, "m", 25, () => 0.5), "f");
  assert.equal(charmGender(lead, "m", 25, () => 0.9), "m");
  assert.equal(charmGender(lead, "m", 32, () => 0.1), "m", "Nidoran♂: male only");
  assert.equal(charmGender(lead, null, 81, () => 0.1), null, "genderless");
  assert.equal(charmGender({ ab: "static", pick: { gender: "m" } }, "m", 25, () => 0.1), "m");
});

test("Mummy, Lingering Aroma, Wandering Spirit: abilities given and swapped by touching", () => {
  const a = side("intimidate"); onContact(a, side("mummy"), { name: "Tackle" }, { landed: true, rnd: hi });
  assert.equal(a.ab, "mummy");
  const b = side("levitate"); onContact(b, side("lingering-aroma"), { name: "Tackle" }, { landed: true, rnd: hi });
  assert.equal(b.ab, "lingering-aroma");
  const c = side("multitype"); onContact(c, side("mummy"), { name: "Tackle" }, { landed: true, rnd: hi });
  assert.equal(c.ab, "multitype", "Arceus' never changes");
  const x = side("static"), y = side("wandering-spirit"), r = onContact(x, y, { name: "Tackle" }, { landed: true, rnd: hi });
  assert.deepEqual([x.ab, y.ab, r.swapped], ["wandering-spirit", "static", true]);
});

test("Perish Body, Cursed Body, Spicy Spray, Toxic Debris; Poison Touch, Toxic Chain, Poison Puppeteer; Shield Dust", () => {
  const a = side(""), d = side("perish-body"), r = onContact(a, d, { name: "Tackle" }, { landed: true, rnd: hi });
  assert.equal(r.perish, true);
  // (As the games' Perish Song: its count 3 as the round it was set ends, then 2, then 1; it faints as the fourth ends.)
  for (const n of [3, 2, 1]) { assert.equal(roundEnd(a).perished, false); assert.equal(a.perish, n); assert.equal(roundEnd(d).perished, false); }
  assert.equal(roundEnd(a).perished, true); assert.equal(roundEnd(d).perished, true);
  const c = side(""), rc = onContact(c, side("cursed-body"), { name: "Flamethrower" }, { landed: true, rnd: lo });
  assert.deepEqual(c.disabled, { move: "Flamethrower", left: 4 }); assert.equal(rc.disabled, "Flamethrower");
  assert.equal(onContact(side("aroma-veil"), side("cursed-body"), { name: "Flamethrower" }, { landed: true, rnd: lo }).disabled, null);
  const s = side(""); onContact(s, side("spicy-spray"), { name: "Flamethrower" }, { landed: true, rnd: hi });
  assert.equal(s.status, "brn");
  assert.equal(onContact(side(""), side("toxic-debris"), { name: "Tackle", physical: true }, { landed: true, rnd: hi }).debris, true);
  assert.equal(onContact(side(""), side("toxic-debris"), { name: "Flamethrower" }, { landed: true, rnd: hi }).debris, false, "special: no");
  const t = side(""); assert.equal(onContact(side("poison-touch"), t, { name: "Tackle" }, { landed: true, rnd: lo }).defStatus, "psn");
  assert.equal(onContact(side("poison-touch"), side(""), { name: "Flamethrower" }, { landed: true, rnd: lo }).defStatus, null, "no touch");
  assert.equal(onContact(side("toxic-chain"), side(""), { name: "Flamethrower" }, { landed: true, rnd: lo }).defStatus, "psn");
  assert.equal(onContact(side("toxic-chain"), side("shield-dust"), { name: "Flamethrower" }, { landed: true, rnd: lo }).defStatus, null, "Shield Dust");
  assert.equal(onContact(side("toxic-chain"), side(""), { name: "Flamethrower" }, { landed: true, rnd: lo, defTypes: ["steel"] }).defStatus, null);
  const p = side(""); assert.equal(puppet(side("poison-puppeteer"), p, "psn", lo), true); assert.ok(p.confused > 0);
  assert.equal(puppet(side(""), side(""), "psn", lo), false);
});

test("Rough Skin, Iron Barbs an eighth; Aftermath a quarter knocked out (Damp stops it); Innards Out what it had; Magic Guard none", () => {
  const hit = { miss: false, mul: 1 };
  assert.equal(selfHurt(side(""), { name: "Tackle" }, hit, 0.3, 1, side("rough-skin")).hurt, 1 / 8);
  assert.equal(selfHurt(side(""), { name: "Tackle" }, hit, 0.3, 1, side("iron-barbs")).chip, 1 / 8);
  assert.equal(selfHurt(side(""), { name: "Flamethrower" }, hit, 0.3, 1, side("rough-skin")).hurt, 0);
  assert.equal(selfHurt(side("long-reach"), { name: "Tackle" }, hit, 0.3, 1, side("rough-skin")).hurt, 0);
  assert.equal(selfHurt(side("magic-guard"), { name: "Tackle" }, hit, 0.3, 1, side("rough-skin")).hurt, 0);
  assert.equal(selfHurt(side(""), { name: "Tackle" }, hit, 0.3, 1, side("aftermath"), true).hurt, 1 / 4);
  assert.equal(selfHurt(side(""), { name: "Tackle" }, hit, 0.3, 1, side("aftermath"), false).hurt, 0);
  assert.equal(selfHurt(side("damp"), { name: "Tackle" }, hit, 0.3, 1, side("aftermath"), true).hurt, 0);
  assert.equal(selfHurt(side(""), { name: "Flamethrower" }, hit, 0.3, 2, side("innards-out"), true).hurt, 0.6);
});

test("Toxic Boost, Flare Boost, Merciless, Soundproof on a hit", () => {
  assert.equal(onHit(side("toxic-boost", { status: "psn" }), side(""), mv("normal", { physical: true }), {}, hi).mul, 1.5);
  assert.equal(onHit(side("toxic-boost", { status: "psn" }), side(""), mv("normal"), {}, hi).mul, 1);
  assert.equal(onHit(side("flare-boost", { status: "brn" }), side(""), mv("fire"), {}, hi).mul, 1.5);
  const r = onHit(side("merciless"), side("", { status: "psn" }), mv("dark"), {}, hi);
  assert.ok(r.crit && r.said.att.includes("merciless"));
  assert.equal(onHit(side("merciless"), side("shell-armor", { status: "psn" }), mv("dark"), {}, hi).crit, false);
  const s = onHit(side(""), side("soundproof"), mv("normal", { name: "Hyper Voice" }), {}, hi);
  assert.deepEqual([s.mul, s.said.def], [0, ["soundproof"]]);
  assert.equal(immuneTo(side("soundproof"), { name: "Hyper Voice", type: "normal" }), true);
});

test("Shed Skin, Hydration, a disable and a perish count at the round's end", () => {
  const h = side("hydration", { status: "brn" });
  assert.equal(roundEnd(h, "sunny").cured, null);
  assert.equal(roundEnd(h, "storm").cured, "brn"); assert.equal(h.status, null);
  const sk = side("shed-skin", { status: "par" });
  assert.equal(roundEnd(sk, null, () => 0.5).cured, null);
  assert.equal(roundEnd(sk, null, () => 0.2).cured, "par");
  // Its status kept apart (spar.js): `st`.
  const st = { status: "psn" }; roundEnd(side("hydration"), "rain", lo, st); assert.equal(st.status, null);
  const d = side("", { disabled: { move: "Tackle", left: 2 } }); roundEnd(d); assert.equal(d.disabled.left, 1); roundEnd(d); assert.equal(d.disabled, null);
  const p = side("", { perish: 2 });
  assert.equal(roundEnd(p).perished, false); assert.equal(roundEnd(p).perished, true);
});

test("Magic Bounce, Good as Gold on status moves; the AI knows once shown; Comatose asleep to the other; Liquid Ooze; Toxic Debris coming in", () => {
  const spore = mv("grass", { name: "Spore", status: true, inflict: "slp" });
  assert.equal(statusMoveAt(side("magic-bounce"), spore), "bounce");
  assert.equal(statusMoveAt(side("good-as-gold"), spore), "gold");
  assert.equal(statusMoveAt(side("good-as-gold"), mv("normal")), null);
  assert.equal(knownImmune(side("good-as-gold"), spore), false, "not shown yet");
  assert.equal(knownImmune({ ...side("good-as-gold"), revealed: true }, spore), true);
  assert.equal(knownImmune({ ...side("soundproof"), revealed: true }, { name: "Hyper Voice", type: "normal" }), true);
  const coma = side("comatose");
  assert.equal(seenStatus(coma), "slp"); assert.equal(seenStatus(side("", { status: "par" })), "par");
  assert.equal(powerNow({ name: "Hex", power: 65 }, { targetStatus: seenStatus(coma) }), 130);
  assert.equal(moveFails({ name: "Dream Eater" }, { targetStatus: seenStatus(coma) }), "");
  assert.equal(badDreams({ ab: "bad-dreams" }, { ab: "comatose", status: null }), 1 / 8);
  assert.deepEqual([drainSign(side(""), side("liquid-ooze")), drainSign(side("magic-guard"), side("liquid-ooze")), drainSign(side(""), side(""))], [-1, 0, 1]);
  assert.equal(debrisIn(side(""), ["normal"]), "psn");
  assert.equal(debrisIn(side(""), ["poison"]), "absorb");
  assert.equal(debrisIn(side(""), ["flying"]), null);
  assert.equal(debrisIn(side("levitate"), ["normal"]), null);
  assert.equal(debrisIn(side(""), ["steel"]), null);
});

test("a disabled move (Cursed Body) is never picked while it lasts", () => {
  for (let s = 1; s < 30; s++) assert.notEqual(pickMove("25", "143", seeded(s), { moves: ["Thunderbolt", "Quick Attack"], disabled: "Thunderbolt" }).name, "Thunderbolt");
});

// A disabled move can't be used, as the games: one Choice-locked or rampaging into it, or with no
// other, uses Struggle (typeless, 50, a quarter of its health back on it).
test("a disabled move: Choice-locked, rampaging or its only move, it uses Struggle", () => {
  const lk = pickMove("445", "354", seeded(1), { moves: ["Dragon Claw", "Earthquake"], lock: "Dragon Claw", disabled: "Dragon Claw" });
  assert.deepEqual([lk.name, lk.type, lk.power, lk.eff, lk.struggle], ["Struggle", "typeless", 50, 1, true]);
  assert.equal(pickMove("149", "143", seeded(2), { moves: ["Outrage", "Fire Punch"], force: "Outrage", disabled: "Outrage" }).name, "Struggle");
  assert.equal(pickMove("25", "143", seeded(3), { moves: ["Thunderbolt"], disabled: "Thunderbolt" }).name, "Struggle");
  assert.equal(pickMove("25", "143", seeded(3), { moves: ["Thunderbolt"], disabled: "Thunderbolt", ai: true, dmgOf: () => 0.3 }).name, "Struggle");
  assert.equal(pickMove("25", "94", seeded(3), { moves: ["Thunderbolt"], disabled: "Thunderbolt" }).eff, 1, "typeless: neutral on anything");
  assert.equal(immuneTo(side("wonder-guard"), lk), false, "Struggle hits Wonder Guard");
  assert.ok(contact(side(""), lk), "it touches");
  // (Not disabled: its lock's move, as before; another disabled: its lock's all the same.)
  const plain = pickMove("445", "354", seeded(1), { moves: ["Dragon Claw", "Earthquake"], lock: "Dragon Claw", disabled: "Earthquake" });
  assert.equal(plain.base ?? plain.name, "Dragon Claw");
});

test("a spar: a Choice-locked one whose move is disabled Struggles, a quarter of its health back on it, its lock kept", () => {
  const ab = { ...newSide("", 1, { item: "choice-band" }), locked: "Dragon Claw", disabled: { move: "Dragon Claw", left: 3 } };
  const r = sparTurns({ key: "445", moves: ["Dragon Claw", "Earthquake"], ab: "", held: "choice-band" }, { key: "143", moves: ["Amnesia"], ab: "" }, seeded(1), (m) => m, null, { rounds: 1, stay: { a: { st: { stage: {} }, ab } } });
  const t = r.turns.find((x) => x.by === "a" && x.move);
  assert.equal(t?.move?.name, "Struggle", JSON.stringify(t?.move));
  assert.ok(r.hp.a <= 0.75 + 1e-9, `its recoil (${r.hp.a})`);
  assert.equal(r.stay.a.ab.locked, "Dragon Claw", "Struggle never locks it");
  // Rampaging (Outrage) into a disabled move: Struggle, the rampage over.
  const ra = { ...newSide(""), rampage: { move: "Outrage", left: 2 }, disabled: { move: "Outrage", left: 3 } };
  const r2 = sparTurns({ key: "149", moves: ["Outrage", "Fire Punch"], ab: "" }, { key: "143", moves: ["Amnesia"], ab: "" }, seeded(2), (m) => m, null, { rounds: 1, stay: { a: { st: { stage: {} }, ab: ra } } });
  assert.equal(r2.turns.find((x) => x.by === "a" && x.move)?.move?.name, "Struggle");
  assert.ok(!r2.stay.a.ab.rampage, "the rampage over");
});

test("Sheer Force: no rise of its own from an added effect (Flame Charge); Close Combat's cost all the same", () => {
  const sf = side("sheer-force"); afterHit(sf, side(""), { name: "Flame Charge", type: "fire" }, { mul: 1 });
  assert.equal(sf.st.spe, 0);
  const cc = side("sheer-force"); afterHit(cc, side(""), { name: "Close Combat", type: "fighting" }, { mul: 1 });
  assert.equal(cc.st.def, -1);
});

// Spars: statuses as wild fights reckon them, the batch's abilities on rnd alone.
const firstHit = (run, ok, n = 80) => { for (let s = 1; s < n; s++) { const r = run(s); if (ok(r)) return r; } return null; };
test("a spar: Inner Focus never flinches; a Fire type never burned; Shield Dust no added effects; Sheer Force none", () => {
  const flinch = (ab) => firstHit((s) => sparTurns({ key: "142", moves: ["Rock Slide"], ab: "" }, { key: "68", ab, moves: ["Close Combat"] }, seeded(s)), (r) => r.turns.some((t) => t.skip === "flinch"), 200);
  assert.ok(flinch(""), "a flinch seen without it");
  assert.equal(flinch("inner-focus"), null);
  assert.equal(flinch("shield-dust"), null);
  assert.equal(firstHit((s) => sparTurns({ key: "142", moves: ["Rock Slide"], ab: "sheer-force" }, { key: "68", ab: "", moves: ["Close Combat"] }, seeded(s)), (r) => r.turns.some((t) => t.skip === "flinch"), 200), null);
  const burns = firstHit((s) => sparTurns({ key: "6", moves: ["Flamethrower"], ab: "" }, { key: "38", ab: "", moves: ["Flamethrower"] }, seeded(s), (m) => m, null, { rounds: 3 }), (r) => r.turns.some((t) => t.effect === "brn"), 200);
  assert.equal(burns, null, "Ninetales (Fire) never burned");
});

test("a spar: Static paralyses the one that touched it; Magic Guard no burn; Poison Heal heals; Liquid Ooze hurts the drainer; Magic Bounce sends Spore back", () => {
  const st = firstHit((s) => sparTurns({ key: "143", moves: ["Body Slam"], ab: "" }, { key: "25", ab: "static", moves: ["Thunder Shock"] }, seeded(s)), (r) => r.turns.some((t) => t.more?.some((x) => x.k === "a" && x.e === "par")));
  assert.ok(st, "Static paralysed Snorlax"); assert.ok(st.turns.some((t) => t.abil?.includes("static")));
  const mg = sparTurns({ key: "143", moves: ["Tackle"], ab: "magic-guard" }, { key: "143", moves: ["Tackle"], ab: "" }, seeded(1), (m) => m, null, { stay: { a: { st: { stage: {}, status: "brn" }, ab: newSide("magic-guard") } } });
  assert.ok(!mg.turns.some((t) => t.by === "a" && t.tick), "no burn tick");
  const ph = sparTurns({ key: "286", moves: ["Tackle"], ab: "poison-heal" }, { key: "143", moves: ["Tackle"], ab: "" }, seeded(1), (m) => m, null, { hp: { a: 0.5, b: 1 }, stay: { a: { st: { stage: {}, status: "psn" }, ab: newSide("poison-heal") } } });
  assert.ok(ph.turns.some((t) => t.by === "a" && t.tick?.kind === "heal"));
  const oz = firstHit((s) => sparTurns({ key: "286", moves: ["Drain Punch"], ab: "" }, { key: "73", ab: "liquid-ooze", moves: ["Surf"] }, seeded(s)), (r) => r.turns.some((t) => t.drain?.ooze));
  assert.ok(oz, "Liquid Ooze"); const t = oz.turns.find((x) => x.drain?.ooze); assert.ok(t.abil.includes("liquid-ooze"));
  const mb = firstHit((s) => sparTurns({ key: "94", moves: ["Hypnosis"], ab: "" }, { key: "36", ab: "magic-bounce", moves: ["Moonblast"] }, seeded(s)), (r) => r.turns.some((x) => x.userEffect === "slp"));
  assert.ok(mb, "Hypnosis bounced back");
  const grass = sparTurns({ key: "286", moves: ["Spore"], ab: "" }, { key: "36", ab: "magic-bounce", moves: ["Moonblast"] }, seeded(1));
  assert.equal(grass.turns[0].userEffect, "immune", "Spore back on a Grass type: nothing"); assert.equal(mb.turns.some((x) => x.by === "a" && x.effect === "slp"), false);
});

test("a spar: Perish Body counts down, run out it faints; Toxic Debris poisons the next one in (a friend's battle)", () => {
  const pb = firstHit((s) => sparTurns({ key: "143", moves: ["Crunch"], ab: "" }, { key: "864", ab: "perish-body", moves: ["Recover"] }, seeded(s), (m) => m, null, { rounds: 3 }), (r) => r.turns.some((t) => t.more?.some((x) => x.e === "perish")));
  assert.ok(pb, "Perish Body touched"); assert.ok(pb.turns.some((t) => t.abil?.includes("perish-body")));
  assert.ok(pb.stay.a.ab.perish >= 1 && pb.stay.a.ab.perish <= 3 && pb.hp.a > 0, "counting down, not yet run out in three rounds");
  // Its count run out (a friend's battle: still out): it faints at the round's end.
  const left = sparTurns({ key: "143", moves: ["Tackle"], ab: "" }, { key: "143", moves: ["Tackle"], ab: "" }, seeded(2), (m) => m, null, { rounds: 1, stay: { a: { st: { stage: {} }, ab: { ...newSide(""), perish: 1 } } } });
  assert.equal(left.hp.a, 0); assert.ok(left.turns.at(-1).ends.some((x) => x.k === "a" && x.e === "perished"));
  const td = firstHit((s) => sparTurns({ key: "143", moves: ["Body Slam"], ab: "" }, { key: "947", ab: "toxic-debris", moves: ["Power Gem"] }, seeded(s), (m) => m, null, { rounds: 1 }), (r) => r.stay.hz?.a);
  assert.ok(td, "debris on a's side");
  const next = sparTurns({ key: "26", ab: "", moves: ["Thunderbolt"] }, { key: "947", ab: "toxic-debris", moves: ["Power Gem"] }, seeded(5), (m) => m, null, { stay: { b: td.stay.b, hz: td.stay.hz } });
  assert.equal(next.statusStart.a, "psn");
  const gone = sparTurns({ key: "24", ab: "", moves: ["Sludge Bomb"] }, { key: "947", ab: "toxic-debris", moves: ["Power Gem"] }, seeded(5), (m) => m, null, { stay: { b: td.stay.b, hz: td.stay.hz } });
  assert.equal(gone.statusStart.a, null, "a Poison type took it up"); assert.equal(gone.stay.hz?.a ?? false, false);
});

test("a spar with the batch's abilities: seeded, never Math.random, the same seed the same fight", () => {
  noRandom(() => {
    for (const [a, b] of [[{ key: "25", ab: "static", gender: "m" }, { key: "35", ab: "cute-charm", gender: "f", moves: ["Body Slam", "Moonblast"] }],
                          [{ key: "286", ab: "effect-spore", moves: ["Drain Punch", "Spore"] }, { key: "73", ab: "liquid-ooze" }],
                          [{ key: "354", ab: "cursed-body" }, { key: "1025", ab: "poison-puppeteer" }],
                          [{ key: "563", ab: "mummy" }, { key: "868", ab: "wandering-spirit" }],
                          [{ key: "864", ab: "perish-body" }, { key: "947", ab: "toxic-debris" }],
                          [{ key: "36", ab: "magic-bounce" }, { key: "1000", ab: "good-as-gold" }],
                          [{ key: "335", ab: "toxic-boost" }, { key: "425", ab: "flare-boost" }],
                          [{ key: "748", ab: "merciless" }, { key: "1024", ab: "toxic-chain" }],
                          [{ key: "151", ab: "shed-skin" }, { key: "131", ab: "hydration", moves: ["Rain Dance", "Surf"] }],
                          [{ key: "115", ab: "early-bird" }, { key: "1007", ab: "comatose" }],
                          [{ key: "330", ab: "rough-skin" }, { key: "593", ab: "aftermath" }],
                          [{ key: "771", ab: "innards-out" }, { key: "952", ab: "spicy-spray" }]]) {
      for (let s = 1; s <= 25; s++) assert.deepEqual(sparTurns(a, b, seeded(s)), sparTurns(a, b, seeded(s)));
    }
  });
});
