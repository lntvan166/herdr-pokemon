// Sparring, as a real (friendly) battle. Pure.
// Two of yours take turns with their moves (moves.js pickMove: their four, STAB, now and then a
// signature move; misses; crits), the damage as the games reckon it (trainer.js damage, without
// the strip's DAMAGE_SCALE: a knockout in one blow can happen, as in the games). Each starts at
// full health, the faster moving first; the first down loses, or after SPAR_TURNS each, the one with more left wins.
// Nobody is hurt for real.
import { EXTRA_SIDE } from "./more-moves.js";
import { SIG_SIDE } from "./sig-moves.js";
import { damage, moveHow, DAMAGE_SCALE, speedOf, typesOf as typesOfKey, hpRatio, gameDamage, statsFull } from "./trainer.js";
import { RECHARGE, CONFUSE } from "./move-stages.js";
import { pickMove, struggle, CRIT, PRIORITY, DRAIN, missOf, powerOf, movesetOf, foresight } from "./moves.js";
import { priorityOf, quickOf, pranksterFails, majestyStops, moldOff, weightNow, loafs, effectChance, stenchChance, sayName, onContact, roundEnd, loveSkip, drainSign, debrisIn, seenStatus, statusMoveAt, puppet, sheerDrops, shielded, statusEnd, changeStages, accRoll, flinchedUp, dancer, hitTypes, badDreams, locks, newSide, meet, speedMul, immuneTo, onHit, afterHit, endTurn, sturdyHolds, stageWords, selfHurt, quickClaw, leftovers, lockOf, BATTLE_ITEMS, stageBy, megaEvolve, suckerFails, knownImmune, slotsOf, CHOICE, canStatus, sleepTurns, statusSkip, confuseTurns, confusedTurn, CONFUSE_POWER, rampageAfter, forcedMove, lostTurn, chargeTurn, vanished, CHARGE, powerNow, afterLanded, heldItem, SPARES, LANDED_SAY, moveFails, FAIL_SAY, typesNow, LOSES_TYPE, COUNTER, counterShare, UTILITY, useUtility, blockedBy, WEATHER_TURNS, weightOf, fieldIn, fieldTick, setWeather, setTerrain, weatherIn, weatherFor, airLocked, terrainStops, grounded, topStat, orbStatus, keyNow, formIn, formMove, formEnd, formWeather, gulpAfter } from "./abilities.js";
import { battleBoost, sizeMiss } from "./weather.js";

export const SPAR_TURNS = 3; // rounds, each one move apiece, at most
export const SPAR_HIT = 1 / DAMAGE_SCALE; // the games' own numbers
const WX_HEAL = new Set(["rain-dish", "ice-body", "dry-skin"]); // (the round's end in the weather: its words, not Grassy Terrain's)

// Each move's side effect, as in the games: [what, chance]. par: paralysed (a turn lost 1 in 4, its
// Speed halved); brn: burned (1/16 of its health a turn, its physical moves halved); psn: poisoned
// (1/8 a turn); frz: frozen (no move till it thaws, 1 in 5 a turn); flinch: it loses its move this
// round (only if hit first); atk/def/spa/spd: that stat of the other falls a stage (abilities.js changeStages).
// (The games' other moves' from PokeAPI too, more-moves.js EXTRA_SIDE; these first.)
export const SIDE_EFFECTS = {
  ...EXTRA_SIDE,
  ...SIG_SIDE,
  "Body Slam": ["par", 0.3], "Thunder Punch": ["par", 0.1], "Thunderbolt": ["par", 0.1], "Thunder": ["par", 0.3],
  "Fire Punch": ["brn", 0.1], "Flamethrower": ["brn", 0.1],
  "Ice Punch": ["frz", 0.1], "Ice Beam": ["frz", 0.1], "Blizzard": ["frz", 0.1],
  "Poison Jab": ["psn", 0.3], "Sludge Bomb": ["psn", 0.3], "Gunk Shot": ["psn", 0.3],
  "Air Slash": ["flinch", 0.3], "Iron Head": ["flinch", 0.3], "Waterfall": ["flinch", 0.2], "Zen Headbutt": ["flinch", 0.2], "Dark Pulse": ["flinch", 0.2],
  "Crunch": ["def", 0.2], "Play Rough": ["atk", 0.1], "Moonblast": ["spa", 0.3],
  "Psychic": ["spd", 0.1], "Shadow Ball": ["spd", 0.2], "Bug Buzz": ["spd", 0.1], "Earth Power": ["spd", 0.1], "Energy Ball": ["spd", 0.1], "Flash Cannon": ["spd", 0.1],
  "Ember": ["brn", 0.1], "Flame Wheel": ["brn", 0.1], "Fire Blast": ["brn", 0.1], "Thunder Shock": ["par", 0.1], "Spark": ["par", 0.3],
  "Lick": ["par", 0.3], "Dragon Breath": ["par", 0.3], "Powder Snow": ["frz", 0.1], "Cross Poison": ["psn", 0.1], "Sludge Wave": ["psn", 0.1],
  "Icicle Crash": ["flinch", 0.3], "Rock Slide": ["flinch", 0.3], "Bite": ["flinch", 0.3], "Twister": ["flinch", 0.2],
  "Rock Smash": ["def", 0.5], "Iron Tail": ["def", 0.3], "Acid": ["spd", 0.1], "Focus Blast": ["spd", 0.1],
  "Mud Shot": ["spe", 1], "Bulldoze": ["spe", 1], "Struggle Bug": ["spa", 1], "Snarl": ["spa", 1],
  // Pokémon's own moves (moves.js EXCLUSIVE).
  "Sacred Fire": ["brn", 0.5], "Blue Flare": ["brn", 0.2], "Steam Eruption": ["brn", 0.3], "Pyro Ball": ["brn", 0.1],
  "Bolt Strike": ["par", 0.2], "Volt Tackle": ["par", 0.1], "Seed Flare": ["spd", 0.4],
};
export const STATUS_TEXT = { ...LANDED_SAY, gulp: "Hurt by Gulp Missile!", complete: "It became its Complete Forme!", wxHeal: "It restored a little HP!", wxHurt: "It was hurt by the sunlight!", sand: "Buffeted by the sandstorm!", grassy: "The grassy terrain healed it!", love: "It fell in love!", perish: "Both will faint in three turns!", perished: "Its perish count fell to 0!", disabled: "Its move was disabled!", cured: "Its status was cured!", debris: "Poison spikes were scattered!", absorb: "The poison spikes disappeared!", cnf: "It became confused!", fatigue: "Confused by fatigue!", par: "It's paralyzed!", brn: "It's burned!", psn: "It's poisoned!", frz: "It's frozen solid!", slp: "It fell asleep!", immune: "It doesn't affect it!", missed: "It missed!", atk: "Its Attack fell!", def: "Its Defense fell!", spa: "Its Sp. Atk fell!", spd: "Its Sp. Def fell!", spe: "Its Speed fell!",
  atkUp: "Its Attack rose!", defUp: "Its Defense rose!", spaUp: "Its Sp. Atk rose!", spdUp: "Its Sp. Def rose!", speUp: "Its Speed rose!" }; // (…Up: a drop Contrary turned round)
export const SKIP_TEXT = { loaf: "It's loafing around!", love: "It's immobilized by love!", par: "Fully paralyzed!", frz: "Frozen solid!", slp: "Fast asleep!", flinch: "It flinched!", wake: "It woke up!", thaw: "It thawed out!", recharge: "It must recharge!", cnf: "It hurt itself in its confusion!", snap: "It snapped out of its confusion!" };
export const TICK_TEXT = { brn: "Hurt by its burn!", psn: "Hurt by poison!", heal: "Poison Heal! It healed!" };
export const DRAIN_TEXT = { drain: "Its energy was drained!", ooze: "It sucked up the liquid ooze!" };
// Its own stages a move changed (turn.self "def:-1,spd:-1"): "Self: Def↓ SpD↓".
const SELF_TEXT = new Proxy({}, { get: (_, k) => `Self: ${stageWords(String(k).split(",").map((x) => { const [s, n] = x.split(":"); return [s, Number(n)]; }))}` });
export const RECOIL_TEXT = { "Recoil!": "Hurt by recoil!", "Crashed!": "It kept going and crashed!", "Life Orb": "Hurt by its Life Orb!", "Rocky Helmet": "Hurt by the Rocky Helmet!", "Shell Bell": "Its Shell Bell healed it!", Leftovers: "Its Leftovers healed it!", "It lost half its health!": "It lost half its health!", "It fainted!": "It fainted!",
  "Rough Skin": "Hurt by Rough Skin!", "Iron Barbs": "Hurt by Iron Barbs!", Aftermath: "Hurt by Aftermath!", "Innards Out": "Hurt by Innards Out!" };
// A setup move's words ("Swords Dance|atk:2" → "Swords Dance! Atk↑↑").
// A status move's ("Spore", no "|"): "Spore!".
const SETUP_TEXT = new Proxy({}, { get: (_, k) => { if (!String(k).includes("|")) return `${String(k)}!`; const [name, st = ""] = String(k).split("|"); const l = st ? st.split(",").map((x) => { const [a, n] = x.split(":"); return [a, Number(n)]; }) : []; return `${name}! ${l.length ? stageWords(l) : "Nothing more"}`; } });
// A two-turn move's charging turn ("Solar Beam" → "It took in sunlight!": abilities.js CHARGE).
const CHARGE_TEXT = new Proxy({}, { get: (_, k) => CHARGE[String(k)]?.say ?? "Charging!" });
export const NOTE_TEXT = { util: new Proxy({}, { get: (_, k) => String(k) }), fail: FAIL_SAY, charge: CHARGE_TEXT, skip: SKIP_TEXT, effect: STATUS_TEXT, tick: TICK_TEXT, drain: DRAIN_TEXT, self: SELF_TEXT, recoil: RECOIL_TEXT, setup: SETUP_TEXT };
// The games' status colours (paralysis yellow, burn red, poison purple, ice blue, sleep lavender); a stat's fall grey-blue.
export const STATUS_COLOR = { gulp: "#6890f0", complete: "#78c850", wxHeal: "#78c850", wxHurt: "#f08030", sand: "#b8a038", grassy: "#78c850", love: "#f080b0", perish: "#a070c0", perished: "#a070c0", disabled: "#a0a0a0", cured: "#78c850", debris: "#c060c0", absorb: "#c060c0", heal: "#78c850", ooze: "#c060c0", cnf: "#e070b0", fatigue: "#e070b0", slp: "#a8a8d8", par: "#f8d030", brn: "#f08030", psn: "#c060c0", frz: "#98d8d8", flinch: "#ffffff", atk: "#a0b8f0", def: "#a0b8f0", spa: "#a0b8f0", spd: "#a0b8f0", spe: "#a0b8f0", atkUp: "#f0a0a0", defUp: "#f0a0a0", spaUp: "#f0a0a0", spdUp: "#f0a0a0", speUp: "#f0a0a0", drain: "#78c850" };

// `A`, `B`: { key (fighter key), alpha?, shadow?, size?, nature?, effort? (effortOf), moves? (chosen), ab? (its ability,
// abilities.js: working as in a battle with a wild one) }; `boost(move)`: the
// weather's (main.js boosted). Round by round, the faster first (Speed: its nature and effort, halved
// paralysed); each round each moves once. Returns { turns, winner: "a"|"b", hp: { a, b } }, a turn
// being { by, move, dmg, hp (its target's after), effect?, drain? { hp: its own after } } when it
// moves, { by, skip } when it can't (paralysis, freezing, flinching, "recharge" after Giga Impact, "cnf"
// hurt in its confusion with `hp` its own after, "charge" a two-turn move's first turn with `charge`
// its name), with { tick: { kind, dmg, hp } }, `woke`/`thaw` (it woke up, thawed out, first), `rest` (Rest put it to sleep)
// when its burn or poison hurts it after. Each picks its move as the round starts; Ice Shard
// (PRIORITY) goes first whatever the Speed. Their abilities: `entry` { a, b } (ids) shown as they
// meet (Intimidate…); a turn's `abil` (ids) the ones that touched its hit, each once a spar.
// `statusStart` { a, b }: each one's status as it comes in (a friend's battle: one still out, asleep…; else null).
// `opts` (a friend's battle, lan.js): `hp` { a, b } each one's health as it comes in (else full),
// `rounds` the most rounds (else SPAR_TURNS), `stay` { a?, b? } one still out from the meeting before
// (a returned `stay` of its): as it was left, stages, status, lock, used item and all, and its coming-in
// abilities (Intimidate, its Mega's) not again; only the one coming in has those.
// The battle's own weather (Rain Dance, Sunny Day: abilities.js UTILITY): over `weather` (the strip's)
// for WEATHER_TURNS rounds, the round it's used one; a returned `stay.wx` ({ id, left }) carries it into
// the next meeting (a friend's battle: opts.stay.wx), so both sides reckon the same. Drizzle and the like
// set it as they come in, the Surges a terrain (`stay.terrain`, the same way): abilities.js fieldIn.
export function sparTurns(A, B, rnd = Math.random, boost = (m) => m, weather0 = null, opts = {}) {
  // (Its key and moves as its form changes in the battle, abilities.js formIn…: copies of its own.)
  A = { ...A }; B = { ...B };
  const key0 = { a: A.key, b: B.key }, moves0 = { a: A.moves, b: B.moves };
  let wx = opts?.stay?.wx?.id && opts.stay.wx.left > 0 ? { id: opts.stay.wx.id, left: opts.stay.wx.left } : null;
  let terrain = opts?.stay?.terrain?.id && opts.stay.terrain.left > 0 ? { id: opts.stay.terrain.id, left: opts.stay.terrain.left } : null; // (Electric Surge's…: as the weather)
  let weather = wx ? wx.id : weather0;
  // Its move's weather boost (`k` its side): none under Cloud Nine, Mega Sol's own sun, the battle's, else the strip's.
  const boostIn = (m, k) => (airLocked(ab.a, ab.b) ? m : ab[k]?.ab === "mega-sol" ? battleBoost(m, "sunny") : wx ? battleBoost(m, wx.id) : boost(m));
  const tr = () => terrain?.id ?? null;
  const side = { a: A, b: B }, hp = { a: opts?.hp?.a ?? 1, b: opts?.hp?.b ?? 1 };
  const maxRounds = opts?.rounds ?? SPAR_TURNS;
  const kept = (k) => opts?.stay?.[k] && JSON.parse(JSON.stringify(opts.stay[k]));
  const [ka, kb] = [kept("a"), kept("b")];
  const st = { a: ka?.st ?? { stage: {} }, b: kb?.st ?? { stage: {} } }; // status (its stages: on `ab`, abilities.js changeStages)
  const statusStart = { a: st.a.status ?? null, b: st.b.status ?? null }; // (one still out: asleep, burned… as it was left)
  const turns = [];
  // Their abilities: each one's side (stages of its own, as abilities.js keeps them).
  const dfs = (X) => { const s2 = statsFull(X.key); return [s2[2] ?? 70, s2[4] ?? 70]; }; // (its Defense and Sp. Def: the other's Download)
  const ab = { a: ka ? { ...ka.ab, hp: hp.a } : newSide(A.ab, hp.a, { item: A.held, nfe: A.nfe, dfs: dfs(A), gender: A.gender, top: topStat(statsFull(A.key)), key: A.key }), b: kb ? { ...kb.ab, hp: hp.b } : newSide(B.ab, hp.b, { item: B.held, nfe: B.nfe, dfs: dfs(B), gender: B.gender, top: topStat(statsFull(B.key)), key: B.key }) }; // (and what each holds; its gender: Cute Charm; its highest stat: Protosynthesis)
  // (One still out facing a new one: in love with the one before no more.)
  if (ka) ab.a.infatuated = false;
  if (kb) ab.b.infatuated = false;
  // Its form now (abilities.js keyNow: Zen Mode's, Imposter's the other's): its key, and its moves its own
  // (the species', named, as the form's would differ; Imposter: the other's, `ab.moves`).
  const reKey = (k) => {
    const f = ab[k].formKey ?? null;
    side[k].key = f ?? key0[k];
    side[k].moves = ab[k].moves ?? (f ? moves0[k] ?? movesetOf(key0[k]).map((m) => m.name) : moves0[k]);
  };
  reKey("a"); reKey("b");
  // How each is drawn as it changes (`looks` on a turn: { k, look, when: "move" | "hit" | "end" }, react.js duel).
  const lookWas = { a: ab.a.look ?? null, b: ab.b.look ?? null };
  const lookStart = { ...lookWas };
  const looked = (tn, when) => { if (!tn) return; for (const k of ["a", "b"]) { reKey(k); const l = ab[k].look ?? null; if (JSON.stringify(l) !== JSON.stringify(lookWas[k])) { lookWas[k] = l; tn.looks = [...(tn.looks ?? []), { k, look: l, when }]; } } };
  // Its types now (Arceus' Plate, Protean's, Burn Up's: abilities.js typesNow).
  const typesK = (k) => typesNow(ab[k], typesOfKey(side[k].key));
  // Toxic Debris' poison on the ground (a friend's battle: `stay.hz`, each side's): one coming in poisoned,
  // a grounded Poison type takes it up (abilities.js debrisIn).
  const hz = { a: !!opts?.stay?.hz?.a, b: !!opts?.stay?.hz?.b };
  for (const k of ["a", "b"]) {
    if (!hz[k] || (k === "a" ? ka : kb)) continue;
    const di = debrisIn({ ...ab[k], status: st[k].status ?? null }, typesK(k));
    if (di === "absorb") hz[k] = false; else if (di) st[k].status = statusStart[k] = di;
  }
  // (Forewarn, Anticipation: what each senses of the other's moves as it comes in, moves.js foresight.)
  const met = meet(ab.a, ab.b, ka ? "b" : kb ? "a" : null, { sense: { a: foresight(movesetOf(B.key, B.moves), typesK("a")), b: foresight(movesetOf(A.key, A.moves), typesK("b")) } });
  // Mega Evolved: in with its own ability (Intimidate), then its Mega's (`megaAb`), as the games'.
  for (const [k, o] of [["a", "b"], ["b", "a"]]) {
    if (k === "a" ? ka : kb) continue; // (already Mega Evolved, the meeting before)
    const m1 = megaEvolve(ab[k], ab[o], side[k].megaAb);
    met[k].push(...m1.a); met[o].push(...m1.b);
    if (m1.weather) met.weather = m1.weather; // (Mega Charizard Y's Drought)
    if (m1.terrain) met.terrain = m1.terrain;
    met.stages[k].push(...(m1.stages?.a ?? [])); met.stages[o].push(...(m1.stages?.b ?? []));
  }
  // The weather or terrain one brought in (Drizzle, Electric Surge: abilities.js fieldIn); strong winds gone with Delta Stream.
  ({ wx, terrain } = fieldIn({ wx, terrain }, { weather: met.weather, terrain: met.terrain }, ab.a, ab.b));
  // (Cloud Nine, Air Lock: no weather while it's in; Mega Sol its own sun: weatherFor.)
  const reWeather = () => { weather = weatherIn(wx, weather0, ab.a, ab.b); };
  reWeather();
  // Forms as they come in (abilities.js formIn: Imposter, Tera Shift, Schooling, Forecast…), the one coming in only.
  for (const [k, o] of [["a", "b"], ["b", "a"]]) {
    if (k === "a" ? ka : kb) continue;
    const fs = formIn(ab[k], ab[o], weather);
    if (ab[k].copied && !ab[k].moves) ab[k].moves = movesetOf(side[o].key, side[o].moves).map((m) => m.name); // (Imposter: the other's moves)
    met[k].push(...fs);
    reKey(k);
  }
  lookStart.a = lookWas.a = ab.a.look ?? null; lookStart.b = lookWas.b = ab.b.look ?? null;
  // Said once a spar for each side (keys tagged "a:", "b:": both with Intimidate, the second
  // was never said); the ids handed back untagged.
  const tag = (side, ks) => ks.map((k) => `${side}:${k}`);
  const shown = new Set([...tag("a", met.a), ...tag("b", met.b)]);
  const once = (keys) => [...new Set(keys)].filter((k) => k && !shown.has(k) && shown.add(k)).map((k) => k.slice(2));
  const speed = (k) => speedOf(side[k].key, side[k]) * speedMul({ ...ab[k], status: st[k].status ?? null }, weather, tr()); // (paralysed: half; Quick Feet ×1.5 instead)
  const other = (k) => (k === "a" ? "b" : "a");
  // What a move that can fail goes by (abilities.js moveFails): `k` the one using it, `o` its target;
  // `hurt` whether it's been hurt this round (or, guessing, whether the other will hurt it first).
  // (`took`: the other's hit on it this round, for a counter; left out guessing. Its health, ability and the weather: Recover, Rest, Rain Dance.)
  // (Comatose: asleep, as the other and its own moves see it: abilities.js seenStatus.)
  const failCtx = (k, o, hurt, took) => ({ firstTurn: !ab[k].out, hurt, ...(took !== undefined ? { took } : {}), selfHp: hp[k], selfAb: ab[k].ab, weather, terrain: tr(), selfGrounded: grounded(ab[k], typesNow(ab[k], typesOfKey(side[k].key))), targetStatus: seenStatus(ab[o], st[o].status ?? null), selfStatus: seenStatus(ab[k], st[k].status ?? null), targetItem: heldItem(ab[o]),
    used: ab[k].movesUsed ?? [], known: movesetOf(side[k].key, side[k].moves).map((m) => m.name), selfTypes: typesNow(ab[k], typesOfKey(side[k].key)), targetTypes: typesNow(ab[o], typesOfKey(side[o].key)),
    damp: ab[k].ab === "damp" || ab[o].ab === "damp" });
  // (Guessing: the other hurts it first unless it can't move, asleep, frozen, resting after Hyper Beam.)
  const willHurt = (o) => !["slp", "frz"].includes(st[o].status) && !ab[o].recharge;
  const over = () => hp.a <= 0 || hp.b <= 0;
  for (let round = 0; round < maxRounds && !over(); round++) {
    // Each picks its move, then the one with the quicker move (Ice Shard) or the faster goes first.
    // (One its target's ability makes nothing of, Levitate…, picked again: twice at most.)
    // (As the games' trainers: a move that knocks the other out now; a quick one first when slower.)
    const by = (to) => (to === "a" ? "b" : "a");
    ab.a.turns = (ab.a.turns ?? 0) + 1; ab.b.turns = (ab.b.turns ?? 0) + 1; // (its turns out, this one counted: Slow Start)
    reWeather(); // (a Cloud Nine traced, mummified away…)
    // (A fixed-damage one, Super Fang: its share as it is, of the other's health now: trainer.js fixedDamage.
    // `to`: the target's key; a mirror spar has the same one as A and B.)
    // (Its types and the other's as they are now: Arceus' Plate, Protean's, Burn Up's: abilities.js typesNow.)
    const dmgOf = (X, Y, to) => (m) => { const d = damage(X.key, Y.key, () => 0.5, { mul: typesNow(ab[by(to)], typesOfKey(X.key)).includes(m.type) ? 1.5 : 1, type: m.type, ...moveHow({ ...m, power: m.power ?? powerOf(m.name) }), targetHp: hp[to], ctx: { na: X.nature, nb: Y.nature, ea: X.effort, eb: Y.effort, ...((tt) => (tt ? { tt } : {}))(hitTypes(ab[by(to)], ab[to], typesOfKey(Y.key), m.type, weather)) } }); return d.fixed ? d.dmg : d.dmg * SPAR_HIT; };
    // Its moves' power as it can tell now (abilities.js powerNow: Facade burned, Brine on one low; moving
    // first or after by Speed and priority, Avalanche and the like hit first).
    const guess = (to, m) => { const me = by(to), pr = priorityOf(ab[me], m, hp[me]), later = pr < 0 || (pr === 0 && speed(to) > speed(me));
      return powerNow({ name: m.name, power: powerOf(m.name) }, { selfStatus: st[me].status ?? null, targetStatus: seenStatus(ab[to], st[to].status ?? null), selfHp: hp[me], targetHp: hp[to], selfItem: heldItem(ab[me]), targetItem: heldItem(ab[to]), first: !later, hurt: later, targetHurt: false, selfSpeed: speed(me), targetSpeed: speed(to), selfWeight: weightNow(ab[me], side[me].key), targetWeight: weightNow(ab[to], side[to].key) }); };
    // A counter's guess (Counter, Mirror Coat: abilities.js counterShare): the other's best hit of that
    // kind on it, returned, if that hit comes first and leaves it standing; else nothing.
    const counterGuess = (X, Y, to, m) => {
      const me = by(to), c = COUNTER[m.name], pr = priorityOf(ab[me], m, hp[me]);
      if (!willHurt(to) || !(pr < 0 || speed(to) > speed(me))) return 0;
      const best = Math.max(0, ...movesetOf(Y.key, Y.moves).filter((f) => !f.status && (!c.kind || (c.kind === "physical") === !!f.physical)).map(dmgOf(Y, X, me)));
      return best >= hp[me] ? 0 : counterShare(m.name, { dmg: best, physical: c.kind ? c.kind === "physical" : true }, hpRatio(X.key, Y.key));
    };
    const how = (X, Y, to) => ({ targetSize: Y.size, moves: X.moves, weather: weatherFor(ab[by(to)], weather), selfTypes: typesNow(ab[by(to)], typesOfKey(X.key)), held: ab[by(to)].item, ...(ab[to].typeAs || ab[to].lost ? { targetTypes: typesNow(ab[to], typesOfKey(Y.key)) } : {}), lock: lockOf(ab[by(to)]), last: ab[by(to)].last, disabled: ab[by(to)].disabled?.move, targetConfused: ab[to].confused ?? 0, immune: (m) => knownImmune(ab[to], m, slotsOf(parseInt(side[to].key, 10)), { ...ab[by(to)], hp: hp[by(to)] }, { terrain: tr(), defTypes: typesK(to) }), prio: (m) => priorityOf(ab[by(to)], m, hp[by(to)]), ai: true, stages: ab[by(to)].st, selfHp: hp[by(to)], first: round === 0, selfStatus: st[by(to)].status ?? null,
      fails: (m) => moveFails(m, failCtx(by(to), to, priorityOf(ab[by(to)], m, hp[by(to)]) < 0 && willHurt(to))), targetStatus: st[to].status ?? null, dmgOf: (m) => (COUNTER[m.name] ? counterGuess(X, Y, to, m) : dmgOf(X, Y, to)({ ...m, power: guess(to, m) })), targetHp: hp[to], slower: speed(to) > speed(by(to)),
      selfAb: ab[by(to)].ab, protectRun: ab[by(to)].protectRun ?? 0, foeIdle: !willHurt(to), foeLast: movesetOf(Y.key, Y.moves).find((m) => m.name === ab[to].last) ?? null,
      threatened: movesetOf(Y.key, Y.moves).some((m) => !m.status && dmgOf(Y, X, by(to))(m) >= hp[by(to)]), foeBest: Math.max(0, ...movesetOf(Y.key, Y.moves).filter((m) => !m.status).map(dmgOf(Y, X, by(to)))) });
    // Resting after Giga Impact (RECHARGE): no move. Held to one (a rampage: abilities.js forcedMove): that one.
    const pick = (X, Y, to) => {
      if (ab[by(to)].recharge) return { name: "", type: "normal", status: true, stages: [], resting: true };
      const force = forcedMove(ab[by(to)]);
      const me = by(to);
      if (force) { const m = boostIn(pickMove(X.key, Y.key, rnd, { ...how(X, Y, to), force }), me); if (m.name === force || m.struggle) return m; } // (its move disabled: Struggle, the rampage over)
      let m = boostIn(pickMove(X.key, Y.key, rnd, how(X, Y, to)), me); for (let n = 0; n < 2 && how(X, Y, to).immune(m); n++) m = boostIn(pickMove(X.key, Y.key, rnd, how(X, Y, to)), me); return m; };
    const moves = { a: pick(A, B, "b"), b: pick(B, A, "a") };
    // (Prankster, Gale Wings, Triage: abilities.js priorityOf; Quick Claw, Quick Draw, Stall: quickOf.)
    const pr = { a: priorityOf(ab.a, moves.a, hp.a), b: priorityOf(ab.b, moves.b, hp.b) };
    const pa = pr.a + quickOf(ab.a, moves.a, rnd), pb = pr.b + quickOf(ab.b, moves.b, rnd), sa = speed("a"), sb = speed("b");
    const first = pa !== pb ? (pa > pb ? "a" : "b") : sa > sb ? "a" : sb > sa ? "b" : rnd() < 0.5 ? "a" : "b";
    let flinched = false;
    const hurtBy = { a: false, b: false }, hp0 = { ...hp };
    const took = { a: null, b: null }; // (the other's hit on it this round: { dmg, physical }, for a counter) // (hit by the other this round: Avalanche; hurt at all this round: Assurance)
    const roundSaid = []; // (abilities said with the round's last turn: Steadfast's)
    let ionDeluge = false; // (Plasma Fists landed this turn: the Normal moves after it are Electric, as the games' Ion Deluge)
    for (const by of [first, other(first)]) {
      let undo = null; // (Mold Breaker: the other's ability set aside while its move goes, abilities.js moldOff)
      const ti = turns.length, tl = {}, formSaid = []; // (its form's changes this turn: given to its turn as it's done)
      try {
      if (over()) break;
      const to = other(by), me = st[by];
      if (ionDeluge && moves[by].type === "normal") moves[by] = { ...moves[by], type: "electric" };
      // A rampage (Outrage) held till it moves: a turn lost ends it (abilities.js lostTurn).
      const kept0 = { rampage: ab[by].rampage ?? null, charging: ab[by].charging ?? null };
      lostTurn(ab[by]);
      // Resting after Giga Impact, Blast Burn (RECHARGE): this turn lost.
      if (ab[by].recharge) { ab[by].recharge = false; turns.push({ by, skip: "recharge" }); continue; }
      // Asleep (abilities.js statusSkip): its turns counted down, no roll; it wakes and moves.
      // (As the wild fights, main.js: sleep, a freeze, paralysis, then a flinch, then its confusion.)
      let woke = false;
      // (Snore: used asleep, as the games'; it stays asleep.)
      if (me.status === "slp") { if (statusSkip(me, rnd, ab[by].ab) === "slp") { if (moves[by].name !== "Snore") { turns.push({ by, skip: "slp" }); continue; } } else { woke = true; if (ab[by].ab === "early-bird") roundSaid.push(`${by}:early-bird`); } } // (Early Bird: its sleep counted down twice as fast)
      let thaw = false; // (thawed out: said first too, its FRZ tag gone)
      if (me.status === "frz") { if (rnd() < 0.2) { me.status = null; thaw = true; } else { turns.push({ by, skip: "frz" }); continue; } }
      // Truant: every other turn, loafing (abilities.js loafs).
      if (loafs(ab[by])) { turns.push({ by, skip: "loaf", ...(woke ? { woke } : {}), ...(thaw ? { thaw } : {}) }); roundSaid.push(`${by}:truant`); continue; }
      if (me.status === "par" && rnd() < 0.25) { turns.push({ by, skip: "par" }); continue; }
      const wk = { ...(woke ? { woke } : {}), ...(thaw ? { thaw } : {}) };
      if (by !== first && flinched) { turns.push({ by, skip: "flinch", ...wk }); const fs = []; roundSaid.push(...tag(by, flinchedUp(ab[by], ab[to], fs)), ...tag(to, fs)); continue; } // (Steadfast: Speed +1, said as the round ends)
      // Confused (abilities.js confusedTurn): 1 in 3 it hits itself instead (a typeless 40, physical,
      // its Attack on its own Defense); its last turn, it snaps out and moves.
      const cf = confusedTurn(ab[by], rnd);
      if (cf === "hurt") {
        const X = side[by];
        hp[by] = Math.max(0, hp[by] - gameDamage(X.key, X.key, CONFUSE_POWER, true, 1, rnd(), { na: X.nature, ea: X.effort, nb: X.nature, eb: X.effort }) * SPAR_HIT);
        turns.push({ by, skip: "cnf", hp: hp[by], ...wk });
        continue;
      }
      // Infatuated (Cute Charm): one time in two its move lost (abilities.js loveSkip).
      if (loveSkip(ab[by], rnd)) { turns.push({ by, skip: "love", ...wk, ...(cf === "end" ? { snap: true } : {}) }); continue; }
      Object.assign(ab[by], kept0); // (it moves: still held)
      // Its move disabled since it was chosen: it can't be used, Struggle in its place (as the games).
      if (ab[by].disabled && !moves[by].struggle && !moves[by].resting && (moves[by].base ?? moves[by].name) === ab[by].disabled.move) moves[by] = boostIn(struggle(rnd() < CRIT), by);
      undo = moldOff(ab[by], ab[to], moves[by]);
      const snap = cf === "end"; // (said before its move, as a woken one's)
      const pre = { ...wk, ...(snap ? { snap } : {}) };
      const att = side[by], def = side[to];
      // Stance Change: Blade as it uses a damaging move (abilities.js formMove), drawn so from then.
      const fm = formMove(ab[by], moves[by]);
      if (fm.length) { formSaid.push(...tag(by, fm)); looked(tl, "move"); }
      ab[by].last = moves[by].name; // (Gigaton Hammer: not again next turn, moves.js NO_REPEAT)
      if (!UTILITY[moves[by].name]?.protect) ab[by].protectRun = 0; // (Protect again in a row: less likely, abilities.js useUtility)
      if (!moves[by].resting && !(ab[by].movesUsed ?? []).includes(moves[by].name)) ab[by].movesUsed = [...(ab[by].movesUsed ?? []), moves[by].name]; // (Last Resort's count)
      // A two-turn move (Solar Beam: abilities.js chargeTurn): this turn charging, its words; the hit next.
      if (!moves[by].status && chargeTurn(ab[by], moves[by], weatherFor(ab[by], weather))) { turns.push({ by, skip: "charge", charge: moves[by].name, ...pre }); continue; }
      // The other out of reach (Shadow Force charging): its move misses.
      if (vanished(ab[to], moves[by])) moves[by] = { ...moves[by], miss: true, mul: 0, vanished: true }; // (No Guard alone still hits it; Earthquake reaches one underground)
      // One that fails as the games' (abilities.js moveFails: Fake Out past its first turn, Focus Punch
      // hurt first, Dream Eater on one awake, Damp…): no blow, "But it failed!" (`failed`: why).
      const why = moveFails(moves[by], failCtx(by, to, hurtBy[by], took[by]));
      if (why) { if (UTILITY[moves[by].name]?.protect) ab[by].protectRun = 0; turns.push({ by, move: { ...moves[by], miss: true, eff: 1, failed: why }, dmg: 0, hp: hp[to], ...pre }); continue; }
      // A status move with a rule of its own (abilities.js useUtility): Recover's health back, Rest asleep
      // and healed, Protect up for the round, Rain Dance the battle's weather; said over it (`util`).
      if (moves[by].utility) {
        const m = moves[by], u = useUtility(ab[by], m, { hp: hp[by], weather }, rnd);
        if (locks(ab[by]) && !ab[by].locked) ab[by].locked = m.name;
        const turn = { by, move: { ...m }, dmg: 0, hp: hp[to], util: u.say, ...pre };
        if (u.heal > 0) { hp[by] = Math.min(1, hp[by] + u.heal); turn.heal = { hp: hp[by] }; }
        if (u.rest) { me.status = "slp"; me.sleep = 2; turn.rest = true; }
        if (u.protect) ab[by].protecting = true;
        if (u.weather) { wx = setWeather(wx, u.weather); reWeather(); turn.weather = u.weather; for (const k of ["a", "b"]) formSaid.push(...tag(k, formWeather(ab[k], weather))); looked(turn, "end"); } // (Forecast: Castform's form at once)
        turns.push(turn);
        continue;
      }
      // The other's Protect up (abilities.js blockedBy): a move aimed at it stops; a crash, Steel Beam's
      // half, a self-KO all the same (as the games': abilities.js selfHurt, a miss).
      // Queenly Majesty, Dazzling, Armor Tail: its priority move at it fails (abilities.js majestyStops).
      const mj = majestyStops(ab[to], ab[by], moves[by], pr[by]);
      if (mj) { ab[to].revealed = true; turns.push({ by, move: { ...moves[by], miss: true, eff: 1, failed: "majesty" }, dmg: 0, hp: hp[to], ...pre, abil: once(tag(to, [mj])) }); continue; }
      // Psychic Terrain: its priority move at one on the ground fails (abilities.js terrainStops).
      if (terrainStops(ab[to], typesK(to), ab[by], moves[by], tr(), pr[by])) { turns.push({ by, move: { ...moves[by], miss: true, eff: 1, failed: "psychic" }, dmg: 0, hp: hp[to], ...pre }); continue; }
      if (blockedBy(ab[to], moves[by], ab[by])) {
        const turn = { by, move: { ...moves[by], miss: true, eff: 1, failed: "protect" }, dmg: 0, hp: hp[to], ...pre };
        const cost = moves[by].status ? { hurt: 0 } : selfHurt(ab[by], moves[by], { miss: true, mul: 0 }, 0, 1, ab[to]);
        if (cost.hurt > 0) { hp[by] = Math.max(0, hp[by] - cost.hurt); turn.recoil = { word: cost.word || "Recoil!", hp: hp[by] }; }
        turns.push(turn);
        continue;
      }
      // A status move (Spore, Thunder Wave, Confuse Ray): no blow; the other given its status (or
      // missed, or spared: a Grass type and a powder, Insomnia, Own Tempo…), said over it.
      if (moves[by].status && moves[by].inflict) {
        const m0 = moves[by], what = m0.inflict;
        if (locks(ab[by]) && !ab[by].locked) ab[by].locked = m0.name;
        // (Its accuracy as the abilities make it: Wonder Skin, Victory Star, Sand Veil…: abilities.js accRoll.)
        // (Prankster's on a Dark type: nothing, before any roll: abilities.js pranksterFails.)
        const pf = pranksterFails(ab[by], m0, typesK(to));
        const ar = pf ? { miss: false, att: [], def: [] } : accRoll(ab[by], ab[to], m0, { weather, missRate: m0.missRate }, rnd), m = { ...m0, miss: ar.miss };
        const turn = { by, move: { ...m }, dmg: 0, hp: hp[to], ...pre };
        const arSaid = once([...tag(by, ar.att), ...tag(to, ar.def)]);
        if (arSaid.length) turn.abil = arSaid;
        // Good as Gold: nothing; Magic Bounce: back on its user, as the games' (abilities.js statusMoveAt).
        const at = statusMoveAt(ab[to], m0);
        if (at) { ab[to].revealed = true; turn.abil = [...(turn.abil ?? []), ...once(tag(to, [at === "bounce" ? "magic-bounce" : "good-as-gold"]))]; }
        // (Given: by `u` to `t`; Corrosion poisons a Poison or Steel type, Leaf Guard none in the sun, Poison Puppeteer confuses one it poisons.)
        const give = (u, t) => {
          if (!canStatus({ ...ab[t], status: st[t].status ?? null }, what, typesK(t), m.name, { weather, by: ab[u], terrain: tr() })) return "immune";
          if (what === "cnf") ab[t].confused = confuseTurns(rnd); else st[t].status = what;
          if (what === "slp") st[t].sleep = sleepTurns(rnd);
          if (puppet(ab[u], ab[t], what, rnd)) turn.effect2 = "cnf";
          return what;
        };
        if (at === "gold") turn.effect = "immune";
        else if (at === "bounce") { if (!accRoll(ab[to], ab[by], m0, { weather, missRate: m0.missRate }, rnd, !!m0.miss).miss) turn.userEffect = give(to, by); else turn.userEffect = "missed"; }
        else if (pf) turn.effect = "immune";
        else if (!m.miss) turn.effect = give(by, to);
        turns.push(turn);
        continue;
      }
      // A setup move (Swords Dance): no blow, its own stages up (abilities.js stageBy), said over it.
      if (moves[by].status) {
        const out = [];
        const sd = [];
        for (const [stat, n] of moves[by].stages) { const x = stageBy(ab[by], stat, n, out, { by: "self", foe: ab[to] }); sd.push(...tag(by, x.said), ...tag(to, x.foeSaid)); }
        if (locks(ab[by]) && !ab[by].locked) ab[by].locked = moves[by].name; // (locked in it, as any move)
        const turn = { by, move: { ...moves[by] }, dmg: 0, hp: hp[to], setup: out.map(([s2, n]) => `${s2}:${n}`).join(","), ...pre };
        // Dancer: the other dances it too (abilities.js dancer), its stages said over it (`self`).
        const dn = hp[to] > 0 ? dancer(ab[to], moves[by], ab[by]) : null;
        if (dn) { sd.push(...tag(to, dn.said), ...tag(by, dn.foeSaid)); if (dn.out.length) turn.danced = dn.out.map(([s2, n]) => `${s2}:${n}`).join(","); }
        const sdSaid = once(sd);
        if (sdSaid.length) turn.abil = sdSaid;
        turns.push(turn);
        continue;
      }
      // Sucker Punch: it fails unless the other's about to attack (abilities.js suckerFails).
      if (suckerFails(moves[by], moves[to], by !== first)) { turns.push({ by, move: { ...moves[by], miss: true, eff: 1 }, dmg: 0, hp: hp[to], ...pre }); continue; }
      // Its power as the battle stands (abilities.js powerNow: Hex on one with a status, Facade burned,
      // Avalanche hit first, Bolt Beak moving first…).
      const pw = powerNow(moves[by], { selfStatus: me.status ?? null, targetStatus: st[to].status ?? null, selfHp: hp[by], targetHp: hp[to], selfItem: heldItem(ab[by]), targetItem: heldItem(ab[to]),
        first: by === first, hurt: hurtBy[by], targetHurt: hp[to] < hp0[to], selfSpeed: speed(by), targetSpeed: speed(to), selfWeight: weightNow(ab[by], att.key), targetWeight: weightNow(ab[to], def.key) }); // (Heavy Metal, Light Metal)
      // A counter: what it took this round, returned (abilities.js counterShare; trainer.js damage `returned`).
      const move0 = { ...moves[by], ...(pw !== moves[by].power ? { power: pw } : {}), ...(COUNTER[moves[by].name] ? { returned: counterShare(moves[by].name, took[by], hpRatio(att.key, def.key)) } : {}) };
      // Their abilities on this hit (abilities.js onHit): its type, a miss or not, ×, or nothing.
      ab[by].hp = hp[by]; ab[to].hp = hp[to];
      ab[by].status = st[by].status ?? null; ab[to].status = st[to].status ?? null; // (Guts, Toxic Boost, Merciless, Marvel Scale: each one's status, kept apart here)
      // (Analytic: moving second; no one switches in a spar: no Stakeout.)
      const r = onHit(ab[by], ab[to], move0, { weather, terrain: tr(), attTypes: typesK(by), defTypes: typesK(to), missRate: move0.missRate ?? missOf(move0.name), dodge: sizeMiss(def.size) ?? 0, last: by !== first }, rnd);
      if (r.form) looked(tl, "hit"); // (Disguise, Ice Face: Busted, Noice as the blow lands)
      const move = { ...move0, type: r.type, miss: r.miss, crit: r.crit };
      if (move.name === "Plasma Fists" && !move.miss) ionDeluge = true;
      const d = damage(att.key, def.key, rnd, { mul: r.mul, type: move.type, alphaAttacker: !!att.alpha, alphaTarget: !!def.alpha, shadowAttacker: !!att.shadow, shadowTarget: !!def.shadow,
        ...moveHow(move), targetHp: hp[to], ctx: { na: att.nature, nb: def.nature, ea: att.effort, eb: def.effort, ...((tt) => (tt ? { tt } : {}))(hitTypes(ab[by], ab[to], typesOfKey(def.key), move.type, weather)) } }); // (Protean: hit as the type it became; Burn Up: less the one it lost; Scrappy, Mind's Eye: a Ghost hit by Normal and Fighting)
      // (Stat stages: in r.mul, abilities.js onHit.) A burn halves its physical moves.
      const dmg = move.miss ? 0 : d.fixed ? d.dmg : d.dmg * SPAR_HIT * (me.status === "brn" && move.physical && move.name !== "Facade" ? 0.5 : 1); // (Facade: not halved; fixed damage, Super Fang: as it is)
      const dealt = Math.min(hp[to], dmg);
      const before = hp[to];
      hp[to] = Math.max(0, hp[to] - dmg);
      if (hp[to] <= 0 && SPARES.has(move.name)) hp[to] = 0.01; // (False Swipe: never a knock-out)
      if (dmg > 0) { hurtBy[to] = true; if (dealt > 0) took[to] = { dmg: dealt, physical: !!move.physical }; }
      const said = [...tag(by, r.said.att), ...tag(to, r.said.def)];
      const held = hp[to] <= 0 && sturdyHolds(ab[to], before);
      if (held) { hp[to] = 0.01; said.push(`${to}:${held}`); } // Sturdy, Focus Sash: it hangs on
      if (r.heal) hp[to] = Math.min(1, hp[to] + r.heal); // Water Absorb…: a quarter back
      if (r.chip) hp[to] = Math.max(0, hp[to] - r.chip); // (Disguise: an eighth lost, Busted)
      const after = afterHit(ab[by], ab[to], move, { ...r, fainted: hp[to] <= 0, before, after: hp[to], defTypes: typesK(to) }, r.type, rnd);
      said.push(...tag(by, after.att), ...tag(to, after.def));
      // Sand Spit's sandstorm, Seed Sower's Grassy Terrain (abilities.js afterHit `field`).
      if (after.field) { wx = setWeather(wx, after.field.weather); terrain = setTerrain(terrain, after.field.terrain); reWeather(); for (const k of ["a", "b"]) if (hp[k] > 0) formSaid.push(...tag(k, formWeather(ab[k], weather))); looked(tl, "hit"); }
      const turn = { by, move: { ...move, eff: d.eff }, dmg, hp: hp[to], ...pre };
      const typed = r.said.att.find((k) => k.startsWith("multitype:"));
      if (typed) turn.typeTo = typed.slice(10); // (the Legend Plate's Judgment: the type Arceus became, each time, for its sprite)
      if (after.stages?.att.length) turn.self = after.stages.att.map(([s, n]) => `${s}:${n}`).join(","); // (Close Combat: its own Def, SpD down)
      const named = once(said);
      if (named.length) turn.abil = named;
      // Giga Drain, Drain Punch, Draining Kiss: it heals by part of what it took (Liquid Ooze: hurt by it instead, abilities.js drainSign).
      const sg = DRAIN[move.name] && dealt > 0 ? drainSign(ab[by], ab[to]) : 0;
      if (sg > 0 && hp[by] < 1) { hp[by] = Math.min(1, hp[by] + dealt * DRAIN[move.name]); turn.drain = { hp: hp[by] }; }
      if (sg < 0) { hp[by] = Math.max(0, hp[by] - dealt * DRAIN[move.name]); turn.drain = { hp: hp[by], ooze: true }; turn.abil = [...(turn.abil ?? []), ...once(tag(to, ["liquid-ooze"]))]; }
      // Its recoil (Brave Bird: a third of what it dealt) or crash (High Jump Kick missed): abilities.js selfHurt.
      // (Life Orb, Rocky Helmet, Shell Bell too; the other's Rough Skin, Iron Barbs, Aftermath, Innards Out.)
      const cost = selfHurt(ab[by], move, r, dealt, hpRatio(def.key, att.key), ab[to], hp[to] <= 0);
      const CHIPS = ["rough-skin", "iron-barbs", "aftermath", "innards-out"];
      const costSaid = once([...tag(by, cost.said.filter((k) => !CHIPS.includes(k))), ...tag(to, cost.said.filter((k) => CHIPS.includes(k)))]);
      if (costSaid.length) turn.abil = [...(turn.abil ?? []), ...costSaid];
      if (cost.hurt !== 0) {
        hp[by] = Math.min(1, Math.max(0, hp[by] - cost.hurt));
        const why = cost.word || ["rocky-helmet", "life-orb", "shell-bell", ...CHIPS].map((k) => cost.said.includes(k) && (BATTLE_ITEMS[k] || sayName(k))).find(Boolean) || "Recoil!";
        turn.recoil = { word: why, hp: hp[by] };
      }
      // Its side effect (not on one already down, nor a status on one that has one).
      // (None with Sheer Force, none on Shield Dust: abilities.js sheerDrops, shielded.)
      const added = !sheerDrops(ab[by], move) && !shielded(ab[to]);
      const [what, chance] = added ? SIDE_EFFECTS[move.name] ?? [] : [];
      // (Serene Grace twice as likely, Parental Bond rolled twice: abilities.js effectChance.)
      if (!move.miss && hp[to] > 0 && d.eff > 0 && what && rnd() < effectChance(ab[by], move, chance)) {
        if (what === "flinch") { if (by === first && ab[to].ab !== "inner-focus") { flinched = true; } } // (Inner Focus: never)
        else if (["par", "brn", "psn", "frz"].includes(what)) {
          // (As a wild fight's: a Fire type never burned, Limber never paralysed, Leaf Guard in the sun…: abilities.js canStatus.)
          if (canStatus({ ...ab[to], status: st[to].status ?? null }, what, typesK(to), null, { weather, by: ab[by], terrain: tr() })) { st[to].status = what; turn.effect = what; if (puppet(ab[by], ab[to], what, rnd)) turn.effect2 = "cnf"; }
        }
        else {
          // A stat of the other's a stage down, as the games' (abilities.js changeStages: Clear Body,
          // Contrary, Mirror Armor, Defiant…); one turned round said as a rise; one sent back over its user.
          const x = changeStages(ab[to], [[what, -1]], { by: "other", foe: ab[by] });
          const got = x.out.find(([s2]) => s2 === what);
          if (got) turn.effect = got[1] < 0 ? what : `${what}Up`;
          if (x.foeOut.length) turn.self = [turn.self, x.foeOut.map(([s2, n]) => `${s2}:${n}`).join(",")].filter(Boolean).join(",");
          const xs = once([...tag(to, x.said), ...tag(by, x.foeSaid)]);
          if (xs.length) turn.abil = [...(turn.abil ?? []), ...xs];
        }
      }
      // Stench: a flinch 1 in 10 on a move with none of its own (abilities.js stenchChance).
      const sc = added ? stenchChance(ab[by], move, what) : 0;
      if (sc && !move.miss && hp[to] > 0 && d.eff > 0 && by === first && ab[to].ab !== "inner-focus" && rnd() < sc) { flinched = true; turn.abil = [...(turn.abil ?? []), ...once(tag(by, ["stench"]))]; }
      const landed = !move.miss && r.mul > 0 && d.eff > 0;
      if (landed && LOSES_TYPE[move.name]) ab[by].lost = LOSES_TYPE[move.name]; // (Burn Up: no longer Fire)
      // Confused by chance (Hurricane 3 in 10, Dynamic Punch always: move-stages.js CONFUSE).
      const cc = added ? CONFUSE[move.name] ?? 0 : 0;
      if (cc && landed && hp[to] > 0 && rnd() < effectChance(ab[by], move, cc) && canStatus(ab[to], "cnf", typesK(to), null, { terrain: tr() })) { ab[to].confused = confuseTurns(rnd); turn[turn.effect ? "effect2" : "effect"] = "cnf"; }
      // Touched, hit (abilities.js onContact): Static, Effect Spore, Cute Charm, Mummy, Perish Body, Cursed
      // Body, Spicy Spray, Toxic Debris on the one that hit; Poison Touch, Toxic Chain on the one hit.
      const oc = onContact(ab[by], ab[to], move, { landed, defDown: hp[to] <= 0, attTypes: typesK(by), defTypes: typesK(to), weather, terrain: tr(), rnd, attSt: st[by], defSt: st[to] });
      const more = [];
      // Gulp Missile: a quarter of its health (and its Defense down, or paralysed: the status above).
      if (oc.gulp) { hp[by] = Math.max(0, hp[by] - oc.gulp); more.push({ k: by, e: "gulp", hp: hp[by] }); }
      if (oc.gulpStages?.length) turn.self = [turn.self, oc.gulpStages.map(([s2, n]) => `${s2}:${n}`).join(",")].filter(Boolean).join(",");
      if (oc.attStatus) more.push({ k: by, e: oc.attStatus });
      if (oc.infatuated) more.push({ k: by, e: "love" });
      if (oc.disabled) more.push({ k: by, e: "disabled" });
      if (oc.perish) more.push({ k: by, e: "perish" });
      if (oc.debris) { hz[by] = true; more.push({ k: by, e: "debris" }); } // (on the ground its side's next comes in on)
      if (oc.defStatus) more.push({ k: to, e: oc.defStatus });
      if (oc.defCnf) more.push({ k: to, e: "cnf" });
      if (more.length) turn.more = more;
      const ocSaid = once([...tag(by, oc.said.att), ...tag(to, oc.said.def)]);
      if (ocSaid.length) turn.abil = [...(turn.abil ?? []), ...ocSaid];
      // Knock Off: its item gone; Wake-Up Slap wakes it, Smelling Salts cures it (abilities.js afterLanded).
      const al = landed && hp[to] > 0 ? afterLanded(move, ab[to], st[to]) : null;
      if (al === "knock") turn.knock = true; else if (al === "sticky") turn.abil = [...(turn.abil ?? []), ...once(tag(to, ["sticky-hold"]))]; else if (al) turn.cure = al;
      // Giga Impact, Blast Burn (RECHARGE): its next turn resting (not one risen to it, 1 in 8).
      if (RECHARGE.includes(move.name) && !move.risen && !move.miss) ab[by].recharge = true;
      ab[by].hp = hp[by]; gulpAfter(ab[by], move); // (Gulp Missile: Surf or Dive, its catch held)
      // Outrage (abilities.js rampageAfter): held to it 2 or 3 turns, then confused by fatigue.
      if (rampageAfter(ab[by], move, landed, rnd)) turn.fatigue = true;
      // Its own burn or poison, after it moves.
      // (As a wild fight's, abilities.js statusEnd: Magic Guard none, Poison Heal an eighth back, Heatproof a burn's halved.)
      if ((me.status === "brn" || me.status === "psn") && hp[by] > 0 && hp[to] > 0) {
        const e = statusEnd({ ...ab[by], status: me.status });
        if (e.delta < 0) { hp[by] = Math.max(0, hp[by] + e.delta); turn.tick = { kind: me.status, dmg: -e.delta, hp: hp[by] }; }
        else if (e.delta > 0 && hp[by] < 1) { hp[by] = Math.min(1, hp[by] + e.delta); turn.tick = { kind: "heal", dmg: 0, hp: hp[by] }; turn.abil = [...(turn.abil ?? []), ...once(tag(by, ["poison-heal"]))]; }
      }
      turns.push(turn);
      } finally {
        if (undo) undo();
        reKey("a"); reKey("b"); // (Minior's Core: its stats, no look of its own)
        const tn = turns[ti];
        if (tn && tl.looks) tn.looks = [...tl.looks, ...(tn.looks ?? [])];
        const fsd = tn ? once(formSaid) : [];
        if (fsd.length) tn.abil = [...fsd, ...(tn.abil ?? [])];
      }
    }
    // The round over: Speed Boost (said with the round's last turn).
    // Leftovers: a sixteenth back to each still up.
    const fed = [];
    // Shed Skin, Hydration: its status gone; Cursed Body's disable a round less; Perish Body's count (abilities.js roundEnd).
    for (const k of ["a", "b"]) {
      if (hp[k] <= 0) continue;
      ab[k].hp = hp[k];
      const re = roundEnd(ab[k], weather, rnd, st[k], { terrain: tr(), types: typesK(k) }), last = turns.at(-1);
      fed.push(...tag(k, re.said));
      // Rain Dish, Ice Body, Dry Skin, Solar Power; Grassy Terrain (abilities.js roundEnd `hp`).
      // (A sandstorm's sixteenth first: abilities.js sandChip.)
      if (re.hp && last) { hp[k] = Math.min(1, Math.max(0, hp[k] + re.hp)); ab[k].hp = hp[k]; last.ends = [...(last.ends ?? []), { k, e: re.sand ? "sand" : re.hp < 0 ? "wxHurt" : re.grassy && !re.said.some((x) => WX_HEAL.has(x)) ? "grassy" : "wxHeal", hp: hp[k] }]; }
      if (hp[k] <= 0) continue;
      if (re.cured && last) last.ends = [...(last.ends ?? []), { k, e: "cured" }];
      if (re.perished) { hp[k] = 0; ab[k].hp = 0; if (last) last.ends = [...(last.ends ?? []), { k, e: "perished", hp: 0 }]; }
    }
    for (const k of ["a", "b"]) { ab[k].hp = hp[k]; const l = hp[k] > 0 ? leftovers(ab[k]) : 0; if (l) { hp[k] += l; fed.push(`${k}:leftovers`); turns.at(-1) && (turns.at(-1).left = { ...(turns.at(-1).left ?? {}), [k]: hp[k] }); } }
    // Bad Dreams: the other asleep an eighth down (shown with the round's last turn, as Leftovers).
    for (const k of ["a", "b"]) {
      const o = other(k), bd = hp[k] > 0 && hp[o] > 0 ? badDreams(ab[k], { status: st[o].status, ab: ab[o].ab }) : 0;
      if (bd) { hp[o] = Math.max(0, hp[o] - bd); ab[o].hp = hp[o]; fed.push(`${k}:bad-dreams`); turns.at(-1) && (turns.at(-1).left = { ...(turns.at(-1).left ?? {}), [o]: hp[o] }); }
    }
    // A Flame Orb or Toxic Orb: its holder burned or poisoned as the round ends, if it can be (abilities.js orbStatus).
    for (const k of ["a", "b"]) {
      const o = hp[k] > 0 && !st[k].status ? orbStatus({ ...ab[k], status: null }, typesK(k), weather, tr()) : null, last = turns.at(-1);
      if (o) { st[k].status = o; if (last) last.ends = [...(last.ends ?? []), { k, e: o }]; }
    }
    // Their forms as the round ends (abilities.js formEnd: Zen Mode, Schooling, Hunger Switch, Power Construct…).
    for (const k of ["a", "b"]) {
      if (over()) break; // (both still up: the battle's over else)
      ab[k].hp = hp[k];
      const fe = formEnd(ab[k], weather), last = turns.at(-1);
      fed.push(...tag(k, fe.said));
      if (fe.hp !== undefined) { hp[k] = fe.hp; if (last) last.ends = [...(last.ends ?? []), { k, e: "complete", hp: hp[k] }]; } // (Complete: its health's share up)
    }
    looked(turns.at(-1), "end");
    const ea = [], eb = []; // (the other's Opportunist, copying a Speed Boost or Moody rise)
    const boosted = once([...tag("a", hp.a > 0 ? endTurn(ab.a, rnd, ab.b, eb) : []), ...tag("b", hp.b > 0 ? endTurn(ab.b, rnd, ab.a, ea) : []), ...tag("a", ea), ...tag("b", eb), ...fed, ...roundSaid]);
    ab.a.out = (ab.a.out ?? 0) + 1; ab.b.out = (ab.b.out ?? 0) + 1; // (its turns out: Fake Out only on its first)
    ab.a.protecting = ab.b.protecting = false; // (Protect: this round only)
    wx = fieldTick(wx); terrain = fieldTick(terrain); // (the battle's weather and terrain, a round less; over: the strip's again)
    reWeather();
    const last = turns.at(-1);
    if (boosted.length && last) last.abil = [...(last.abil ?? []), ...boosted];
  }
  const first = speedOf(A.key, A) >= speedOf(B.key, B) ? "a" : "b";
  const winner = hp.a === hp.b ? first : hp.a > hp.b ? "a" : "b";
  return { turns, winner, hp, entry: { a: met.a, b: met.b }, entryStages: met.stages, statusStart, ...(lookStart.a || lookStart.b ? { lookStart } : {}), // (lookStart: how each is drawn as it comes in, Imposter's the other) // (entryStages: Intimidate's Atk −1 on each; statusStart: each one's status as it came in)
    stay: { a: { st: st.a, ab: ab.a }, b: { st: st.b, ab: ab.b }, wx: wx ? { ...wx } : null, ...(terrain ? { terrain: { ...terrain } } : {}), ...(hz.a || hz.b ? { hz: { ...hz } } : {}) } }; // (each as it's left, for winner stays; the battle's weather and terrain; Toxic Debris' poison on each side)
}

// The record between two, today's only: { day, pairs: { "<who>|<who>": [wins of the first, of the
// second] } } (sorted), MAX_RECORDS pairs at most. `who`: one Pokémon on one pane (whoOf: an
// agent that changes its Pokémon starts a new record, its old one's isn't carried over). From
// `who`'s side: [won, lost]; another day's (or the old shape's) counts as none.
export const MAX_RECORDS = 300;
export const whoOf = (pane, pick) => `${pane}#${pick?.dex ?? 0}${pick?.form ? `-${pick.form}` : ""}`;
const pairKey = (x, y) => (x < y ? `${x}|${y}` : `${y}|${x}`);
const todays = (records, day) => (records?.day === day && records.pairs && typeof records.pairs === "object" ? records.pairs : {});
export function recordOf(records, who, other, day) {
  const r = todays(records, day)[pairKey(who, other)];
  if (!Array.isArray(r)) return [0, 0];
  return who < other ? [r[0] ?? 0, r[1] ?? 0] : [r[1] ?? 0, r[0] ?? 0];
}
export function withResult(records, winner, loser, day) {
  const key = pairKey(winner, loser);
  const pairs = todays(records, day);
  const r = Array.isArray(pairs[key]) ? [...pairs[key]] : [0, 0];
  r[winner < loser ? 0 : 1] = (r[winner < loser ? 0 : 1] ?? 0) + 1;
  const out = { ...pairs };
  delete out[key];
  out[key] = r; // the latest last
  const keys = Object.keys(out);
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_RECORDS))) delete out[k];
  return { day, pairs: out };
}
