import test from "node:test";
import assert from "node:assert/strict";
import { newSide, onHit, typesNow, works, abilityText, PLATES, afterLanded } from "../mods/pokemon-herd/abilities.js";
import { pickMove } from "../mods/pokemon-herd/moves.js";
import { typesOf, damage } from "../mods/pokemon-herd/trainer.js";
import { sparTurns } from "../mods/pokemon-herd/spar.js";
import { clampFighter, rng } from "../mods/pokemon-herd/lan.js";
import { ITEMS, PRICE, itemAbout, HELD } from "../mods/pokemon-herd/items.js";

test("Plates: 17, one a type, in the Shop and the Bag, to hold", () => {
  assert.equal(Object.keys(PLATES).length, 17);
  assert.equal(PLATES["pixie-plate"], "fairy");
  assert.equal(PLATES["flame-plate"], "fire");
  assert.equal(new Set(Object.values(PLATES)).size, 17);
  for (const id of Object.keys(PLATES)) {
    assert.equal(ITEMS[id].kind, "held", id);
    assert.ok(PRICE[id] > 0, id);
    assert.ok(HELD.includes(id), id);
    assert.match(itemAbout(id), /Arceus/);
  }
  assert.equal(ITEMS["pixie-plate"].name, "Pixie Plate");
});

test("a Plate held: its type's moves ×1.2, the rest as they were", () => {
  const hit = (item, type) => onHit(newSide("", 1, { item }), newSide("", 1), { type, physical: false, mul: 1, eff: 1, name: "Flamethrower" }, {}, () => 0.99).mul;
  assert.ok(Math.abs(hit("flame-plate", "fire") / hit("", "fire") - 1.2) < 1e-9);
  assert.equal(hit("flame-plate", "water"), hit("", "water"));
});

test("Multitype: Arceus is its Plate's type (STAB, weaknesses, immunities), Judgment that type; none: Normal", () => {
  assert.ok(works("multitype"));
  assert.ok(abilityText("multitype"));
  const s = newSide("multitype", 1, { item: "pixie-plate" });
  assert.deepEqual(typesNow(s, typesOf(493)), ["fairy"]);
  assert.deepEqual(typesNow(newSide("multitype", 1), typesOf(493)), ["normal"]);
  // (Only Multitype: another holding it keeps its own types.)
  assert.deepEqual(typesNow(newSide("blaze", 1, { item: "pixie-plate" }), typesOf(6)), typesOf(6));
  // Judgment: the plate's type, with STAB; none: Normal (a Ghost immune).
  const j = pickMove(493, 6, () => 0.5, { moves: ["Judgment"], held: "pixie-plate", selfTypes: ["fairy"] });
  assert.deepEqual([j.type, j.stab], ["fairy", true]);
  const n = pickMove(493, 94, () => 0.5, { moves: ["Judgment"] });
  assert.deepEqual([n.type, n.eff, n.stab], ["normal", 0, true]);
  assert.equal(pickMove(493, 6, () => 0.5, { moves: ["Judgment"] }).type, "normal");
  // STAB on its plate's type, not on Normal any more.
  const gleam = pickMove(493, 6, () => 0.5, { moves: ["Dazzling Gleam"], selfTypes: ["fairy"] });
  assert.equal(gleam.stab, true);
  assert.equal(pickMove(493, 6, () => 0.5, { moves: ["Hyper Voice"], selfTypes: ["fairy"] }).stab, false);
  // Dragon moves do nothing to a Fairy Arceus.
  assert.equal(damage(149, 493, () => 0.5, { type: "dragon", ctx: { tt: typesNow(s, typesOf(493)) } }).eff, 0);
  // Its Plate can't be knocked off (as the games').
  assert.equal(afterLanded({ name: "Knock Off" }, s, {}), null);
  assert.equal(s.item, "pixie-plate");
});

test("a spar: Arceus with a Pixie Plate takes nothing from Dragon moves, its Judgment Fairy", () => {
  for (let i = 0; i < 20; i++) {
    const r = sparTurns({ key: 493, ab: "multitype", held: "pixie-plate", moves: ["Judgment"] }, { key: 149, ab: "inner-focus", moves: ["Outrage", "Dragon Claw"] }, rng(i + 1));
    for (const t of r.turns.filter((t) => !t.skip && t.move?.name)) {
      if (t.by === "a" && t.move.name === "Judgment") assert.equal(t.move.type, "fairy");
      if (t.by === "b" && t.move.type === "dragon") assert.equal(t.dmg, 0);
    }
  }
  // No plate: Judgment Normal, nothing to a Ghost.
  const r = sparTurns({ key: 493, ab: "multitype", moves: ["Judgment"] }, { key: 94, moves: ["Shadow Ball"] }, rng(7));
  for (const t of r.turns.filter((t) => t.by === "a" && t.move?.name === "Judgment")) { assert.equal(t.move.type, "normal"); assert.equal(t.dmg, 0); }
  // Deterministic: the same seed, the same spar.
  const f = (seed) => JSON.stringify(sparTurns({ key: 493, ab: "multitype", held: "flame-plate", moves: ["Judgment"] }, { key: 3, moves: ["Solar Beam"] }, rng(seed)));
  assert.equal(f(5), f(5));
});

test("a friend's battle carries a Plate held", () => {
  const out = clampFighter({ side: { key: 493, ab: "multitype", held: "pixie-plate", moves: ["Judgment"] }, look: { dex: 493 } });
  assert.equal(out.side.held, "pixie-plate");
});
