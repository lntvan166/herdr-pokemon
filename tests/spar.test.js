import test from "node:test";
import assert from "node:assert/strict";
import { sparTurns, SPAR_TURNS, recordOf, withResult, whoOf, MAX_RECORDS, SIDE_EFFECTS, NOTE_TEXT } from "../mods/pokemon-herd/spar.js";
import { duel } from "../mods/pokemon-herd/react.js";
import { loadPicks } from "../mods/pokemon-herd/picks.js";

test("a spar: turns of named moves till one is down (or 3 each), the winner the one with more left", () => {
  for (let i = 0; i < 200; i++) {
    const r = sparTurns({ key: 6 }, { key: 25 });
    assert.ok(r.turns.length >= 1 && r.turns.length <= SPAR_TURNS * 2);
    for (let k = 0; k + 1 < r.turns.length; k += 2) assert.notEqual(r.turns[k].by, r.turns[k + 1].by); // each moves once a round
    assert.ok(r.turns.every((t) => t.skip || (t.move.name && t.hp >= 0 && t.hp <= 1)));
    const l = r.winner === "a" ? "b" : "a";
    assert.ok(r.hp[r.winner] >= r.hp[l]);
  }
  let zard = 0;
  for (let i = 0; i < 300; i++) if (sparTurns({ key: 6 }, { key: 10 }).winner === "a") zard++; // Charizard vs Caterpie
  assert.ok(zard > 250, String(zard));
});

test("duel: each turn its move flies and the other flinches with the health it's left; then 🎉 and 💫", () => {
  const S = { has: new Set(["Attack", "SpAttack", "Hurt", "Dance"]), msOf: () => 600, icon: "⭐" };
  const a = { x: 100 }, b = { x: 200 };
  const fight = sparTurns({ key: 6 }, { key: 25 }, () => 0.3);
  const end = duel(a, b, S, S, 0, fight);
  const shots = a.react.shots.length + b.react.shots.length;
  assert.equal(shots, fight.turns.filter((t) => !t.skip).length);
  const blows = [...a.react.seq, ...b.react.seq].filter((s) => s.blow);
  assert.equal(blows.length, fight.turns.filter((t) => !t.skip).length);
  assert.ok(blows.every((s) => s.move && Number.isFinite(s.hp)));
  const win = (fight.winner === "a" ? a : b).react.seq.at(-1);
  assert.deepEqual([win.result, win.icon], ["win", "🎉"]);
  assert.ok(end > win.at);
});

test("Morpeko's Hunger Switch: Full Belly, then Hangry Mode each turn; Aura Wheel Electric, then Dark; the duel draws each turn", () => {
  const rng = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const fight = sparTurns({ key: "877", ab: "hunger-switch", moves: ["Aura Wheel"] }, { key: "242", ab: "" }, rng(12345)); // (Blissey: it lasts two rounds)
  assert.equal(fight.modeStart.a, false); // Full Belly Mode as it comes in
  let hangry = fight.modeStart.a;
  const wheels = [];
  for (const t of fight.turns) {
    if (t.by === "a" && t.move?.name === "Aura Wheel") { assert.equal(t.move.type, hangry ? "dark" : "electric"); wheels.push(t.move.type); }
    if (t.mode && "a" in t.mode) { assert.equal(t.mode.a, !hangry); hangry = t.mode.a; }
  }
  assert.deepEqual(wheels.slice(0, 2), ["electric", "dark"]);
  const S = { has: new Set(["Attack", "Hurt"]), msOf: () => 600, icon: "⭐" };
  const a = { x: 100 }, b = { x: 200 };
  duel(a, b, S, S, 0, fight);
  assert.deepEqual(a.react.modes.map((s) => s.hangry), fight.turns.filter((t) => t.mode && "a" in t.mode).map((t) => t.mode.a));
  assert.ok(a.react.seq.some((s) => s.note?.[1] === "Hangry Mode!"));
  assert.deepEqual(b.react.modes, []); // (no Hunger Switch: no mode)
});

test("records: today's only, each pair of Pokémon's, from either side; the oldest forgotten past MAX_RECORDS", () => {
  const D = 100;
  let r = withResult(undefined, "p1#6", "p2#9", D);
  r = withResult(r, "p1#6", "p2#9", D);
  r = withResult(r, "p2#9", "p1#6", D);
  assert.deepEqual(recordOf(r, "p1#6", "p2#9", D), [2, 1]);
  assert.deepEqual(recordOf(r, "p2#9", "p1#6", D), [1, 2]);
  assert.deepEqual(recordOf(r, "p1#6", "p9#1", D), [0, 0]);
  // Its agent changed its Pokémon: a new record, the old one's not carried over.
  assert.equal(whoOf("p1", { dex: 6 }), "p1#6");
  assert.equal(whoOf("p1", { dex: 37, form: "alola" }), "p1#37-alola");
  assert.deepEqual(recordOf(r, whoOf("p1", { dex: 7 }), "p2#9", D), [0, 0]);
  // Tomorrow: a fresh start.
  assert.deepEqual(recordOf(r, "p1#6", "p2#9", D + 1), [0, 0]);
  assert.deepEqual(recordOf(withResult(r, "p1#6", "p2#9", D + 1), "p1#6", "p2#9", D + 1), [1, 0]);
  // The old shape (all days, by pane) counts as none.
  assert.deepEqual(recordOf({ "p1|p2": [5, 5] }, "p1#6", "p2#9", D), [0, 0]);
  for (let i = 0; i < MAX_RECORDS + 5; i++) r = withResult(r, `x${i}`, "y", D);
  assert.equal(Object.keys(r.pairs).length, MAX_RECORDS);
  assert.equal(loadPicks({ panes: { p: { dex: 25, sparW: 3, sparL: 1 } } }).panes.p.sparW, 3);
});

test("the faster moves first, as in the games", () => {
  for (let i = 0; i < 20; i++) {
    assert.equal(sparTurns({ key: 25 }, { key: 143 }).turns[0].by, "a"); // Pikachu (90) before Snorlax (30)
    assert.equal(sparTurns({ key: 143 }, { key: 65 }).turns[0].by, "b"); // Alakazam (120) first
  }
});

test("effort and natures: a raised one a little stronger, a Jolly one sooner", () => {
  let low = 0, high = 0;
  for (let i = 0; i < 2000; i++) {
    if (sparTurns({ key: 6 }, { key: 6 }).winner === "a") low++; // Charizard vs Charizard (even: Blastoise beat it every time, picking as trainers do)
    if (sparTurns({ key: 6, effort: 1.05 }, { key: 6 }).winner === "a") high++;
  }
  assert.ok(high > low, `${low} ${high}`);
  // Speed with natures: a Jolly Charmeleon (110) outruns a Brave Charizard (108); Raticate (117) a Brave Charizard too.
  assert.equal(sparTurns({ key: 5, nature: "jolly" }, { key: 6, nature: "brave" }).turns[0].by, "a");
  assert.equal(sparTurns({ key: 6, nature: "brave" }, { key: 20 }).turns[0].by, "b");
});

test("side effects as in the games: a status, a stat falling, a flinch; the turns they cost", () => {
  const seen = new Set(), skips = new Set(), ticks = new Set();
  for (let i = 0; i < 3000; i++) {
    const k = [25, 6, 131, 89, 248, 143][i % 6];
    const r = sparTurns({ key: k, ...(k === 6 ? { moves: ["Flamethrower"] } : k === 25 ? { moves: ["Headbutt"] } : {}) }, { key: [149, 130, 3, 143, 25, 94][i % 6] }); // (Charizard with Flamethrower, Pikachu with Headbutt, first: a burn and a flinch to see)
    for (const t of r.turns) {
      if (t.effect) { seen.add(t.effect); assert.ok(SIDE_EFFECTS[t.move.name]?.[0] === t.effect || t.effect === "cnf"); assert.ok(NOTE_TEXT.effect[t.effect]); } // (cnf: Hurricane's, move-stages.js CONFUSE)
      if (t.skip) { skips.add(t.skip); assert.ok(t.skip === "charge" ? NOTE_TEXT.charge[t.charge] : NOTE_TEXT.skip[t.skip]); } // (a two-turn move's charging turn: its own words)
      if (t.tick) { ticks.add(t.tick.kind); assert.ok(t.tick.hp >= 0 && t.tick.hp < 1); }
    }
    // A flinch only on the one moving second in its round.
    for (let k = 0; k < r.turns.length; k++) if (r.turns[k].skip === "flinch") assert.ok(k % 2 === 1);
  }
  for (const e of ["par", "brn", "psn", "frz"]) assert.ok(seen.has(e), e);
  for (const s of ["par", "flinch"]) assert.ok(skips.has(s), s);
  assert.ok(ticks.has("brn") && ticks.has("psn"));
});

test("Ice Shard goes first whatever the Speed; a draining move heals the one using it", async () => {
  const { PRIORITY, DRAIN } = await import("../mods/pokemon-herd/moves.js");
  assert.equal(PRIORITY["Ice Shard"], 1);
  let early = 0, drained = 0;
  for (let i = 0; i < 3000; i++) {
    const r = sparTurns({ key: 712, moves: ["Ice Shard"] }, { key: 65 }); // Bergmite (28) taught only Ice Shard vs Alakazam (120)
    const t = r.turns.find((x) => x.move?.name === "Ice Shard");
    if (t && r.turns.indexOf(t) % 2 === 0) early++;
    for (const x of r.turns) if (x.drain) { drained++; assert.ok(DRAIN[x.move.name] && x.drain.hp <= 1); }
  }
  assert.ok(early > 0);
  for (let i = 0; i < 500; i++) for (const x of sparTurns({ key: 286, moves: ["Drain Punch"] }, { key: 9 }).turns) if (x.drain) drained++; // Breloom taught Drain Punch
  assert.ok(drained > 0);
});

// A setup move in a spar: no blow, its Attack up, and its next hits harder.
test("a spar: Swords Dance first, then harder hits", async () => {
  const S = await import("../mods/pokemon-herd/spar.js");
  let saw = false;
  for (let i = 0; i < 40 && !saw; i++) {
    const r = S.sparTurns({ key: "983", moves: ["Kowtow Cleave", "Swords Dance"], ab: "" }, { key: "143", moves: ["Body Slam"], ab: "" });
    const sd = r.turns.find((t) => t.move?.name === "Swords Dance");
    if (sd) { saw = true; assert.equal(sd.dmg, 0); assert.equal(sd.setup, "atk:2"); }
  }
  assert.ok(saw, "Swords Dance used at least once");
});

test("a spar with a seeded rnd never reaches Math.random: same seed, same fight", () => {
  const seeded = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
  const real = Math.random;
  Math.random = () => { throw new Error("Math.random reached"); };
  try {
    for (const [a, b] of [[{ key: 6, ab: "blaze", held: "life-orb" }, { key: 445, ab: "rough-skin", held: "rocky-helmet" }],
                          [{ key: 94, ab: "cursed-body" }, { key: 248, ab: "sand-stream" }],
                          [{ key: 658, ab: "protean" }, { key: 143, ab: "thick-fat", held: "leftovers" }],
                          [{ key: "149", moves: ["Outrage", "Fire Punch"] }, { key: "94", moves: ["Confuse Ray", "Shadow Ball"] }],
                          [{ key: "487", moves: ["Shadow Force", "Dragon Claw"] }, { key: "3", moves: ["Solar Beam", "Sludge Bomb"] }]]) {
      for (let s = 1; s <= 40; s++) assert.deepEqual(sparTurns(a, b, seeded(s)), sparTurns(a, b, seeded(s)));
    }
  } finally { Math.random = real; }
});

test("a chance of its own stat rising (Charge Beam) is rolled on the spar's rnd, not Math.random", () => {
  const real = Math.random;
  Math.random = () => { throw new Error("Math.random reached"); };
  try {
    const beam = () => ({ name: "Charge Beam", type: "electric", power: 50, cat: "special" });
    sparTurns({ key: 25 }, { key: 143 }, () => 0.3, beam);
  } finally { Math.random = real; }
});

// Battle a friend (lan.js, winner stays): each side's starting health and the most rounds, as
// options; the normal spar's call and behaviour as before.
test("sparTurns options: starting health and the most rounds; without them, the same spar", async () => {
  const { rng } = await import("../mods/pokemon-herd/lan.js");
  const id = (m) => m;
  for (let s = 1; s < 30; s++) {
    assert.deepEqual(sparTurns({ key: 6 }, { key: 25 }, rng(s), id, null, {}), sparTurns({ key: 6 }, { key: 25 }, rng(s), id, null), "no options: as before");
    const r = sparTurns({ key: 143 }, { key: 143 }, rng(s), id, null, { hp: { a: 0.3, b: 0.9 }, rounds: 50 });
    // Fought till one is down (each starting low).
    assert.ok(r.hp.a <= 0 || r.hp.b <= 0, `seed ${s}: one down (${r.hp.a}, ${r.hp.b})`);
    const firstOnA = r.turns.find((t) => t.by === "b" && t.move);
    if (firstOnA) assert.ok(firstOnA.hp <= 0.3 + 1e-9, "a starts at 0.3");
  }
  let long = 0;
  for (let s = 1; s < 30; s++) if (sparTurns({ key: 213 }, { key: 213 }, rng(s), id, null, { rounds: 50 }).turns.length > SPAR_TURNS * 2) long++;
  assert.ok(long > 0, "past SPAR_TURNS when asked (Shuckle against Shuckle)");
  // At most `rounds`.
  const capped = sparTurns({ key: 213 }, { key: 213 }, rng(3), id, null, { rounds: 1 });
  assert.ok(capped.turns.length <= 2);
});

// A sleep move in a spar (Spore): it falls asleep, loses 1 to 3 turns ("Fast asleep!"), then wakes
// and moves; all on the spar's rnd (a friend's battle: the same on both screens).
test("a spar: a sleep move puts it to sleep; asleep it loses its turns; seeded, no Math.random", async () => {
  const { duel } = await import("../mods/pokemon-herd/react.js");
  const seeded = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
  const real = Math.random;
  Math.random = () => { throw new Error("Math.random reached"); };
  let slept = 0, skips = 0, woke = 0, immune = 0;
  try {
    for (let s = 1; s <= 60; s++) {
      const a = { key: "756", moves: ["Spore", "Energy Ball"], ab: "" }, b = { key: "143", moves: ["Body Slam"], ab: "" }; // Shiinotic vs Snorlax
      const r = sparTurns(a, b, seeded(s), (m) => m, null, { rounds: 6 });
      assert.deepEqual(r, sparTurns(a, b, seeded(s), (m) => m, null, { rounds: 6 }));
      for (const t of r.turns) {
        if (t.move?.name === "Spore" && t.effect === "slp") { slept++; assert.equal(t.dmg, 0); assert.equal(NOTE_TEXT.effect.slp, "It fell asleep!"); }
        if (t.skip === "slp") { skips++; assert.equal(t.by, "b"); assert.equal(NOTE_TEXT.skip.slp, "Fast asleep!"); }
        if (t.woke) { woke++; assert.equal(t.by, "b"); assert.ok(t.move, "it wakes and moves that turn"); }
      }
      // Never more than 3 turns asleep in a row.
      const runs = r.turns.filter((t) => t.by === "b").map((t) => (t.skip === "slp" ? "z" : ".")).join("").split(".");
      assert.ok(runs.every((x) => x.length <= 3), runs.join("|"));
      if (r.stay.b.st.status === "slp") assert.ok([0, 1, 2, 3].includes(r.stay.b.st.sleep), `carried: ${r.stay.b.st.sleep} turns left`); // (0: it wakes on its next turn)
    }
    // A Grass type: Spore never (the AI sees its type); Overcoat (not shown): Spore does nothing.
    for (let s = 1; s <= 20; s++) for (const t of sparTurns({ key: "756", moves: ["Spore", "Energy Ball"], ab: "" }, { key: "1", moves: ["Tackle"], ab: "" }, seeded(s)).turns) assert.notEqual(t.move?.name, "Spore");
    for (let s = 1; s <= 20; s++) for (const t of sparTurns({ key: "756", moves: ["Spore", "Energy Ball"], ab: "" }, { key: "205", moves: ["Tackle"], ab: "overcoat" }, seeded(s)).turns) {
      if (t.move?.name === "Spore") { assert.notEqual(t.effect, "slp"); if (t.effect === "immune") immune++; }
      assert.notEqual(t.skip, "slp");
    }
  } finally { Math.random = real; }
  assert.ok(slept > 0 && skips > 0 && woke > 0 && immune > 0, `${slept} ${skips} ${woke} ${immune}`);
  assert.equal(NOTE_TEXT.skip.wake, "It woke up!");
  // Played on the strip: Spore's name, then "It fell asleep!" over the other.
  const r = sparTurns({ key: "756", moves: ["Spore"], ab: "" }, { key: "143", moves: ["Body Slam"], ab: "" }, seeded(3));
  const S = { has: new Set(["Attack", "SpAttack", "Hurt"]), msOf: () => 600 };
  const a = { x: 0 }, b = { x: 100 };
  duel(a, b, S, S, 0, r);
  const notes = [...a.react.seq, ...b.react.seq].filter((x) => x.note).map((x) => NOTE_TEXT[x.note[0]][x.note[1]]);
  assert.ok(r.turns.some((t) => t.effect === "slp"), "seed 3: Spore lands");
  assert.ok(notes.includes("Spore!"), notes.join(" / "));
  assert.ok(notes.includes("It fell asleep!"));
});

// Plasma Fists, as the games': its hit done, every Normal move still to come that turn is Electric
// (Ion Deluge). Headlong Rush lowers its user's Defense and Sp. Def by one, as Close Combat.
test("Plasma Fists turns the rest of the turn's Normal moves Electric; Headlong Rush lowers its own Def and Sp. Def", async () => {
  const { SIG_SELF } = await import("../mods/pokemon-herd/sig-moves.js");
  assert.deepEqual(SIG_SELF["Headlong Rush"], [1, [["def", -1], ["spd", -1]]]);
  const seeded = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
  const force = (name) => (m) => m; // (moves come from each side's own four below)
  let seen = 0;
  for (let s = 1; s <= 60 && !seen; s++) {
    // Zeraora (faster) with Plasma Fists only; a slow Snorlax with Body Slam only.
    const r = sparTurns({ key: "807", moves: ["Plasma Fists"] }, { key: "143", moves: ["Body Slam"] }, seeded(s), force(), null, { rounds: 3 });
    const turns = r.turns.filter((t) => t.move);
    for (let i = 0; i + 1 < turns.length; i++) {
      if (turns[i].by === "a" && turns[i].move.name === "Plasma Fists" && !turns[i].move.miss && turns[i + 1].by === "b") {
        assert.equal(turns[i + 1].move.name, "Body Slam");
        assert.equal(turns[i + 1].move.type, "electric", "Body Slam after Plasma Fists: Electric");
        seen++;
      }
    }
  }
  assert.ok(seen > 0, "a Plasma Fists then a Body Slam in one turn");
  // Without it, Body Slam stays Normal.
  const r = sparTurns({ key: "6", moves: ["Flamethrower"] }, { key: "143", moves: ["Body Slam"] }, seeded(5), (m) => m, null, { rounds: 2 });
  for (const t of r.turns) if (t.move?.name === "Body Slam") assert.equal(t.move.type, "normal");
});

// Rampage moves, as the games (Gen 5 on): Outrage locks it in for 2 or 3 turns in all, then it's
// confused by fatigue (Own Tempo: never); a rampage that misses or does nothing ends, no confusion;
// one still going when a friend's battle meeting ends carries on against the next (stay).
test("a spar: Outrage locks it in 2 or 3 turns, then confusion by fatigue; seeded, no Math.random", () => {
  const seeded = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
  const real = Math.random;
  Math.random = () => { throw new Error("Math.random reached"); };
  let tired = 0, ownTempo = 0;
  try {
    for (let s = 1; s <= 80; s++) {
      const a = { key: "149", moves: ["Outrage", "Fire Punch"], ab: "" }, b = { key: "143", moves: ["Body Slam"], ab: "thick-fat" };
      const r = sparTurns(a, b, seeded(s), (m) => m, null, { rounds: 8, hp: { a: 1, b: 1 } });
      assert.deepEqual(r, sparTurns(a, b, seeded(s), (m) => m, null, { rounds: 8, hp: { a: 1, b: 1 } }));
      const mine = r.turns.filter((t) => t.by === "a");
      mine.forEach((t, i) => {
        if (!t.fatigue) return;
        tired++;
        assert.equal(t.move.name, "Outrage");
        // 2 or 3 Outrages in a row that landed, this the last; not one before them (else 4).
        let n = 0;
        for (let j = i; j >= 0 && mine[j].move?.name === "Outrage" && !mine[j].move.miss && (j === i || !mine[j].fatigue); j--) n++;
        assert.ok(n === 2 || n === 3, `seed ${s}: ${n} turns`);
      });
      const o = sparTurns({ ...a, ab: "own-tempo" }, b, seeded(s), (m) => m, null, { rounds: 8 });
      assert.ok(o.turns.every((t) => !t.fatigue));
      if (o.turns.filter((t) => t.by === "a" && t.move?.name === "Outrage" && !t.move.miss).length >= 2) ownTempo++;
    }
    assert.ok(tired > 5 && ownTempo > 0, `${tired} ${ownTempo}`);
    assert.equal(NOTE_TEXT.effect.fatigue, "Confused by fatigue!");
    // Carried on (stay): its last turn of rampage against the next one, even a Fairy it'd never
    // choose Outrage on: Outrage, doing nothing, ends it there, no confusion.
    const left = { st: { stage: {} }, ab: { ab: "", hp: 1, st: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }, item: "", locked: null, rampage: { move: "Outrage", left: 1 } } };
    for (let s = 1; s <= 10; s++) {
      const f = sparTurns({ key: "149", moves: ["Outrage", "Fire Punch"], ab: "" }, { key: "36", moves: ["Moonblast"], ab: "" }, seeded(s), (m) => m, null, { rounds: 1, stay: { a: left } });
      const t = f.turns.find((x) => x.by === "a");
      if (t.skip) continue;
      assert.equal(t.move.name, "Outrage", "held to it");
      assert.equal(t.move.eff, 0);
      assert.ok(!t.fatigue && !f.stay.a.ab.rampage && !f.stay.a.ab.confused, "ended, not confused");
      const g = sparTurns({ key: "149", moves: ["Outrage", "Fire Punch"], ab: "" }, { key: "143", moves: ["Body Slam"], ab: "" }, seeded(s), (m) => m, null, { rounds: 1, stay: { a: left } });
      const u = g.turns.find((x) => x.by === "a");
      if (!u.skip && !u.move.miss) assert.ok(u.fatigue && g.stay.a.ab.confused >= 2, "its last turn: confused");
    }
  } finally { Math.random = real; }
});

// Giga Impact's rest, and confusion (Confuse Ray, Dynamic Punch: 1 in 3 it hits itself), in a spar
// as with a wild one.
test("a spar: Giga Impact, then a turn resting; Confuse Ray and Dynamic Punch confuse; seeded", () => {
  const seeded = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
  const real = Math.random;
  Math.random = () => { throw new Error("Math.random reached"); };
  let rested = 0, ray = 0, hurt = 0, punch = 0;
  try {
    for (let s = 1; s <= 40; s++) {
      const r = sparTurns({ key: "143", moves: ["Giga Impact"], ab: "" }, { key: "213", moves: ["Rock Slide"], ab: "" }, seeded(s), (m) => m, null, { rounds: 4 });
      const mine = r.turns.filter((t) => t.by === "a");
      mine.forEach((t, i) => { if (t.move?.name === "Giga Impact" && !t.move.miss && i + 1 < mine.length) { assert.equal(mine[i + 1].skip, "recharge"); rested++; } });
      const c = sparTurns({ key: "94", moves: ["Confuse Ray"], ab: "" }, { key: "143", moves: ["Body Slam"], ab: "" }, seeded(s), (m) => m, null, { rounds: 4 });
      for (const t of c.turns) {
        if (t.move?.name === "Confuse Ray" && t.effect === "cnf") ray++;
        if (t.skip === "cnf") { hurt++; assert.equal(t.by, "b"); assert.ok(t.hp < 1); }
      }
      const d = sparTurns({ key: "68", moves: ["Dynamic Punch"], ab: "" }, { key: "143", moves: ["Body Slam"], ab: "" }, seeded(s), (m) => m, null, { rounds: 2 });
      for (const t of d.turns) if (t.move?.name === "Dynamic Punch" && !t.move.miss && t.hp > 0 && (t.effect === "cnf" || t.effect2 === "cnf")) punch++;
    }
  } finally { Math.random = real; }
  assert.ok(rested > 0 && ray > 0 && hurt > 0 && punch > 0, `${rested} ${ray} ${hurt} ${punch}`);
  assert.equal(NOTE_TEXT.skip.recharge, "It must recharge!");
  assert.equal(NOTE_TEXT.skip.cnf, "It hurt itself in its confusion!");
  // Played: hurt in its confusion, its bar drops with the words.
  const S = { has: new Set(["Attack", "SpAttack", "Hurt"]), msOf: () => 600 };
  for (let s = 1; s <= 40; s++) {
    const c = sparTurns({ key: "94", moves: ["Confuse Ray"], ab: "" }, { key: "143", moves: ["Body Slam"], ab: "" }, seeded(s), (m) => m, null, { rounds: 4 });
    const t = c.turns.find((x) => x.skip === "cnf");
    if (!t) continue;
    const a = { x: 0 }, b = { x: 100 };
    duel(a, b, S, S, 0, c);
    assert.ok(b.react.seq.some((x) => x.note?.[1] === "cnf" && x.hp === t.hp));
    break;
  }
});

// Two-turn moves in a spar: a turn charging (its words, no blow), the hit the turn after; Solar
// Beam at once in the sun; vanished (Shadow Force), the other's move misses it.
test("a spar: Solar Beam charges a turn first (not in the sun); Shadow Force out of reach meanwhile; seeded", () => {
  const seeded = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
  const real = Math.random;
  Math.random = () => { throw new Error("Math.random reached"); };
  let charged = 0, dodged = 0;
  try {
    for (let s = 1; s <= 30; s++) {
      const a = { key: "3", moves: ["Solar Beam"], ab: "" }, b = { key: "9", moves: ["Surf"], ab: "" }; // Venusaur, Blastoise
      const r = sparTurns(a, b, seeded(s), (m) => m, null, { rounds: 4 });
      assert.deepEqual(r, sparTurns(a, b, seeded(s), (m) => m, null, { rounds: 4 }));
      const mine = r.turns.filter((t) => t.by === "a");
      mine.forEach((t, i) => {
        if (t.move?.name === "Solar Beam") { assert.equal(mine[i - 1]?.skip, "charge", `seed ${s}: charged first`); charged++; }
        if (t.skip === "charge") assert.equal(t.charge, "Solar Beam");
      });
      const sun = sparTurns(a, b, seeded(s), (m) => m, "sunny", { rounds: 2 });
      assert.ok(sun.turns.every((t) => t.skip !== "charge"), "in the sun: no charge");
      const g = sparTurns({ key: "487", moves: ["Shadow Force"], ab: "" }, { key: "9", moves: ["Surf"], ab: "" }, seeded(s), (m) => m, null, { rounds: 4 });
      g.turns.forEach((t, i) => {
        if (t.by !== "b" || !t.move) return;
        const before = g.turns.slice(0, i).filter((x) => x.by === "a").at(-1);
        if (before?.skip === "charge") { assert.ok(t.move.miss, "out of reach"); dodged++; }
      });
    }
  } finally { Math.random = real; }
  assert.ok(charged > 0 && dodged > 0, `${charged} ${dodged}`);
  assert.equal(NOTE_TEXT.charge["Solar Beam"], "It took in sunlight!");
});

// Conditional power in a spar (abilities.js powerNow) and the games' late moves: Facade twice as
// strong burned (and its burn doesn't halve it), Avalanche (priority −4) after the other, twice
// as strong once hit; Knock Off ×1.5 on one holding something, and its item gone.
test("a spar: Facade burned, Avalanche last and doubled, Knock Off takes its item; seeded", async () => {
  const { PRIORITY } = await import("../mods/pokemon-herd/moves.js");
  assert.equal(PRIORITY.Avalanche, -4);
  assert.equal(PRIORITY.Revenge, -4);
  assert.equal(PRIORITY["Vital Throw"], -1);
  const seeded = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
  const real = Math.random;
  Math.random = () => { throw new Error("Math.random reached"); };
  let facade = 0, late = 0, knocked = 0;
  try {
    const burned = { st: { status: "brn", stage: {} }, ab: { ab: "", hp: 1, st: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }, item: "", locked: null } };
    for (let s = 1; s <= 20; s++) {
      const f = sparTurns({ key: "143", moves: ["Facade"], ab: "" }, { key: "213", moves: ["Rock Slide"], ab: "" }, seeded(s), (m) => m, null, { rounds: 1, stay: { a: burned } });
      const t = f.turns.find((x) => x.move?.name === "Facade");
      if (t) { assert.equal(t.move.power, 140); facade++; }
      const a = sparTurns({ key: "461", moves: ["Avalanche"], ab: "" }, { key: "9", moves: ["Surf"], ab: "" }, seeded(s), (m) => m, null, { rounds: 2 }); // Weavile (125) vs Blastoise (78)
      const r0 = a.turns.slice(0, 2);
      if (r0.length === 2 && r0[1].move?.name === "Avalanche") {
        assert.equal(r0[0].by, "b", "Avalanche last");
        assert.equal(r0[1].move.power, r0[0].move && !r0[0].move.miss && r0[0].dmg > 0 ? 120 : 60);
        late++;
      }
      const k = sparTurns({ key: "461", moves: ["Knock Off"], ab: "" }, { key: "143", moves: ["Body Slam"], ab: "", held: "leftovers" }, seeded(s), (m) => m, null, { rounds: 1 });
      const kt = k.turns.find((x) => x.move?.name === "Knock Off");
      if (kt && !kt.move.miss && kt.hp > 0) { assert.equal(kt.move.power, 97.5); assert.ok(kt.knock); assert.equal(k.stay.b.ab.item, ""); knocked++; }
    }
    assert.deepEqual(sparTurns({ key: "461", moves: ["Avalanche", "Knock Off"] }, { key: "143", held: "leftovers" }, seeded(9), (m) => m, null, { rounds: 4 }),
      sparTurns({ key: "461", moves: ["Avalanche", "Knock Off"] }, { key: "143", held: "leftovers" }, seeded(9), (m) => m, null, { rounds: 4 }));
  } finally { Math.random = real; }
  assert.ok(facade > 0 && late > 0 && knocked > 0, `${facade} ${late} ${knocked}`);
  assert.equal(NOTE_TEXT.effect.knock, "Its item was knocked off!");
});

// False Swipe never knocks one out (a sliver left); Torch Song raises its own Sp. Atk.
test("a spar: False Swipe leaves a sliver; Torch Song raises its user's Sp. Atk", async () => {
  const { SIG_SELF } = await import("../mods/pokemon-herd/sig-moves.js");
  assert.deepEqual(SIG_SELF["Torch Song"], [1, [["spa", 1]]]);
  assert.deepEqual(SIG_SELF["Aqua Step"], [1, [["spe", 1]]]);
  const seeded = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
  let swiped = 0;
  for (let s = 1; s <= 20; s++) {
    const r = sparTurns({ key: "212", moves: ["False Swipe"], ab: "" }, { key: "10", moves: ["Tackle"], ab: "" }, seeded(s), (m) => m, null, { rounds: 3, hp: { a: 1, b: 0.05 } });
    for (const t of r.turns) if (t.move?.name === "False Swipe" && !t.move.miss) { assert.ok(t.hp >= 0.01, "a sliver"); swiped++; }
    // (Not a finisher to the AI, so it may rise to its type's top move, 1 in 8, which can knock it out.)
    if (!r.turns.some((t) => t.by === "a" && t.move && t.move.name !== "False Swipe")) assert.ok(r.hp.b > 0);
  }
  assert.ok(swiped > 0);
});

// A used-up item (Focus Sash spent) is held no more: Knock Off ×1, nothing knocked off; Acrobatics ×2.
test("a spar: Knock Off on a spent Focus Sash, Acrobatics with one; seeded", () => {
  const seeded = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
  const spent = { st: { status: null, stage: {} }, ab: { ab: "", hp: 1, st: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }, item: "focus-sash", used: true, locked: null } };
  let knocks = 0, acro = 0;
  for (let s = 1; s <= 20; s++) {
    const k = sparTurns({ key: "461", moves: ["Knock Off"], ab: "" }, { key: "143", moves: ["Body Slam"], ab: "" }, seeded(s), (m) => m, null, { rounds: 1, stay: { b: spent } });
    const kt = k.turns.find((x) => x.move?.name === "Knock Off");
    if (kt && !kt.move.miss) { assert.equal(kt.move.power, 65); assert.ok(!kt.knock); knocks++; }
    const a = sparTurns({ key: "6", moves: ["Acrobatics"], ab: "" }, { key: "143", moves: ["Body Slam"], ab: "" }, seeded(s), (m) => m, null, { rounds: 1, stay: { a: spent } });
    const at = a.turns.find((x) => x.move?.name === "Acrobatics");
    if (at) { assert.equal(at.move.power, 110); acro++; }
  }
  assert.ok(knocks > 0 && acro > 0, `${knocks} ${acro}`);
});

// Paralysed and confused, as the wild fights (main.js): its paralysis first (a turn lost there
// leaves its confusion as it was), then its confusion.
test("a spar: paralysis before confusion, as the wild fights; seeded", () => {
  const seeded = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
  const real = Math.random;
  Math.random = () => { throw new Error("Math.random reached"); };
  let par = 0, snapped = 0;
  try {
    for (let s = 1; s <= 60; s++) {
      const both = (n) => ({ st: { status: "par", stage: {} }, ab: { ab: "", hp: 1, st: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }, item: "", locked: null, confused: n } });
      const r = sparTurns({ key: "143", moves: ["Body Slam"], ab: "" }, { key: "10", moves: ["Tackle"], ab: "" }, seeded(s), (m) => m, null, { rounds: 1, stay: { a: both(3) } });
      const t = r.turns.find((x) => x.by === "a");
      if (t?.skip === "par") { assert.equal(r.stay.a.ab.confused, 3, "its confusion untouched"); par++; }
      const e = sparTurns({ key: "143", moves: ["Body Slam"], ab: "" }, { key: "10", moves: ["Tackle"], ab: "" }, seeded(s), (m) => m, null, { rounds: 1, stay: { a: both(1) } });
      const u = e.turns.find((x) => x.by === "a");
      if (u && !u.skip) { assert.ok(u.snap, "snapped out, then moved"); snapped++; }
    }
  } finally { Math.random = real; }
  assert.ok(par > 0 && snapped > 0, `${par} ${snapped}`);
});

// Bad Dreams (Darkrai): at each round's end, the other asleep loses an eighth of its health (Magic
// Guard: none), as the games; it can knock it out.
test("Bad Dreams: one asleep loses an eighth at each round's end", async () => {
  const A = await import("../mods/pokemon-herd/abilities.js");
  assert.ok(A.works("bad-dreams"));
  assert.equal(A.badDreams({ ab: "bad-dreams" }, { status: "slp", ab: "" }), 1 / 8);
  assert.equal(A.badDreams({ ab: "bad-dreams" }, { status: "slp", ab: "magic-guard" }), 0);
  assert.equal(A.badDreams({ ab: "bad-dreams" }, { status: "par", ab: "" }), 0);
  assert.equal(A.badDreams({ ab: "pressure" }, { status: "slp", ab: "" }), 0);
  const seeded = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
  const real = Math.random; Math.random = () => { throw new Error("Math.random reached"); };
  try {
    let seen = 0;
    for (let s = 1; s <= 40 && !seen; s++) {
      const r = sparTurns({ key: "491", ab: "bad-dreams", moves: ["Dark Void"] }, { key: "143", ab: "thick-fat", moves: ["Body Slam"] }, seeded(s), (m) => m, null, { rounds: 3 });
      if (r.turns.some((t) => t.abil?.includes("bad-dreams"))) seen++;
      assert.deepEqual(r, sparTurns({ key: "491", ab: "bad-dreams", moves: ["Dark Void"] }, { key: "143", ab: "thick-fat", moves: ["Body Slam"] }, seeded(s), (m) => m, null, { rounds: 3 }));
    }
    assert.ok(seen > 0, "Bad Dreams said in some spar");
  } finally { Math.random = real; }
});
