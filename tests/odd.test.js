import test from "node:test";
import assert from "node:assert/strict";
import { ODD_MOVES, ODD_NAMES, FIXED_MOVES } from "../mods/pokemon-herd/more-moves.js";
import { RECHARGE } from "../mods/pokemon-herd/move-stages.js";
import { MOVE_FLAGS } from "../mods/pokemon-herd/ability-data.js";
import { pickMove, learnableOf, movesetOf, powerOf, missOf, PRIORITY, DRAIN, oddOf } from "../mods/pokemon-herd/moves.js";
import { sparTurns } from "../mods/pokemon-herd/spar.js";
import { moveFails, powerNow, chargeTurn, charges, vanished, newSide, onHit, selfHurt, typesNow, CHARGE, SELF_KO, OHKO, HALF_COST } from "../mods/pokemon-herd/abilities.js";
import { fixedDamage, damage, moveHow, hitWild, hitBack, isOhko } from "../mods/pokemon-herd/trainer.js";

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

test("the moves with a rule of their own, as PokeAPI has them: taught, never in its own four", () => {
  assert.deepEqual(ODD_MOVES["Sky Attack"], ["flying", true, 140, 90]);
  assert.deepEqual(ODD_MOVES["Hyper Beam"], ["normal", false, 150, 90]);
  assert.deepEqual(ODD_MOVES.Explosion, ["normal", true, 250, 100]);
  assert.deepEqual(ODD_MOVES.Reversal, ["fighting", true, 0, 100]);
  assert.deepEqual(FIXED_MOVES.Fissure, ["ground", true, "ohko", 30]);
  assert.deepEqual(FIXED_MOVES["Sheer Cold"], ["ice", false, "ohko", 30]);
  for (const n of ["Hyper Beam", "Rock Wrecker", "Eternabeam"]) assert.ok(RECHARGE.includes(n), n);
  assert.equal(MOVE_FLAGS["Fake Out"], "ce");
  assert.equal(MOVE_FLAGS["Focus Punch"], "cp");
  assert.equal(powerOf("Explosion"), 250);
  assert.equal(missOf("Horn Drill"), 0.7);
  assert.ok(Math.abs(missOf("Sky Attack") - 0.1) < 1e-9);
  assert.equal(PRIORITY["Fake Out"], 3);
  assert.equal(PRIORITY["First Impression"], 2);
  assert.equal(PRIORITY["Focus Punch"], -3);
  assert.equal(DRAIN["Dream Eater"], 0.5);
  assert.ok(knows("74", "Explosion")); // Geodude
  assert.ok(knows("18", "Fly")); // Pidgeot
  assert.ok(knows("157", "Eruption")); // Typhlosion
  assert.ok(knows("94", "Dream Eater")); // Gengar
  assert.ok(knows("106", "Fake Out")); // Hitmonlee
  assert.ok(knows("131", "Sheer Cold")); // Lapras
  assert.ok(!knows("25", "Explosion"));
  for (const k of ["74", "18", "157", "94", "106", "131", "6", "143"]) assert.ok(!movesetOf(k).some((m) => ODD_NAMES.includes(m.name) || isOhko(m.name)), k);
  assert.deepEqual(oddOf("74").find((m) => m.name === "Explosion"), { type: "normal", name: "Explosion", physical: true, odd: true });
});

test("charge turns: Sky Attack, Skull Bash's Def +1, Meteor Beam, Electro Shot at once in rain, Solar Blade in sun", () => {
  for (const n of ["Sky Attack", "Skull Bash", "Meteor Beam", "Electro Shot", "Solar Blade", "Razor Wind", "Fly", "Dig", "Dive", "Bounce"]) assert.ok(CHARGE[n], n);
  const s = newSide("", 1);
  assert.equal(chargeTurn(s, { name: "Skull Bash" }), true);
  assert.equal(s.st.def, 1);
  assert.equal(chargeTurn(s, { name: "Skull Bash" }), false); // (the hit)
  const e = newSide("", 1);
  assert.equal(chargeTurn(e, { name: "Electro Shot" }, "rain"), false);
  assert.equal(e.st.spa, 1); // (boosted all the same)
  assert.ok(!charges("Solar Blade", "sunny") && charges("Solar Blade", null));
  // A spar: the charging turn, then the hit.
  const r = spar({ key: "18", moves: ["Sky Attack"] }, { key: "143", moves: ["Body Slam"] }, 3, { rounds: 2 });
  const mine = r.turns.filter((t) => t.by === "a");
  assert.equal(mine[0].skip, "charge"); assert.equal(mine[0].charge, "Sky Attack");
  assert.equal(mine[1].move.name, "Sky Attack");
  // Skull Bash: its Defense up on the charging turn (kept, as a setup move's).
  const sb = spar({ key: "9", moves: ["Skull Bash"] }, { key: "143", moves: ["Body Slam"] }, 5, { rounds: 1 });
  assert.equal(sb.stay.a.ab.st.def, 1);
});

test("Fly, Dig, Dive, Bounce: out of reach while charging, but Earthquake reaches one underground", () => {
  const dig = { ...newSide("", 1), charging: "Dig" }, fly = { ...newSide("", 1), charging: "Fly" };
  assert.ok(vanished(dig, { name: "Body Slam" }));
  assert.ok(!vanished(dig, { name: "Earthquake" }));
  assert.ok(vanished(fly, { name: "Earthquake" }));
  assert.ok(!vanished(fly, { name: "Thunder" }));
  // A spar: Pidgeot flies up first (faster than Snorlax), Snorlax's Body Slam misses it.
  let seen = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const r = spar({ key: "18", moves: ["Fly"] }, { key: "143", moves: ["Body Slam"] }, seed, { rounds: 1 });
    const [t0, t1] = r.turns;
    if (t0?.skip === "charge" && t1?.by === "b" && t1.move) { assert.ok(t1.move.miss && t1.move.vanished); assert.equal(t1.dmg, 0); seen++; }
  }
  assert.ok(seen > 0);
});

test("Hyper Beam: its next turn resting", () => {
  const r = spar({ key: "143", moves: ["Hyper Beam"] }, { key: "18", moves: ["Wing Attack"] }, 11, { rounds: 2 });
  const mine = r.turns.filter((t) => t.by === "a");
  if (!mine[0].move.miss && r.hp.b > 0) assert.equal(mine[1]?.skip, "recharge");
});

test("powerNow: Eruption, Reversal and Flail by health, Gyro Ball and Electro Ball by Speed", () => {
  assert.equal(powerNow({ name: "Eruption", power: 150 }, { selfHp: 1 }), 150);
  assert.equal(powerNow({ name: "Water Spout", power: 150 }, { selfHp: 0.5 }), 75);
  assert.equal(powerNow({ name: "Reversal", power: 60 }, { selfHp: 1 }), 20);
  assert.equal(powerNow({ name: "Flail", power: 60 }, { selfHp: 0.3 }), 80);
  assert.equal(powerNow({ name: "Reversal", power: 60 }, { selfHp: 0.02 }), 200);
  assert.equal(powerNow({ name: "Gyro Ball", power: 60 }, { selfSpeed: 30, targetSpeed: 150 }), 126);
  assert.equal(powerNow({ name: "Gyro Ball", power: 60 }, { selfSpeed: 10, targetSpeed: 200 }), 150);
  assert.equal(powerNow({ name: "Electro Ball", power: 60 }, { selfSpeed: 200, targetSpeed: 50 }), 150);
  assert.equal(powerNow({ name: "Electro Ball", power: 60 }, { selfSpeed: 50, targetSpeed: 60 }), 40);
});

test("moveFails: as the games' rules", () => {
  assert.equal(moveFails({ name: "Fake Out" }, { firstTurn: true }), "");
  assert.equal(moveFails({ name: "Fake Out" }, { firstTurn: false }), "first");
  assert.equal(moveFails({ name: "Focus Punch" }, { hurt: true }), "focus");
  assert.equal(moveFails({ name: "Dream Eater" }, { targetStatus: null }), "awake");
  assert.equal(moveFails({ name: "Dream Eater" }, { targetStatus: "slp" }), "");
  assert.equal(moveFails({ name: "Snore" }, { selfStatus: null }), "snore");
  assert.equal(moveFails({ name: "Last Resort" }, { known: ["Last Resort", "Tackle"], used: [] }), "resort");
  assert.equal(moveFails({ name: "Last Resort" }, { known: ["Last Resort", "Tackle"], used: ["Tackle"] }), "");
  assert.equal(moveFails({ name: "Last Resort" }, { known: ["Last Resort"], used: [] }), "resort");
  assert.equal(moveFails({ name: "Burn Up" }, { selfTypes: ["flying"] }), "type");
  assert.equal(moveFails({ name: "Burn Up" }, { selfTypes: ["fire", "flying"] }), "");
  assert.equal(moveFails({ name: "Poltergeist" }, { targetItem: "" }), "item");
  assert.equal(moveFails({ name: "Poltergeist" }, { targetItem: "leftovers" }), "");
  assert.equal(moveFails({ name: "Synchronoise" }, { selfTypes: ["psychic"], targetTypes: ["normal"] }), "type");
  assert.equal(moveFails({ name: "Explosion" }, { damp: true }), "damp");
  assert.equal(moveFails({ name: "Explosion" }, {}), "");
  assert.deepEqual(typesNow({ lost: "fire" }, ["fire", "flying"]), ["flying"]);
  assert.ok(HALF_COST.has("Steel Beam") && HALF_COST.has("Mind Blown"));
});

test("a spar: Fake Out on its first turn only, and it flinches the other", () => {
  let flinched = 0;
  for (let seed = 1; seed <= 15; seed++) {
    const r = spar({ key: "25", moves: ["Fake Out", "Thunderbolt"] }, { key: "143", moves: ["Body Slam"] }, seed, { rounds: 3 });
    const fo = r.turns.filter((t) => t.by === "a" && t.move?.name === "Fake Out");
    for (const t of fo) assert.ok(!t.move.failed, `seed ${seed}: it moves first, its first turn`); // (the AI never picks it after)
    if (fo.length) { const i = r.turns.indexOf(fo[0]); if (!fo[0].move.miss) { assert.equal(r.turns[i + 1]?.skip, "flinch"); flinched++; } }
  }
  assert.ok(flinched > 5);
  // Only Fake Out known: past its first turn it fails ("first").
  const r = spar({ key: "106", moves: ["Fake Out"] }, { key: "143", moves: ["Body Slam"] }, 2, { rounds: 3 });
  const later = r.turns.filter((t) => t.by === "a" && t.move?.name === "Fake Out").slice(1);
  assert.ok(later.length && later.every((t) => t.move.failed === "first" && t.dmg === 0));
});

test("a spar: Focus Punch fails once hit first; Dream Eater fails on one awake; Snore works asleep", () => {
  const fp = spar({ key: "68", moves: ["Focus Punch"] }, { key: "143", moves: ["Body Slam"] }, 4, { rounds: 1 });
  const t = fp.turns.find((x) => x.by === "a" && x.move);
  const hitFirst = fp.turns.findIndex((x) => x.by === "b" && x.dmg > 0) < fp.turns.indexOf(t);
  if (hitFirst) assert.equal(t.move.failed, "focus");
  const de = spar({ key: "94", moves: ["Dream Eater"] }, { key: "143", moves: ["Body Slam"] }, 4, { rounds: 1 });
  assert.equal(de.turns.find((x) => x.by === "a").move.failed, "awake");
  // Asleep (its status kept from before): Snore all the same.
  const stay = { a: { st: { stage: {}, status: "slp", sleep: 3 }, ab: newSide("", 1) } };
  const sn = spar({ key: "143", moves: ["Snore"] }, { key: "25", moves: ["Thunderbolt"] }, 6, { rounds: 1, stay });
  const s0 = sn.turns.find((x) => x.by === "a");
  assert.equal(s0.move?.name, "Snore");
  assert.ok(!s0.move.failed);
});

test("the AI never picks a move that would fail now: Dream Eater on one awake, Poltergeist on one holding nothing", () => {
  for (let i = 0; i < 50; i++) {
    const r = spar({ key: "94", moves: ["Dream Eater", "Shadow Ball"] }, { key: "25", moves: ["Thunderbolt"] }, i + 1, { rounds: 2 });
    for (const t of r.turns.filter((x) => x.by === "a" && x.move)) assert.notEqual(t.move.name, "Dream Eater");
  }
  const dmgOf = () => 0.3;
  for (let i = 0; i < 50; i++) {
    const m = pickMove("94", "25", seeded(i + 1), { moves: ["Poltergeist", "Shadow Ball"], ai: true, dmgOf, fails: (x) => moveFails(x, { targetItem: "" }) });
    assert.equal(m.base ?? m.name, "Shadow Ball");
  }
});

test("Burn Up: its Fire type gone after (hit as a Flying type only); a second fails", () => {
  const r = spar({ key: "250", moves: ["Burn Up"] }, { key: "143", moves: ["Body Slam"] }, 9, { rounds: 3 });
  const bu = r.turns.filter((t) => t.by === "a" && t.move?.name === "Burn Up");
  const landed = bu.findIndex((t) => !t.move.miss);
  if (landed >= 0) { assert.equal(r.stay.a.ab.lost, "fire"); for (const t of bu.slice(landed + 1)) assert.equal(t.move.failed, "type"); }
});

test("Steel Beam: half its health, hit or miss", () => {
  const r = spar({ key: "205", moves: ["Steel Beam"] }, { key: "143", moves: ["Body Slam"] }, 1, { rounds: 1 });
  const t = r.turns.find((x) => x.by === "a" && x.move);
  assert.equal(t.recoil?.word, "It lost half its health!");
});

test("one-hit KOs: all it has; none on a Ghost (Normal) or an Ice type (Sheer Cold); Sturdy none", () => {
  assert.equal(fixedDamage("Fissure", "50", "143", 0.8), 0.8);
  assert.equal(fixedDamage("Fissure", "50", "18", 1), 0); // (a Flying type)
  assert.equal(fixedDamage("Horn Drill", "34", "94", 1), 0);
  assert.equal(fixedDamage("Sheer Cold", "131", "87", 1), 0); // Dewgong: Ice
  assert.equal(fixedDamage("Sheer Cold", "131", "143", 1), 1);
  assert.equal(damage("131", "87", () => 0.5, { mul: 1, type: "ice", ...moveHow({ name: "Sheer Cold" }) }).eff, 0);
  assert.ok(OHKO.has("Guillotine") && OHKO.size === 4);
  const r = onHit(newSide("", 1), newSide("sturdy", 1), { name: "Fissure", type: "ground", mul: 1, eff: 1 }, {});
  assert.equal(r.mul, 0); assert.deepEqual(r.said.def, ["sturdy"]);
  // Yours hit by a wild one's: a knock-out. A wild one hit by yours: the sliver (hang-on), as any
  // knock-out blow a wild one takes; a trainer's: down.
  const fis = { name: "Fissure", type: "ground", physical: true };
  assert.ok(hitBack({ dex: "143", hp: 1 }, { dex: "50" }, () => 0.5, 1, "ground", fis).fainted);
  const w = hitWild({ dex: "143", hp: 0.9 }, "50", () => 0.5, false, false, false, 1, "ground", fis);
  assert.ok(!w.fainted && w.hp > 0);
  assert.ok(hitWild({ dex: "143", hp: 0.9, trainer: true }, "50", () => 0.5, false, false, false, 1, "ground", fis).fainted);
  // A spar: a hit knocks it out.
  let kos = 0;
  for (let seed = 1; seed <= 20; seed++) {
    const s = spar({ key: "131", moves: ["Sheer Cold"] }, { key: "143", moves: ["Body Slam"] }, seed, { rounds: 1 });
    const t = s.turns.find((x) => x.by === "a" && x.move);
    if (t && !t.move.miss) { assert.equal(t.hp, 0); kos++; }
  }
  assert.ok(kos > 0 && kos < 20);
});

test("catching: never a one-hit KO or a self-KO; the AI's self-KO only to finish it or as its last act", () => {
  const dmgOf = (m) => (m.name === "Sheer Cold" ? 0.4 : m.name === "Explosion" ? 0.9 : 0.2);
  for (let i = 0; i < 60; i++) {
    const c = pickMove("131", "16", seeded(i + 1), { moves: ["Sheer Cold", "Ice Beam"], ai: true, dmgOf, targetHp: 0.4, catching: true, koAt: 0.6, stages: {}, selfHp: 1 });
    assert.equal(c.name, "Ice Beam");
    const e = pickMove("74", "16", seeded(i + 1), { moves: ["Explosion", "Rock Slide"], ai: true, dmgOf, targetHp: 1, stages: {}, selfHp: 1 });
    assert.equal(e.base ?? e.name, "Rock Slide");
  }
  // Low itself and the blast would knock it out: Explosion.
  const last = pickMove("74", "16", seeded(1), { moves: ["Explosion", "Rock Slide"], ai: true, dmgOf, targetHp: 0.8, stages: {}, selfHp: 0.2 });
  assert.equal(last.name, "Explosion");
  // Picked by damage (no AI: a raid's), never.
  for (let i = 0; i < 40; i++) { const m = pickMove("74", "143", seeded(i + 1), { moves: ["Explosion", "Rock Slide"] }); assert.equal(m.base ?? m.name, "Rock Slide"); }
});

test("self-KO: its user faints after, hit or miss; Damp stops it", () => {
  assert.ok(SELF_KO.has("Explosion"));
  assert.equal(selfHurt(newSide("", 1), { name: "Explosion" }, { miss: true, mul: 0 }, 0).hurt, 1);
  const r = spar({ key: "74", moves: ["Explosion"] }, { key: "79", moves: ["Water Gun"] }, 1, { rounds: 1, hp: { a: 0.2, b: 1 } }); // (Slowpoke: slower)
  const t = r.turns.find((x) => x.by === "a" && x.move);
  assert.equal(t.recoil.hp, 0); assert.equal(r.hp.a, 0);
  // Damp (the other's): it fails, and it stays up.
  const d = sparTurns({ key: "74", moves: ["Explosion"], ab: "" }, { key: "54", moves: ["Water Gun"], ab: "damp" }, seeded(1), (m) => m, null, { rounds: 1, hp: { a: 0.2, b: 1 } });
  const td = d.turns.find((x) => x.by === "a" && x.move);
  if (td) { assert.equal(td.move.failed, "damp"); assert.ok(!td.recoil); }
});

test("raids: a one-hit KO only chips the boss", async () => {
  const { newRaid, raidHit, RAID_HP, RAID_CHIP } = await import("../mods/pokemon-herd/events.js");
  const r0 = newRaid(0, () => 0.5);
  const r = { ...r0, boss: { ...r0.boss, dex: "143", alpha: false }, bulk: RAID_HP };
  const d = raidHit(r, "131", "p1", "ice", 10, () => 0.5, { move: { name: "Sheer Cold", type: "ice", physical: false, mul: 1 } }).hit.dmg;
  assert.ok(Math.abs(d - RAID_CHIP) < 1e-9);
});

test("AI: no self-KO when another move knocks it out as well; as its last act a coin flip", () => {
  // Golem on a worn Blastoise: Earthquake finishes it too, so never Explosion.
  const dmgOf = (m) => ({ Explosion: 1.4, Earthquake: 0.5, "Stone Edge": 0.35, "Rock Slide": 0.3 })[m.name];
  const moves = ["Explosion", "Earthquake", "Stone Edge", "Rock Slide"];
  for (let i = 0; i < 40; i++) {
    const m = pickMove("76", "9", seeded(i + 1), { moves, ai: true, dmgOf, targetHp: 0.15, stages: {}, selfHp: 1 });
    assert.notEqual(m.base ?? m.name, "Explosion");
  }
  // Low itself, nothing finishing it: Explosion now and then, not always.
  let ex = 0;
  for (let i = 0; i < 80; i++) {
    const m = pickMove("76", "9", seeded(i + 1), { moves, ai: true, dmgOf, targetHp: 1.5, stages: {}, selfHp: 0.2 });
    if (m.name === "Explosion") ex++;
  }
  assert.ok(ex > 10 && ex < 70, `Explosion ${ex}/80`);
});

test("AI: half its health for Steel Beam only to finish it at half or less, never catching", () => {
  const dmgOf = (m) => ({ "Steel Beam": 0.6, "Meteor Mash": 0.4, Earthquake: 0.3 })[m.name];
  const moves = ["Steel Beam", "Meteor Mash", "Earthquake"];
  const pick = (seed, how) => { const m = pickMove("376", "9", seeded(seed), { moves, ai: true, dmgOf, stages: {}, ...how }); return m.base ?? m.name; };
  for (let i = 0; i < 40; i++) {
    assert.notEqual(pick(i + 1, { targetHp: 1, selfHp: 0.5 }), "Steel Beam");
    assert.notEqual(pick(i + 1, { targetHp: 0.5, selfHp: 0.4, catching: true, koAt: 1 }), "Steel Beam");
  }
  assert.equal(pick(1, { targetHp: 0.55, selfHp: 0.4 }), "Steel Beam"); // (only it finishes it)
});

test("picked by damage with nothing to weigh: never a drastic or failing move first", () => {
  // Every move does nothing to a Ghost (Normal ones): weights all 0; Explosion first in the list.
  for (let i = 0; i < 10; i++) {
    const m = pickMove("76", "94", seeded(i + 1), { moves: ["Explosion", "Body Slam"] });
    assert.equal(m.base ?? m.name, "Body Slam");
  }
});
