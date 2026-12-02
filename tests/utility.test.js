// Batch C: the moves by weight (Low Kick, Heavy Slam), the counters (Counter, Mirror Coat, Metal
// Burst, Comeuppance) and the status moves that fit a battle of two (Recover, Rest, Protect, Rain
// Dance: abilities.js UTILITY), in spars and the AIs' picks. (Wild fights: render.test.js.)
import test from "node:test";
import assert from "node:assert/strict";
import { ODD_MOVES, WEIGHT } from "../mods/pokemon-herd/more-moves.js";
import { MOVE_FLAGS } from "../mods/pokemon-herd/ability-data.js";
import { pickMove, learnableOf, movesetOf, powerOf, missOf, PRIORITY } from "../mods/pokemon-herd/moves.js";
import { sparTurns } from "../mods/pokemon-herd/spar.js";
import { moveFails, powerNow, weightOf, weightPower, ratioPower, counterShare, COUNTER, UTILITY, healShare, useUtility, blockedBy, newSide } from "../mods/pokemon-herd/abilities.js";
import { damage, hpRatio } from "../mods/pokemon-herd/trainer.js";
import { battleBoost } from "../mods/pokemon-herd/weather.js";
import { lanMatch } from "../mods/pokemon-herd/lan.js";

const seeded = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
// Every spar here on a seeded rnd: Math.random never reached, the same seed the same battle.
const spar = (a, b, seed, opts = {}, weather = null) => {
  const real = Math.random;
  Math.random = () => { throw new Error("Math.random reached"); };
  try {
    const r = sparTurns(a, b, seeded(seed), (m) => m, weather, opts);
    assert.deepEqual(r, sparTurns(a, b, seeded(seed), (m) => m, weather, opts));
    return r;
  } finally { Math.random = real; }
};
const knows = (k, n) => learnableOf(k).some((m) => m.name === n);
const own = (r, by) => r.turns.filter((t) => t.by === by && t.move);

test("batch C data, as PokeAPI has it: taught, never in its own four; weights by dex", () => {
  assert.deepEqual(ODD_MOVES["Low Kick"], ["fighting", true, 0, 100]);
  assert.deepEqual(ODD_MOVES["Mirror Coat"], ["psychic", false, 0, 100]);
  assert.deepEqual(ODD_MOVES.Recover, ["normal", false, 0, null]);
  assert.equal(WEIGHT[25], 60); // Pikachu, 6.0 kg
  assert.equal(WEIGHT[143], 4600); // Snorlax, 460 kg
  assert.equal(weightOf("6mX"), WEIGHT[6]); // (a form weighs as its species)
  assert.ok(knows("202", "Counter") && knows("202", "Mirror Coat"));
  assert.ok(knows("113", "Soft-Boiled") && knows("143", "Rest") && knows("121", "Recover") && knows("68", "Low Kick") && knows("9", "Rain Dance"));
  for (const k of ["202", "113", "143", "68"]) assert.ok(!movesetOf(k).some((m) => COUNTER[m.name] || UTILITY[m.name] || m.name === "Low Kick"));
  const rec = learnableOf("121").find((m) => m.name === "Recover");
  assert.ok(rec.status && rec.utility && rec.odd);
  assert.equal(powerOf("Recover"), 0); assert.equal(powerOf("Counter"), 0); assert.equal(missOf("Protect"), 0);
  assert.equal(PRIORITY.Protect, 4); assert.equal(PRIORITY.Counter, -5); assert.equal(PRIORITY["Mirror Coat"], -5);
  assert.equal(MOVE_FLAGS["Low Kick"], "c");
});

test("weight: Low Kick by the target's, Heavy Slam by the two's", () => {
  assert.deepEqual([9.9, 10, 24.9, 25, 50, 100, 199, 200].map((kg) => weightPower(kg * 10)), [20, 40, 40, 60, 80, 100, 100, 120]);
  assert.deepEqual([1, 2, 3, 4, 5, 9].map((r) => ratioPower(r * 100, 100)), [40, 60, 80, 100, 120, 120]);
  const c = (a, b) => ({ selfWeight: weightOf(a), targetWeight: weightOf(b) });
  assert.equal(powerNow({ name: "Low Kick", power: 60 }, c("68", "143")), 120);
  assert.equal(powerNow({ name: "Low Kick", power: 60 }, c("68", "25")), 20);
  assert.equal(powerNow({ name: "Heavy Slam", power: 60 }, c("143", "25")), 120);
  assert.equal(powerNow({ name: "Heavy Slam", power: 60 }, c("143", "143")), 40);
  assert.equal(powerNow({ name: "Low Kick", power: 60 }, {}), 60); // (unknown: as given)
  // A spar: Machamp's Low Kick far harder on Snorlax than on Pikachu, as the AI guessed.
  const big = own(spar({ key: "68", moves: ["Low Kick"] }, { key: "143", moves: ["Body Slam"] }, 3, { rounds: 1 }), "a")[0];
  const small = own(spar({ key: "68", moves: ["Low Kick"] }, { key: "25", moves: ["Thunderbolt"] }, 3, { rounds: 1 }), "a")[0];
  assert.equal(big.move.power, 120); assert.equal(small.move.power, 20);
});

test("counters: twice the physical (Counter) or special (Mirror Coat) hit it took, else it fails", () => {
  assert.equal(counterShare("Counter", { dmg: 0.2, physical: true }), 0.4);
  assert.equal(counterShare("Counter", { dmg: 0.2, physical: false }), 0);
  assert.equal(counterShare("Mirror Coat", { dmg: 0.2, physical: false }, 2), 0.8);
  assert.equal(counterShare("Metal Burst", { dmg: 0.2, physical: false }), 0.2 * 1.5);
  assert.equal(counterShare("Comeuppance", null), 0);
  assert.equal(moveFails({ name: "Counter" }, { took: null }), "counter");
  assert.equal(moveFails({ name: "Counter" }, { took: { dmg: 0.1, physical: true } }), "");
  assert.equal(moveFails({ name: "Counter" }, {}), ""); // (guessing: unknown)
  // A type it can't touch: none (Counter, a Fighting move, on a Ghost).
  assert.equal(damage("202", "94", () => 0.5, { type: "fighting", returned: 0.5 }).dmg, 0);
  assert.equal(damage("202", "68", () => 0.5, { type: "fighting", returned: 0.5 }).dmg, 0.5);
  // A spar: Machamp hits first (Counter moves last); Wobbuffet returns twice what it took.
  const r = spar({ key: "202", moves: ["Counter"] }, { key: "68", moves: ["Cross Chop"] }, 2, { rounds: 1 });
  const [hitT, back] = r.turns;
  assert.equal(hitT.by, "b"); assert.equal(back.by, "a");
  if (!hitT.move.miss) assert.ok(Math.abs(back.dmg - 2 * hitT.dmg * hpRatio("202", "68")) < 1e-9);
  else assert.equal(back.move.failed, "counter");
  // Mirror Coat on a physical hit: it fails.
  const m = own(spar({ key: "202", moves: ["Mirror Coat"] }, { key: "68", moves: ["Cross Chop"] }, 2, { rounds: 1 }), "a")[0];
  assert.equal(m.move.failed, "counter"); assert.equal(m.dmg, 0);
});

test("the AI: a counter only when the other's hit of that kind comes first", () => {
  // Wobbuffet: Counter against Machamp (physical, faster), Mirror Coat against Alakazam (special).
  for (let s = 1; s <= 6; s++) {
    const a = own(spar({ key: "202", moves: ["Counter", "Mirror Coat"] }, { key: "68", moves: ["Cross Chop"] }, s, { rounds: 1 }), "a")[0];
    assert.equal(a.move.name, "Counter");
    const b = own(spar({ key: "202", moves: ["Counter", "Mirror Coat"] }, { key: "65", moves: ["Psychic"] }, s, { rounds: 1 }), "a")[0];
    assert.equal(b.move.name, "Mirror Coat");
  }
  // One that won't hit it (asleep): nothing to return, so its other move.
  const dmgOf = () => 0;
  const m = pickMove("143", "68", seeded(1), { moves: ["Counter", "Body Slam"], ai: true, dmgOf: (x) => (x.name === "Counter" ? dmgOf() : 0.3), targetHp: 1, stages: {}, selfHp: 1 });
  assert.equal(m.base ?? m.name, "Body Slam");
  // Picked by damage (a raid's): never a counter, nor a status move.
  for (let i = 0; i < 20; i++) assert.equal(pickMove("143", "68", seeded(i + 1), { moves: ["Counter", "Rest", "Body Slam"] }).base ?? "Body Slam", "Body Slam");
});

test("healing: half its health (Synthesis by the weather); never at full; Rest asleep two turns, cured", () => {
  assert.equal(healShare("Recover"), 0.5);
  assert.equal(healShare("Synthesis", "sunny"), 2 / 3); assert.equal(healShare("Moonlight", "rain"), 0.25); assert.equal(healShare("Morning Sun", "night"), 0.5);
  assert.equal(healShare("Shore Up", "sand"), 2 / 3);
  assert.equal(moveFails({ name: "Recover" }, { selfHp: 1 }), "full");
  assert.equal(moveFails({ name: "Rest" }, { selfHp: 0.5, selfAb: "insomnia" }), "rest");
  assert.equal(useUtility(newSide("", 1), { name: "Recover" }, { hp: 0.8 }).heal.toFixed(2), "0.20");
  // A spar: Blissey low heals; Snorlax rests, asleep two turns, then moves.
  const r = spar({ key: "113", moves: ["Soft-Boiled", "Body Slam"] }, { key: "6", moves: ["Flamethrower"] }, 1, { rounds: 2, hp: { a: 0.45, b: 1 } });
  const sb = own(r, "a").find((t) => t.move.name === "Soft-Boiled");
  assert.ok(sb && sb.heal.hp > 0.5 && sb.util.startsWith("Healed!"));
  const rest = spar({ key: "143", moves: ["Rest"] }, { key: "16", moves: ["Gust"] }, 1, { rounds: 4, hp: { a: 0.3, b: 1 } });
  const ra = rest.turns.filter((t) => t.by === "a");
  assert.equal(ra[0].move.name, "Rest"); assert.equal(ra[0].heal.hp, 1);
  assert.deepEqual(ra.slice(1, 3).map((t) => t.skip), ["slp", "slp"]);
  assert.ok(ra[3]?.woke, "it wakes on the third");
  // Full: it fails, "Its HP is full!" (the AI never picks it then; here it's all it has).
  const full = own(spar({ key: "121", moves: ["Recover"] }, { key: "16", moves: ["Gust"] }, 1, { rounds: 1 }), "a")[0];
  assert.equal(full.move.failed, "full");
});

test("the AI heals when low and not about to fall; never at full", () => {
  const dmgOf = (m) => (m.name === "Body Slam" ? 0.2 : 0);
  const pick = (seed, how) => { const m = pickMove("143", "68", seeded(seed), { moves: ["Rest", "Body Slam"], ai: true, dmgOf, targetHp: 1, stages: {}, ...how }); return m.base ?? m.name; };
  let rests = 0;
  for (let i = 1; i <= 40; i++) {
    assert.equal(pick(i, { selfHp: 1, foeBest: 0.3 }), "Body Slam");
    assert.equal(pick(i, { selfHp: 0.3, foeBest: 1.5 }), "Body Slam"); // (healed or not, it falls)
    if (pick(i, { selfHp: 0.3, foeBest: 0.3 }) === "Rest") rests++;
  }
  assert.ok(rests >= 30, `${rests}/40`);
});

test("Protect: the other's move blocked this round; again in a row, a third as likely", () => {
  const side = newSide("", 1), rolls = [];
  for (let i = 0; i < 3; i++) rolls.push(useUtility(side, { name: "Protect" }, {}, () => 0.5).protect);
  assert.deepEqual(rolls, [true, false, true]); // (the second at 1/3: 0.5 fails; failed, the count starts over)
  assert.ok(blockedBy({ protecting: true }, { name: "Tackle" }));
  assert.ok(blockedBy({ protecting: true }, { name: "Spore", status: true, inflict: "slp" }));
  assert.ok(!blockedBy({ protecting: true }, { name: "Swords Dance", status: true }));
  // A spar: Blastoise protects first (+4), Charizard's blow is stopped.
  const r = spar({ key: "9", moves: ["Protect"] }, { key: "6", moves: ["Flamethrower"] }, 1, { rounds: 1 });
  assert.equal(r.turns[0].by, "a"); assert.equal(r.turns[0].move.name, "Protect");
  assert.equal(r.turns[1].move.failed, "protect"); assert.equal(r.hp.a, 1);
  // Explosion into it: blocked, its user faints all the same.
  const ex = spar({ key: "9", moves: ["Protect"] }, { key: "74", moves: ["Explosion"] }, 1, { rounds: 1 });
  assert.equal(ex.turns[1].move.failed, "protect"); assert.equal(ex.hp.b, 0); assert.equal(ex.hp.a, 1);
  // Twice in a row the AI never protects.
  assert.equal(pickMove("9", "6", seeded(1), { moves: ["Protect", "Surf"], ai: true, dmgOf: (m) => (m.name === "Surf" ? 0.3 : 0), targetHp: 1, stages: {}, selfHp: 1, protectRun: 1 }).base ?? "Surf", "Surf");
});

test("the weather: Rain Dance the battle's for 5 rounds, over the strip's; carried in `stay`", () => {
  assert.equal(moveFails({ name: "Rain Dance" }, { weather: "storm" }), "weather");
  assert.equal(moveFails({ name: "Sunny Day" }, { weather: "rain" }), "");
  assert.equal(battleBoost({ type: "water", mul: 1 }, "rain").mul, 1.2);
  assert.equal(battleBoost({ type: "rock", mul: 1 }, "sand").mul, 1.2);
  const r = spar({ key: "9", moves: ["Rain Dance", "Surf"] }, { key: "143", moves: ["Body Slam"] }, 1, { rounds: 3 }, "sunny");
  const rd = own(r, "a").find((t) => t.move.name === "Rain Dance");
  assert.ok(rd, "it made it rain"); assert.equal(rd.weather, "rain");
  assert.equal(r.stay.wx.id, "rain"); assert.ok(r.stay.wx.left >= 2 && r.stay.wx.left <= 4);
  // Its Surf after: boosted by the rain (the strip's sun boosts none here).
  assert.ok(own(r, "a").some((t) => t.move.name === "Surf" && t.move.boosted === "🌧️"));
  // Carried in: the next meeting starts in the rain (a friend's battle has no strip weather).
  const next = spar({ key: "9", moves: ["Surf"] }, { key: "143", moves: ["Body Slam"] }, 1, { rounds: 1, stay: { wx: { id: "rain", left: 2 } } });
  assert.equal(own(next, "a")[0].move.boosted, "🌧️");
  assert.deepEqual(next.stay.wx, { id: "rain", left: 1 });
  // Over after its turns: the strip's again.
  const done = spar({ key: "9", moves: ["Surf"] }, { key: "143", moves: ["Body Slam"] }, 1, { rounds: 2, stay: { wx: { id: "rain", left: 1 } } });
  assert.equal(done.stay.wx, null);
  // The AI: Rain Dance only with something it helps (a Water move), never threatened.
  const how = { ai: true, dmgOf: (m) => (m.status ? 0 : 0.2), targetHp: 1, stages: {}, selfHp: 1 };
  let rains = 0;
  for (let i = 1; i <= 20; i++) if (pickMove("9", "143", seeded(i), { ...how, moves: ["Rain Dance", "Surf"] }).name === "Rain Dance") rains++;
  assert.ok(rains > 0, "with Surf: now and then");
  for (let i = 1; i <= 20; i++) assert.notEqual(pickMove("143", "9", seeded(i), { ...how, moves: ["Rain Dance", "Body Slam"] }).name, "Rain Dance");
  for (let i = 1; i <= 20; i++) assert.notEqual(pickMove("9", "143", seeded(i), { ...how, moves: ["Rain Dance", "Surf"], threatened: true }).name, "Rain Dance");
});

test("a friend's battle: the weather kept on the field from one meeting to the next, the same both ways", () => {
  const side = (key, moves) => ({ side: { key, moves } });
  const team = [side("9", ["Rain Dance", "Surf"]), side("9", ["Surf"])], other = [side("143", ["Body Slam"]), side("143", ["Body Slam"])];
  const real = Math.random;
  Math.random = () => { throw new Error("Math.random reached"); };
  try { const a = lanMatch(team, other, 7);
    assert.deepEqual(a, lanMatch(team, other, 7));
    assert.ok(a.meetings.some((m) => m.result.turns.some((t) => t.weather === "rain")), "it rained"); } finally { Math.random = real; }
});
