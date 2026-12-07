import test from "node:test";
import assert from "node:assert/strict";
import { newSide, onHit, typesNow, LEGEND_PLATE } from "../mods/pokemon-herd/abilities.js";
import { pickMove, judgedType } from "../mods/pokemon-herd/moves.js";
import { typesOf } from "../mods/pokemon-herd/trainer.js";
import { sparTurns } from "../mods/pokemon-herd/spar.js";
import { clampFighter, rng } from "../mods/pokemon-herd/lan.js";
import { ITEMS, PRICE, itemAbout, HELD } from "../mods/pokemon-herd/items.js";

test("the Legend Plate: held, ₽25,000 in the Shop, about Arceus", () => {
  assert.equal(LEGEND_PLATE, "legend-plate");
  assert.equal(ITEMS["legend-plate"].name, "Legend Plate");
  assert.equal(ITEMS["legend-plate"].kind, "held");
  assert.equal(PRICE["legend-plate"], 25000);
  assert.ok(HELD.includes("legend-plate"));
  assert.equal(itemAbout("legend-plate"), "Arceus holding it: each Judgment takes the type that does most to the target, and Arceus becomes that type.");
});

test("Arceus with the Legend Plate: Judgment the type that does most (vs Dragon: Ice, first of Ice/Dragon/Fairy), and Arceus becomes it", () => {
  assert.deepEqual(typesOf(147), ["dragon"]);
  assert.equal(judgedType(["dragon"]), "ice");
  const j = pickMove(493, 147, () => 0.5, { moves: ["Judgment"], held: "legend-plate" });
  assert.deepEqual([j.type, j.eff, j.stab], ["ice", 2, true]);
  // Before its first Judgment: Normal.
  const s = newSide("multitype", 1, { item: "legend-plate" });
  assert.deepEqual(typesNow(s, typesOf(493)), ["normal"]);
  onHit(s, newSide("", 1), { ...j, name: "Judgment" }, {}, () => 0.99);
  assert.deepEqual(typesNow(s, typesOf(493)), ["ice"]);
  // Vs a Ghost: not Normal (it'd do nothing).
  const g = pickMove(493, 94, () => 0.5, { moves: ["Judgment"], held: "legend-plate" });
  assert.notEqual(g.type, "normal");
  assert.ok(g.eff > 1);
  // Without it: Normal, and Arceus stays Normal.
  assert.equal(pickMove(493, 147, () => 0.5, { moves: ["Judgment"] }).type, "normal");
  const n = newSide("multitype", 1);
  onHit(n, newSide("", 1), { type: "normal", name: "Judgment", physical: false, mul: 1, eff: 1, stab: true }, {}, () => 0.99);
  assert.deepEqual(typesNow(n, typesOf(493)), ["normal"]);
});

test("another Pokémon holding the Legend Plate gets nothing", () => {
  const hit = (item) => onHit(newSide("blaze", 1, { item }), newSide("", 1), { type: "fire", physical: false, mul: 1, eff: 1, name: "Flamethrower" }, {}, () => 0.99).mul;
  assert.equal(hit("legend-plate"), hit(""));
  const s = newSide("blaze", 1, { item: "legend-plate" });
  onHit(s, newSide("", 1), { type: "fire", physical: false, mul: 1, eff: 1, name: "Flamethrower" }, {}, () => 0.99);
  assert.deepEqual(typesNow(s, typesOf(6)), typesOf(6));
});

test("a spar: the Legend Plate's Judgment is Ice on a Dragon, and Arceus is Ice from then (deterministic)", () => {
  const f = (seed) => sparTurns({ key: 493, ab: "multitype", held: "legend-plate", moves: ["Judgment"] }, { key: 147, moves: ["Outrage", "Dragon Claw"] }, rng(seed));
  for (let i = 1; i <= 10; i++) for (const t of f(i).turns.filter((t) => t.by === "a" && t.move?.name === "Judgment")) assert.equal(t.move.type, "ice");
  assert.equal(JSON.stringify(f(5)), JSON.stringify(f(5)));
});

test("a friend's battle carries the Legend Plate", () => {
  const out = clampFighter({ side: { key: 493, ab: "multitype", held: "legend-plate", moves: ["Judgment"] }, look: { dex: 493 } });
  assert.equal(out.side.held, "legend-plate");
});
