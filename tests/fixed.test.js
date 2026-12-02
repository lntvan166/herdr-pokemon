import test from "node:test";
import assert from "node:assert/strict";
import { fixedDamage, damage, moveHow, hitWild, hitBack, hpAt, statsFull, OVERKILL } from "../mods/pokemon-herd/trainer.js";
import { pickMove, learnableOf, chosenOf, movesetOf, powerOf, missOf } from "../mods/pokemon-herd/moves.js";
import { sparTurns } from "../mods/pokemon-herd/spar.js";
import { FIXED_MOVES } from "../mods/pokemon-herd/more-moves.js";
import { MOVE_FLAGS } from "../mods/pokemon-herd/ability-data.js";

const maxHp = (k) => hpAt(statsFull(k)[0]);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);

test("the fixed-damage moves, as PokeAPI has them", () => {
  assert.deepEqual(FIXED_MOVES["Super Fang"], ["normal", true, "half", 90]);
  assert.deepEqual(FIXED_MOVES["Seismic Toss"], ["fighting", true, 50, 100]);
  assert.deepEqual(FIXED_MOVES["Night Shade"], ["ghost", false, 50, 100]);
  assert.deepEqual(FIXED_MOVES["Dragon Rage"], ["dragon", false, 40, 100]);
  assert.deepEqual(FIXED_MOVES["Sonic Boom"], ["normal", false, 20, 90]);
  assert.deepEqual(FIXED_MOVES.Ruination, ["dark", false, "half", 90]);
  assert.deepEqual(FIXED_MOVES["Nature’s Madness"], ["fairy", false, "half", 90]);
  assert.equal(MOVE_FLAGS["Super Fang"], "c");
  assert.equal(MOVE_FLAGS["Seismic Toss"], "c");
  assert.equal(MOVE_FLAGS["Night Shade"], undefined);
  assert.equal(powerOf("Super Fang"), 0);
  near(missOf("Super Fang"), 0.1, "Super Fang's accuracy");
  assert.equal(missOf("Seismic Toss"), 0);
});

test("fixedDamage: Super Fang halves its current health; fixed HP by the target's max HP", () => {
  for (const hp of [1, 0.5, 0.1]) near(fixedDamage("Super Fang", "20", "143", hp), hp / 2, `Super Fang at ${hp}`);
  // Never less than 1 HP: on one at 1 HP, a knock-out; above it, never.
  const one = 1 / maxHp("143");
  near(fixedDamage("Super Fang", "20", "143", one), one, "at 1 HP");
  assert.ok(fixedDamage("Super Fang", "20", "143", one * 1.5) < one * 1.5);
  // A Ghost: no effect.
  assert.equal(fixedDamage("Super Fang", "20", "94", 1), 0);
  assert.equal(fixedDamage("Sonic Boom", "81", "94", 1), 0);
  assert.equal(fixedDamage("Seismic Toss", "68", "94", 1), 0);
  assert.equal(fixedDamage("Night Shade", "94", "143", 1), 0);
  assert.equal(fixedDamage("Dragon Rage", "149", "35", 1), 0); // (Clefairy: a Fairy)
  // Seismic Toss: 50 HP whatever its health; a high-HP target loses a smaller share.
  near(fixedDamage("Seismic Toss", "68", "143", 1), 50 / maxHp("143"), "Snorlax");
  near(fixedDamage("Seismic Toss", "68", "143", 0.3), 50 / maxHp("143"), "Snorlax low");
  assert.ok(fixedDamage("Seismic Toss", "68", "143", 1) < fixedDamage("Seismic Toss", "68", "25", 1));
  near(fixedDamage("Dragon Rage", "149", "25", 1), 40 / maxHp("25"), "Dragon Rage");
  near(fixedDamage("Sonic Boom", "81", "25", 1), 20 / maxHp("25"), "Sonic Boom");
  assert.equal(fixedDamage("Flamethrower", "6", "25", 1), null);
});

test("no type, STAB, crit, Alpha, Mega or item scaling: damage() and the wild fights take it as it is", () => {
  const sf = { name: "Super Fang", type: "normal", physical: true, power: 0 };
  // Raticate (Normal: STAB in the games' sense) on Machamp (Normal resists nothing… Fighting) and on a Rock type.
  for (const [mul, tgt] of [[1, "68"], [1.5 * 1.5, "68"], [1.3, "76"]]) {
    const d = damage("20", tgt, () => 0.5, { mul, type: "normal", ...moveHow(sf), targetHp: 0.8, alphaAttacker: true, shadowAttacker: true });
    assert.ok(d.fixed);
    near(d.dmg, 0.4, `on ${tgt} ×${mul}`);
    assert.equal(d.eff, 1);
  }
  // A miss (mul 0): nothing.
  assert.equal(damage("20", "68", () => 0.5, { mul: 0, type: "normal", ...moveHow(sf), targetHp: 0.8 }).dmg, 0);
  // A Ghost: no effect said.
  const g = damage("20", "94", () => 0.5, { mul: 1, type: "normal", ...moveHow(sf) });
  assert.equal(g.dmg, 0); assert.equal(g.eff, 0);
  // hitWild: a Mega's ×1.2 left out; a half never knocks it out.
  const w = hitWild({ dex: "68", hp: 0.3 }, "20", () => 0.5, true, true, true, 2, "normal", sf);
  near(w.dmg, 0.15, "hitWild"); near(w.hp, 0.15, "hitWild left"); assert.ok(!w.fainted);
  // Seismic Toss on a low one can knock it out (the overkill rule as for any hit).
  const st = { name: "Seismic Toss", type: "fighting", physical: true };
  const low = 50 / maxHp("25") / (OVERKILL + 0.5);
  assert.ok(hitWild({ dex: "25", hp: low }, "68", () => 0.5, false, false, false, 1, "fighting", st).fainted);
  // hitBack: a wild Alpha's ×1.5, OWN_TAKE, hearts, Mega left out.
  const b = hitBack({ dex: "143", hp: 1, hearts: 5, mega: true }, { dex: "68", alpha: true }, () => 0.5, 1.5, "fighting", st);
  near(b.dmg, 50 / maxHp("143"), "hitBack");
});

test("learnsets: as PokeAPI, taught (never among its own four)", () => {
  const knows = (k, n) => learnableOf(k).some((m) => m.name === n);
  assert.ok(knows("19", "Super Fang")); // Rattata
  assert.ok(knows("20", "Super Fang")); // Raticate
  assert.ok(knows("94", "Night Shade")); // Gengar
  assert.ok(knows("94", "Seismic Toss"));
  assert.ok(knows("130", "Dragon Rage")); // Gyarados
  assert.ok(knows("81", "Sonic Boom")); // Magnemite
  assert.ok(knows("1004", "Ruination")); // Chi-Yu
  assert.ok(knows("785", "Nature’s Madness")); // Tapu Koko
  assert.ok(!knows("6", "Super Fang"));
  assert.ok(!movesetOf("20").some((m) => m.fixed));
  const e = learnableOf("20").find((m) => m.name === "Super Fang");
  assert.deepEqual(e, { type: "normal", name: "Super Fang", physical: true, fixed: true });
  assert.deepEqual(chosenOf("20", ["Super Fang"]).map((m) => m.name), ["Super Fang"]);
});

test("pickMove: a fixed-damage move never rises, never crits, no STAB, its effect 1 or 0", () => {
  for (let i = 0; i < 300; i++) {
    const m = pickMove("20", "68", Math.random, { moves: ["Super Fang"] });
    assert.equal(m.name, "Super Fang");
    assert.ok(!m.crit && !m.stab && !m.risen);
    assert.equal(m.eff, 1);
  }
  assert.equal(pickMove("20", "94", () => 0.5, { moves: ["Super Fang"] }).eff, 0);
});

const seeded = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);

test("a spar with Super Fang: it never knocks one out above 1 HP by itself; seeded, never Math.random", () => {
  const real = Math.random;
  Math.random = () => { throw new Error("Math.random reached"); };
  try {
    let used = 0;
    for (let s = 1; s <= 60; s++) {
      const a = { key: "20", moves: ["Super Fang"] }, b = { key: "143", moves: ["Body Slam"] };
      const r = sparTurns(a, b, seeded(s), (m) => m, null, { rounds: 6 });
      assert.deepEqual(r, sparTurns(a, b, seeded(s), (m) => m, null, { rounds: 6 }));
      let hpB = 1;
      for (const t of r.turns) {
        if (t.by === "a" && t.move?.name === "Super Fang") {
          used++;
          if (!t.move.miss) { near(t.dmg, hpB / 2, `seed ${s}`); assert.ok(t.hp > 0); }
        }
        if (t.by === "a" && t.move && Number.isFinite(t.hp)) hpB = t.hp;
        if (t.left?.b !== undefined) hpB = t.left.b;
      }
    }
    assert.ok(used > 50);
  } finally { Math.random = real; }
});

test("catching: Super Fang and a strong move on one low: Super Fang, never a knock-out", () => {
  const hp = 0.12, koAt = OVERKILL * hp;
  const dmgOf = (m) => damage("20", "16", () => 0.5, { mul: 1.5, type: m.type, ...moveHow({ ...m, power: m.power ?? powerOf(m.name) }), targetHp: hp }).dmg;
  const moves = ["Super Fang", "Double-Edge"];
  assert.deepEqual(chosenOf("20", moves).map((m) => m.name), moves);
  assert.ok(dmgOf({ name: "Double-Edge", type: "normal", physical: true }) >= koAt); // (it would knock it out)
  near(dmgOf({ name: "Super Fang", type: "normal", physical: true }), hp / 2, "its guess");
  for (let i = 0; i < 200; i++) {
    const m = pickMove("20", "16", Math.random, { moves, ai: true, dmgOf, targetHp: hp, catching: true, koAt, stages: {}, selfHp: 1 });
    assert.equal(m.name, "Super Fang");
    if (!m.miss) assert.ok(!hitWild({ dex: "16", hp }, "20", Math.random, false, false, false, m.mul, m.type, m).fainted);
  }
});

test("raids: Super Fang halves the boss's health share left, over its bulk; fades as it weakens; no working ×", async () => {
  const { newRaid, raidHit, RAID_HP, RAID_CHIP } = await import("../mods/pokemon-herd/events.js");
  const sf = { name: "Super Fang", type: "normal", physical: true, power: 0, mul: 1 };
  const r0 = newRaid(0, () => 0.5);
  const r = { ...r0, boss: { ...r0.boss, dex: "143", alpha: false }, bulk: RAID_HP };
  const full = raidHit(r, "20", "p1", "normal", 10, () => 0.5, { move: sf }).hit.dmg;
  near(full, 0.5 / RAID_HP, "at full");
  const half = raidHit({ ...r, hp: 0.4 }, "20", "p1", "normal", 10, () => 0.5, { move: sf }).hit.dmg;
  near(half, 0.2 / RAID_HP, "at 0.4");
  near(raidHit({ ...r, hp: 0.4 }, "20", "p1", "normal", 10, () => 0.5, { move: sf, working: true }).hit.dmg, half, "working: as it is");
  // Low: the chip's floor.
  near(raidHit({ ...r, hp: 0.02 }, "20", "p1", "normal", 10, () => 0.5, { move: sf }).hit.dmg, RAID_CHIP * RAID_HP / RAID_HP, "chip");
});

test("a mirror spar (one Pokémon as both): the AI reads its target's health, not its own", () => {
  // Same object as A and B: a's Super Fang guess is of b's health; its foe's is of a's.
  const X = { key: "20", moves: ["Super Fang", "Double-Edge"] };
  const r = sparTurns(X, X, seeded(7), (m) => m, null, { rounds: 4, hp: { a: 1, b: 0.1 } });
  assert.deepEqual(r, sparTurns(X, X, seeded(7), (m) => m, null, { rounds: 4, hp: { a: 1, b: 0.1 } }));
  const src = String(sparTurns);
  assert.ok(!src.includes("Y === side.a"), "the target by key, not by object");
});

test("Super Fang on a very bulky one just above 1 HP: never a knock-out, never below 1 HP", () => {
  const max = maxHp("242"); // Blissey
  for (const hpHp of [1.05, 1.2, 1.3, 1.5, 1.99]) {
    const hp = hpHp / max;
    const d = fixedDamage("Super Fang", "20", "242", hp);
    assert.ok(hp - d >= 1 / max - 1e-12, `${hpHp} HP: leaves ${(hp - d) * max}`);
    const b = hitBack({ dex: "242", hp }, { dex: "20" }, () => 0.5, 1, "normal", { name: "Super Fang", type: "normal", physical: true });
    assert.ok(!b.fainted, `${hpHp} HP hitBack`);
    assert.ok(!hitWild({ dex: "242", hp, trainer: true }, "20", () => 0.5, false, false, false, 1, "normal", { name: "Super Fang", type: "normal", physical: true }).fainted);
  }
  // At 1 HP: a knock-out.
  assert.ok(hitBack({ dex: "242", hp: 1 / max }, { dex: "20" }, () => 0.5, 1, "normal", { name: "Super Fang", type: "normal", physical: true }).fainted);
});

test("a fixed move that misses on a Ghost: its effect said 0", () => {
  const sf = { name: "Super Fang", type: "normal", physical: true };
  const g = damage("20", "94", () => 0.5, { mul: 0, type: "normal", ...moveHow(sf) });
  assert.equal(g.dmg, 0); assert.equal(g.eff, 0);
  assert.equal(damage("20", "143", () => 0.5, { mul: 0, type: "normal", ...moveHow(sf) }).eff, 1);
});
