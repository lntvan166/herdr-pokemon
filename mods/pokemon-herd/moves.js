// The moves a Pokémon uses in a battle, as the games name them. Each type has three: a physical
// move (it rushes in and strikes), a special one (it fires from where it stands) and a signature
// move, stronger and rarer. A Pokémon knows four (base-stats.js MOVESET, from what it really
// learns in the games: two of its own types, two others for coverage); each turn it picks one,
// likelier the more it would do (power, its Attack or Sp. Atk against the other's Defense or Sp.
// Def, the type's effect, ×1.5 for its own type, STAB: trainer.js gameDamage), so mostly its best
// and now and then another; 1 time in 8 it's that type's signature move instead. A critical hit 1 time in 16 (×1.5). A move misses
// as often as its accuracy in the games says (missOf: Thunder 3 in 10, Swift never). Pure.
import { EXTRA_MOVES, MULTI_POWER, FIXED_MOVES, FIXED_NAMES, FIXED_LEARNS, ODD_MOVES, ODD_NAMES, ODD_LEARNS } from "./more-moves.js";
import { MOVE_POWER, MOVE_LIST, MOVESET, LEARNS, SIG_FROM, MOVE_ACC } from "./base-stats.js";
import { effectOn, effectOnTypes, typesOf, gameDamage, isPhysicalKey, statsFull, isFixed, isOhko, fixedDamage, DAMAGE_SCALE } from "./trainer.js";
import { sizeMiss } from "./weather.js";
import { MOVE_FLAGS } from "./ability-data.js";
import { SETUP, SETUP_NAMES, SETUP_LEARNS, STATUS_MOVES, STATUS_NAMES, STATUS_LEARNS, RECHARGE } from "./move-stages.js";
import { PRIORITY, DRAIN, pranksterFails, canStatus, charges, SPARES, SELF_KO, HALF_COST, COUNTER, UTILITY, healShare, fastInWeather, judgmentType, LEGEND_PLATE, OHKO } from "./abilities.js";
import { SIG_MOVES } from "./sig-moves.js";
export { PRIORITY, DRAIN };

export const MOVES = {
  normal: ["Body Slam", "Hyper Voice", "Giga Impact"],
  fire: ["Fire Punch", "Flamethrower", "Blast Burn"],
  water: ["Waterfall", "Surf", "Hydro Cannon"],
  grass: ["Leaf Blade", "Energy Ball", "Frenzy Plant"],
  electric: ["Thunder Punch", "Thunderbolt", "Thunder"],
  ice: ["Ice Punch", "Ice Beam", "Blizzard"],
  fighting: ["Brick Break", "Aura Sphere", "Close Combat"],
  poison: ["Poison Jab", "Sludge Bomb", "Gunk Shot"],
  ground: ["Earthquake", "Earth Power", "Precipice Blades"],
  flying: ["Brave Bird", "Air Slash", "Hurricane"],
  psychic: ["Zen Headbutt", "Psychic", "Psystrike"],
  bug: ["X-Scissor", "Bug Buzz", "Megahorn"],
  rock: ["Stone Edge", "Power Gem", "Head Smash"],
  ghost: ["Shadow Claw", "Shadow Ball", "Shadow Force"],
  dragon: ["Dragon Claw", "Dragon Pulse", "Draco Meteor"],
  dark: ["Crunch", "Dark Pulse", "Night Daze"],
  steel: ["Iron Head", "Flash Cannon", "Meteor Mash"],
  fairy: ["Play Rough", "Moonblast", "Light of Ruin"],
};
// More each type has, as the games' learnsets: a weaker one young Pokémon know, and stronger or
// commoner ones ([name, physical]). Each draws its own (fx-moves.js). MORE_OWN: these, picked by
// hand; MORE_MOVES: with the games' other ordinary damaging moves (more-moves.js EXTRA_MOVES, from
// PokeAPI), drawn as their type's.
export const MORE_OWN = {
  normal: [["Tackle", true], ["Swift", false], ["Double-Edge", true]],
  fire: [["Ember", false], ["Flame Wheel", true], ["Fire Blast", false], ["Flare Blitz", true]],
  water: [["Water Gun", false], ["Aqua Tail", true], ["Hydro Pump", false]],
  grass: [["Vine Whip", true], ["Giga Drain", false], ["Solar Beam", false]],
  electric: [["Thunder Shock", false], ["Spark", true], ["Wild Charge", true]],
  ice: [["Powder Snow", false], ["Ice Shard", true], ["Icicle Crash", true]],
  fighting: [["Rock Smash", true], ["Drain Punch", true], ["Focus Blast", false]],
  poison: [["Acid", false], ["Cross Poison", true], ["Sludge Wave", false]],
  ground: [["Mud Shot", false], ["Bulldoze", true], ["Drill Run", true]],
  flying: [["Peck", true], ["Gust", false], ["Drill Peck", true]],
  psychic: [["Confusion", false], ["Psybeam", false], ["Psycho Cut", true]],
  bug: [["Bug Bite", true], ["Struggle Bug", false], ["U-turn", true]],
  rock: [["Rock Throw", true], ["Ancient Power", false], ["Rock Slide", true]],
  ghost: [["Lick", true], ["Hex", false], ["Phantom Force", true]],
  dragon: [["Twister", false], ["Dragon Breath", false], ["Outrage", true]],
  dark: [["Bite", true], ["Snarl", false], ["Knock Off", true], ["Night Slash", true], ["Sucker Punch", true]],
  steel: [["Metal Claw", true], ["Mirror Shot", false], ["Iron Tail", true]],
  fairy: [["Fairy Wind", false], ["Draining Kiss", false], ["Dazzling Gleam", false]],
};
export const MORE_MOVES = Object.fromEntries(Object.keys(MOVES).map((t) => [t, [...(MORE_OWN[t] ?? []), ...(EXTRA_MOVES[t] ?? [])]]));
// Moves only one Pokémon (or its line) knows, as in the games: its own, always among its four
// (movesetOf), drawn as a signature move. { type, power, physical, dex: [who knows it], and its
// rule as the games have it: judgment (Arceus: its Plate's type, none Normal: abilities.js
// judgmentType, pickMove `how.held`), crit: "high" (1 in 8) | "always", flying (hits a Flying type, neutral) }.
export const EXCLUSIVE = {
  "Judgment": { type: "normal", power: 100, physical: false, dex: [493], judgment: true },
  "Kowtow Cleave": { type: "dark", power: 85, physical: true, dex: [983] }, // Kingambit's: never misses (the games')
  "Psystrike": { type: "psychic", power: 100, physical: false, dex: [150] },
  "Roar of Time": { type: "dragon", power: 150, physical: false, dex: [483] },
  "Spacial Rend": { type: "dragon", power: 100, physical: false, dex: [484], crit: "high" },
  "Shadow Force": { type: "ghost", power: 120, physical: true, dex: [487] },
  "Origin Pulse": { type: "water", power: 110, physical: false, dex: [382] },
  "Precipice Blades": { type: "ground", power: 120, physical: true, dex: [383] },
  "Dragon Ascent": { type: "flying", power: 120, physical: true, dex: [384] },
  "Aeroblast": { type: "flying", power: 100, physical: false, dex: [249], crit: "high" },
  "Sacred Fire": { type: "fire", power: 100, physical: true, dex: [250] },
  "Blue Flare": { type: "fire", power: 130, physical: false, dex: [643] },
  "Bolt Strike": { type: "electric", power: 130, physical: true, dex: [644] },
  "Oblivion Wing": { type: "flying", power: 80, physical: false, dex: [717] },
  "Thousand Arrows": { type: "ground", power: 90, physical: true, dex: [718], flying: true },
  "Sunsteel Strike": { type: "steel", power: 100, physical: true, dex: [791] },
  "Moongeist Beam": { type: "ghost", power: 100, physical: false, dex: [792] },
  "Photon Geyser": { type: "psychic", power: 100, physical: false, dex: [800] },
  "Behemoth Blade": { type: "steel", power: 100, physical: true, dex: [888] },
  "Behemoth Bash": { type: "steel", power: 100, physical: true, dex: [889] },
  "Dynamax Cannon": { type: "dragon", power: 100, physical: false, dex: [890] },
  "Astral Barrage": { type: "ghost", power: 120, physical: false, dex: [898] },
  "Doom Desire": { type: "steel", power: 140, physical: false, dex: [385] },
  "Psycho Boost": { type: "psychic", power: 140, physical: false, dex: [386] },
  "Seed Flare": { type: "grass", power: 120, physical: false, dex: [492] },
  "V-create": { type: "fire", power: 180, physical: true, dex: [494] },
  "Secret Sword": { type: "fighting", power: 85, physical: false, dex: [647] },
  "Relic Song": { type: "normal", power: 75, physical: false, dex: [648] },
  "Techno Blast": { type: "normal", power: 120, physical: false, dex: [649] },
  "Hyperspace Hole": { type: "psychic", power: 80, physical: false, dex: [720] },
  "Steam Eruption": { type: "water", power: 110, physical: false, dex: [721] },
  "Spectral Thief": { type: "ghost", power: 90, physical: true, dex: [802] },
  "Volt Tackle": { type: "electric", power: 120, physical: true, dex: [25] },
  "Night Daze": { type: "dark", power: 85, physical: false, dex: [570, 571] },
  "Spirit Shackle": { type: "ghost", power: 80, physical: true, dex: [724] },
  "Darkest Lariat": { type: "dark", power: 85, physical: true, dex: [727] },
  "Sparkling Aria": { type: "water", power: 90, physical: false, dex: [730] },
  "Drum Beating": { type: "grass", power: 80, physical: true, dex: [812] },
  "Pyro Ball": { type: "fire", power: 120, physical: true, dex: [815] },
  "Snipe Shot": { type: "water", power: 80, physical: false, dex: [818], crit: "high" },
  "Flower Trick": { type: "grass", power: 70, physical: true, dex: [908], crit: "always" },
  "Torch Song": { type: "fire", power: 80, physical: false, dex: [911] },
  "Aqua Step": { type: "water", power: 80, physical: true, dex: [914] },
  "Headlong Rush": { type: "ground", power: 120, physical: true, dex: [901], form: "" }, // (Ursaluna; Bloodmoon its Blood Moon)
  "Stone Axe": { type: "rock", power: 65, physical: true, dex: [900] },
  // Urshifu's, by its style (`form`: its form's key part, "" its own): Single Strike's Wicked Blow,
  // Rapid Strike's Surging Strikes (three hits of 25), both always a critical hit, as the games'.
  "Wicked Blow": { type: "dark", power: 75, physical: true, dex: [892], form: "", crit: "always", acc: 100 },
  "Surging Strikes": { type: "water", power: 75, physical: true, dex: [892], form: "f0001", crit: "always", acc: 100 },
  ...SIG_MOVES, // (Gen 5-9's: sig-moves.js)
};
// Its own move(s), if it has one: [{ type, name, physical, exclusive }].
export const exclusiveOf = (attacker) => {
  const dex = parseInt(attacker, 10), form = String(attacker).match(/f\d+/)?.[0] ?? "", key = `${dex}${form}`;
  return Object.entries(EXCLUSIVE).filter(([, m]) => (m.keys ? m.keys.includes(key) : m.dex.includes(dex) && (m.form == null || m.form === form))).map(([name, m]) => ({ type: m.type, name, physical: m.physical, exclusive: true }));
};
// Moving first whatever the Speed (+1, as the games' Ice Shard); healing by part of the damage done.
// The games' priority (PRIORITY) and draining moves (DRAIN): abilities.js (Prankster, Gale Wings, Triage: priorityOf).
// Never twice in a row, as the games' (Gigaton Hammer, Blood Moon): pickMove `how.last`.
export const NO_REPEAT = new Set(["Gigaton Hammer", "Blood Moon"]);
export const DRAIN_AT = 0.5; // (its health at or below: a draining move preferred, pickMove)
export const ULTIMATE = 1 / 8;
export const MAX_MOVES = 4; // a signature move (its power: Blast Burn 150)
export const CRIT = 1 / 16; // a critical hit, ×1.5
export const CRIT_HIT = 1.5;
// A move misses as in the games: 1 − its accuracy (base-stats.js MOVE_ACC: Thunder 70%, Hydro Pump
// 80%, Fire Blast 85%; Swift and Aura Sphere never miss). One without a known accuracy: MISS.
export const MISS = 0.05;
export const missOf = (name) => { if (SETUP[name]) return 0; if (STATUS_MOVES[name]) return 1 - STATUS_MOVES[name][2] / 100; if (isFixed(name)) return 1 - FIXED_MOVES[name][3] / 100; if (isOdd(name)) return ODD_MOVES[name][3] === null ? 0 : 1 - ODD_MOVES[name][3] / 100; const a = EXCLUSIVE[name] && EXCLUSIVE[name].acc !== undefined ? EXCLUSIVE[name].acc : MOVE_ACC[name]; return a === null ? 0 : Number.isFinite(a) ? Math.max(0, 1 - a / 100) : MISS; };
// The weather, as the main games have it (main.js boostNow().id: "rain", "storm", "sunny",
// "snow"…): in rain Thunder and Hurricane never miss, in the sun they hit half the time; in snow
// Blizzard never misses; Solar Beam is half as strong in rain or snow.
const RAINY = new Set(["rain", "storm"]);
export function weatherMiss(name, weather) {
  if ((name === "Thunder" || name === "Hurricane") && RAINY.has(weather)) return 0;
  if ((name === "Thunder" || name === "Hurricane") && weather === "sunny") return 0.5;
  if (name === "Blizzard" && weather === "snow") return 0;
  return missOf(name);
}
export const weatherPower = (name, weather) => ((name === "Solar Beam" || name === "Solar Blade") && (RAINY.has(weather) || weather === "snow") ? 0.5 : EXCLUSIVE[name]?.sun && weather === "sunny" ? 1.5 : 1); // (Hydro Steam: stronger in the sun)
// Weather Ball, as the games': in rain a Water move, in the sun Fire, in snow Ice, twice as strong (100).
export const WEATHER_BALL = { rain: "water", storm: "water", sunny: "fire", snow: "ice", sand: "rock" }; // (sand: a Sandstorm's, abilities.js UTILITY)
export const PICK_SHARP = 3; // how strongly it favours its best move: chance ∝ damage^PICK_SHARP
export const STAB = 1.5; // a move of its own type (same-type attack bonus)

// (A fixed-damage one, Super Fang: none, as the games show it: trainer.js fixedDamage.)
// (One with a rule of its own whose power varies, Reversal, Gyro Ball: ODD_VARY, as a guess
// without the battle to go by; abilities.js powerNow has it as it stands.)
export const ODD_VARY = 60;
export const isOdd = (name) => Object.hasOwn(ODD_MOVES, name ?? "");
// (A counter, Counter: what it took, returned; a status move with a rule of its own, Recover: none.)
export const powerOf = (name) => name === "Struggle" ? 50 : SETUP[name] || STATUS_MOVES[name] || isFixed(name) || COUNTER[name] || UTILITY[name] ? 0 : isOdd(name) ? ODD_MOVES[name][2] || ODD_VARY : EXCLUSIVE[name]?.power ?? MULTI_POWER[name] ?? MOVE_POWER[name] ?? 80; // (a multi-hit one: all its hits)
// Each type's strongest move by its power in the games (MOVES and MORE_MOVES; a tie, its own list's
// first): what a move rises to, 1 in 8 (pickMove), sure to hit. Zap Cannon, High Jump Kick, Brave
// Bird, Foul Play, Double Iron Bash where those beat the type's own (Thunder, Close Combat…).
export const TOP_MOVE = Object.fromEntries(Object.keys(MOVES).map((t) => [t,
  [...MOVES[t].slice().reverse(), ...(MORE_MOVES[t] ?? []).map(([n]) => n)].reduce((best, n) => (powerOf(n) > powerOf(best) ? n : best))]));
export const isPhysical = isPhysicalKey; // its stronger side (Attack ≥ Sp. Atk)
// The moves it knows (not the signature ones): [{ type, name, physical }]: its four (MOVESET:
// the key, else its species'), or, with none (Ditto), its types' as before.
// Every move it can be taught (base-stats.js LEARNS: what it really learns among MOVE_LIST, its
// types' signature moves too if it learns them): [{ type, name, physical, sig }].
const entryOf = (i) => ({ type: MOVE_LIST[i][0], name: MOVE_LIST[i][1], physical: MOVE_LIST[i][2], ...(i >= SIG_FROM ? { sig: true } : {}) });
export function learnableOf(attacker) {
  const l = LEARNS[attacker] ?? LEARNS[String(parseInt(attacker, 10))];
  const own = exclusiveOf(attacker), mine = new Set(own.map((m) => m.name));
  return [...own, ...(l ? l.map(entryOf) : movesetOf(attacker).filter((m) => !m.exclusive)).filter((m) => !mine.has(m.name)), ...setupOf(attacker)];
}
// Setup moves (move-stages.js SETUP: Swords Dance, Dragon Dance…): no damage, its own stats up, kept
// while it stays in. Those its species learns, as entries ({ status: true, stages }); one taught
// only (never in its own four: you choose it, or a Tower or Rival trainer gives it one).
export const isSetup = (name) => !!SETUP[name];
// What Forewarn and Anticipation sense of `moves` (the other's: movesetOf) as one of `types` comes in,
// as the games': { warn: its strongest move's name (a one-hit KO 150; Counter, Mirror Coat, Metal Burst
// 120; one of no set power 80; a status move 1; ties: the first), shudder: one that would hit it
// super-effectively, or a one-hit KO }.
export function foresight(moves, types) {
  let warn = null, best = -1, shudder = false;
  for (const m of moves ?? []) {
    const status = !!m.status || !!SETUP[m.name] || !!STATUS_MOVES[m.name] || !!UTILITY[m.name];
    const p = OHKO.has(m.name) ? 150 : COUNTER[m.name] ? 120 : status ? 1 : powerOf(m.name) || 80;
    if (p > best) { best = p; warn = m.name; }
    if (!status && (OHKO.has(m.name) || effectOnTypes(m.type, types) > 1)) shudder = true;
  }
  return { warn, shudder };
}
const setupEntry = (name) => ({ type: SETUP[name][0], name, physical: false, status: true, stages: SETUP[name][1] });
export const setupOf = (attacker) => [...(SETUP_LEARNS[parseInt(attacker, 10)] ?? []).map((i) => setupEntry(SETUP_NAMES[i])), ...(STATUS_LEARNS[parseInt(attacker, 10)] ?? []).map((i) => statusEntry(STATUS_NAMES[i])), ...fixedOf(attacker), ...oddOf(attacker)];
// Moves with a rule of their own (Fly, Hyper Beam, Fake Out, Explosion: more-moves.js ODD_MOVES), those
// its species learns, as entries ({ odd: true }); taught, as fixed damage is (never in its own four).
// (A status one, Recover, Protect, Rain Dance: abilities.js UTILITY, as a status move, `utility`.)
export const oddOf = (attacker) => (ODD_LEARNS[parseInt(attacker, 10)] ?? []).map((i) => { const n = ODD_NAMES[i], f = ODD_MOVES[n]; return UTILITY[n] ? { type: f[0], name: n, physical: false, odd: true, status: true, utility: true, stages: [] } : { type: f[0], name: n, physical: f[1], odd: true }; });
// Fixed-damage moves (Super Fang, Seismic Toss, Night Shade: more-moves.js FIXED_MOVES), those its
// species learns, as entries ({ fixed: true }); taught, as status moves are.
export const fixedOf = (attacker) => (FIXED_LEARNS[parseInt(attacker, 10)] ?? []).map((i) => { const n = FIXED_NAMES[i], f = FIXED_MOVES[n]; return { type: f[0], name: n, physical: f[1], fixed: true }; });
// Status moves that give the other a status (Will-O-Wisp, Thunder Wave, Toxic: move-stages.js
// STATUS_MOVES), as entries ({ status: true, inflict }); taught, as setup moves are.
const statusEntry = (name) => ({ type: STATUS_MOVES[name][0], name, physical: false, status: true, inflict: STATUS_MOVES[name][1], stages: [] });
// The moves chosen for it (a pick's `moves`: names), kept to those it can really learn, at most
// four; null when none of them is (it then knows its own four).
export function chosenOf(attacker, names) {
  if (!Array.isArray(names) || !names.length) return null;
  const can = learnableOf(attacker);
  const set = [...new Set(names)].map((n) => can.find((m) => m.name === n)).filter(Boolean).slice(0, MAX_MOVES);
  return set.length ? set : null;
}
// `chosen`: the names chosen for it (chosenOf), else its own four.
export function movesetOf(attacker, chosen = null) {
  const picked = chosen && chosenOf(attacker, chosen);
  if (picked) return picked;
  const set = MOVESET[attacker] ?? MOVESET[String(parseInt(attacker, 10))];
  const mine = exclusiveOf(attacker); // its own move first, in place of its last one (a coverage move)
  if (set?.length) return [...mine, ...set.map((i) => ({ type: MOVE_LIST[i][0], name: MOVE_LIST[i][1], physical: MOVE_LIST[i][2] }))].slice(0, Math.max(MAX_MOVES, mine.length));
  const own = typesOf(attacker).filter((t) => MOVES[t]);
  const types = own.length > 1 ? own.slice(0, 2) : [...own, ...(own[0] === "normal" ? [] : ["normal"])];
  return types.flatMap((t) => [{ type: t, name: MOVES[t][0], physical: true }, { type: t, name: MOVES[t][1], physical: false }]);
}

// One move by `attacker` at `target` (fighter keys): { type, name, physical, ultimate, crit, miss,
// power, mul, eff }. `mul`: what it does to the damage besides its power (0 when it misses).
// `how.targetSize`: a small target is harder to hit (weather.js sizeMiss).
// `how.weather`: the weather's id (weatherMiss, weatherPower). `how.moves`: the names chosen for it (a pick's `moves`). A signature move chosen is used as one
// (its own look).
// One risen rushes in to strike if its move touches (the games' contact flag: Brave Bird, Head
// Smash, Foul Play, High Jump Kick), else fires from where it stands, whatever it rose from (its
// damage still its own kind's). `dash` on the move: fx.js travelOf.
export const risenDash = (name) => (MOVE_FLAGS[name] ?? "").includes("c");
// A status move's score (Will-O-Wisp, Thunder Wave, Toxic, Spore), as the games' trainer AI: never (80)
// on one that has a status already or can't have this one (its type: a Fire type burns not; a
// Grass type and Spore; its ability shown, `how.immune`), or
// when it can finish it now; from 100, Will-O-Wisp +2 on one that hits physically, Thunder Wave
// +2 on one faster (or a wild one to be caught: easier, paralysed), Toxic +1 on one well, −2 when
// it's low itself. `how.targetStatus`: the other's status now.
function inflictScore(m, how, target, rnd, canKO) {
  // (Catching, one it could knock out is no reason to skip it: knocking it out is what not to do.)
  // (Prankster, its own: its status move on a Dark type does nothing, abilities.js pranksterFails.)
  if (pranksterFails({ ab: how.selfAb }, m, how.targetTypes ?? typesOf(target))) return 80;
  if ((canKO && !how.catching) || !canStatus({ status: how.targetStatus ?? null, ab: "", confused: how.targetConfused ?? 0 }, m.inflict, typesOf(target), m.name) || how.immune?.(m)) return 80;
  if (how.catching && m.inflict !== "par" && m.inflict !== "slp") return 80;
  // Catching: asleep (trainer.js catchChance ×2.5) or paralysed (×1.5) it's easier to catch, so
  // that first, a sleep move before Thunder Wave, before any attack (one ×4 too); it has a status
  // already, it's never this (above).
  if (how.catching) return m.inflict === "slp" ? 112 : 110;
  let sc = 100;
  const st = statsFull(target);
  if (m.inflict === "brn" && st[1] > st[3]) sc += 2;
  if (m.inflict === "par" && (how.slower || how.catching)) sc += 2;
  if (m.inflict === "psn" && (how.targetHp ?? 1) > 0.5) sc += 1;
  if (m.inflict === "slp" && how.slower) sc += 1; // (asleep, it can't strike first)
  if ((how.selfHp ?? 1) < 0.4) sc -= 2;
  return sc;
}
// A setup move's score, as the games' trainer AI (pokeemerald's AI_CV_AttackUp and the like,
// AI_SetupFirstTurn; pokeemerald-expansion's checks): from 100; a stat it raises already +3 or more
// −1 (61%); at full health +2 (50%); between 40% and 70% −2 (84%), under 40% −2; its first turn
// facing this one +2 (69%); Dragon Dance and the like (Speed) +1 when the other is faster (50%).
// A defensive rise (Calm Mind, Bulk Up) also weighs the other's last move (`how.foeLast`), below.
// Never (−10): all it raises at +6, the other able to knock it out this turn (`how.threatened`) or
// it able to knock the other out now,
// catching a wild one (`how.catching`), an Attack or Sp. Atk rise with no move of that kind to use
// it (Swords Dance on a special one). `how.stages` its stages now, `how.selfHp` its health,
// `how.first` its first turn facing this one, `how.slower` the other faster.
function setupScore(m, how, set, rnd, canKO = false) {
  const st = how.stages ?? {}, hp = how.selfHp ?? 1;
  // (Contrary, its own ability: every change turned round, abilities.js changeStages: Swords Dance a drop, Shell Smash's drops rises.)
  const ups = m.stages.map(([s, n]) => [s, how.selfAb === "contrary" ? -n : n]).filter(([, n]) => n > 0);
  // (`how.foeBest`: the other's strongest hit on it: two of them would knock it out, no time to use it.)
  if (canKO || how.catching || how.threatened || (how.foeBest ?? 0) * 2 >= hp || ups.every(([s]) => (st[s] ?? 0) >= 6)) return 80;
  const hits = set.filter((x) => !x.status);
  const useful = ups.some(([s]) => (s === "atk" ? hits.some((x) => x.physical) : s === "spa" ? hits.some((x) => !x.physical) : true));
  if (!useful) return 80;
  let sc = 100;
  // A defensive rise (Calm Mind, Cosmic Power: Sp. Def's; Bulk Up, Iron Defense: Defense's; none
  // with Speed in it), as pokeemerald's AI_CV_SpDefUp / AI_CV_DefenseUp: below 70% (and 22% of the
  // time above), it looks at the other's last move (`how.foeLast`): one this rise does nothing
  // against (a physical hit for Sp. Def, a special one for Defense) −2; one it does, −2 at 59%;
  // none, or a status move, −2 at 77%. Below 40%: −2.
  const guard = ups.some(([s]) => s === "spe") ? null : ups.some(([s]) => s === "spd") ? "spd" : ups.some(([s]) => s === "def") ? "def" : null;
  if (guard) {
    if ((st[guard] ?? 0) >= 3) { if (rnd() >= 100 / 256) sc -= 1; }
    else if (hp >= 0.999 && rnd() >= 0.5) sc += 2;
    if (hp < 0.7 || rnd() >= 200 / 256) {
      const f = how.foeLast;
      if (hp < 0.4) sc -= 2;
      else if (f && !f.status && (guard === "spd") === !!f.physical) sc -= 2;
      else if (!(f && !f.status && rnd() < 60 / 256) && !(rnd() < 60 / 256)) sc -= 2;
    }
  } else {
    if (ups.some(([s]) => (st[s] ?? 0) >= 3)) { if (rnd() >= 100 / 256) sc -= 1; }
    else if (hp >= 0.999 && rnd() >= 0.5) sc += 2;
    if (hp < 0.4) sc -= 2;
    else if (hp <= 0.7 && rnd() >= 40 / 256) sc -= 2;
  }
  if (how.first && rnd() >= 80 / 256) sc += 2;
  if (ups.some(([s]) => s === "spe") && how.slower && rnd() >= 0.5) sc += 1;
  return sc;
}
// A status move with a rule of its own's score (abilities.js UTILITY), as the games' trainer AI
// (pokeemerald's AI_CV_Heal, AI_CV_Protect, AI_CV_RainDance and the like): never (80) when it can
// knock the other out now.
// Healing: never at full health or above 70%, nor when the other's best hit would knock it out even
// healed (`how.foeBest`); at half or less +3 (9 in 10), else −1. Rest −1 (two turns asleep), +2 with a
// status to cure.
// Protect: never used the turn before (`how.protectRun`), catching, or on one that won't attack
// (asleep, frozen, resting: `how.foeIdle`); +1 on one its burn or poison wears down, else −2 3 times in 4.
// Weather: never catching, threatened, or with nothing of its own it helps (a move of a type the
// weather boosts, Thunder or Solar Beam's rule, Weather Ball, Swift Swim and the like); else from
// 100, +1 on its first turn (half the time).
function utilityScore(m, how, set, rnd, canKO) {
  const u = UTILITY[m.name], hp = how.selfHp ?? 1;
  if (canKO) return 80;
  if (u.heal || u.rest) {
    const gain = u.rest ? 1 - hp : Math.min(1 - hp, healShare(m.name, how.weather));
    if (hp >= 0.999 || hp > 0.7 || (how.foeBest ?? 0) >= hp + gain) return 80;
    let sc = 100;
    if (hp <= 0.5) { if (rnd() < 0.9) sc += 3; } else sc -= 1;
    if (u.rest) sc += how.selfStatus && how.selfStatus !== "slp" ? 1 : -1;
    return sc;
  }
  if (u.protect) {
    if (how.catching || (how.protectRun ?? 0) > 0 || how.foeIdle) return 80;
    if (how.targetStatus === "brn" || how.targetStatus === "psn") return 101;
    return rnd() < 0.75 ? 98 : 100;
  }
  if (how.catching || how.threatened) return 80;
  const w = u.weather, BOOSTS = { rain: ["water", "electric", "bug"], sunny: ["fire", "grass", "ground"], snow: ["ice", "steel", "rock"], sand: ["rock", "ground", "steel"] }[w] ?? [];
  const helps = set.some((x) => !x.status && (BOOSTS.includes(x.type) || x.name === "Weather Ball" || (w === "rain" && ["Thunder", "Hurricane", "Electro Shot"].includes(x.name)) || (w === "sunny" && ["Solar Beam", "Solar Blade"].includes(x.name)) || (w === "snow" && x.name === "Blizzard")))
    || fastInWeather({ ab: how.selfAb ?? "" }, w);
  if (!helps) return 80;
  return 100 + (how.first && rnd() < 0.5 ? 1 : 0);
}
// A best damage roll against the average (trainer.js gameDamage: 0.85–1.0, 0.925 on average).
const BEST_ROLL = 1 / 0.925;
// Judgment's type for the Legend Plate: the one that does most to `types` (the target's now),
// the first of TYPE_ORDER on a tie.
const TYPE_ORDER = Object.keys(MOVES);
export const judgedType = (types) => TYPE_ORDER.reduce((best, t) => (effectOnTypes(t, types) > effectOnTypes(best, types) ? t : best), "normal");

// Struggle, as the games' (Gen 9): typeless (neutral on anything), physical, 50, touching, a quarter
// of its own health back on it (abilities.js selfHurt); used only when nothing it knows can be (a
// disabled move it's held to, or its only one: pickMove). Never locks a Choice item.
export const struggle = (crit = false) => ({ type: "typeless", name: "Struggle", physical: true, ultimate: false, crit, miss: false, stab: false, power: 50, mul: crit ? CRIT_HIT : 1, eff: 1, missRate: 0, struggle: true });
export function pickMove(attacker, target, rnd = Math.random, how = {}) {
  // A Choice item: only the move it chose first (`how.lock`) while it stays in. `how.force`: the one
  // it must use (a rampage's, a two-turn move's hit: abilities.js forcedMove), as it is, not risen.
  // `how.last`: its move the turn before (Gigaton Hammer, Blood Moon: never twice in a row, NO_REPEAT).
  const all = movesetOf(attacker, how.moves), forced = how.force ? all.filter((m) => m.name === how.force) : [];
  const locked = how.lock ? all.filter((m) => m.name === how.lock) : [];
  // `how.disabled`: a move it can't use now (Cursed Body's disable: abilities.js onContact). Nothing
  // left it can use (Choice-locked or rampaging into it, or its only move): Struggle, as the games.
  const usable = (l) => l.filter((m) => m.name !== how.disabled);
  const fresh = (l) => { const ok = l.filter((m) => !(NO_REPEAT.has(m.name) && m.name === how.last)); return ok.length ? ok : l; };
  const set = forced.length ? usable(forced) : locked.length ? usable(locked) : fresh(usable(all));
  if (!set.length && all.length) { const crit = rnd() < CRIT; return struggle(crit); }
  // `how.selfTypes`: its types now, if not its own (Arceus' Plate, Protean's); `how.held`: what it
  // holds (Judgment: its Plate's type).
  const own = how.selfTypes ?? typesOf(attacker);
  // (The Legend Plate: the type that does most to it as it is now.)
  const judged = how.held === LEGEND_PLATE ? judgedType(how.targetTypes ?? typesOf(target)) : judgmentType(how.held);
  const stabOf = (t) => (own.includes(t) ? STAB : 1);
  // What each would do (its own move as its rule makes it: Judgment's type, Arrows on a flier).
  // (Aura Wheel: Dark from a Hangry Morpeko, its fighter key then: abilities.js Hunger Switch.)
  const aura = (n) => (n === "Aura Wheel" && String(attacker) === "877f0001" ? "dark" : null);
  const typeOf = (m) => (EXCLUSIVE[m.name]?.judgment ? judged : aura(m.name) || (m.name === "Weather Ball" && WEATHER_BALL[how.weather]) || m.type);
  // `how.targetTypes`: the types it has now, if not its own (Protean's: the AI sees it).
  const effOn = (t) => (how.targetTypes ? effectOnTypes(t, how.targetTypes) : effectOn(t, target));
  const effOf = (m) => { const e = effOn(typeOf(m)); return e === 0 && EXCLUSIVE[m.name]?.flying && typesOf(target).includes("flying") ? 1 : e > 0 && isFixed(m.name) ? 1 : e; }; // (fixed damage: neither super effective nor resisted)
  // How it picks: `how.ai` (a trainer's, yours against one, a spar): as the games' trainers score
  // (Gen 4's trainer AI; pokeemerald-expansion's TRY_TO_FAINT): each move from 100, −10 if it does
  // nothing to it, +4 if it knocks it out now (+6 a quick one), −1 if not its strongest, a
  // super-effective one +1 (61%), a ×4 one +2 (31%), a resisted one −1 (75%), Sucker Punch −2
  // (80%: it fails on a foe that doesn't attack) unless it finishes; slower and about to be knocked
  // out itself (`how.threatened`), a quick move +5 (a hit in before it goes down); the highest
  // scored, a tie at random. `how.dmgOf(m)`: its average damage, a share of the target's health
  // (`how.targetHp` left). `how.random`: a wild one's, any of its moves (the games' wild Pokémon
  // have no AI). None of these: by damage (×^PICK_SHARP), mostly the strongest, now and then another.
  // A quick one when slower: a knock-out if its best roll does it (a chance to finish it before it
  // strikes beats a sure one after its blow: Kingambit's Sucker Punch on a worn Gengar, not Kowtow
  // Cleave and a Shadow Ball first). `how.catching` (yours on a wild one, to be caught): no finishing
  // bonus, and a move that would knock it out (`how.koAt`: the overkill it takes) −10.
  // Nothing it knows can touch it: it uses one all the same and it fails (no Struggle: the games'
  // is for no PP left, which the mod has none of; a fight's rounds are capped, so no stalemate).
  // (A fixed-damage one: its share as it is, in gameDamage's terms: trainer.js fixedDamage.)
  const exp = (m) => isFixed(m.name) ? (effOf(m) > 0 ? fixedDamage(m.name, attacker, target, how.targetHp ?? 1, { types: how.targetTypes }) * DAMAGE_SCALE : 0) * (1 - weatherMiss(m.name, how.weather)) : gameDamage(attacker, target, powerOf(m.name), m.physical, effOf(m), 0.5) * (EXCLUSIVE[m.name]?.judgment ? STAB : stabOf(typeOf(m))) * (EXCLUSIVE[m.name]?.crit === "always" ? CRIT_HIT : 1) * (1 - weatherMiss(m.name, how.weather)) * weatherPower(m.name, how.weather);
  // (Never by chance, only as the AI chooses: a one-hit KO, a self-KO; nor one that would fail now, `how.fails`.)
  const drastic = (m) => isOhko(m.name) || SELF_KO.has(m.name);
  let weights;
  if (how.ai && how.dmgOf) {
    const dmg = set.map((m) => (m.status ? 0 : how.dmgOf(m) * (1 - weatherMiss(m.name, how.weather))));
    const over = (m) => !!how.catching && how.dmgOf(m) >= (how.koAt ?? Infinity);
    // (catching: the strongest that leaves it standing; never a one-hit KO's or a self-KO's: those
    // are no measure of what its others do, and Earthquake isn't "weaker" than Explosion.)
    const best = Math.max(...dmg.filter((d, i) => !over(set[i]) && !drastic(set[i])), 0);
    const keep = [];
    const canKO = set.some((m) => !m.status && !SPARES.has(m.name) && !isOhko(m.name) && !how.fails?.(m) && effOf(m) > 0 && how.dmgOf(m) >= (how.targetHp ?? 1)); // (then no setting up: expansion's)
    // Another move, neither drastic nor failing, that knocks it out as well: then no self-KO for it.
    const plainKO = set.some((m) => !m.status && !drastic(m) && !SPARES.has(m.name) && !how.fails?.(m) && !charges(m.name, how.weather) && !how.immune?.({ ...m, eff: effOf(m) }) && effOf(m) > 0 && how.dmgOf(m) >= (how.targetHp ?? 1));
    const selfHp = how.selfHp ?? 1;
    const score = set.map((m, i) => {
      if (m.status) { keep[i] = true; if (how.fails?.(m)) return 90; return m.utility ? utilityScore(m, how, set, rnd, canKO) : m.inflict ? inflictScore(m, how, target, rnd, canKO) : setupScore(m, how, set, rnd, canKO); }
      // Its target's ability making nothing of it (Levitate on a Ground move, Water Absorb…:
      // `how.immune`): as the games' AI (pokeemerald's AI_CheckBadMove), −10 like a type immunity.
      // (`how.prio`: its priority as its ability makes it, abilities.js priorityOf: Gale Wings' Brave Bird quick at full health.)
      const e = how.immune?.({ ...m, eff: effOf(m) }) ? 0 : effOf(m), quick = (how.prio ? how.prio(m) : PRIORITY[m.name] ?? 0) > 0;
      const ko = e > 0 && !charges(m.name, how.weather) && !SPARES.has(m.name) && !isOhko(m.name) && how.dmgOf(m) * (quick && how.slower ? BEST_ROLL : 1) >= (how.targetHp ?? 1); // (a two-turn move: no knock-out this turn; False Swipe never one)
      keep[i] = ko || quick || SPARES.has(m.name); // (one to finish it, or a quick one: kept as it is, not turned signature; False Swipe never rises: it's for leaving it standing)
      let sc = 100;
      if (e === 0) return sc - 10;
      // One that would fail now (Fake Out past its first turn, Dream Eater on one awake, Focus Punch
      // about to be hit, Poltergeist on one holding nothing: abilities.js moveFails): −10, as nothing.
      if (how.fails?.(m)) return sc - 10;
      // A counter (Counter, Mirror Coat) with nothing to return (`how.dmgOf`: the other won't hit it first that way): nothing.
      if (COUNTER[m.name] && !(dmg[i] > 0)) return sc - 10;
      // Catching: never a one-hit KO or a self-KO. Else a self-KO only to finish it or as its last act
      // (a third of its health or less), as the games' AI; a one-hit KO never "finishes" (30%).
      if (drastic(m) && how.catching) return sc - 10;
      if (SELF_KO.has(m.name) && !ko && selfHp > 1 / 3) return sc - 10;
      // One that costs half its health (Steel Beam, Mind Blown, Chloroblast: HALF_COST), at half or
      // less: it knocks itself out, so only to finish it, and never catching.
      if (HALF_COST.has(m.name) && selfHp <= 0.5 && (how.catching || !ko)) return sc - 10;
      if (m.name === "Snore" && how.selfStatus === "slp") sc += 5; // (asleep: its only move)
      if (m.name === "Fake Out" && how.fails) sc += 2; // (its first turn out, so it can't fail: a sure flinch, as the games' AI)
      if (how.catching) { keep[i] = true; if (over(m)) sc -= 10; } // (catching, none rises: a top move could knock it out)
      else if (ko) sc += quick ? 6 : 4;
      if (dmg[i] < best) sc -= 1;
      if (e >= 4) { if (rnd() < 0.3125) sc += 2; } else if (e > 1 && rnd() < 0.61) sc += 1;
      if (e < 1 && rnd() < 0.75) sc -= 1;
      if ((m.name === "Sucker Punch" || m.name === "Thunderclap") && !ko && rnd() < 0.8) sc -= 2;
      if (quick && how.slower && how.threatened) sc += 5;
      // One that costs its next turn (Giga Impact, Hyper Beam: RECHARGE), as the games' AI: to
      // finish it, not otherwise (−2: another does nearly as much without the rest).
      if (RECHARGE.includes(m.name) && !ko) sc -= 2;
      // A two-turn move (Solar Beam out of the sun, Shadow Force: abilities.js charges): −2, a turn with no hit.
      if (charges(m.name, how.weather)) sc -= 2;
      // A draining move (Drain Punch, Giga Drain) at half its health or less, not much weaker than
      // its best (60%): +2, as the newer games' AI (pokeemerald-expansion) heals as it hits.
      if (DRAIN[m.name] && (how.selfHp ?? 1) <= DRAIN_AT && dmg[i] >= best * 0.6) sc += 2;
      // A self-KO: never when another of its moves knocks it out as well (−5: that one, and it stays
      // up); as its last act (not finishing it), a coin flip, as pokeemerald's AI rolls for it.
      if (SELF_KO.has(m.name)) { if (plainKO) sc -= 5; else if (!ko) sc += rnd() < 0.5 ? 1 : -1; }
      return sc;
    });
    const top = Math.max(...score);
    weights = score.map((sc) => (sc === top ? 1 : 0));
    how = { ...how, keep };
  } else if (how.random) weights = set.map(() => 1);
  else weights = set.map((m) => (m.status || drastic(m) || COUNTER[m.name] || how.fails?.(m) ? 0 : exp(m) ** PICK_SHARP)); // what it'd do, times how sure it is to hit (no setup: that's the AI's)
  const total = weights.reduce((x, y) => x + y, 0);
  let r = rnd() * total, k = 0;
  // (None weighed, every one doing nothing: the first that is neither drastic nor failing, if any.)
  if (total > 0) { while (k < set.length - 1 && r >= weights[k]) { r -= weights[k]; k++; } } else k = Math.max(0, set.findIndex((m) => !drastic(m) && !how.fails?.(m)));
  const base = set[k];
  // A setup move: no damage, its stats up (main.js, spar.js).
  if (base.status) {
    const missRate = base.inflict ? missOf(base.name) : 0;
    return { type: base.type, name: base.name, status: true, stages: base.stages, ...(base.inflict ? { inflict: base.inflict } : {}), ...(base.utility ? { utility: true } : {}), physical: false, ultimate: false, crit: false, miss: !!missRate && rnd() < missRate, stab: false, power: 0, mul: 0, eff: 1, missRate };
  }
  const ex = base.exclusive ? EXCLUSIVE[base.name] : null;
  const roll = rnd();
  // Its own move: itself (drawn as a signature move, but as sure to hit as any, and as physical as
  // it is); else 1 in 8 its type's signature move.
  // Risen (1 in 8): its type's strongest move (TOP_MOVE), sure to hit, a gift: Zap Cannon chosen
  // hits half the time, as the games'; an Electric move risen to it never misses.
  const fixed = isFixed(base.name); // (Super Fang: never rises, never a critical hit, no STAB: its damage is its own)
  // (One with a rule of its own, Fake Out, Explosion, Fly: never rises either, its rule kept.)
  const rises = !ex && !base.sig && !fixed && !isOdd(base.name) && !how.keep?.[k] && !forced.length && roll < ULTIMATE;
  const ultimate = !!ex || rises || !!base.sig; // (not one picked to finish it: Sucker Punch stays quick)
  const crit = !fixed && (ex?.crit === "always" || rnd() < (ex?.crit === "high" ? 1 / 8 : CRIT));
  const name = rises ? TOP_MOVE[base.type] : base.name;
  // Its accuracy, and a small target's dodging (weather.js sizeMiss): it hits only if both let it.
  const missRate = rises ? 0 : weatherMiss(name, how.weather);
  const miss = !rises && rnd() < 1 - (1 - missRate) * (1 - (sizeMiss(how.targetSize) ?? 0));
  // Its kind: its own move's (the games'); a type's signature move as the move it rose from (a
  // Fire Punch risen to Blast Burn hits with its Attack: drawn special, it fell to its weaker side).
  const physical = ex ? ex.physical : base.physical;
  // Judgment: its Plate's type (none: Normal); Arceus is that type: STAB.
  const ball = !rises && name === "Weather Ball" && WEATHER_BALL[how.weather]; // (Weather Ball in the weather: its type, twice as strong)
  const type = ex?.judgment ? judged : aura(name) || ball || base.type;
  let eff = how.targetTypes ? effectOnTypes(type, how.targetTypes) : effectOn(type, target);
  if (ex?.flying && eff === 0 && typesOf(target).includes("flying")) eff = 1; // Thousand Arrows: a Flying type no shield
  if (fixed && eff > 0) eff = 1; // (neither super effective nor resisted)
  const stab = !fixed && (own.includes(type) || !!ex?.judgment);
  return { type, name, physical, ultimate, ...(ex ? { exclusive: true } : {}), ...(name !== base.name ? { risen: true, base: base.name } : {}), ...(rises ? { dash: risenDash(name) } : {}), missRate, crit, miss, stab, power: powerOf(name) * (ball ? 2 : 1), mul: miss ? 0 : (crit ? CRIT_HIT : 1) * (stab ? STAB : 1) * weatherPower(name, how.weather) * (ex?.seBoost && eff > 1 ? 4 / 3 : 1) * (ex?.fickle && rnd() < 0.3 ? 2 : 1), eff };
}
