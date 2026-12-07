import test from "node:test";
import assert from "node:assert/strict";
import { MOVES, pickMove, movesetOf, powerOf, ULTIMATE, CRIT, CRIT_HIT, missOf } from "../mods/pokemon-herd/moves.js";
import { TYPES } from "../mods/pokemon-herd/types.js";
import { blowWord } from "../mods/pokemon-herd/fx.js";

test("every type has a physical, a special and a signature move, each with its power", () => {
  for (const t of TYPES) assert.equal(MOVES[t]?.length, 3, t);
  assert.equal(new Set(Object.values(MOVES).flat()).size, TYPES.length * 3); // all different
  assert.equal(powerOf("Blast Burn"), 150);
  assert.equal(powerOf("Flamethrower"), 90);
});

test("it knows four moves it really learns: levelling up first, never a weak one if it has others", () => {
  assert.deepEqual(movesetOf(6).map((m) => m.name), ["Overheat", "Air Slash", "Solar Beam", "Double-Edge"]); // Charizard: the games' Overheat now among its moves
  assert.deepEqual(movesetOf(3).map((m) => m.name), ["Solar Beam", "Sludge Wave", "Double-Edge", "Outrage"]); // Venusaur: no Tackle
  assert.deepEqual(movesetOf(10).map((m) => m.name), ["Bug Bite", "Electroweb", "Tackle"]); // Caterpie knows only these (Electroweb: the games' others)
  assert.deepEqual(movesetOf(475).slice(0, 2).map((m) => m.type).sort(), ["fighting", "psychic"]); // Gallade: one of each of its types
  assert.ok(movesetOf(132).length >= 1); // Ditto learns none of these: one stands in
  assert.ok(movesetOf("479f0002").some((m) => m.name === "Hydro Pump")); // Rotom Wash: its Hydro Pump
});

test("moves chosen: only ones it can really learn (weak and signature ones too), four at most", async () => {
  const { learnableOf, chosenOf, MAX_MOVES } = await import("../mods/pokemon-herd/moves.js");
  const zard = learnableOf(6).map((m) => m.name);
  assert.ok(zard.includes("Blast Burn") && zard.includes("Ember") && !zard.includes("Hydro Pump"));
  assert.ok(learnableOf(475).some((m) => m.name === "Close Combat" && m.sig)); // Gallade can be taught Close Combat
  assert.deepEqual(chosenOf(6, ["Ember", "Hydro Pump", "Blast Burn"]).map((m) => m.name), ["Ember", "Blast Burn"]);
  assert.equal(chosenOf(6, ["Hydro Pump"]), null);
  assert.equal(chosenOf(6, ["Ember", "Flamethrower", "Fire Blast", "Air Slash", "Dragon Claw"]).length, MAX_MOVES);
  assert.deepEqual(movesetOf(6, ["Ember"]).map((m) => m.name), ["Ember"]);
  // Used as chosen: always one of them; a signature move as one (it fires).
  for (let i = 0; i < 50; i++) assert.equal(pickMove(6, 3, Math.random, { moves: ["Ember"] }).type, "fire");
  const bb = pickMove(6, 3, () => 0.99, { moves: ["Blast Burn"] });
  assert.equal(bb.name, "Blast Burn");
  assert.equal(bb.ultimate, true);
});

test("each turn: mostly its strongest move, now and then another; a signature move 1 in 8; crits", () => {
  const seen = {};
  for (let i = 0; i < 600; i++) { const m = pickMove(6, 3); seen[m.name] = (seen[m.name] ?? 0) + 1; }
  const top = Object.entries(seen).sort((a, b) => b[1] - a[1])[0];
  assert.equal(top[0], "Overheat"); // 130 power, its own type (STAB), Venusaur weak to Fire
  assert.ok(Object.keys(seen).length >= 3); // but not only that
  const zam = {};
  for (let i = 0; i < 600; i++) { const m = pickMove(65, 68); zam[m.name] = (zam[m.name] ?? 0) + 1; }
  assert.ok((zam.Psychic ?? 0) > (zam["Zen Headbutt"] ?? 0) * 3); // Alakazam: its special side
  const seq = (...xs) => { let i = 0; return () => xs[i++]; };
  const big = pickMove(6, 3, seq(0, 0, 0, 0.9)); // its first move (Flamethrower), a signature move, a crit
  assert.deepEqual([big.name, big.power, big.physical, big.ultimate, big.stab], ["Blast Burn", 150, false, true, true]);
  assert.equal(big.mul, CRIT_HIT * 1.5); // the crit, and STAB
  assert.ok(ULTIMATE < 0.2 && CRIT < 0.1);
  assert.deepEqual(blowWord(2, true), ["A critical hit!", "#ff8a3c"]);
});

test("a move misses as its accuracy in the games says; a miss does nothing", () => {
  const seq = (...xs) => { let i = 0; return () => xs[i++]; };
  assert.equal(missOf("Flamethrower"), 0); // 100%
  assert.ok(Math.abs(missOf("Fire Blast") - 0.15) < 1e-9); // 85%
  assert.ok(Math.abs(missOf("Thunder") - 0.3) < 1e-9); // 70%
  assert.equal(missOf("Swift"), 0); // never misses
  assert.equal(missOf("Flower Trick"), 0);
  // [which move, signature?, crit?, miss?]: Fire Blast misses under 15 in 100, not over.
  const blast = (r) => pickMove(6, 3, seq(0, 0.9, 0.9, r), { moves: ["Fire Blast"] });
  assert.deepEqual([blast(0.14).miss, blast(0.14).mul], [true, 0]);
  assert.equal(blast(0.16).miss, false);
  assert.equal(pickMove(6, 3, seq(0, 0.9, 0.9, 0), { moves: ["Flamethrower"] }).miss, false); // 100%: never
});

test("a move's power and side reach the damage", async () => {
  const { damage, hitWild } = await import("../mods/pokemon-herd/trainer.js");
  const weak = damage(6, 3, () => 0.5, { type: "fire", power: 75, physical: true }).dmg;
  const strong = damage(6, 3, () => 0.5, { type: "fire", power: 150, physical: false }).dmg;
  assert.ok(strong > weak * 2);
  assert.ok(hitWild({ dex: 3, hp: 1 }, 6, () => 0.5, false, false, false, 1, "fire", { power: 150, physical: false }).dmg
    > hitWild({ dex: 3, hp: 1 }, 6, () => 0.5, false, false, false, 1, "fire", { power: 75, physical: true }).dmg);
});

test("a physical blow leaves claw marks; a dash trails streaks", async () => {
  const { slashParts, speedLines, MOVE, MISS_WORD, MISS_KNOCK } = await import("../mods/pokemon-herd/fx.js");
  const r = slashParts(MOVE.fire, 1, 0.6), l = slashParts(MOVE.fire, -1, 0.6);
  assert.ok(r.length >= 15 && r.every((p) => p.color && p.w > 0));
  assert.deepEqual(l.map((p) => -p.x), r.map((p) => p.x)); // mirrored
  assert.ok(slashParts(MOVE.fire, 1, 1).length > r.length); // longer when it hits harder
  assert.ok(speedLines(MOVE.fire, 1).every((p) => p.x < 0)); // behind it, running right
  assert.ok(speedLines(MOVE.fire, -1).every((p) => p.x > 0));
  assert.equal(MISS_WORD[0], "Missed!");
  assert.equal(MISS_KNOCK.shake, false);
});

test("each of the more moves has its own look, well formed, and its power from the games", async () => {
  const { MORE_MOVES, MORE_OWN, powerOf } = await import("../mods/pokemon-herd/moves.js");
  const own = new Set(Object.values(MORE_OWN).flat().map(([n]) => n));
  const { physicalParts, specialParts, physicalTimes, specialTimes } = await import("../mods/pokemon-herd/fx.js");
  const { PHYSICAL, SPECIAL } = await import("../mods/pokemon-herd/fx-moves.js");
  const { MOVE_POWER } = await import("../mods/pokemon-herd/base-stats.js");
  for (const [type, list] of Object.entries(MORE_MOVES)) for (const [name, physical] of list) {
    if (own.has(name)) assert.ok((physical ? PHYSICAL : SPECIAL)[name], name); // (the games' others: drawn as their type's)
    assert.ok(MOVE_POWER[name] > 0 && powerOf(name) >= MOVE_POWER[name], name); // (a multi-hit one: all its hits)
    const parts = physical ? physicalParts(type, 50, 40, 56, 1, 7, null, name) : specialParts(type, 0, 100, 40, 7, null, name);
    assert.ok(parts.length > 0, name);
    for (const p of parts) assert.ok(p.color && [p.at, p.ms, p.a.x, p.a.y, p.a.w, p.a.h, p.b.x, p.b.y, p.b.w, p.b.h].every(Number.isFinite), name);
    assert.ok((physical ? physicalTimes(type, name) : specialTimes(type, name)).length > 0);
  }
});

test("a Pokémon's own move (EXCLUSIVE): always among its four; Judgment takes its Plate's type (none: Normal)", async () => {
  const { EXCLUSIVE, exclusiveOf, learnableOf } = await import("../mods/pokemon-herd/moves.js");
  assert.equal(movesetOf(493)[0].name, "Judgment");
  assert.equal(movesetOf(150)[0].name, "Psystrike");
  assert.equal(movesetOf(25)[0].name, "Volt Tackle");
  assert.equal(movesetOf(26).some((m) => m.name === "Volt Tackle"), false); // Raichu doesn't
  assert.ok(movesetOf(493).length <= 4);
  assert.ok(learnableOf(493).some((m) => m.name === "Judgment" && m.exclusive));
  for (const [name, m] of Object.entries(EXCLUSIVE)) assert.ok(m.type && m.power > 0 && m.dex.length && exclusiveOf(m.keys ? m.keys[0] : m.form ? `${m.dex[0]}${m.form}` : m.dex[0]).some((x) => x.name === name), name);
  // Judgment: its Stone Plate's Rock, ×4 on Charizard; no Plate, Normal.
  const j = pickMove(493, 6, () => 0.01, { moves: ["Judgment"], held: "stone-plate", selfTypes: ["rock"] });
  assert.deepEqual([j.name, j.type, j.eff, j.stab, j.exclusive], ["Judgment", "rock", 4, true, true]);
  assert.equal(pickMove(493, 6, () => 0.01, { moves: ["Judgment"] }).type, "normal");
  // Flower Trick always lands a critical hit; Thousand Arrows hits a Flying type.
  assert.equal(pickMove(908, 3, () => 0.99, { moves: ["Flower Trick"] }).crit, true);
  assert.equal(pickMove(718, 6, () => 0.99, { moves: ["Thousand Arrows"] }).eff, 1);
});

test("the weather, as the main games have it: Thunder sure in rain, unsure in sun; Blizzard sure in snow; Solar Beam weak in rain", async () => {
  const { weatherMiss, weatherPower, missOf } = await import("../mods/pokemon-herd/moves.js");
  assert.equal(weatherMiss("Thunder", "rain"), 0);
  assert.equal(weatherMiss("Hurricane", "storm"), 0);
  assert.equal(weatherMiss("Thunder", "sunny"), 0.5);
  assert.equal(weatherMiss("Thunder", "night"), missOf("Thunder"));
  assert.equal(weatherMiss("Blizzard", "snow"), 0);
  assert.equal(weatherPower("Solar Beam", "rain"), 0.5);
  assert.equal(weatherPower("Solar Beam", "sunny"), 1);
  assert.equal(weatherPower("Flamethrower", "rain"), 1);
  // Used: a Thunder in the rain lands on a roll that would miss it otherwise.
  const seq = (...xs) => { let i = 0; return () => xs[i++]; };
  const thunder = (w) => pickMove(25, 7, seq(0, 0.9, 0.9, 0.2), { moves: ["Thunder"], weather: w });
  assert.equal(thunder(null).miss, true);
  assert.equal(thunder("rain").miss, false);
  const solar = (w) => pickMove(3, 7, seq(0, 0.9, 0.9, 0.5), { moves: ["Solar Beam"], weather: w });
  assert.ok(Math.abs(solar("rain").mul - solar("sunny").mul / 2) < 1e-9);
});

test("every Pokémon's own move has a scene of its own, drawn in finite boxes", async () => {
  const { EXCLUSIVE } = await import("../mods/pokemon-herd/moves.js");
  const { SIGNATURE } = await import("../mods/pokemon-herd/fx-moves.js");
  const { signatureParts, signatureTimes } = await import("../mods/pokemon-herd/fx.js");
  for (const [name, m] of Object.entries(EXCLUSIVE)) {
    assert.equal(typeof SIGNATURE[name], "function", name);
    const parts = signatureParts(m.type, 0, 120, 40, 7, null, name);
    assert.ok(parts.length > 0, name);
    for (const p of parts) {
      assert.ok(p.color, name);
      for (const v of [p.at, p.ms, p.a.x, p.a.y, p.a.w, p.a.h, p.b.x, p.b.y, p.b.w, p.b.h]) assert.ok(Number.isFinite(v), `${name}: ${JSON.stringify(p)}`);
    }
    assert.ok(signatureTimes(m.type, name).length > 0, name);
  }
});

test("a type's signature move keeps the kind of the move it rose from (a physical one hits with Attack)", () => {
  // Fire Punch (physical) risen to Blast Burn: physical, as the move it was.
  for (let i = 0; i < 400; i++) {
    const m = pickMove("6mX", 3, Math.random, { moves: ["Fire Punch"] });
    if (m.ultimate) { assert.equal(m.physical, true, m.name); return; }
  }
  assert.fail("no signature move in 400");
});

test("picking as the games' trainers (scores): a finisher, a quick one when slower, the strongest; wild ones at random", () => {
  const set = { moves: ["Kowtow Cleave", "Sucker Punch", "Iron Head", "Stone Edge"] };
  const D = { "Kowtow Cleave": 0.6, "Sucker Punch": 0.5, "Iron Head": 0.35, "Stone Edge": 0.4 };
  const ai = (more) => ({ ...set, ai: true, dmgOf: (m) => D[m.name] ?? 0.3, ...more });
  // Both finish it (40% left): the quick one scores +6 over +4.
  // (Both super-effective on Gengar: a tie now and then, as the games' rolls go.)
  const quick = (more) => { let n = 0; for (let i = 0; i < 200; i++) if (pickMove("983", "94", Math.random, ai(more)).name === "Sucker Punch") n++; return n; };
  assert.ok(quick({ targetHp: 0.4 }) > 140);
  // Nothing finishes it (full): the strongest (the rest −1; Sucker Punch −2 most often).
  const seen = {};
  for (let i = 0; i < 300; i++) { const n = pickMove("983", "94", Math.random, ai({ targetHp: 1 })).name; seen[n] = (seen[n] ?? 0) + 1; }
  assert.ok((seen["Kowtow Cleave"] ?? 0) > 250, JSON.stringify(seen));
  // Slower and about to go down: the quick one, a hit in first.
  assert.ok(quick({ targetHp: 1, slower: true, threatened: true }) > 140);
  // Slower, Sucker Punch's best roll finishing it (its average just short): it, before Gengar strikes.
  assert.ok(quick({ targetHp: (D["Sucker Punch"] ?? 0.3) * 1.05, slower: true }) > 140);
  // Catching (yours on a wild one): no finishing bonus; one that would knock it out −10, the
  // strongest that leaves it standing instead.
  const cat = {}; for (let i = 0; i < 200; i++) { const n = pickMove("983", "94", Math.random, ai({ targetHp: 0.5, catching: true, koAt: (D["Kowtow Cleave"] ?? 0.3) - 0.01 })).name; cat[n] = (cat[n] ?? 0) + 1; }
  assert.equal(cat["Kowtow Cleave"] ?? 0, 0, JSON.stringify(cat));
  // A wild one: any of its moves.
  const wild = new Set();
  for (let i = 0; i < 400; i++) wild.add(pickMove("983", "94", Math.random, { ...set, random: true }).name);
  assert.ok(wild.size >= 3, [...wild].join(","));
});

// The 1 in 8 rise: to its type's strongest move in the games (TOP_MOVE), sure to hit, its own cost
// unpaid. Zap Cannon chosen hits half the time, as the games'; risen to, never misses.
test("the rise to a type's strongest move: sure to hit, and free", async () => {
  const A = await import("../mods/pokemon-herd/abilities.js");
  const { TOP_MOVE } = await import("../mods/pokemon-herd/moves.js");
  assert.equal(TOP_MOVE.electric, "Zap Cannon");
  assert.equal(TOP_MOVE.fighting, "High Jump Kick");
  let rose = 0, plainMiss = 0, plain = 0, risen = null;
  for (let i = 0; i < 800; i++) {
    const z = pickMove("25", "1", Math.random, { moves: ["Zap Cannon"] });
    if (z.risen || z.ultimate) { assert.equal(z.miss, false); assert.equal(z.missRate, 0); }
    else { plain++; if (z.miss) plainMiss++; }
    const t = pickMove("149", "1", Math.random, { moves: ["Dragon Claw"] });
    if (t.name === "Draco Meteor") { rose++; risen = t; assert.ok(t.risen && !t.miss); }
  }
  assert.ok(plainMiss / plain > 0.35 && plainMiss / plain < 0.65, `${plainMiss}/${plain}`);
  assert.ok(rose > 40 && risen.physical, "Dragon Claw risen: physical still");
  const s = A.newSide("");
  A.afterHit(s, A.newSide(""), risen, { mul: 1 });
  assert.equal(s.st.spa, 0, "a risen Draco Meteor: no Sp. Atk lost");
});

// One risen rushes in if its move touches (Brave Bird, Foul Play), else fires from afar.
test("a risen move dashes in by its own contact", async () => {
  const { risenDash } = await import("../mods/pokemon-herd/moves.js");
  assert.equal(risenDash("Brave Bird"), true);
  assert.equal(risenDash("Head Smash"), true);
  assert.equal(risenDash("Foul Play"), true);
  assert.equal(risenDash("Zap Cannon"), false);
  for (let i = 0; i < 400; i++) { const m = pickMove("6", "1", Math.random, { moves: ["Air Slash"] }); if (m.risen) { assert.equal(m.name, "Brave Bird"); assert.equal(m.dash, true); assert.equal(m.physical, false); return; } }
  assert.fail("no rise in 400");
});

// Setup moves, as the games' trainer AI: Swords Dance on the first turn at full health (mostly),
// never when the other can knock it out now, when catching, at +6, or low.
test("setup moves: the AI's Swords Dance", async () => {
  const { learnableOf, isSetup } = await import("../mods/pokemon-herd/moves.js");
  assert.ok(isSetup("Swords Dance"));
  assert.ok(learnableOf("983").some((m) => m.name === "Swords Dance" && m.status));
  const moves = ["Kowtow Cleave", "Iron Head", "Sucker Punch", "Swords Dance"];
  const ai = (more) => ({ moves, ai: true, dmgOf: (m) => (m.name === "Kowtow Cleave" ? 0.4 : 0.25), targetHp: 1, stages: {}, selfHp: 1, first: true, ...more });
  const count = (more) => { let n = 0; for (let i = 0; i < 300; i++) if (pickMove("983", "94", Math.random, ai(more)).name === "Swords Dance") n++; return n; };
  assert.ok(count({}) > 180, "first turn, full health: mostly");
  assert.equal(count({ threatened: true }), 0, "it'd be knocked out: never");
  assert.equal(count({ catching: true }), 0);
  assert.equal(count({ stages: { atk: 6 } }), 0, "at +6: never");
  assert.ok(count({ selfHp: 0.3, first: false }) < 10, "low: hardly");
  assert.equal(count({ targetHp: 0.3 }), 0, "it can finish it: it does");
  const m = pickMove("983", "94", () => 0.99, ai({}));
  assert.equal(m.name, "Swords Dance");
  assert.ok(m.status && m.stages.some(([s, n]) => s === "atk" && n === 2));
  // Not the AI's (a wild one by damage): never a setup move.
  for (let i = 0; i < 100; i++) assert.notEqual(pickMove("983", "94", Math.random, { moves }).name, "Swords Dance");
});

// The AI knows its target's ability makes nothing of a move (Levitate on a Ground move): it picks
// another, as the games' trainers do (it kept on with Earthquake).
test("the AI doesn't use Ground moves on Levitate", async () => {
  const A = await import("../mods/pokemon-herd/abilities.js");
  const lev = A.newSide("levitate");
  const how = { moves: ["Earthquake", "Stone Edge"], ai: true, dmgOf: (m) => (m.name === "Earthquake" ? 0.6 : 0.3), targetHp: 1, immune: (m) => A.immuneTo(lev, m) };
  for (let i = 0; i < 100; i++) { const m = pickMove("445", "94", Math.random, how); assert.equal(m.base ?? m.name, "Stone Edge"); } // (risen 1 in 8: Head Smash)
});

// Nothing it knows can touch it: no Struggle (the games' is for no PP left, which the mod has none
// of): it uses its move and it fails (Earthquake on a flying one; Sleep Powder on one paralysed).
test("no Struggle: a move that can't touch it is used, and fails", async () => {
  const m = pickMove("27", "6", Math.random, { moves: ["Earthquake"] }); // Sandshrew's only move, at a flying Charizard
  assert.equal(m.base ?? m.name, "Earthquake"); // (risen 1 in 8: Precipice Blades, Ground all the same)
  assert.equal(m.eff, 0, "no effect on it");
  for (let i = 0; i < 100; i++) {
    const s = pickMove("3", "16", Math.random, { moves: ["Sleep Powder"], ai: true, dmgOf: () => 0, targetHp: 1, stages: {}, selfHp: 1, catching: true, koAt: 2, targetStatus: "par" });
    assert.equal(s.name, "Sleep Powder", "its only move, at one paralysed: used (and fails)");
  }
  // With one that can touch it, that one (the useless one last).
  for (let i = 0; i < 100; i++) assert.equal(pickMove("3", "16", Math.random, { moves: ["Sleep Powder", "Sludge Bomb"], ai: true, dmgOf: () => 0.2, targetHp: 1, stages: {}, selfHp: 1, catching: true, koAt: 2, targetStatus: "par" }).name, "Sludge Bomb");
});

// Urshifu's own move by its style: Single Strike's Wicked Blow, Rapid Strike's Surging Strikes;
// among its four, taught once (not twice: Wicked Blow was a dark move it learns too).
test("Urshifu: Wicked Blow or Surging Strikes, by its style", async () => {
  const { movesetOf, learnableOf, EXCLUSIVE } = await import("../mods/pokemon-herd/moves.js");
  assert.equal(movesetOf("892")[0].name, "Wicked Blow");
  assert.equal(movesetOf("892f0001")[0].name, "Surging Strikes");
  assert.equal(learnableOf("892").filter((m) => m.name === "Wicked Blow").length, 1);
  assert.ok(!learnableOf("892").some((m) => m.name === "Surging Strikes"));
  assert.ok(!learnableOf("892f0001").some((m) => m.name === "Wicked Blow"));
  assert.equal(EXCLUSIVE["Surging Strikes"].crit, "always");
});

test("priority moves, as the games': Aqua Jet, Mach Punch +1; Extreme Speed +2", async () => {
  const { PRIORITY } = await import("../mods/pokemon-herd/moves.js");
  assert.equal(PRIORITY["Aqua Jet"], 1);
  assert.equal(PRIORITY["Mach Punch"], 1);
  assert.equal(PRIORITY["Extreme Speed"], 2);
});

// The newer ones (sig-moves.js): each form its own (Black Kyurem's Freeze Shock, Kyurem's Glaciate),
// their rules as the games'.
test("signature moves of Gen 5-9: by form, with their rules", async () => {
  const { movesetOf, learnableOf, missOf, weatherPower, PRIORITY, DRAIN, pickMove } = await import("../mods/pokemon-herd/moves.js");
  const names = (k) => learnableOf(k).map((m) => m.name);
  assert.ok(names("646f0001").includes("Freeze Shock") && names("646f0001").includes("Fusion Bolt"));
  assert.ok(!names("646f0001").includes("Glaciate") && names("646").includes("Glaciate") && !names("646").includes("Fusion Bolt"));
  assert.ok(names("644").includes("Fusion Bolt"));
  assert.equal(movesetOf("901f0001")[0].name, "Blood Moon");
  assert.ok(!names("901").includes("Blood Moon"));
  assert.equal(movesetOf(1000)[0].name, "Make It Rain");
  assert.equal(missOf("False Surrender"), 0);
  assert.ok(Math.abs(missOf("Magma Storm") - 0.25) < 1e-9);
  assert.equal(weatherPower("Hydro Steam", "sunny"), 1.5);
  assert.equal(PRIORITY.Thunderclap, 1);
  assert.equal(DRAIN["Bitter Blade"], 0.5);
  // Collision Course: a third stronger when super effective (on Tyranitar, Rock/Dark: ×4).
  const cc = pickMove(1007, 248, () => 0.5, { moves: ["Collision Course"] });
  const plain = pickMove(1007, 6, () => 0.5, { moves: ["Collision Course"] });
  assert.ok(Math.abs(cc.mul / plain.mul - 4 / 3) < 1e-9, `${cc.mul} ${plain.mul}`);
});

// Drain Punch on Urshifu (with Wicked Blow, stronger): at half its health or less it heals as it hits.
test("the AI drains at half its health or less, if not much weaker", async () => {
  const how = (selfHp) => ({ ai: true, moves: ["Wicked Blow", "Drain Punch"], dmgOf: (m) => (m.name === "Wicked Blow" ? 0.3 : 0.24), targetHp: 1, selfHp, stages: {}, first: false, foeBest: 0.2 });
  const used = (hp) => pickMove("892", 6, () => 0.99, how(hp)).name;
  assert.equal(used(1), "Wicked Blow");
  assert.equal(used(0.4), "Drain Punch");
});

// Triple Axel and Triple Kick (PokeAPI effect 105): three hits, each stronger: 20 + 40 + 60.
test("Triple Axel: three hits, each stronger (120 in all)", () => {
  assert.equal(powerOf("Triple Axel"), 120);
  assert.equal(powerOf("Triple Kick"), 60);
});

// Giga Impact, Blast Burn (PokeAPI's recharge flag): the AI uses them to finish, not otherwise.
test("a move that costs its next turn: only to finish", async () => {
  const { RECHARGE } = await import("../mods/pokemon-herd/move-stages.js");
  assert.ok(RECHARGE.includes("Giga Impact") && RECHARGE.includes("Blast Burn"));
  const how = (targetHp) => ({ ai: true, moves: ["Giga Impact", "Body Slam"], dmgOf: (m) => (m.name === "Giga Impact" ? 0.5 : 0.3), targetHp, selfHp: 1, stages: {}, first: false, foeBest: 0 });
  assert.equal(pickMove(143, 6, () => 0.99, how(1)).name, "Body Slam");
  assert.equal(pickMove(143, 6, () => 0.99, how(0.4)).name, "Giga Impact");
});

// The AI sees the type Protean made it (how.targetTypes): Close Combat on a Meowscarada turned Grass, ×1.
test("pickMove against the types it has now (Protean's)", () => {
  assert.equal(pickMove(68, 908, () => 0.99, { moves: ["Close Combat"] }).eff, 2);
  assert.equal(pickMove(68, 908, () => 0.99, { moves: ["Close Combat"], targetTypes: ["grass"] }).eff, 1);
});

// Catching a wild one: a status that makes it easier to catch first (Thunder Wave: paralysed, ×1.5),
// every time; once it has a status, the attacks as before. (Not a burn or poison: their hurt each
// turn could knock it out, the catch lost.)
test("catching: Thunder Wave first, always; once it's paralysed, attacks", () => {
  const moves = ["Thunderbolt", "Thunder Wave", "Quick Attack", "Iron Tail"];
  const ai = (more) => ({ moves, ai: true, dmgOf: (m) => (m.name === "Thunderbolt" ? 0.3 : 0.15), targetHp: 1, stages: {}, selfHp: 1, first: true, catching: true, koAt: 2, ...more });
  const count = (more) => { let n = 0; for (let i = 0; i < 300; i++) if (pickMove("25", "16", Math.random, ai(more)).name === "Thunder Wave") n++; return n; };
  assert.equal(count({}), 300, "no status yet: Thunder Wave, every time");
  assert.equal(count({ targetHp: 0.4, first: false }), 300, "worn down too");
  { let n = 0; for (let i = 0; i < 300; i++) if (pickMove("25", "130", Math.random, ai({})).name === "Thunder Wave") n++; assert.equal(n, 300, "on a Gyarados (Thunderbolt ×4) too"); }
  assert.equal(count({ targetStatus: "par" }), 0, "paralysed: attacks");
  assert.equal(count({ targetStatus: "brn" }), 0, "any status already: attacks");
  // A burn or poison never, catching (it could faint from it).
  const wisp = (more) => { let n = 0; for (let i = 0; i < 200; i++) if (pickMove("94", "16", Math.random, { ...ai(more), moves: ["Shadow Ball", "Will-O-Wisp", "Toxic", "Sludge Bomb"] }).name.match(/Will-O-Wisp|Toxic/)) n++; return n; };
  assert.equal(wisp({}), 0);
});

// Catching: asleep it's easier still (×2.5, as frozen), so a sleep move first, before Thunder Wave
// (×1.5), every time; once it has a status, attacks. One it can't put to sleep (Spore on a Grass
// type: powder): Thunder Wave.
test("catching: a sleep move first, then Thunder Wave; on one with a status, attacks", () => {
  const moves = ["Spore", "Thunder Wave", "Energy Ball", "Body Slam"]; // (Shiinotic learns all four)
  const ai = (more) => ({ moves, ai: true, dmgOf: (m) => (m.name === "Energy Ball" ? 0.3 : 0.2), targetHp: 1, stages: {}, selfHp: 1, first: true, catching: true, koAt: 2, ...more });
  const used = (target, more) => { const c = {}; for (let i = 0; i < 300; i++) { const n = pickMove("756", target, Math.random, ai(more)).name; c[n] = (c[n] ?? 0) + 1; } return c; };
  assert.deepEqual(used("16", {}), { Spore: 300 }, "no status yet: Spore, every time");
  assert.deepEqual(used("16", { targetHp: 0.4, first: false }), { Spore: 300 }, "worn down too");
  for (const st of ["slp", "par"]) { const c = used("16", { targetStatus: st }); assert.ok(!c.Spore && !c["Thunder Wave"], `${st}: attacks (${JSON.stringify(c)})`); }
  assert.deepEqual(used("1", {}), { "Thunder Wave": 300 }, "a Grass type: no Spore (powder), Thunder Wave");
  // Not catching: sleep as any status move, from 100 (no 112).
  const plain = (more) => ({ moves: ["Hypnosis", "Thunder Wave"], ai: true, dmgOf: () => 0, targetHp: 1, stages: {}, selfHp: 1, first: true, ...more });
  const c = {}; for (let i = 0; i < 200; i++) { const n = pickMove("97", "16", Math.random, plain({ slower: true })).name; c[n] = (c[n] ?? 0) + 1; }
  assert.ok(c["Thunder Wave"] === 200, `slower: Thunder Wave (+2) over Hypnosis (+1): ${JSON.stringify(c)}`);
});

// Held to a move (a rampage, a two-turn move's hit: `force`): that one, as it is (never risen),
// even where the AI would choose another; Gigaton Hammer and Blood Moon never twice in a row (`last`).
test("pickMove: `force` holds it to one move, never risen; NO_REPEAT moves not twice in a row", async () => {
  const { NO_REPEAT } = await import("../mods/pokemon-herd/moves.js");
  const dmgOf = () => 0.3;
  for (let i = 0; i < 200; i++) {
    const m = pickMove("149", "36", Math.random, { moves: ["Outrage", "Fire Punch"], force: "Outrage", ai: true, dmgOf });
    assert.equal(m.name, "Outrage");
    assert.ok(!m.risen);
  }
  assert.ok(NO_REPEAT.has("Gigaton Hammer") && NO_REPEAT.has("Blood Moon"));
  for (let i = 0; i < 100; i++) assert.notEqual(pickMove("959", "143", Math.random, { moves: ["Gigaton Hammer", "Play Rough"], last: "Gigaton Hammer" }).name, "Gigaton Hammer");
  let hammer = 0;
  for (let i = 0; i < 100; i++) if (pickMove("959", "143", Math.random, { moves: ["Gigaton Hammer", "Play Rough"], last: "Play Rough" }).name === "Gigaton Hammer") hammer++;
  assert.ok(hammer > 0);
});

// Weather Ball as the games: in rain Water, in the sun Fire, in snow Ice, power 100; else Normal 50.
// The late moves (priority below 0): Avalanche, Revenge −4, Vital Throw −1, Circle Throw −6.
test("Weather Ball takes the weather's type at 100; the late moves' priority", async () => {
  const { PRIORITY } = await import("../mods/pokemon-herd/moves.js");
  for (const [w, t] of [["rain", "water"], ["storm", "water"], ["sunny", "fire"], ["snow", "ice"]]) {
    const m = pickMove("700", "143", () => 0.5, { moves: ["Weather Ball"], weather: w });
    assert.deepEqual([m.type, m.power], [t, 100], w);
  }
  const n = pickMove("700", "143", () => 0.5, { moves: ["Weather Ball"], weather: "night" });
  assert.deepEqual([n.type, n.power], ["normal", 50]);
  assert.equal(pickMove("700", "6", () => 0.5, { moves: ["Weather Ball"], weather: "rain" }).eff, 2, "Water on Charizard");
  assert.deepEqual([PRIORITY["Circle Throw"], PRIORITY["Dragon Tail"], PRIORITY["Beak Blast"]], [-6, -6, -3]);
});

// False Swipe never knocks one out (abilities.js SPARES): the AI doesn't count it a finisher.
test("the AI: False Swipe isn't a knock-out; another that is goes first", () => {
  const r = pickMove("212", "143", () => 0.5, { moves: ["False Swipe", "X-Scissor"], ai: true, dmgOf: (m) => (m.name === "False Swipe" ? 2 : 1), targetHp: 0.5 });
  assert.equal(r.name, "X-Scissor");
});

// False Swipe is for leaving it standing: it never rises to its type's top move (which could knock it out).
test("False Swipe never rises, catching or not", () => {
  for (const catching of [true, false]) {
    for (let i = 0; i < 400; i++) {
      const m = pickMove("807", "16", Math.random, { moves: ["False Swipe"], ai: true, dmgOf: () => 0.1, targetHp: 0.5, stages: {}, selfHp: 1, catching, koAt: 2 });
      assert.equal(m.name, "False Swipe");
      assert.ok(!m.risen);
    }
  }
});

// Catching, a sleep move first even when an attack could knock it out now (it's not to be knocked
// out): Breloom with Spore, False Swipe, Seed Bomb and Close Combat on a worn-down one.
test("catching: Spore first even when another move could finish it", () => {
  const moves = ["Spore", "False Swipe", "Seed Bomb", "Close Combat"];
  let n = 0;
  for (let i = 0; i < 300; i++) {
    const m = pickMove("286", "20", Math.random, { moves, ai: true, dmgOf: (x) => (x.name === "Close Combat" ? 0.9 : x.name === "Seed Bomb" ? 0.5 : 0.1), targetHp: 0.3, stages: {}, selfHp: 1, first: false, catching: true, koAt: 0.6 });
    if (m.name === "Spore") n++;
  }
  assert.equal(n, 300);
});

// Catching: no move rises to its type's top move (Seed Bomb to Frenzy Plant could knock it out).
test("catching: nothing rises (a risen move could knock it out)", () => {
  for (let i = 0; i < 600; i++) {
    const m = pickMove("286", "164", Math.random, { moves: ["Seed Bomb", "Close Combat"], ai: true, dmgOf: () => 0.2, targetHp: 0.6, stages: {}, selfHp: 1, first: false, catching: true, koAt: 1.2, targetStatus: "par" });
    assert.ok(!m.risen, `${m.name} rose`);
  }
});


// A defensive rise weighs the other's last move, as pokeemerald's AI_CV_SpDefUp / AI_CV_DefenseUp:
// at 60% health, Calm Mind after a physical hit always −2 (Psychic chosen over it); after a special
// one, sometimes kept.
test("setup moves: Calm Mind weighs the other's last move", async () => {
  const { movesetOf } = await import("../mods/pokemon-herd/moves.js");
  const moves = ["Psychic", "Calm Mind"];
  const phys = { name: "Earthquake", physical: true }, spec = { name: "Flamethrower", physical: false };
  const ai = (foeLast) => ({ moves, ai: true, dmgOf: () => 0.1, targetHp: 1, stages: {}, selfHp: 0.6, first: false, foeLast });
  const count = (foeLast) => { let n = 0; for (let i = 0; i < 400; i++) if (pickMove("65", "94", Math.random, ai(foeLast)).name === "Calm Mind") n++; return n; };
  assert.ok(movesetOf("65", moves).some((m) => m.name === "Calm Mind" && m.status));
  const afterPhys = count(phys), afterSpec = count(spec);
  assert.ok(afterSpec > afterPhys + 20, `special ${afterSpec} vs physical ${afterPhys}`);
});
