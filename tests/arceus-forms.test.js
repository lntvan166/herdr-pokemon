// Arceus wears its type (Multitype), as the games': its Plate's, or the Legend Plate's last
// Judgment's in a battle (dex.js dressAs: sprites only); and Judgment's look, orbs fired up and
// raining down round the other (fx-moves.js SIGNATURE).
import test from "node:test";
import assert from "node:assert/strict";
import { dressAs, ARCEUS_COATS, coatOf } from "../mods/pokemon-herd/dex.js";
import { PLATES } from "../mods/pokemon-herd/abilities.js";
import { sparTurns } from "../mods/pokemon-herd/spar.js";
import { rng } from "../mods/pokemon-herd/lan.js";
import { signatureParts, SIG_GROUND, MOVE } from "../mods/pokemon-herd/fx.js";

test("Arceus holding a Plate wears its type (shiny kept); none or the Legend Plate, Normal; others unchanged", () => {
  assert.deepEqual(dressAs({ dex: 493, held: "flame-plate" }, 0), { dex: 493, held: "flame-plate", form: "0006" });
  assert.equal(dressAs({ dex: 493, held: "flame-plate", shiny: true }, 2).shiny, true); // (SpriteCollab: a shiny for each)
  assert.equal(dressAs({ dex: 493, held: "pixie-plate" }, 0).form, "0017");
  for (const [plate, type] of Object.entries(PLATES)) assert.equal(dressAs({ dex: 493, held: plate }, 0).form, ARCEUS_COATS[type], plate);
  assert.equal(new Set(Object.values(ARCEUS_COATS)).size, 17);
  assert.equal(dressAs({ dex: 493 }, 0).form, undefined);
  assert.equal(dressAs({ dex: 493, held: "leftovers" }, 0).form, undefined);
  assert.equal(dressAs({ dex: 493, held: "legend-plate" }, 0).form, undefined, "the Legend Plate: Normal out of a battle");
  assert.equal(dressAs({ dex: 493, held: "legend-plate" }, 0, "ice").form, "0011", "…its Judgment's type in one");
  assert.equal(dressAs({ dex: 493, held: "flame-plate" }, 0, "ice").form, "0006", "a Plate: its own type, whatever");
  assert.equal(dressAs({ dex: 493 }, 0, "ice").form, undefined, "no Legend Plate: no battle type");
  assert.equal(dressAs({ dex: 6, held: "flame-plate" }, 0).form, undefined);
  assert.equal(dressAs({ dex: 37, held: "legend-plate" }, 0, "fire").form, undefined);
});

test("Deerling and Sawsbuck still wear the season's coat", () => {
  for (const s of [1, 2, 3]) assert.equal(dressAs({ dex: 585 }, s).form, coatOf(585, s).form);
  assert.equal(dressAs({ dex: 586, shiny: true }, 3).form, "0003");
  assert.equal(dressAs({ dex: 585 }, 0).form, undefined);
});

test("a spar: each Legend Plate Judgment that changes Arceus's type says the type (turn.typeTo)", () => {
  const r = sparTurns({ key: 493, ab: "multitype", held: "legend-plate", moves: ["Judgment"] }, { key: 147, moves: ["Outrage", "Dragon Claw"] }, rng(3));
  const mine = r.turns.filter((t) => t.by === "a" && t.move?.name === "Judgment");
  assert.ok(mine.length);
  assert.equal(mine[0].typeTo, "ice", "its first: Ice (vs Dragon)");
  assert.ok(mine.slice(1).every((t) => !t.typeTo), "the same again: no change");
  const plain = sparTurns({ key: 493, ab: "multitype", held: "flame-plate", moves: ["Judgment"] }, { key: 147, moves: ["Outrage"] }, rng(3));
  assert.ok(plain.turns.every((t) => !t.typeTo), "a Plate: no change");
});

test("Judgment: orbs up off the top from Arceus, then raining down round the other, in the judged type's colours", () => {
  const x0 = 20, x1 = 160, y = 40, g = y + SIG_GROUND;
  for (const type of ["fire", "ice", "normal"]) {
    const parts = signatureParts(type, x0, x1, y, 7, MOVE[type], "Judgment");
    assert.deepEqual(signatureParts(type, x0, x1, y, 7, MOVE[type], "Judgment"), parts, "seeded: the same every frame");
    const up = parts.filter((p) => p.b.y < 0 && p.a.y > 0);
    const down = parts.filter((p) => p.a.y < 0 && p.b.y >= g - 6);
    assert.ok(up.length >= 12 && up.length <= 16, `${up.length} up`);
    assert.ok(down.length >= 12 && down.length <= 16, `${down.length} down`);
    assert.ok(up.every((p) => Math.abs(p.a.x - x0) < 20), "fired from Arceus");
    assert.ok(down.every((p) => Math.abs(p.a.x - x1) <= 60), "round the other");
    assert.ok(down.some((p) => Math.abs(p.a.x - x1) <= 8) && down.some((p) => Math.abs(p.a.x - x1) > 12), "some on it, some round it");
    assert.ok(Math.max(...up.map((p) => p.at + p.ms)) <= Math.min(...down.map((p) => p.at)), "a beat between");
    assert.ok(new Set(down.map((p) => p.at)).size === down.length, "staggered");
    // Each bursts where it lands (a ring on the ground there).
    for (const d of down) assert.ok(parts.some((p) => p.ring && p.at === d.at + d.ms && p.a.x === d.b.x), "a burst where it lands");
    // The judged type's colours (not Normal's) on its orbs.
    const st = MOVE[type];
    assert.ok(down.every((p) => [st.core, st.mid].includes(p.color)));
    // Its length: about the old one's (from ~0.6 s before it lands to ~0.6 s after).
    const from = Math.min(...parts.map((p) => p.at)), to = Math.max(...parts.map((p) => p.at + p.ms));
    assert.ok(from >= -620 && to <= 620, `${from}..${to}`);
    // The hit at 0: a flash on it.
    assert.ok(parts.some((p) => p.at === 0 && p.a.x === x1 && p.a.y === y && p.round && !p.ring));
  }
});
