// Batch 3 of the abilities: power, priority and abilities set aside (abilities.js onHit,
// priorityOf, quickOf, moldOff, meet), in the pure rules, the AI, spars (seeded) and raids.
import test from "node:test";
import assert from "node:assert/strict";
import { newSide, onHit, afterHit, meet, megaEvolve, immuneTo, knownImmune, blockedBy, priorityOf, quickOf, pranksterFails, majestyStops, moldOff, breaks, weightNow, slowNow, speedMul, loafs, effectChance, stenchChance, bonds, raidMove, sayName, debrisIn, works, abilityText, changeStages } from "../mods/pokemon-herd/abilities.js";
import { sparTurns } from "../mods/pokemon-herd/spar.js";
import { pickMove } from "../mods/pokemon-herd/moves.js";

const mv = (type, more = {}) => ({ type, name: more.name ?? "X", physical: more.physical ?? false, stab: !!more.stab, eff: more.eff ?? 1, crit: !!more.crit, miss: !!more.miss, mul: more.mul ?? (more.miss ? 0 : 1), power: more.power ?? 80, ...(more.status ? { status: true } : {}), ...(more.inflict ? { inflict: more.inflict } : {}) });
const seeded = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
const noRandom = (fn) => { const real = Math.random; Math.random = () => { throw new Error("Math.random reached"); }; try { return fn(); } finally { Math.random = real; } };
const lo = () => 0.01, hi = () => 0.99, never = () => { throw new Error("rolled"); };
const side = (ab, more = {}) => ({ ...newSide(ab), ...more });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≉ ${b}`);
const mulOf = (att, def, m, how = {}) => onHit(att, def, m, how, never).mul;

test("every batch-3 ability works (no 'No effect here'); the Z-A Megas' have their words", () => {
  for (const k of ["analytic", "stakeout", "normalize", "liquid-voice", "dragonize", "skill-link", "parental-bond", "rivalry", "heavy-metal", "light-metal", "bulletproof",
    "tera-shell", "steely-spirit", "neuroforce", "fairy-aura", "dark-aura", "aura-break", "tablets-of-ruin", "sword-of-ruin", "vessel-of-ruin", "beads-of-ruin",
    "serene-grace", "stench", "color-change", "trace", "mold-breaker", "turboblaze", "teravolt", "neutralizing-gas", "mycelium-might", "prankster", "gale-wings",
    "triage", "stall", "quick-draw", "slow-start", "truant", "queenly-majesty", "dazzling", "armor-tail", "unseen-fist", "piercing-drill", "eelevate"]) assert.ok(works(k), k);
  for (const k of ["dragonize", "piercing-drill", "eelevate"]) assert.ok(abilityText(k), k);
});

test("priority: Prankster's status moves, Gale Wings at full health, Triage's heals; Quick Draw, Stall, Mycelium Might within it", () => {
  assert.equal(priorityOf(side("prankster"), { name: "Thunder Wave", status: true, inflict: "par" }), 1);
  assert.equal(priorityOf(side("prankster"), { name: "Tackle", type: "normal" }), 0);
  assert.equal(priorityOf(side("gale-wings"), { name: "Brave Bird", type: "flying" }, 1), 1);
  assert.equal(priorityOf(side("gale-wings"), { name: "Brave Bird", type: "flying" }, 0.9), 0);
  assert.equal(priorityOf(side("triage"), { name: "Recover", status: true }), 3);
  assert.equal(priorityOf(side("triage"), { name: "Drain Punch", type: "fighting" }), 3);
  assert.equal(priorityOf(side(""), { name: "Quick Attack" }), 1);
  assert.equal(quickOf(side("quick-draw"), { name: "Tackle" }, lo), 0.5);
  assert.equal(quickOf(side("quick-draw"), { name: "Tackle" }, hi), 0);
  assert.equal(quickOf(side("quick-draw"), { name: "Swords Dance", status: true }, never), 0);
  assert.equal(quickOf(side("stall"), { name: "Tackle" }, never), -0.5);
  assert.equal(quickOf(side("mycelium-might"), { name: "Spore", status: true }, never), -0.5);
  assert.equal(quickOf(side("mycelium-might"), { name: "Tackle" }, never), 0);
  assert.equal(quickOf(side(""), { name: "Tackle" }, never), 0, "no roll without one");
});

test("Prankster on a Dark type; Queenly Majesty and the like; Unseen Fist and Piercing Drill through Protect", () => {
  const tw = { name: "Thunder Wave", status: true, inflict: "par" };
  assert.ok(pranksterFails(side("prankster"), tw, ["dark"]));
  assert.ok(!pranksterFails(side("prankster"), tw, ["normal"]));
  assert.ok(!pranksterFails(side(""), tw, ["dark"]));
  assert.equal(majestyStops(side("queenly-majesty"), side(""), { name: "Quick Attack" }), "queenly-majesty");
  assert.equal(majestyStops(side("armor-tail"), side("prankster"), tw), "armor-tail", "a Prankster status move: priority");
  assert.equal(majestyStops(side("dazzling"), side(""), { name: "Tackle" }), "");
  assert.equal(majestyStops(side("dazzling"), side("prankster"), { name: "Swords Dance", status: true }), "", "its own: not at it");
  assert.ok(!knownImmune(side("dazzling"), { name: "Quick Attack" }, null, side("")), "not shown yet");
  assert.ok(knownImmune(side("dazzling", { revealed: true }), { name: "Quick Attack" }, null, side("")));
  const guard = side("", { protecting: true });
  assert.ok(blockedBy(guard, { name: "Mach Punch" }, side("")));
  assert.ok(!blockedBy(guard, { name: "Mach Punch" }, side("unseen-fist")));
  assert.ok(blockedBy(guard, { name: "Aura Sphere" }, side("unseen-fist")), "no contact");
  assert.ok(!blockedBy(guard, { name: "Drill Run" }, side("piercing-drill")));
  near(mulOf(side("piercing-drill"), guard, mv("ground", { name: "Drill Run", physical: true })), 0.25);
  near(mulOf(side("unseen-fist"), guard, mv("fighting", { name: "Mach Punch", physical: true })), 1);
});

test("type-changers: Normalize, Liquid Voice, Dragonize; Bulletproof, Eelevate, Tera Shell", () => {
  const n = onHit(side("normalize"), side(""), mv("water"), {}, never);
  assert.deepEqual([n.type, n.mul], ["normal", 1.2]);
  const lv = onHit(side("liquid-voice"), side(""), mv("normal", { name: "Hyper Voice" }), {}, never);
  assert.deepEqual([lv.type, lv.mul], ["water", 1]);
  const dz = onHit(side("dragonize"), side(""), mv("normal"), {}, never);
  assert.deepEqual([dz.type, dz.mul], ["dragon", 1.2]);
  assert.equal(mulOf(side(""), side("bulletproof"), mv("ghost", { name: "Shadow Ball" })), 0);
  assert.ok(immuneTo(side("bulletproof"), { name: "Sludge Bomb", type: "poison" }));
  assert.equal(mulOf(side(""), side("eelevate"), mv("ground")), 0);
  assert.equal(debrisIn(side("eelevate"), []), null);
  near(mulOf(side(""), side("tera-shell"), mv("fire", { eff: 2 })), 0.25, "½ over ×2");
  near(mulOf(side(""), side("tera-shell", { hp: 0.5 }), mv("fire", { eff: 2 })), 1);
  near(mulOf(side(""), side("tera-shell"), mv("fire", { eff: 0.5 })), 1);
});

test("power: Analytic, Stakeout, Rivalry, Steely Spirit, Neuroforce, Skill Link, Parental Bond, Slow Start", () => {
  near(mulOf(side("analytic"), side(""), mv("normal"), { last: true }), 1.3);
  near(mulOf(side("analytic"), side(""), mv("normal")), 1);
  near(mulOf(side("stakeout"), side(""), mv("normal"), { newcomer: true }), 2);
  near(mulOf(side("rivalry", { gender: "m" }), side("", { gender: "m" }), mv("normal")), 1.25);
  near(mulOf(side("rivalry", { gender: "m" }), side("", { gender: "f" }), mv("normal")), 0.75);
  near(mulOf(side("rivalry", { gender: "m" }), side(""), mv("normal")), 1);
  near(mulOf(side("steely-spirit"), side(""), mv("steel")), 1.5);
  near(mulOf(side("neuroforce"), side(""), mv("fire", { eff: 2 })), 1.25);
  near(mulOf(side("skill-link"), side(""), mv("grass", { name: "Bullet Seed" })), 5 / 3);
  near(mulOf(side("skill-link"), side(""), mv("fighting", { name: "Double Kick" })), 1, "always two");
  near(mulOf(side("parental-bond"), side(""), mv("normal", { name: "Body Slam" })), 1.25);
  near(mulOf(side("parental-bond"), side(""), mv("normal", { name: "Explosion" })), 1);
  assert.ok(!bonds(side("parental-bond"), { name: "Double Kick" }));
  near(mulOf(side("slow-start", { turns: 5 }), side(""), mv("normal", { physical: true })), 0.5);
  near(mulOf(side("slow-start", { turns: 6 }), side(""), mv("normal", { physical: true })), 1);
  near(mulOf(side("slow-start", { turns: 1 }), side(""), mv("normal")), 1, "special: no");
  assert.ok(slowNow(side("slow-start", { turns: 3 })) && !slowNow(side("slow-start", { turns: 6 })));
  near(speedMul(side("slow-start", { turns: 2 }), null), 0.5);
});

test("the auras (both sides'), Aura Break; the Ruins", () => {
  near(mulOf(side("fairy-aura"), side(""), mv("fairy")), 4 / 3);
  near(mulOf(side(""), side("dark-aura"), mv("dark")), 4 / 3, "the target's too");
  near(mulOf(side("aura-break"), side("dark-aura"), mv("dark")), 0.75);
  near(mulOf(side("fairy-aura"), side(""), mv("dark")), 1);
  near(mulOf(side(""), side("tablets-of-ruin"), mv("normal", { physical: true })), 0.75);
  near(mulOf(side(""), side("vessel-of-ruin"), mv("normal")), 0.75);
  near(mulOf(side("sword-of-ruin"), side(""), mv("normal", { physical: true })), 4 / 3);
  near(mulOf(side("beads-of-ruin"), side(""), mv("normal")), 4 / 3);
  near(mulOf(side("beads-of-ruin"), side("beads-of-ruin"), mv("normal")), 1, "not one that has it");
  near(mulOf(side("sword-of-ruin"), side(""), mv("normal")), 1, "special: Sp. Def's not");
});

test("Mold Breaker: the target's ability set aside for its move (Levitate, Sturdy's like, Shield Dust…), never Full Metal Body; the AI knows", () => {
  const eq = mv("ground", { name: "Earthquake", physical: true });
  const lev = side("levitate", { revealed: true });
  assert.equal(mulOf(side(""), lev, eq), 0);
  const back = moldOff(side("mold-breaker"), lev, eq);
  assert.equal(lev.ab, "");
  assert.equal(mulOf(side("mold-breaker"), lev, eq), 1);
  back();
  assert.equal(lev.ab, "levitate");
  assert.ok(knownImmune(lev, eq, null, side("")));
  assert.ok(!knownImmune(lev, eq, null, side("teravolt")));
  const fmb = side("full-metal-body"); moldOff(side("mold-breaker"), fmb, eq);
  assert.equal(fmb.ab, "full-metal-body");
  assert.ok(breaks(side("mycelium-might"), { status: true }) && !breaks(side("mycelium-might"), eq));
  // A Mold Breaker's drop through Clear Body (its move's), as the games'.
  const cb = side("clear-body"), undo = moldOff(side("mold-breaker"), cb, eq);
  changeStages(cb, [["def", -1]], { by: "other" }); undo();
  assert.deepEqual([cb.st.def, cb.ab], [-1, "clear-body"]);
});

test("Serene Grace, Parental Bond, Stench: added effects' chances", () => {
  near(effectChance(side("serene-grace"), { name: "Body Slam" }, 0.3), 0.6);
  near(effectChance(side("serene-grace"), { name: "X" }, 0.7), 1);
  near(effectChance(side("parental-bond"), { name: "Body Slam" }, 0.3), 1 - 0.7 * 0.7);
  near(effectChance(side(""), { name: "Body Slam" }, 0.3), 0.3);
  near(stenchChance(side("stench"), { name: "Sludge Bomb" }, "psn"), 0.1);
  assert.equal(stenchChance(side("stench"), { name: "Bite" }, "flinch"), 0);
  assert.equal(stenchChance(side("stench"), { name: "Toxic", status: true }), 0);
  // Its own rise by chance (Ancient Power-like, SELF_STAGES): twice as likely.
  const a = side("serene-grace"), b = side("");
  afterHit(a, b, { name: "Ancient Power", type: "rock" }, { mul: 1, miss: false, fainted: false }, "rock", () => 0.15);
  assert.equal(a.st.atk, 1);
});

test("Heavy Metal, Light Metal; Truant every other turn", () => {
  assert.equal(weightNow(side("heavy-metal"), "437"), 2 * weightNow(side(""), "437"));
  assert.equal(weightNow(side("light-metal"), "376"), Math.floor(weightNow(side(""), "376") / 2));
  const t = side("truant");
  assert.deepEqual([loafs(t), loafs(t), loafs(t), loafs(t)], [false, true, false, true]);
  assert.equal(loafs(side("")), false);
});

test("meeting: Trace takes the other's (and its Intimidate works), Neutralizing Gas sets the other's aside till it's gone, the banners", () => {
  const tr = side("trace"), gy = side("intimidate");
  const m = meet(tr, gy);
  assert.equal(tr.ab, "intimidate");
  assert.ok(m.a.includes("trace:intimidate"));
  assert.equal(sayName("trace:intimidate"), "Trace: Intimidate");
  assert.deepEqual([tr.st.atk, gy.st.atk], [-1, -1], "each Intimidates the other");
  const nt = side("trace"), mt = side("multitype");
  meet(nt, mt);
  assert.equal(nt.ab, "trace", "Multitype can't be traced");
  // Neutralizing Gas: the other's Intimidate never fires, it's none while the gas is in.
  const gas = side("neutralizing-gas"), it = side("intimidate");
  const g = meet(it, gas);
  assert.deepEqual([it.ab, gas.st.atk], ["", 0]);
  assert.ok(g.b.includes("neutralizing-gas"));
  // Gone (another in its place): its own again.
  meet(it, side(""), "b");
  assert.equal(it.ab, "intimidate");
  const cm = side("comatose"); meet(cm, side("neutralizing-gas"));
  assert.equal(cm.ab, "comatose", "never set aside");
  // A Mega's ability under the gas: none yet.
  const mg = side("blaze"); meet(mg, side("neutralizing-gas"));
  megaEvolve(mg, side("neutralizing-gas"), "tough-claws");
  assert.deepEqual([mg.ab, mg.gassed], ["", "tough-claws"]);
  for (const k of ["mold-breaker", "fairy-aura", "sword-of-ruin", "slow-start"]) assert.ok(meet(side(k), side("")).a.includes(k), k);
});

test("Color Change: hit, it becomes the move's type (not one it is already)", () => {
  const k = side("color-change"), r = afterHit(side(""), k, { name: "Flamethrower", type: "fire" }, { mul: 1, miss: false, defTypes: ["normal"] }, "fire", never);
  assert.equal(k.typeAs, "fire");
  assert.ok(r.def.includes("color-change:fire"));
  assert.equal(sayName("color-change:fire"), "Color Change: Fire");
  const k2 = side("color-change");
  afterHit(side(""), k2, { name: "Tackle", type: "normal" }, { mul: 1, miss: false, defTypes: ["normal"] }, "normal", never);
  assert.equal(k2.typeAs, undefined);
});

test("the AI: Prankster never gives a Dark type a status; Gale Wings' flier is a quick finisher", () => {
  // Sableye (Prankster) at an Umbreon: Thunder Wave never, its Shadow Claw instead.
  for (let s = 1; s < 20; s++) {
    const m = pickMove("302", "197", seeded(s), { moves: ["Thunder Wave", "Shadow Claw"], ai: true, dmgOf: () => 0.1, targetHp: 1, selfAb: "prankster" });
    assert.equal(m.base ?? m.name, "Shadow Claw");
  }
});

test("a raid strike: its own damage abilities on the blow (raidMove)", () => {
  const m = { type: "normal", name: "Hyper Voice", physical: false, stab: true, crit: false, miss: false, mul: 1.5, power: 90, missRate: 0 };
  const plain = raidMove(newSide(""), m, {}, never);
  assert.equal(plain.mul, 1.5);
  const ad = raidMove(newSide("adaptability"), m, {}, never);
  near(ad.mul, 2);
  const px = raidMove(newSide("pixilate"), m, {}, never);
  assert.equal(px.type, "fairy");
  near(px.mul, 1.8);
});

// Spars: on rnd alone.
const firstHit = (run, ok, n = 80) => { for (let s = 1; s < n; s++) { const r = run(s); if (ok(r)) return r; } return null; };
test("a spar: Truant loafs every other turn; Mold Breaker's Earthquake hits a Levitate; Prankster's Thunder Wave first", () => {
  const tr = sparTurns({ key: "289", moves: ["Body Slam"], ab: "truant" }, { key: "143", ab: "", moves: ["Rest"] }, seeded(3), (m) => m, null, { rounds: 3 });
  const mine = tr.turns.filter((t) => t.by === "a");
  assert.deepEqual(mine.map((t) => (t.skip === "loaf" ? "loaf" : "move")), ["move", "loaf", "move"]);
  const eqOn = (ab) => sparTurns({ key: "530", moves: ["Earthquake"], ab }, { key: "437", ab: "levitate", moves: ["Iron Head"] }, seeded(2), (m) => m, null, { rounds: 1 }).turns.find((t) => t.by === "a" && t.move);
  assert.equal(eqOn("").dmg, 0);
  assert.ok(eqOn("mold-breaker").dmg > 0);
  // Sableye (slow) with Prankster: its Thunder Wave before a Jolteon's move.
  const pk = sparTurns({ key: "302", moves: ["Thunder Wave"], ab: "prankster" }, { key: "135", ab: "", moves: ["Tackle"] }, seeded(4), (m) => m, null, { rounds: 1 });
  assert.equal(pk.turns[0].by, "a");
  const dk = sparTurns({ key: "302", moves: ["Thunder Wave"], ab: "prankster" }, { key: "197", ab: "", moves: ["Tackle"] }, seeded(4), (m) => m, null, { rounds: 1 });
  assert.equal(dk.turns.find((t) => t.by === "a").effect, "immune", "Prankster's on a Dark type");
  // Queenly Majesty: a Quick Attack on it fails.
  const qm = firstHit((s) => sparTurns({ key: "135", moves: ["Quick Attack"], ab: "" }, { key: "31", ab: "queenly-majesty", moves: ["Earth Power"] }, seeded(s), (m) => m, null, { rounds: 1 }), (r) => r.turns.find((t) => t.by === "a")?.move?.name === "Quick Attack");
  assert.equal(qm.turns.find((t) => t.by === "a").move.failed, "majesty");
  assert.equal(qm.turns[0].by, "a", "first all the same");
});

test("a spar with the batch's abilities: seeded, never Math.random, the same seed the same fight", () => {
  noRandom(() => {
    for (const [a, b] of [[{ key: "289", ab: "truant" }, { key: "486", ab: "slow-start" }],
                          [{ key: "530", ab: "mold-breaker" }, { key: "437", ab: "heavy-metal" }],
                          [{ key: "110", ab: "neutralizing-gas" }, { key: "130", ab: "intimidate" }],
                          [{ key: "282", ab: "trace" }, { key: "59", ab: "intimidate" }],
                          [{ key: "352", ab: "color-change" }, { key: "1002", ab: "sword-of-ruin" }],
                          [{ key: "302", ab: "prankster", moves: ["Thunder Wave", "Shadow Claw"] }, { key: "31", ab: "queenly-majesty" }],
                          [{ key: "34", ab: "rivalry", gender: "m" }, { key: "33", ab: "rivalry", gender: "m" }],
                          [{ key: "35", ab: "serene-grace", moves: ["Body Slam", "Moonblast"] }, { key: "110", ab: "stench", moves: ["Sludge Bomb"] }],
                          [{ key: "227", ab: "stall" }, { key: "862", ab: "quick-draw" }],
                          [{ key: "1001", ab: "tablets-of-ruin" }, { key: "1004", ab: "beads-of-ruin" }],
                          [{ key: "115", ab: "parental-bond" }, { key: "123", ab: "technician" }]]) {
      for (let s = 1; s <= 25; s++) assert.deepEqual(sparTurns(a, b, seeded(s)), sparTurns(a, b, seeded(s)));
    }
  });
});
