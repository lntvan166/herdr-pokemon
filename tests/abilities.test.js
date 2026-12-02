import test from "node:test";
import assert from "node:assert/strict";
import { abilityOf, abilSlot, abilityName, abilityText, rollAbil, eggAbil, works, newSide, meet, speedMul, immuneTo, onHit, afterHit, endTurn, sturdyHolds, stageMul, isHidden } from "../mods/pokemon-herd/abilities.js";

test("each one's ability: its slot, kept as it evolves; one saved before, one by its save slot", () => {
  assert.equal(abilityOf({ dex: 6, abil: 0 }), "blaze");
  assert.equal(abilityOf({ dex: 6, abil: 2 }), "solar-power");
  assert.equal(abilityOf({ dex: 4, abil: 2 }), "solar-power"); // Charmander's hidden one is Charizard's too
  assert.equal(abilityOf({ dex: 6, abil: 1 }), "blaze"); // no second one: its first
  assert.equal(abilityOf({ dex: 130, abil: 2 }), "moxie");
  assert.equal(abilityName("levitate"), "Levitate");
  assert.match(abilityText("blaze"), /Fire-type/);
  // None saved: one of its two by its slot, the same every time.
  const a = abilityOf({ dex: 1 }, "p123"), b = abilityOf({ dex: 1 }, "p123");
  assert.equal(a, b);
  assert.ok(["overgrow"].includes(a));
  const two = new Set(Array.from({ length: 40 }, (_, i) => abilityOf({ dex: 130 }, `s${i}`)));
  assert.deepEqual([...two], ["intimidate"]); // Gyarados: one normal, the hidden never by chance
  const kang = new Set(Array.from({ length: 40 }, (_, i) => abilityOf({ dex: 115 }, `s${i}`))); // Kangaskhan: Early Bird, Scrappy
  assert.equal(kang.size, 2);
  assert.ok(!isHidden({ dex: 115 }, "x"));
  assert.ok(works("levitate") && !works("cursed-body"));
});

test("how one gets its ability: one of two caught, the hidden one from a raid; an egg its mother's", () => {
  assert.equal(rollAbil(6, () => 0.9), 0); // Charizard: one only
  assert.equal(rollAbil(115, () => 0.9), 0);
  assert.equal(rollAbil(115, () => 0.1), 1);
  assert.equal(rollAbil(6, () => 0.9, true), 2);
  assert.equal(rollAbil(94, () => 0.9, true), 0); // Gengar: no hidden one
  assert.equal(eggAbil(115, 1, () => 0.5), 1); // her slot, 4 in 5
  assert.equal(eggAbil(115, 1, () => 0.9), 0);
  assert.equal(eggAbil(4, 2, () => 0.5), 2); // her hidden one, 3 in 5
  assert.notEqual(eggAbil(4, 2, () => 0.7), 2);
});

const mv = (type, more = {}) => ({ type, name: more.name ?? "X", physical: more.physical ?? false, stab: !!more.stab, eff: more.eff ?? 1, crit: !!more.crit, miss: !!more.miss, mul: more.mul ?? (more.miss ? 0 : 1), power: more.power ?? 80 });

test("in battle: immune to a type, a pinch, Intimidate, weather speed, Sturdy, stages", () => {
  // Levitate: a Ground move does nothing, and the attacker knows to pick another.
  const rotom = newSide("levitate");
  assert.ok(immuneTo(rotom, mv("ground")));
  const r = onHit(newSide(""), rotom, mv("ground", { physical: true, name: "Earthquake" }));
  assert.equal(r.mul, 0); assert.deepEqual(r.said.def, ["levitate"]);
  // Water Absorb: a quarter back.
  assert.equal(onHit(newSide(""), newSide("water-absorb"), mv("water")).heal, 0.25);
  // Wonder Guard: only a super-effective hit.
  assert.equal(onHit(newSide(""), newSide("wonder-guard"), mv("fire", { eff: 1 })).mul, 0);
  assert.equal(onHit(newSide(""), newSide("wonder-guard"), mv("fire", { eff: 2 })).mul, 1);
  // Blaze: its fire ×1.5 at a third of its health or less.
  assert.equal(onHit(newSide("blaze", 0.3), newSide(""), mv("fire")).mul, 1.5);
  assert.equal(onHit(newSide("blaze", 0.5), newSide(""), mv("fire")).mul, 1);
  // Huge Power: physical ×2, as in the games.
  assert.equal(onHit(newSide("huge-power"), newSide(""), mv("water", { physical: true })).mul, 2);
  // Iron Fist on a punch (its flag from PokeAPI).
  assert.equal(onHit(newSide("iron-fist"), newSide(""), mv("fire", { physical: true, name: "Fire Punch" })).mul, 1.2);
  assert.equal(onHit(newSide("iron-fist"), newSide(""), mv("fire", { name: "Flamethrower" })).mul, 1);
  // Thick Fat: fire and ice ×½; Multiscale at full health ×½.
  assert.equal(onHit(newSide(""), newSide("thick-fat"), mv("ice")).mul, 0.5);
  assert.equal(onHit(newSide(""), newSide("multiscale", 1), mv("ice")).mul, 0.5);
  assert.equal(onHit(newSide(""), newSide("multiscale", 0.8), mv("ice")).mul, 1);
  // Intimidate: their Attack a stage down for the battle (physical hits ×2/3); Inner Focus shrugs it off.
  const gyara = newSide("intimidate"), ursa = newSide("guts");
  assert.deepEqual(meet(gyara, ursa).a, ["intimidate"]);
  assert.equal(ursa.st.atk, -1);
  assert.ok(Math.abs(onHit(ursa, gyara, mv("ground", { physical: true })).mul - 2 / 3) < 1e-9);
  assert.equal(onHit(ursa, gyara, mv("ground")).mul, 1); // special: untouched
  const calm = newSide("inner-focus"); meet(newSide("intimidate"), calm); assert.equal(calm.st.atk, 0);
  const proud = newSide("defiant"); meet(newSide("intimidate"), proud); assert.equal(proud.st.atk, 1);
  // Swift Swim: ×2 in the rain.
  assert.equal(speedMul(newSide("swift-swim"), "rain"), 2);
  assert.equal(speedMul(newSide("swift-swim"), "sunny"), 1);
  // Moxie: a stage up for each it knocks out; Speed Boost each turn; Justified on a Dark hit.
  const mox = newSide("moxie");
  afterHit(mox, newSide(""), mv("dark"), { fainted: true, mul: 1 });
  assert.equal(mox.st.atk, 1);
  const sb = newSide("speed-boost"); endTurn(sb); endTurn(sb); assert.equal(speedMul(sb, "clear"), 2);
  const just = newSide("justified"); afterHit(newSide(""), just, mv("dark"), { fainted: false, mul: 1 }); assert.equal(just.st.atk, 1);
  assert.equal(stageMul(-1), 2 / 3); assert.equal(stageMul(2), 2);
  // Sturdy: from full health, it hangs on.
  assert.ok(sturdyHolds(newSide("sturdy"), 1) && !sturdyHolds(newSide("sturdy"), 0.9));
  // No Guard: a miss is a hit.
  assert.ok(!onHit(newSide("no-guard"), newSide(""), mv("fire", { miss: true })).miss);
  // A crit through Shell Armor: none.
  assert.equal(onHit(newSide(""), newSide("shell-armor"), mv("fire", { crit: true, mul: 1.5 })).crit, false);
});

import { itemUse, useItem, loadPicks } from "../mods/pokemon-herd/picks.js";
import { layEgg } from "../mods/pokemon-herd/breed.js";
import { towerPay } from "../mods/pokemon-herd/trainers.js";
test("an Ability Capsule swaps its two, an Ability Patch gives the hidden one; kept as saved; an egg's from its mother", () => {
  const kang = { dex: 115, abil: 0 };
  assert.equal(itemUse(kang, "p1", "ability-capsule"), "ability");
  assert.equal(useItem(kang, "p1", "ability-capsule").pick.abil, 1);
  assert.equal(itemUse({ dex: 6, abil: 0 }, "p1", "ability-capsule"), null); // Charizard: one only
  assert.equal(useItem({ dex: 6, abil: 0 }, "p1", "ability-patch").pick.abil, 2);
  assert.equal(useItem({ dex: 6, abil: 2 }, "p1", "ability-patch").pick.abil, 0); // (and back, as Scarlet and Violet's)
  assert.equal(itemUse({ dex: 94 }, "p1", "ability-patch"), null); // Gengar: none hidden
  assert.equal(loadPicks({ v: 2, panes: { p: { dex: 6, abil: 2 } } }).panes.p.abil, 2);
  // An egg: its mother's slot 4 in 5 (her hidden one 3 in 5).
  const egg = layEgg({ dex: 4, gender: "f", abil: 2 }, { dex: 4, gender: "m" }, 0, () => 0.1, null, ["box-a", "box-b"]);
  assert.equal(egg.abil, 2);
  assert.ok(towerPay(28).items.some(([id]) => id === "ability-patch"));
});

import { sparTurns } from "../mods/pokemon-herd/spar.js";
test("in a spar too: Intimidate as they meet, Sturdy hangs on, each said once", () => {
  let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const r = sparTurns({ key: "130", ab: "intimidate" }, { key: "68", ab: "guts" }, rnd);
  assert.deepEqual(r.entry.a, ["intimidate"]);
  // Mewtwo at a Magikarp with Sturdy: its first blow leaves a sliver.
  for (let i = 0; i < 20; i++) {
    const s = sparTurns({ key: "150", ab: "pressure" }, { key: "129", ab: "sturdy" }, rnd);
    const first = s.turns.find((t) => t.by === "a" && t.move && !t.move.miss);
    if (!first) continue;
    assert.ok(first.hp >= 0.01, `left ${first.hp}`);
    assert.ok(first.abil?.includes("sturdy"));
    const again = s.turns.filter((t) => t.abil?.includes("sturdy"));
    assert.equal(again.length, 1, "said once");
  }
});

test("its ability stays as it moves between the strip and the Box (its slot written in on load)", () => {
  const loaded = loadPicks({ v: 2, panes: { "w1:p2": { dex: 16 } } }).panes["w1:p2"];
  assert.ok([0, 1].includes(loaded.abil));
  for (const key of ["box-1-16", "box-2-16", "p9"]) assert.equal(abilityOf(loaded, key), abilityOf(loaded, "w1:p2"), key);
});

test("Fluffy: a contact Fire move ×1 (½ × 2); Compound Eyes: hits acc × 1.3 of the time", () => {
  assert.equal(onHit(newSide(""), newSide("fluffy"), mv("fire", { physical: true, name: "Fire Punch" })).mul, 1);
  assert.equal(onHit(newSide(""), newSide("fluffy"), mv("fire", { name: "Flamethrower" })).mul, 2);
  assert.equal(onHit(newSide(""), newSide("fluffy"), mv("normal", { physical: true, name: "Body Slam" })).mul, 0.5);
  // Thunder, 70%: 91% with Compound Eyes.
  let seed = 4; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let hits = 0; const N = 20000;
  for (let i = 0; i < N; i++) { const miss = rnd() < 0.3; if (!onHit(newSide("compound-eyes"), newSide(""), mv("electric", { miss }), { missRate: 0.3 }, rnd).miss) hits++; }
  assert.ok(Math.abs(hits / N - 0.91) < 0.015, String(hits / N));
});

test("both with the same ability: said for each side (a spar)", () => {
  let seed = 8; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const r = sparTurns({ key: "130", ab: "intimidate" }, { key: "130", ab: "intimidate" }, rnd);
  assert.deepEqual([r.entry.a, r.entry.b], [["intimidate"], ["intimidate"]]);
  // Mewtwo at two Sturdy Magikarp in turn: each said once for its side.
  const s = sparTurns({ key: "150", ab: "pressure" }, { key: "129", ab: "sturdy" }, rnd);
  assert.ok(s.turns.filter((t) => t.abil?.includes("sturdy")).length <= 1);
});

// A move's stages on its own user (move-stages.js, the games'): Close Combat's Def and SpD down even
// as the other faints, Power-Up Punch's Attack up; none on a miss. Sacred Sword ignores the target's.
test("moves' stages: Close Combat, Power-Up Punch, Sacred Sword", async () => {
  const A = await import("../mods/pokemon-herd/abilities.js");
  const a = A.newSide(""), d = A.newSide("");
  const cc = { name: "Close Combat", type: "fighting", physical: true, mul: 1.5, eff: 1 };
  const r = A.afterHit(a, d, cc, { mul: 1.5, fainted: true });
  assert.deepEqual([a.st.def, a.st.spd], [-1, -1]);
  assert.deepEqual(r.stages.att, [["def", -1], ["spd", -1]]);
  assert.equal(A.stageWords(r.stages.att), "Def↓ SpD↓");
  A.afterHit(a, d, cc, { mul: 0, miss: true });
  assert.equal(a.st.def, -1, "a miss: nothing");
  const b = A.newSide("");
  A.afterHit(b, d, { name: "Power-Up Punch", type: "fighting", physical: true }, { mul: 1 });
  assert.equal(b.st.atk, 1);
  const up = A.newSide(""); up.st.def = 2;
  const plain = A.onHit(A.newSide(""), up, { name: "Brick Break", type: "fighting", physical: true, mul: 1, eff: 1 }).mul;
  const sword = A.onHit(A.newSide(""), up, { name: "Sacred Sword", type: "fighting", physical: true, mul: 1, eff: 1 }).mul;
  assert.ok(Math.abs(sword / plain - 2) < 1e-9, "its +2 Defense counted for nothing");
});

// Recoil and crash, as the games' (selfHurt): Brave Bird a third of what it dealt; High Jump Kick
// missed, half its health; Rock Head no recoil, Magic Guard neither; one risen (1 in 8), none.
test("recoil and crash", async () => {
  const A = await import("../mods/pokemon-herd/abilities.js");
  const bb = { name: "Brave Bird", type: "flying", physical: true };
  assert.ok(Math.abs(A.selfHurt(A.newSide(""), bb, { mul: 1 }, 0.6).hurt - 0.198) < 1e-9);
  assert.equal(A.selfHurt(A.newSide(""), bb, { mul: 1 }, 0.6).word, "Recoil!");
  assert.equal(A.selfHurt(A.newSide("rock-head"), bb, { mul: 1 }, 0.6).hurt, 0);
  assert.equal(A.selfHurt(A.newSide(""), { ...bb, risen: true }, { mul: 1 }, 0.6).hurt, 0);
  const hjk = { name: "High Jump Kick", type: "fighting", physical: true };
  assert.equal(A.selfHurt(A.newSide(""), hjk, { mul: 0, miss: true }, 0).hurt, 0.5);
  assert.equal(A.selfHurt(A.newSide("rock-head"), hjk, { mul: 0, miss: true }, 0).hurt, 0.5, "Rock Head: recoil only");
  assert.equal(A.selfHurt(A.newSide("magic-guard"), hjk, { mul: 0, miss: true }, 0).hurt, 0);
  assert.equal(A.selfHurt(A.newSide(""), hjk, { mul: 1 }, 0.5).hurt, 0, "it hit: no crash");
});

// Items held in battle, as the games'.
test("battle items: damage, speed, Focus Sash, Air Balloon, Weakness Policy, costs, Choice lock", async () => {
  const A = await import("../mods/pokemon-herd/abilities.js");
  const { pickMove } = await import("../mods/pokemon-herd/moves.js");
  const hit = (att, def, m) => A.onHit(att, def, { type: "normal", physical: true, mul: 1, eff: 1, ...m }).mul;
  const plain = hit(A.newSide(""), A.newSide(""), { name: "Tackle" });
  const w = (item, m = {}, defItem = "", nfe = false) => hit(A.newSide("", 1, { item }), A.newSide("", 1, { item: defItem, nfe }), { name: "Tackle", ...m }) / plain;
  assert.ok(Math.abs(w("life-orb") - 1.3) < 1e-9);
  assert.ok(Math.abs(w("choice-band") - 1.5) < 1e-9);
  assert.ok(Math.abs(w("choice-specs") - 1) < 1e-9, "Specs: not a physical move");
  assert.ok(Math.abs(w("expert-belt", { eff: 2 }) - 1.2) < 1e-9);
  assert.ok(Math.abs(w("", { physical: false }, "assault-vest") - 1 / 1.5) < 1e-9);
  assert.ok(Math.abs(w("", {}, "eviolite", true) - 1 / 1.5) < 1e-9);
  assert.equal(w("", {}, "eviolite", false), 1, "fully evolved: nothing");
  assert.equal(A.speedMul(A.newSide("", 1, { item: "choice-scarf" }), "clear"), 1.5);
  // Focus Sash: once.
  const sash = A.newSide("", 1, { item: "focus-sash" });
  assert.equal(A.sturdyHolds(sash, 1), "focus-sash");
  assert.equal(A.sturdyHolds(sash, 1), "", "used up");
  // Air Balloon: Ground misses till a hit pops it.
  const bal = A.newSide("", 1, { item: "air-balloon" });
  assert.equal(hit(A.newSide(""), bal, { name: "Earthquake", type: "ground" }), 0);
  A.afterHit(A.newSide(""), bal, { name: "Tackle", type: "normal" }, { mul: 1 });
  assert.ok(hit(A.newSide(""), bal, { name: "Earthquake", type: "ground" }) > 0, "popped");
  // Weakness Policy: +2 Atk and SpA, once.
  const wp = A.newSide("", 1, { item: "weakness-policy" });
  A.afterHit(A.newSide(""), wp, { name: "Tackle" }, { mul: 1, eff: 2 });
  assert.deepEqual([wp.st.atk, wp.st.spa], [2, 2]);
  // Costs: Life Orb a tenth; Rocky Helmet a sixth (a move that touches); Shell Bell an eighth back.
  assert.ok(Math.abs(A.selfHurt(A.newSide("", 1, { item: "life-orb" }), { name: "Surf" }, { mul: 1 }, 0.4).hurt - 0.1) < 1e-9);
  assert.ok(Math.abs(A.selfHurt(A.newSide(""), { name: "Tackle" }, { mul: 1 }, 0.4, 1, A.newSide("", 1, { item: "rocky-helmet" })).hurt - 1 / 6) < 1e-9);
  assert.equal(A.selfHurt(A.newSide(""), { name: "Surf" }, { mul: 1 }, 0.4, 1, A.newSide("", 1, { item: "rocky-helmet" })).hurt, 0, "Surf doesn't touch");
  assert.ok(Math.abs(A.selfHurt(A.newSide("", 1, { item: "shell-bell" }), { name: "Surf" }, { mul: 1 }, 0.4).hurt + 0.05) < 1e-9);
  assert.equal(A.selfHurt(A.newSide("magic-guard", 1, { item: "life-orb" }), { name: "Surf" }, { mul: 1 }, 0.4).hurt, 0);
  // Choice: locked into its first move.
  const ch = A.newSide("", 1, { item: "choice-band" });
  A.afterHit(ch, A.newSide(""), { name: "Iron Head" }, { mul: 1 });
  assert.equal(A.lockOf(ch), "Iron Head");
  for (let i = 0; i < 50; i++) { const m = pickMove("983", "94", Math.random, { lock: A.lockOf(ch) }); assert.equal(m.base ?? m.name, "Iron Head"); }
  // Leftovers: a sixteenth.
  assert.equal(A.leftovers({ ...A.newSide("", 0.5, { item: "leftovers" }) }), 1 / 16);
});

// A Mega's own ability, as the games': Mega Charizard X Tough Claws, Y Drought; none for others.
test("Mega abilities", async () => {
  const A = await import("../mods/pokemon-herd/abilities.js");
  assert.equal(A.megaAbility("6mX"), "tough-claws");
  assert.equal(A.megaAbility("6mY"), "drought");
  assert.equal(A.megaAbility("94m"), "shadow-tag");
  assert.equal(A.megaAbility("6"), null);
  // Tough Claws works: a contact move ×1.3.
  const plain = A.onHit(A.newSide(""), A.newSide(""), { name: "Dragon Claw", type: "dragon", physical: true, mul: 1, eff: 1 }).mul;
  const claws = A.onHit(A.newSide(A.megaAbility("6mX")), A.newSide(""), { name: "Dragon Claw", type: "dragon", physical: true, mul: 1, eff: 1 }).mul;
  assert.ok(Math.abs(claws / plain - 1.3) < 1e-9);
});

// Mega Evolving: in with its own ability first (Gyarados' Intimidate), then its Mega's; a Mega's
// own Intimidate works as it evolves (Mega Manectric).
test("Mega Evolving: its own ability first, then its Mega's", async () => {
  const A = await import("../mods/pokemon-herd/abilities.js");
  const gy = A.newSide("intimidate"), foe = A.newSide("");
  A.meet(gy, foe);
  assert.equal(foe.st.atk, -1);
  const m = A.megaEvolve(gy, foe, "mold-breaker");
  assert.equal(gy.ab, "mold-breaker");
  assert.deepEqual(m.a, ["mold-breaker"]);
  assert.equal(foe.st.atk, -1, "no second drop");
  const man = A.newSide("static"), foe2 = A.newSide("");
  A.meet(man, foe2);
  A.megaEvolve(man, foe2, "intimidate");
  assert.equal(foe2.st.atk, -1, "its Mega's Intimidate as it evolves");
});

// Sucker Punch fails on one not about to attack (a setup move, or it moved first); Supreme Overlord
// ×1.1 for each fallen, five at most.
test("Sucker Punch fails; Supreme Overlord", async () => {
  const A = await import("../mods/pokemon-herd/abilities.js");
  const sp = { name: "Sucker Punch" };
  assert.equal(A.suckerFails(sp, { name: "Swords Dance", status: true }, false), true);
  assert.equal(A.suckerFails(sp, { name: "Shadow Ball" }, true), true, "it moved first");
  assert.equal(A.suckerFails(sp, { name: "Shadow Ball" }, false), false);
  assert.equal(A.suckerFails(sp, null, false), true, "an item, a switch");
  assert.equal(A.suckerFails({ name: "Kowtow Cleave" }, { status: true }, false), false);
  const m = { name: "Kowtow Cleave", type: "dark", physical: true, mul: 1, eff: 1 };
  const base = A.onHit(A.newSide("supreme-overlord"), A.newSide(""), m).mul;
  const two = A.onHit({ ...A.newSide("supreme-overlord"), fallen: 2 }, A.newSide(""), m).mul;
  const nine = A.onHit({ ...A.newSide("supreme-overlord"), fallen: 9 }, A.newSide(""), m).mul;
  assert.ok(Math.abs(two / base - 1.2) < 1e-9);
  assert.ok(Math.abs(nine / base - 1.5) < 1e-9, "five at most");
});

// A regional form's own abilities: Hisuian Arcanine Rock Head (hidden), not Justified.
test("regional forms' own abilities", async () => {
  const A = await import("../mods/pokemon-herd/abilities.js");
  assert.equal(A.abilityOf({ dex: 59, form: "0001", abil: 2 }), "rock-head");
  assert.equal(A.abilityOf({ dex: 59, abil: 2 }), "justified");
  assert.equal(A.abilityOf({ dex: 59, form: "0001", abil: 0 }), "intimidate");
});

// What the AI may count on, as a player would: an ability's immunity once it's shown, or when its
// kind has only the one; an Air Balloon always (in plain sight).
test("known immunities: shown, or the only one", async () => {
  const A = await import("../mods/pokemon-herd/abilities.js");
  const eq = { name: "Earthquake", type: "ground", physical: true, mul: 1, eff: 1 };
  const two = [26, 30, 0]; // (a kind with Levitate or another)
  const lev = A.newSide("levitate");
  assert.equal(A.knownImmune(lev, eq, two), false, "not shown yet (it may have the other)");
  A.onHit(A.newSide(""), lev, eq);
  assert.equal(A.knownImmune(lev, eq, two), true, "shown: Earthquake missed it");
  assert.equal(A.knownImmune(A.newSide("levitate"), eq, [26, 0, 0]), true, "its kind's only one");
  assert.equal(A.knownImmune(A.newSide("", 1, { item: "air-balloon" }), eq, two), true);
});

// An Ability Patch both ways (Scarlet and Violet's): to its hidden one, and back to its first.
test("Ability Patch: to its hidden one and back", async () => {
  const P = await import("../mods/pokemon-herd/picks.js");
  const A = await import("../mods/pokemon-herd/abilities.js");
  const k = { dex: 983, abil: 0 };
  const hidden = P.useItem(k, "s", "ability-patch", {}).pick;
  assert.equal(A.abilityOf(hidden, "s"), "pressure");
  assert.equal(P.itemUse(hidden, "s", "ability-capsule"), null, "a Capsule: not on a hidden one");
  const back = P.useItem(hidden, "s", "ability-patch", {}).pick;
  assert.equal(A.abilityOf(back, "s"), "defiant");
});

// Statuses in a battle, as the games': who can have which, a turn lost, burn and poison at the
// end, Guts, a burn halving physical moves, an Orb, a ball's odds.
test("statuses: immunities, turns lost, burn, poison, Guts, Orbs", async () => {
  const A = await import("../mods/pokemon-herd/abilities.js");
  const T = await import("../mods/pokemon-herd/trainer.js");
  assert.equal(A.canStatus(A.newSide(""), "brn", ["fire"]), false, "a Fire type burns not");
  assert.equal(A.canStatus(A.newSide(""), "par", ["electric"]), false);
  assert.equal(A.canStatus(A.newSide(""), "psn", ["steel"]), false);
  assert.equal(A.canStatus(A.newSide("limber"), "par", ["normal"]), false);
  assert.equal(A.canStatus({ ...A.newSide(""), status: "brn" }, "par", ["normal"]), false, "one at a time");
  assert.equal(A.canStatus(A.newSide(""), "brn", ["normal"]), true);
  const frozen = { ...A.newSide(""), status: "frz" };
  assert.equal(A.statusSkip(frozen, () => 0.9), "frz");
  assert.equal(A.statusSkip(frozen, () => 0.1), "thaw");
  assert.equal(frozen.status, null);
  assert.equal(A.statusSkip({ ...A.newSide(""), status: "par" }, () => 0.1), "par");
  assert.equal(A.statusEnd({ ...A.newSide(""), status: "brn" }).delta, -1 / 16);
  assert.equal(A.statusEnd({ ...A.newSide(""), status: "psn" }).delta, -1 / 8);
  assert.equal(A.statusEnd({ ...A.newSide("poison-heal"), status: "psn" }).delta, 1 / 8);
  const m = { name: "Tackle", type: "normal", physical: true, mul: 1, eff: 1 };
  const plain = A.onHit(A.newSide(""), A.newSide(""), m).mul;
  assert.equal(A.onHit({ ...A.newSide(""), status: "brn" }, A.newSide(""), m).mul / plain, 0.5);
  assert.equal(A.onHit({ ...A.newSide("guts"), status: "brn" }, A.newSide(""), m).mul / plain, 1.5);
  assert.equal(A.speedMul({ ...A.newSide(""), status: "par" }, "clear"), 0.5);
  assert.equal(A.orbStatus(A.newSide("", 1, { item: "flame-orb" }), ["normal"]), "brn");
  assert.equal(A.orbStatus(A.newSide("", 1, { item: "flame-orb" }), ["fire"]), null);
  const c0 = T.catchChance("poke-ball", { dex: 16, hp: 0.5 }), c1 = T.catchChance("poke-ball", { dex: 16, hp: 0.5, status: "par" });
  assert.ok(c1 > c0);
  // Asleep, as frozen: ×2.5 (the games' best).
  const base = T.catchChance("poke-ball", { dex: 10, hp: 1 }, null);
  const frz = T.catchChance("poke-ball", { dex: 10, hp: 1, status: "frz" }), slp = T.catchChance("poke-ball", { dex: 10, hp: 1, status: "slp" });
  assert.equal(slp, frz);
  assert.ok(slp > c1 && slp > base);
  const pidgey = (status) => T.catchChance("poke-ball", { dex: 144, hp: 1, status }); // (a low rate: under the 0.95 cap)
  assert.ok(Math.abs(pidgey("slp") / pidgey(undefined) - 2.5) < 1e-9, String(pidgey("slp") / pidgey(undefined)));
});

test("Chloroblast costs half its health; Thunderclap fails as Sucker Punch does", async () => {
  const { selfHurt, suckerFails, newSide } = await import("../mods/pokemon-herd/abilities.js");
  const r = selfHurt(newSide(""), { name: "Chloroblast" }, { miss: false, mul: 1 }, 0.3);
  assert.equal(r.hurt, 0.5);
  assert.equal(selfHurt(newSide("magic-guard"), { name: "Chloroblast" }, { miss: false, mul: 1 }, 0.3).hurt, 0);
  assert.equal(suckerFails({ name: "Thunderclap" }, { status: true }, false), true);
});

// Protean (Gen 6-8's): it becomes its move's type, STAB on any, said with the type; again only when
// the type changes.
test("Protean: its move's type, STAB, said once a change", async () => {
  const { onHit, newSide, sayName } = await import("../mods/pokemon-herd/abilities.js");
  const att = newSide("protean"), def = newSide("");
  const r = onHit(att, def, { type: "fairy", physical: true, stab: false, mul: 1, eff: 1 }, {}, () => 0.99);
  assert.ok(Math.abs(r.mul - 1.5) < 1e-9, String(r.mul));
  assert.equal(att.typeAs, "fairy");
  assert.deepEqual(r.said.att, ["protean:fairy"]);
  assert.equal(sayName("protean:fairy"), "Protean: Fairy");
  assert.deepEqual(onHit(att, def, { type: "fairy", physical: true, stab: false, mul: 1, eff: 1 }, {}, () => 0.99).said.att, []);
});

// Protean as Gen 9's: once, before its first move (said then, and as it came in); its own types'
// STAB gone after (Flower Trick, Grass, once it became Fairy).
test("Protean: once a time in, then its new type's STAB only", async () => {
  const { onHit, newSide, meet } = await import("../mods/pokemon-herd/abilities.js");
  const att = newSide("protean"), def = newSide("");
  assert.deepEqual(meet(att, def).a, [], "said once, with its type, before its first move");
  onHit(att, def, { type: "fairy", physical: true, stab: false, mul: 1, eff: 1 }, {}, () => 0.99);
  const grass = onHit(att, def, { type: "grass", physical: true, stab: true, mul: 1.5, eff: 1 }, {}, () => 0.99);
  assert.equal(att.typeAs, "fairy", "no second change");
  assert.deepEqual(grass.said.att, []);
  assert.ok(Math.abs(grass.mul - 1) < 1e-9, `its Grass STAB gone: ${grass.mul}`);
});

test("Static, Flame Body, Poison Point on touching; Gorilla Tactics locks; Sheer Force spares the Life Orb", async () => {
  const { contactStatus, newSide, locks, lockOf, selfHurt } = await import("../mods/pokemon-herd/abilities.js");
  const att = newSide("");
  assert.equal(contactStatus(newSide("flame-body"), att, { name: "Close Combat" }, true, ["fighting"], () => 0.1), "brn");
  assert.equal(contactStatus(newSide("static"), newSide(""), { name: "Flamethrower" }, true, [], () => 0.1), null, "not a contact move");
  assert.equal(contactStatus(newSide("static"), newSide(""), { name: "Close Combat" }, true, ["electric"], () => 0.1), null, "Electric: never paralysed");
  const g = newSide("gorilla-tactics"); g.locked = "Close Combat";
  assert.ok(locks(g)); assert.equal(lockOf(g), "Close Combat");
  const sf = newSide("sheer-force"); sf.item = "life-orb";
  assert.equal(selfHurt(sf, { name: "Flamethrower" }, { miss: false, mul: 1 }, 0.3).hurt, 0, "Flamethrower's burn chance: no Life Orb cost");
});

// Confusion (Gen 7 on): 2 to 5 turns, 1 in 3 it hits itself, then it snaps out; Own Tempo never.
test("confusion: turns, hitting itself, snapping out; Own Tempo", async () => {
  const { canStatus, confusedTurn, confuseTurns, newSide } = await import("../mods/pokemon-herd/abilities.js");
  const { CONFUSE, STATUS_MOVES } = await import("../mods/pokemon-herd/move-stages.js");
  assert.equal(CONFUSE["Dynamic Punch"], 1);
  assert.equal(CONFUSE.Hurricane, 0.3);
  assert.equal(STATUS_MOVES["Confuse Ray"][1], "cnf");
  const s = newSide(""); s.status = "brn";
  assert.ok(canStatus(s, "cnf"), "burned and confused both");
  assert.ok(!canStatus(newSide("own-tempo"), "cnf"));
  assert.ok([2, 3, 4, 5].includes(confuseTurns(() => 0)) && confuseTurns(() => 0.99) === 5);
  s.confused = 2;
  assert.equal(confusedTurn(s, () => 0.1), "hurt");
  assert.equal(confusedTurn(s, () => 0.1), "end");
  assert.equal(confusedTurn(s, () => 0.1), null);
});

test("Protean changes its type even when its first move misses", async () => {
  const { onHit, newSide } = await import("../mods/pokemon-herd/abilities.js");
  const att = newSide("protean");
  const r = onHit(att, newSide(""), { type: "ice", physical: true, stab: false, mul: 0, miss: true, eff: 1 }, {}, () => 0.99);
  assert.equal(att.typeAs, "ice");
  assert.deepEqual(r.said.att, ["protean:ice"]);
});

// Sleep, as the games' (Gen 5 on): Spore, Sleep Powder, Hypnosis, Sing, Grass Whistle, Lovely Kiss,
// Dark Void; 1 to 3 turns asleep, then it wakes and moves that turn. Insomnia, Vital Spirit, Sweet
// Veil, Comatose never; a Grass type and Overcoat not by powder (Spore, Sleep Powder); Soundproof
// not by sound (Sing, Grass Whistle); one with a status already never.
test("sleep: who can be put to sleep, by which move", async () => {
  const { canStatus, newSide, knownImmune } = await import("../mods/pokemon-herd/abilities.js");
  const { STATUS_MOVES } = await import("../mods/pokemon-herd/move-stages.js");
  for (const n of ["Spore", "Sleep Powder", "Hypnosis", "Sing", "Grass Whistle", "Lovely Kiss", "Dark Void"]) assert.equal(STATUS_MOVES[n][1], "slp", n);
  assert.equal(STATUS_MOVES.Spore[2], 100);
  assert.equal(STATUS_MOVES["Sleep Powder"][2], 75);
  assert.equal(STATUS_MOVES["Dark Void"][2], 50);
  assert.equal(STATUS_MOVES.Yawn, undefined);
  assert.ok(canStatus(newSide(""), "slp", ["normal"], "Hypnosis"));
  for (const ab of ["insomnia", "vital-spirit", "sweet-veil", "comatose"]) assert.ok(!canStatus(newSide(ab), "slp", ["normal"], "Hypnosis"), ab);
  assert.ok(!canStatus({ ...newSide(""), status: "par" }, "slp", ["normal"], "Hypnosis"), "one at a time");
  assert.ok(!canStatus(newSide(""), "slp", ["grass"], "Spore"), "powder: not a Grass type");
  assert.ok(!canStatus(newSide(""), "slp", ["grass", "poison"], "Sleep Powder"));
  assert.ok(!canStatus(newSide("overcoat"), "slp", ["bug"], "Spore"), "powder: not Overcoat");
  assert.ok(canStatus(newSide(""), "slp", ["grass"], "Hypnosis"), "a Grass type sleeps by Hypnosis");
  assert.ok(canStatus(newSide("overcoat"), "slp", ["bug"], "Sing"));
  assert.ok(!canStatus(newSide("soundproof"), "slp", ["normal"], "Sing"), "sound: not Soundproof");
  assert.ok(!canStatus(newSide("soundproof"), "slp", ["normal"], "Grass Whistle"));
  assert.ok(canStatus(newSide("soundproof"), "slp", ["normal"], "Spore"));
  // Shown (or its kind's only one), the AI knows: Insomnia on Hypnosis.
  const ins = { ...newSide("insomnia"), revealed: true };
  assert.ok(knownImmune(ins, { name: "Hypnosis", type: "psychic", status: true, inflict: "slp" }));
  assert.ok(!knownImmune(newSide("insomnia"), { name: "Hypnosis", type: "psychic", status: true, inflict: "slp" }), "not yet shown");
  assert.ok(!knownImmune({ ...newSide(""), revealed: true }, { name: "Hypnosis", type: "psychic", status: true, inflict: "slp" }));
});

test("sleep: 1 to 3 turns lost, then it wakes and moves; on the fight's rnd", async () => {
  const { statusSkip, sleepTurns, newSide, STATUS_SAY, SKIP_SAY, STATUS_NAMES_SHORT } = await import("../mods/pokemon-herd/abilities.js");
  assert.equal(sleepTurns(() => 0), 1);
  assert.equal(sleepTurns(() => 0.5), 2);
  assert.equal(sleepTurns(() => 0.99), 3);
  assert.equal(STATUS_SAY.slp, "It fell asleep!");
  assert.equal(SKIP_SAY.slp, "Fast asleep!");
  assert.equal(SKIP_SAY.wake, "It woke up!");
  assert.equal(STATUS_NAMES_SHORT.slp, "SLP");
  for (const n of [1, 2, 3]) {
    const s = { ...newSide(""), status: "slp", sleep: n };
    const seen = [];
    for (let i = 0; i < 5 && s.status; i++) seen.push(statusSkip(s, () => { throw new Error("no roll while asleep"); }));
    assert.deepEqual(seen, [...Array(n).fill("slp"), "wake"], String(n));
    assert.equal(s.status, null);
    assert.equal(statusSkip(s, () => 0.5), null, "awake: it moves");
  }
});

// Wonder Guard keeps off damaging moves that aren't super effective, never a status move (the AI
// still uses Thunder Wave, Spore on a shown Shedinja); Sap Sipper, a Grass move, Spore too.
test("Wonder Guard doesn't block status moves; Sap Sipper does block Spore", async () => {
  const { knownImmune, immuneTo, newSide } = await import("../mods/pokemon-herd/abilities.js");
  const { pickMove } = await import("../mods/pokemon-herd/moves.js");
  const wg = { ...newSide("wonder-guard"), revealed: true };
  const spore = { name: "Spore", type: "grass", status: true, inflict: "slp" }, wave = { name: "Thunder Wave", type: "electric", status: true, inflict: "par" };
  assert.ok(!knownImmune(wg, spore) && !knownImmune(wg, wave));
  assert.ok(immuneTo(wg, { name: "Tackle", type: "normal", eff: 1 }), "a plain hit still kept off");
  assert.ok(knownImmune({ ...newSide("sap-sipper"), revealed: true }, spore));
  // The AI, catching a shown Shedinja (292): Spore first.
  const how = { moves: ["Spore", "Thunder Wave", "Energy Ball", "Body Slam"], ai: true, dmgOf: () => 0.2, targetHp: 1, stages: {}, selfHp: 1, first: true, catching: true, koAt: 2, immune: (m) => knownImmune(wg, m) };
  for (let i = 0; i < 50; i++) assert.equal(pickMove("756", "292", Math.random, how).name, "Spore");
});

// Rampage (abilities.js rampageAfter): 2 or 3 turns, then confused by fatigue; a miss ends it, no
// confusion; Own Tempo never confused; one risen to it (a gift) none.
test("rampageAfter: 2 or 3 turns in all, then confused; a miss ends it; Own Tempo spared", async () => {
  const { rampageAfter, forcedMove, lostTurn } = await import("../mods/pokemon-herd/abilities.js");
  const out = { name: "Outrage" };
  for (const [r, turns] of [[0.1, 2], [0.9, 3]]) {
    const s = newSide("", 1);
    const seen = [];
    for (let i = 0; i < turns; i++) { seen.push(forcedMove(s)); assert.equal(rampageAfter(s, out, true, () => r), i === turns - 1); }
    assert.deepEqual(seen, [null, ...Array(turns - 1).fill("Outrage")]);
    assert.ok(s.confused >= 2 && s.confused <= 5 && !s.rampage);
  }
  const s = newSide("", 1);
  rampageAfter(s, out, true, () => 0.9);
  assert.equal(rampageAfter(s, out, false, () => 0.9), false, "missed: over");
  assert.ok(!s.rampage && !s.confused);
  const t = newSide("own-tempo", 1);
  rampageAfter(t, out, true, () => 0.1);
  assert.equal(rampageAfter(t, out, true, () => 0.1), false);
  assert.ok(!t.confused && !t.rampage);
  const u = newSide("", 1);
  assert.equal(rampageAfter(u, { name: "Outrage", risen: true }, true, () => 0.1), false);
  assert.equal(u.rampage, null);
  rampageAfter(u, out, true, () => 0.1); lostTurn(u);
  assert.equal(forcedMove(u), null, "a turn lost ends it");
});

// Two-turn moves (abilities.js chargeTurn): a turn charging (no hit), then the hit; Solar Beam
// none in the sun; Shadow Force and Phantom Force out of reach meanwhile (vanished); one risen to it
// (a gift) none.
test("chargeTurn: a turn charging, then the hit; Solar Beam not in the sun; Shadow Force out of reach", async () => {
  const { chargeTurn, vanished, forcedMove, CHARGE } = await import("../mods/pokemon-herd/abilities.js");
  const s = newSide("", 1);
  assert.equal(chargeTurn(s, { name: "Solar Beam" }, null), true, "charging");
  assert.equal(forcedMove(s), "Solar Beam");
  assert.equal(vanished(s), false);
  assert.equal(chargeTurn(s, { name: "Solar Beam" }, null), false, "then the hit");
  assert.equal(forcedMove(s), null);
  assert.equal(chargeTurn(s, { name: "Solar Beam" }, "sunny"), false, "in the sun: at once");
  assert.equal(chargeTurn(s, { name: "Shadow Force" }, null), true);
  assert.equal(vanished(s), true, "out of reach");
  chargeTurn(s, { name: "Shadow Force" }, null);
  assert.equal(vanished(s), false);
  assert.equal(chargeTurn(s, { name: "Shadow Force", risen: true }, null), false, "risen: no charge");
  assert.equal(chargeTurn(s, { name: "Flamethrower" }, null), false);
  for (const n of ["Solar Beam", "Shadow Force", "Phantom Force", "Freeze Shock", "Ice Burn"]) assert.ok(CHARGE[n]?.say, n);
});

// A move's power as the battle stands (abilities.js powerNow), as the games': Facade ×2 with a
// status of its own, Hex on one with a status, Venoshock on one poisoned, Brine on one at half or
// less, Acrobatics with nothing held, Knock Off ×1.5 on one holding something, Bolt Beak moving
// first, Payback moving second, Avalanche hit first, Assurance on one hurt already this turn,
// Dragon Energy by its own health, Crush Grip by the target's.
test("powerNow: conditional power from the battle's state", async () => {
  const { powerNow } = await import("../mods/pokemon-herd/abilities.js");
  const P = (name, power, c) => powerNow({ name, power }, c);
  assert.equal(P("Facade", 70, { selfStatus: "brn" }), 140);
  assert.equal(P("Facade", 70, { selfStatus: "slp" }), 70);
  assert.equal(P("Facade", 70, {}), 70);
  assert.equal(P("Hex", 65, { targetStatus: "par" }), 130);
  assert.equal(P("Infernal Parade", 60, { targetStatus: "brn" }), 120);
  assert.equal(P("Venoshock", 65, { targetStatus: "psn" }), 130);
  assert.equal(P("Venoshock", 65, { targetStatus: "brn" }), 65);
  assert.equal(P("Barb Barrage", 60, { targetStatus: "psn" }), 120);
  assert.equal(P("Wake-Up Slap", 70, { targetStatus: "slp" }), 140);
  assert.equal(P("Smelling Salts", 70, { targetStatus: "par" }), 140);
  assert.equal(P("Brine", 65, { targetHp: 0.5 }), 130);
  assert.equal(P("Brine", 65, { targetHp: 0.6 }), 65);
  assert.equal(P("Acrobatics", 55, { selfItem: "" }), 110);
  assert.equal(P("Acrobatics", 55, { selfItem: "leftovers" }), 55);
  assert.equal(P("Knock Off", 65, { targetItem: "leftovers" }), 97.5);
  assert.equal(P("Knock Off", 65, { targetItem: "" }), 65);
  assert.equal(P("Bolt Beak", 85, { first: true }), 170);
  assert.equal(P("Fishious Rend", 85, { first: false }), 85);
  assert.equal(P("Payback", 50, { first: false }), 100);
  assert.equal(P("Payback", 50, { first: true }), 50);
  assert.equal(P("Avalanche", 60, { hurt: true }), 120);
  assert.equal(P("Revenge", 60, { hurt: false }), 60);
  assert.equal(P("Assurance", 60, { targetHurt: true }), 120);
  assert.equal(P("Dragon Energy", 150, { selfHp: 0.5 }), 75);
  assert.equal(P("Dragon Energy", 150, { selfHp: 1 }), 150);
  assert.equal(P("Crush Grip", 120, { targetHp: 0.25 }), 30);
  assert.equal(P("Flamethrower", 90, { selfStatus: "brn", targetHp: 0.1 }), 90);
});

// Out of reach (Shadow Force charging: move.vanished): Compound Eyes can't find it; No Guard can.
test("a vanished target: Compound Eyes still misses, No Guard hits", async () => {
  const { powerNow, afterLanded, heldItem } = await import("../mods/pokemon-herd/abilities.js");
  const move = { type: "normal", name: "Tackle", physical: true, miss: true, mul: 0, eff: 1, vanished: true };
  const ce = onHit({ ab: "compound-eyes", st: {} }, { ab: "", st: {} }, move, { missRate: 0.3 }, () => 0);
  assert.equal(ce.miss, true);
  const ng = onHit({ ab: "no-guard", st: {} }, { ab: "", st: {} }, move, { missRate: 0.3 }, () => 0);
  assert.equal(ng.miss, false);
  // (Not vanished: Compound Eyes turns some misses to hits.)
  assert.equal(onHit({ ab: "compound-eyes", st: {} }, { ab: "", st: {} }, { ...move, vanished: false }, { missRate: 0.3 }, () => 0).miss, false);
  // A used-up item (Focus Sash, Weakness Policy, Air Balloon: used) is held no more.
  const sash = { item: "focus-sash", used: true };
  assert.equal(heldItem(sash), "");
  assert.equal(heldItem({ item: "leftovers" }), "leftovers");
  assert.equal(powerNow({ name: "Knock Off", power: 65 }, { targetItem: heldItem(sash) }), 65);
  assert.equal(powerNow({ name: "Acrobatics", power: 55 }, { selfItem: heldItem(sash) }), 110);
  assert.equal(afterLanded({ name: "Knock Off" }, sash, {}), null);
  assert.equal(sash.item, "focus-sash");
});
