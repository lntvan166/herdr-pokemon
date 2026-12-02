// Regenerates mods/pokemon-herd/more-moves.js from PokeAPI: the games' ordinary damaging moves the
// mod draws besides its own lists (moves.js MOVES, MORE_MOVES), so each Pokémon learns about as
// many as in the games. Kept: a fixed power of 40 or more, damage alone or with a side effect, a
// stat change, a drain (move_meta categories 0, 4, 6, 7, 8), learned by some species. Left out:
// status moves (a battle here is one blow each way: no turn to set up), one-hit KOs, fixed or
// varying damage (no fixed power), self-KOs, Z-moves and Max moves. A multi-hit move's power is
// all its hits together (its average count): MULTI_POWER. Fixed damage, now that a battle has
// turns: FIXED_MOVES (Super Fang, Seismic Toss…: PokeAPI's effects below), with who learns each
// (FIXED_LEARNS), taught as the status moves are. Run: node scripts/gen-moves.mjs, then
// node scripts/gen-stats.mjs and node scripts/gen-abilities.mjs. The moves with a rule of their own
// (Fly, Hyper Beam, Fake Out, Explosion…): ODD_MOVES, below, taught as fixed damage is.
import { writeFileSync } from "node:fs";

import { SIG_MOVES } from "../mods/pokemon-herd/sig-moves.js";
import { WALKABLE } from "../mods/pokemon-herd/dex.js";
const BASE = "https://raw.githubusercontent.com/PokeAPI/pokeapi/master/data/v2/csv/";
const csv = async (name) => {
  const r = await fetch(BASE + name);
  if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
  const [head, ...lines] = (await r.text()).trim().split("\n");
  const cols = head.split(",");
  return lines.map((l) => Object.fromEntries(l.split(",").map((v, i) => [cols[i], v])));
};
const TYPES = [null, "normal", "fighting", "flying", "poison", "ground", "rock", "bug", "ghost", "steel", "fire", "water", "grass", "electric", "psychic", "ice", "dragon", "dark", "fairy"];
const { MOVES, MORE_OWN, EXCLUSIVE } = await import("../mods/pokemon-herd/moves.js");
// (The newer signature moves, sig-moves.js, stay among their types' moves here too, as they were:
// a type's strongest, TOP_MOVE, is one of them: Double Iron Bash, Light of Ruin.)
const have = new Set([...Object.values(MOVES).flat(), ...Object.values(MORE_OWN).flat().map(([n]) => n), ...Object.keys(EXCLUSIVE).filter((n) => !SIG_MOVES[n])]);
const names = Object.fromEntries((await csv("move_names.csv")).filter((r) => r.local_language_id === "9").map((r) => [r.move_id, r.name]));
const meta = Object.fromEntries((await csv("move_meta.csv")).map((r) => [r.move_id, r]));
const learned = new Set((await csv("pokemon_moves.csv")).filter((r) => Number(r.pokemon_id) <= 1025).map((r) => r.move_id));
const SELF_KO = new Set(["explosion", "self-destruct", "misty-explosion", "memento", "final-gambit", "healing-wish", "lunar-dance"]);
// Moves that work only some of the time, or cost their user dearly, as the games have them: with
// one blow each way and no next turn, they'd be free (Hyper Beam's rest, Steel Beam's half its
// health) or always work (Dream Eater on one awake). Left out with those that need a charge turn
// or a rest after (move_flag_map: 2 charge, 3 recharge).
const ODD = new Set(["eruption", "water-spout", "dragon-energy", "steel-beam", "mind-blown", "chloroblast", "focus-punch", "dream-eater", "last-resort", "belch", "fake-out", "first-impression",
  "synchronoise", "spit-up", "natural-gift", "hidden-power", "burn-up", "double-shock", "shell-trap", "future-sight", "doom-desire", "sky-drop",
  "steel-roller", "ice-ball", "rollout", "fling", "pay-day", "snore", "sucker-punch", "upper-hand", "poltergeist", "gigaton-hammer", "blood-moon", "make-it-rain",
  "self-destruct", "struggle", "head-charge", "light-of-ruin", "head-smash", "volt-tackle", "flare-blitz", "brave-bird", "double-edge"]); // (the last: already the mod's own)
const flagged = new Set((await csv("move_flag_map.csv")).filter((r) => r.move_flag_id === "2" || r.move_flag_id === "3").map((r) => r.move_id));
const KEEP = new Set(["0", "4", "6", "7", "8"]); // damage; + ailment; + lower; + raise; + heal (drain)
// Their side effects, as spar.js SIDE_EFFECTS has them: [what, chance]: a status (move_meta
// ailment: 1 par, 3 frz, 4 brn, 5 psn), a flinch, or a stat of the other's falling a stage
// (move_meta_stat_changes, category 6: damage + lower).
const AILMENT = { 1: "par", 3: "frz", 4: "brn", 5: "psn" };
const STAT = { 2: "atk", 3: "def", 4: "spa", 5: "spd", 6: "spe" };
const drops = {};
for (const r of await csv("move_meta_stat_changes.csv")) if (Number(r.change) < 0 && STAT[r.stat_id]) drops[r.move_id] ??= STAT[r.stat_id];
const out = {}, multi = {}, side = {};
let n = 0;
for (const m of await csv("moves.csv")) {
  const id = m.id, power = Number(m.power), name = names[id];
  if (Number(id) > 10000 || !name || have.has(name) || !learned.has(id)) continue;
  if (name.toLowerCase().replace(/ /g, "-") !== m.identifier) continue; // (gen-stats finds a move by its name as an id: "Vise Grip" is vice-grip, "Land’s Wrath" curly)
  if (!(power > 0) || !["2", "3"].includes(m.damage_class_id) || SELF_KO.has(m.identifier) || ODD.has(m.identifier) || flagged.has(id)) continue;
  if (m.identifier.includes("--") || /^(g-)?max-/.test(m.identifier)) continue; // Z-moves, Max moves
  const mt = meta[id];
  if (!mt || !KEEP.has(mt.meta_category_id)) continue;
  const type = TYPES[Number(m.type_id)];
  if (!type) continue;
  const lo = Number(mt.min_hits) || 0, hi = Number(mt.max_hits) || 0;
  // PokeAPI's effect 105 (Triple Kick, Triple Axel): three hits, each stronger (power, twice, three
  // times it): six times its power in all.
  const total = m.effect_id === "105" ? power * 6 : hi > 1 ? Math.round(power * (lo === 2 && hi === 5 ? 3 : (lo + hi) / 2)) : power; // 2–5: 3 on average, as the games' odds
  if (total < 40) continue; // (40 at least: all its hits together, for a multi-hit one)
  if (hi > 1) multi[name] = total;
  const pct = (v) => (Number(v) || 100) / 100;
  if (AILMENT[mt.meta_ailment_id] && Number(mt.ailment_chance) > 0) side[name] = [AILMENT[mt.meta_ailment_id], pct(mt.ailment_chance)];
  else if (Number(mt.flinch_chance) > 0) side[name] = ["flinch", pct(mt.flinch_chance)];
  else if (mt.meta_category_id === "6" && drops[id]) side[name] = [drops[id], pct(mt.stat_chance)];
  (out[type] ??= []).push([name, m.damage_class_id === "2"]);
  n++;
}
for (const t of Object.keys(out)) out[t].sort((a, b) => a[0].localeCompare(b[0]));
// Fixed damage, as the games (PokeAPI's effect ids): 41 half the target's current HP (Super Fang,
// Nature's Madness; Ruination, which PokeAPI gives no effect, too), 88 its user's level (Seismic Toss,
// Night Shade: 50 here), 42 40 HP (Dragon Rage), 131 20 HP (Sonic Boom). [type, physical, damage
// ("half" or HP), accuracy] by name; FIXED_LEARNS: dex → indices into FIXED_NAMES, the species the
// mod has that learn it any way (level, TM, tutor, egg).
// 39 a one-hit KO ("ohko": Fissure, Guillotine, Horn Drill, Sheer Cold; 30% accuracy here, all being level 50).
const FIXED_EFFECT = { 41: "half", 88: 50, 42: 40, 131: 20, 39: "ohko" }, FIXED_HAND = { ruination: "half" };
const fixed = {}, fixedId = new Map();
for (const m of await csv("moves.csv")) {
  const what = FIXED_HAND[m.identifier] ?? FIXED_EFFECT[m.effect_id];
  if (what === undefined || Number(m.id) > 10000 || !names[m.id]) continue;
  fixed[names[m.id]] = [TYPES[Number(m.type_id)], m.damage_class_id === "2", what, Number(m.accuracy) || 100];
  fixedId.set(m.id, names[m.id]);
}
const FIXED_NAMES = Object.keys(fixed).sort();
const mine = new Set(WALKABLE);
const fixedLearns = {};
for (const r of await csv("pokemon_moves.csv")) {
  const n = fixedId.get(r.move_id), dex = Number(r.pokemon_id);
  if (!n || !mine.has(dex)) continue;
  (fixedLearns[dex] ??= new Set()).add(FIXED_NAMES.indexOf(n));
}
const fixedLearnsOut = Object.fromEntries(Object.entries(fixedLearns).map(([d, set]) => [d, [...set].sort((x, y) => x - y)]));
// Moves with a rule of their own (abilities.js ODD_RULES), left out above, now that a battle has turns:
// a charge turn (Sky Attack, Fly, Dig…), a rest after (Hyper Beam), a condition or a cost (Fake
// Out, Focus Punch, Dream Eater, Steel Beam, Eruption, Reversal, Gyro Ball…), a self-KO (Explosion).
// [type, physical, power (0: it varies), accuracy (null: never misses)] by name; ODD_LEARNS: dex →
// indices into ODD_NAMES, the species the mod has that learn it any way; taught, as fixed damage is.
// Left out: Belch (no Berries eaten here), Future Sight (a hit two turns on: no delayed hits),
// Rollout/Ice Ball, Fling, Spit Up, Natural Gift, Hidden Power, Sky Drop, Shell Trap, Upper Hand,
// Steel Roller (no terrain), and those already the mod's (Dragon Energy, Chloroblast, Doom Desire).
const ODD_TAKE = ["sky-attack", "skull-bash", "meteor-beam", "electro-shot", "solar-blade", "razor-wind", "fly", "dig", "dive", "bounce",
  "hyper-beam", "rock-wrecker", "eternabeam",
  "eruption", "water-spout", "reversal", "flail", "gyro-ball", "electro-ball", "steel-beam", "mind-blown", "fake-out", "first-impression", "focus-punch",
  "dream-eater", "last-resort", "burn-up", "double-shock", "poltergeist", "snore", "synchronoise", "pay-day",
  "explosion", "self-destruct", "misty-explosion",
  // Batch C: power by weight (Low Kick, Grass Knot by the target's; Heavy Slam, Heat Crash by the two's:
  // WEIGHT below), the counters (Counter, Mirror Coat, Metal Burst, Comeuppance: what it took, returned),
  // and the status moves that fit a battle of two (abilities.js UTILITY: healing, Rest, Protect, Detect,
  // the weather). Left out: hazards, screens, switching, Trick Room, Substitute, Encore, Taunt,
  // Disable, Baton Pass, healing wishes (no team or side here).
  "low-kick", "grass-knot", "heavy-slam", "heat-crash", "counter", "mirror-coat", "metal-burst", "comeuppance",
  "recover", "roost", "soft-boiled", "slack-off", "milk-drink", "synthesis", "morning-sun", "moonlight", "shore-up", "heal-order", "rest",
  "protect", "detect", "rain-dance", "sunny-day", "sandstorm", "snowscape"];
const odd = {}, oddId = new Map();
for (const m of await csv("moves.csv")) {
  if (!ODD_TAKE.includes(m.identifier) || !names[m.id]) continue;
  const name = names[m.id], mt = meta[m.id];
  odd[name] = [TYPES[Number(m.type_id)], m.damage_class_id === "2", Number(m.power) || 0, m.accuracy === "" ? null : Number(m.accuracy)];
  oddId.set(m.id, name);
  const pct = (v) => (Number(v) || 100) / 100;
  if (mt && AILMENT[mt.meta_ailment_id] && Number(mt.ailment_chance) > 0) side[name] = [AILMENT[mt.meta_ailment_id], pct(mt.ailment_chance)];
  else if (mt && Number(mt.flinch_chance) > 0) side[name] = ["flinch", pct(mt.flinch_chance)];
}
const ODD_NAMES = Object.keys(odd).sort();
const oddLearns = {};
for (const r of await csv("pokemon_moves.csv")) {
  const n = oddId.get(r.move_id), dex = Number(r.pokemon_id);
  if (!n || !mine.has(dex)) continue;
  (oddLearns[dex] ??= new Set()).add(ODD_NAMES.indexOf(n));
}
const oddLearnsOut = Object.fromEntries(Object.entries(oddLearns).map(([d, set]) => [d, [...set].sort((x, y) => x - y)]));
// Each species' weight (pokemon.csv, hectograms: 69 is 6.9 kg), by dex (index), for the mod's own
// (WALKABLE; 0 for the rest); a form weighs as its species. Low Kick, Heavy Slam: abilities.js powerNow.
const weightOf = Object.fromEntries((await csv("pokemon.csv")).map((r) => [r.id, Number(r.weight) || 0]));
const WEIGHT = Array.from({ length: Math.max(...mine) + 1 }, (_, d) => (mine.has(d) ? weightOf[d] ?? 0 : 0));
writeFileSync(new URL("../mods/pokemon-herd/more-moves.js", import.meta.url), `// Generated by scripts/gen-moves.mjs from PokeAPI: the games' ordinary damaging moves besides the
// mod's own lists ([name, physical] by type), and multi-hit moves' power, all hits together.
export const EXTRA_MOVES = ${JSON.stringify(out)};
export const MULTI_POWER = ${JSON.stringify(multi)};
export const EXTRA_SIDE = ${JSON.stringify(side)};
// Fixed damage: [type, physical, damage ("half": half the target's current HP; else HP), accuracy]
// by name; which species learn each (dex → indices into FIXED_NAMES).
export const FIXED_MOVES = ${JSON.stringify(Object.fromEntries(FIXED_NAMES.map((n) => [n, fixed[n]])))};
export const FIXED_NAMES = ${JSON.stringify(FIXED_NAMES)};
export const FIXED_LEARNS = ${JSON.stringify(fixedLearnsOut)};
// Moves with a rule of their own: [type, physical, power (0: it varies), accuracy (null: never
// misses)] by name; which species learn each (dex → indices into ODD_NAMES).
export const ODD_MOVES = ${JSON.stringify(Object.fromEntries(ODD_NAMES.map((n) => [n, odd[n]])))};
export const ODD_NAMES = ${JSON.stringify(ODD_NAMES)};
export const ODD_LEARNS = ${JSON.stringify(oddLearnsOut)};
// Each species' weight in hectograms (kg × 10), by dex; 0 for one the mod hasn't.
export const WEIGHT = ${JSON.stringify(WEIGHT)};
`);
console.log(`odd: ${ODD_NAMES.length} (${ODD_NAMES.join(", ")}), learned by ${Object.keys(oddLearnsOut).length}`);
console.log(`fixed damage: ${JSON.stringify(fixed)}, learned by ${Object.keys(fixedLearnsOut).length}; Raticate ${fixedLearnsOut[20]?.map((i) => FIXED_NAMES[i])}, Gengar ${fixedLearnsOut[94]?.map((i) => FIXED_NAMES[i])}`);
console.log(`side effects ${Object.keys(side).length}: Fire Fang ${side["Fire Fang"]}, Crunch-like ${side["Liquidation"]}`);
console.log(`${n} more moves; by type: ${Object.entries(out).map(([t, l]) => `${t} ${l.length}`).join(", ")}; multi-hit ${Object.keys(multi).length}`);
