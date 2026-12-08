// Batch 4 of the abilities: weather and terrain (abilities.js fieldIn, weatherIn, onHit, speedMul,
// roundEnd, canStatus, terrainStops), in the pure rules, the AI, spars (seeded) and a friend's battle's `stay`.
import test from "node:test";
import assert from "node:assert/strict";
import { newSide, onHit, afterHit, meet, megaEvolve, knownImmune, speedMul, hitTypes, canStatus, moveFails, roundEnd, works, fieldIn, fieldTick, setWeather, setTerrain, weatherIn, weatherFor, airLocked, grounded, terrainStops, topStat, orbStatus } from "../mods/pokemon-herd/abilities.js";
import { sparTurns } from "../mods/pokemon-herd/spar.js";

const mv = (type, more = {}) => ({ type, name: more.name ?? "X", physical: more.physical ?? false, stab: !!more.stab, eff: more.eff ?? 1, crit: false, miss: false, mul: 1, power: more.power ?? 80, ...(more.status ? { status: true } : {}), ...(more.inflict ? { inflict: more.inflict } : {}) });
const seeded = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
const noRandom = (fn) => { const real = Math.random; Math.random = () => { throw new Error("Math.random reached"); }; try { return fn(); } finally { Math.random = real; } };
const never = () => { throw new Error("rolled"); };
const side = (ab, more = {}) => ({ ...newSide(ab), ...more });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≉ ${b}`);
const mulOf = (att, def, m, how = {}) => onHit(att, def, m, how, never).mul;

test("every batch-4 ability works (no 'No effect here')", () => {
  for (const k of ["drizzle", "drought", "sand-stream", "snow-warning", "sand-spit", "orichalcum-pulse", "delta-stream", "mega-sol", "cloud-nine", "air-lock",
    "rain-dish", "ice-body", "sand-force", "sand-rush", "protosynthesis", "flower-gift", "electric-surge", "grassy-surge", "psychic-surge", "misty-surge",
    "hadron-engine", "seed-sower", "grass-pelt", "surge-surfer", "quark-drive"]) assert.ok(works(k), k);
});

test("coming in: Drizzle's rain, Electric Surge's terrain, Mega Charizard Y's Drought; Cloud Nine said", () => {
  const m = meet(side("drizzle"), side("electric-surge"));
  assert.equal(m.weather, "rain");
  assert.equal(m.terrain, "electric");
  assert.ok(m.a.includes("drizzle") && m.b.includes("electric-surge"));
  assert.equal(meet(side("overgrow"), side("blaze"), "a").weather, undefined);
  assert.equal(megaEvolve(side("blaze"), side(""), "drought").weather, "sunny");
  assert.ok(meet(side("cloud-nine"), side("")).a.includes("cloud-nine"));
});

test("the field: five turns, the same not again, strong winds hold off any other and go with Delta Stream", () => {
  const f = fieldIn({}, { weather: "rain", terrain: "grassy" }, side("drizzle"), side(""));
  assert.deepEqual([f.wx, f.terrain], [{ id: "rain", left: 5 }, { id: "grassy", left: 5 }]);
  assert.deepEqual(f.said, ["It started to rain!", "Grass grew to cover the battlefield!"]);
  const worn = { id: "rain", left: 2 };
  assert.equal(setWeather(worn, "rain"), worn, "rain on rain: its turns as they were");
  assert.deepEqual(setWeather(worn, "sunny"), { id: "sunny", left: 5 });
  assert.deepEqual(setTerrain({ id: "misty", left: 1 }, "psychic"), { id: "psychic", left: 5 });
  let t = { id: "sand", left: 5 };
  for (let i = 0; i < 4; i++) t = fieldTick(t);
  assert.deepEqual(t, { id: "sand", left: 1 });
  assert.equal(fieldTick(t), null);
  const wind = setWeather(null, "wind");
  assert.equal(fieldTick(wind), wind, "strong winds not counted down");
  assert.equal(setWeather(wind, "rain"), wind, "no other weather in strong winds");
  assert.equal(fieldIn({ wx: wind }, {}, side("delta-stream"), side("")).wx, wind);
  assert.equal(fieldIn({ wx: wind }, {}, side("overgrow"), side("")).wx, null, "Delta Stream gone: the winds too");
  assert.equal(moveFails({ name: "Rain Dance", status: true }, { weather: "wind" }), "weather");
});

test("Cloud Nine and Air Lock: no weather; Mega Sol its own sun", () => {
  assert.ok(airLocked(side(""), side("air-lock")));
  assert.equal(weatherIn({ id: "rain", left: 3 }, "sunny", side("cloud-nine"), side("")), null);
  assert.equal(weatherIn({ id: "rain", left: 3 }, "sunny", side(""), side("")), "rain");
  assert.equal(weatherIn(null, "snow", side(""), side("")), "snow");
  assert.equal(weatherFor(side("mega-sol"), "rain"), "sunny");
  assert.equal(weatherFor(side(""), "rain"), "rain");
  // Mega Sol: its Solar Power-free self still sun for its moves' abilities (Chlorophyll-like reckoning: its speed by weatherFor).
  near(speedMul(side("chlorophyll"), "sunny"), 2);
});

test("weather abilities on a hit: Sand Force, Orichalcum Pulse, Flower Gift, Solar Power by Mega Sol's own sun", () => {
  near(mulOf(side("sand-force"), side(""), mv("rock"), { weather: "sand" }), 1.3);
  near(mulOf(side("sand-force"), side(""), mv("fire"), { weather: "sand" }), 1);
  near(mulOf(side("sand-force"), side(""), mv("rock"), { weather: "rain" }), 1);
  near(mulOf(side("orichalcum-pulse"), side(""), mv("fighting", { physical: true }), { weather: "sunny" }), 4 / 3);
  near(mulOf(side("orichalcum-pulse"), side(""), mv("fire"), { weather: "sunny" }), 1);
  near(mulOf(side("flower-gift"), side(""), mv("grass", { physical: true }), { weather: "sunny" }), 1.5);
  near(mulOf(side(""), side("flower-gift"), mv("fire"), { weather: "sunny" }), 1 / 1.5);
  near(mulOf(side(""), side("flower-gift"), mv("fire"), { weather: "rain" }), 1);
  near(mulOf(side("mega-sol"), side(""), mv("fire"), { weather: "rain" }), 1, "Mega Sol: no Solar Power of its own");
});

test("Protosynthesis and Quark Drive: its highest stat ×1.3 (Speed ×1.5)", () => {
  assert.equal(topStat([100, 120, 80, 130, 90, 100]), "spa");
  assert.equal(topStat([100, 100, 100, 90, 90, 90]), "atk", "a tie: Attack first");
  const ps = side("protosynthesis", { top: "atk" });
  near(mulOf(ps, side(""), mv("dark", { physical: true }), { weather: "sunny" }), 1.3);
  near(mulOf(ps, side(""), mv("dark", { physical: true }), { weather: "rain" }), 1);
  near(mulOf(side(""), side("quark-drive", { top: "def" }), mv("normal", { physical: true }), { terrain: "electric" }), 1 / 1.3);
  near(mulOf(side(""), side("quark-drive", { top: "def" }), mv("normal"), { terrain: "electric" }), 1, "special: its Sp. Def not up");
  near(speedMul(side("quark-drive", { top: "spe" }), null, "electric"), 1.5);
  near(speedMul(side("protosynthesis", { top: "spe" }), "sunny"), 1.5);
});

test("Speed: Sand Rush in sand, Surge Surfer in Electric Terrain", () => {
  near(speedMul(side("sand-rush"), "sand"), 2);
  near(speedMul(side("sand-rush"), "rain"), 1);
  near(speedMul(side("surge-surfer"), null, "electric"), 2);
  near(speedMul(side("surge-surfer"), null, "grassy"), 1);
});

test("terrains on a hit: ×1.3 from one grounded, Misty's Dragon and Grassy's Earthquake halved on one grounded; Hadron Engine, Grass Pelt", () => {
  near(mulOf(side(""), side(""), mv("electric"), { terrain: "electric", attTypes: ["electric"] }), 1.3);
  near(mulOf(side(""), side(""), mv("electric"), { terrain: "electric", attTypes: ["flying"] }), 1, "a Flying type: not grounded");
  near(mulOf(side("levitate"), side(""), mv("psychic"), { terrain: "psychic" }), 1, "Levitate: not grounded");
  near(mulOf(side(""), side(""), mv("grass"), { terrain: "grassy" }), 1.3);
  near(mulOf(side(""), side(""), mv("dragon"), { terrain: "misty", defTypes: ["water"] }), 0.5);
  near(mulOf(side(""), side(""), mv("dragon"), { terrain: "misty", defTypes: ["dragon", "flying"] }), 1);
  near(mulOf(side(""), side(""), mv("ground", { name: "Earthquake", physical: true }), { terrain: "grassy" }), 0.5);
  near(mulOf(side("hadron-engine"), side(""), mv("dragon"), { terrain: "electric" }), 4 / 3);
  near(mulOf(side(""), side("grass-pelt"), mv("normal", { physical: true }), { terrain: "grassy" }), 1 / 1.5);
  assert.ok(!grounded(side("", { item: "air-balloon" }), ["water"]));
});

test("strong winds: a Flying type's weaknesses neutral", () => {
  assert.deepEqual(hitTypes(side(""), side(""), ["dragon", "flying"], "ice", "wind"), ["dragon"]);
  assert.equal(hitTypes(side(""), side(""), ["dragon", "flying"], "ice", "rain"), null);
  assert.equal(hitTypes(side(""), side(""), ["dragon", "flying"], "fairy", "wind"), null);
});

test("terrain statuses: Electric no sleep, Misty none on one grounded; Psychic stops priority moves; the AI sees it", () => {
  assert.ok(!canStatus(side(""), "slp", ["normal"], "Spore", { terrain: "electric" }));
  assert.ok(canStatus(side(""), "par", ["normal"], null, { terrain: "electric" }));
  assert.ok(canStatus(side(""), "slp", ["flying"], "Spore", { terrain: "electric" }), "flying: not grounded");
  assert.ok(!canStatus(side(""), "brn", ["normal"], null, { terrain: "misty" }));
  assert.ok(!canStatus(side(""), "cnf", ["normal"], null, { terrain: "misty" }));
  assert.equal(orbStatus(side("", { item: "flame-orb" }), ["normal"], null, "misty"), null);
  assert.equal(moveFails({ name: "Rest", status: true }, { selfHp: 0.5, terrain: "electric", selfGrounded: true }), "rest");
  const qa = { name: "Quick Attack", type: "normal" };
  assert.ok(terrainStops(side(""), ["normal"], side(""), qa, "psychic"));
  assert.ok(!terrainStops(side(""), ["flying"], side(""), qa, "psychic"));
  assert.ok(!terrainStops(side(""), ["normal"], side(""), { name: "Tackle" }, "psychic"));
  assert.ok(terrainStops(side(""), ["normal"], side("prankster"), { name: "Thunder Wave", status: true, inflict: "par" }, "psychic"));
  assert.ok(knownImmune(side(""), qa, null, side(""), { terrain: "psychic", defTypes: ["normal"] }), "the AI knows the field");
  assert.ok(knownImmune(side(""), { name: "Spore", status: true, inflict: "slp" }, null, side(""), { terrain: "electric", defTypes: ["normal"] }));
  assert.ok(!knownImmune(side(""), { name: "Spore", status: true, inflict: "slp" }, null, side(""), { terrain: "grassy", defTypes: ["normal"] }));
});

test("the round's end: Rain Dish, Ice Body, Dry Skin, Solar Power, Grassy Terrain (Cloud Nine: no weather to it)", () => {
  near(roundEnd(side("rain-dish", { hp: 0.5 }), "rain", never).hp, 1 / 16);
  near(roundEnd(side("rain-dish", { hp: 0.5 }), "storm", never).hp, 1 / 16);
  near(roundEnd(side("ice-body", { hp: 0.5 }), "snow", never).hp, 1 / 16);
  near(roundEnd(side("dry-skin", { hp: 0.5 }), "rain", never).hp, 1 / 8);
  near(roundEnd(side("dry-skin", { hp: 0.5 }), "sunny", never).hp, -1 / 8);
  near(roundEnd(side("solar-power", { hp: 0.5 }), "sunny", never).hp, -1 / 8);
  assert.deepEqual(roundEnd(side("solar-power", { hp: 0.5 }), "sunny", never).said, ["solar-power"]);
  near(roundEnd(side("rain-dish", { hp: 0.98 }), "rain", never).hp, 0.02, "not past full");
  near(roundEnd(side("rain-dish", { hp: 1 }), "rain", never).hp, 0);
  near(roundEnd(side("rain-dish", { hp: 0.5 }), null, never).hp, 0);
  const g = roundEnd(side("", { hp: 0.5 }), null, never, undefined, { terrain: "grassy", types: ["normal"] });
  assert.ok(g.grassy); near(g.hp, 1 / 16);
  near(roundEnd(side("", { hp: 0.5 }), null, never, undefined, { terrain: "grassy", types: ["flying"] }).hp, 0);
  near(roundEnd(side("rain-dish", { hp: 0.5 }), null, never, undefined, { terrain: "grassy", types: ["water"] }).hp, 1 / 16);
});

test("hit: Sand Spit a sandstorm, Seed Sower Grassy Terrain", () => {
  const ss = afterHit(side(""), side("sand-spit"), mv("water"), { mul: 1, eff: 1, before: 1, after: 0.5 });
  assert.deepEqual(ss.field, { weather: "sand" });
  assert.ok(ss.def.includes("sand-spit"));
  assert.deepEqual(afterHit(side(""), side("seed-sower"), mv("water"), { mul: 1, eff: 1, before: 1, after: 0, fainted: true }).field, { terrain: "grassy" });
  assert.equal(afterHit(side(""), side("sand-spit"), mv("water"), { mul: 0, miss: true }).field, undefined);
});

test("spars: Drizzle's rain and a Surge's terrain carried in `stay`; Psychic Terrain stops Quick Attack; Delta Stream's winds", () => {
  noRandom(() => {
    const dz = sparTurns({ key: "186", ab: "drizzle", moves: ["Surf"] }, { key: "6", ab: "blaze", moves: ["Flamethrower"] }, seeded(5), (m) => m, "sunny", { rounds: 1 });
    assert.equal(dz.stay.wx.id, "rain");
    assert.equal(dz.stay.wx.left, 4, "five turns, one gone");
    const es = sparTurns({ key: "785", ab: "electric-surge", moves: ["Thunderbolt"] }, { key: "130", ab: "intimidate", moves: ["Waterfall"] }, seeded(5), (m) => m, null, { rounds: 1 });
    assert.deepEqual(es.stay.terrain, { id: "electric", left: 4 });
    // The next one in (a friend's battle): the terrain still on the field.
    const nx = sparTurns({ key: "25", ab: "static", moves: ["Thunderbolt"] }, { key: "130", ab: "intimidate", moves: ["Waterfall"] }, seeded(6), (m) => m, null, { rounds: 1, stay: { terrain: es.stay.terrain } });
    assert.deepEqual(nx.stay.terrain, { id: "electric", left: 3 });
    const ps = sparTurns({ key: "135", ab: "", moves: ["Quick Attack"] }, { key: "786", ab: "psychic-surge", moves: ["Psychic"] }, seeded(5), (m) => m, null, { rounds: 1 });
    const qa = ps.turns.find((t) => t.by === "a" && t.move?.name === "Quick Attack");
    assert.equal(qa?.move.failed, "psychic", "Quick Attack fails");
    const ds = sparTurns({ key: "384", ab: "delta-stream", moves: ["Dragon Claw"] }, { key: "248", ab: "sand-stream", moves: ["Stone Edge"] }, seeded(5), (m) => m, null, { rounds: 2 });
    assert.equal(ds.stay.wx.id, "wind", "Sand Stream: nothing in strong winds");
  });
});

test("spars: Solar Power hurt and Rain Dish healed at the round's end, said", () => {
  noRandom(() => {
    const sp = sparTurns({ key: "6", ab: "solar-power", moves: ["Swords Dance"] }, { key: "143", ab: "", moves: ["Rest"] }, seeded(1), (m) => m, "sunny", { rounds: 1 });
    near(sp.hp.a, 1 - 1 / 8);
    assert.ok(sp.turns.at(-1).ends?.some((e) => e.k === "a" && e.e === "wxHurt"));
    const rd = sparTurns({ key: "279", ab: "drizzle", moves: ["Protect"] }, { key: "272", ab: "rain-dish", moves: ["Protect"] }, seeded(1), (m) => m, null, { rounds: 1, hp: { a: 1, b: 0.5 } });
    near(rd.hp.b, 0.5 + 1 / 16);
    const c9 = sparTurns({ key: "108", ab: "cloud-nine", moves: ["Swords Dance"] }, { key: "6", ab: "solar-power", moves: ["Swords Dance"] }, seeded(1), (m) => m, "sunny", { rounds: 1 });
    near(c9.hp.b, 1, "Cloud Nine: no sun to hurt it");
  });
});

test("a spar with the batch's abilities: seeded, never Math.random, the same seed the same fight", () => {
  noRandom(() => {
    for (const [a, b] of [[{ key: "279", ab: "drizzle" }, { key: "272", ab: "rain-dish" }],
                          [{ key: "248", ab: "sand-stream" }, { key: "530", ab: "sand-rush" }],
                          [{ key: "1007", ab: "orichalcum-pulse" }, { key: "1008", ab: "hadron-engine" }],
                          [{ key: "785", ab: "electric-surge" }, { key: "1006", ab: "quark-drive" }],
                          [{ key: "812", ab: "grassy-surge" }, { key: "1005", ab: "protosynthesis" }],
                          [{ key: "786", ab: "psychic-surge" }, { key: "135", ab: "", moves: ["Quick Attack", "Thunder Wave"] }],
                          [{ key: "108", ab: "cloud-nine" }, { key: "6", ab: "solar-power" }],
                          [{ key: "384", ab: "delta-stream" }, { key: "460", ab: "snow-warning" }],
                          [{ key: "421", ab: "flower-gift" }, { key: "324", ab: "drought" }],
                          [{ key: "965", ab: "misty-surge" }, { key: "551", ab: "sand-spit" }],
                          [{ key: "1002", ab: "seed-sower" }, { key: "40", ab: "dry-skin" }]]) {
      for (let s = 1; s <= 20; s++) assert.deepEqual(sparTurns(a, b, seeded(s)), sparTurns(a, b, seeded(s)));
    }
  });
});
