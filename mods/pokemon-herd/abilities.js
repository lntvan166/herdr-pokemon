// Abilities, as the games have them. Pure.
// Each species has one or two abilities and maybe a hidden one (ability-data.js, from PokeAPI);
// each Pokémon has one: its slot (`pick.abil`: 0, 1, or 2 for the hidden one), kept as it evolves
// (a Charmander's Blaze is its Charizard's; a hidden one stays hidden). A wild one caught has one
// of its species' two; a raid boss, and an Alpha half the time, its hidden one (as Max Raids gave
// them); an egg takes its mother's slot 4 in 5, her hidden one 3 in 5 (the games' rule); one saved
// before abilities came is given one by its slot, so it never changes. An Ability Capsule swaps
// the two, an Ability Patch makes it the hidden one.
// In a battle (one of yours against a wild one, or a trainer's), each side's ability works as in
// the games: a hit made stronger or weaker or nothing at all (Levitate, Wonder Guard, Water
// Absorb…), who's faster (Swift Swim in the rain…), crits and accuracy, Sturdy, and stat stages
// that last while the two face each other (Intimidate, Moxie, Speed Boost, Justified…). One that
// needs what the mod has none of does nothing here (`works`). The weather and terrain abilities: the
// battle's field (fieldIn and the rest, below).
import { SELF_STAGES as GEN_SELF, RECOIL as GEN_RECOIL } from "./move-stages.js";
import { SIG_SELF, SIG_RECOIL, SIG_DRAIN } from "./sig-moves.js";
const SELF_STAGES = { ...GEN_SELF, ...SIG_SELF }, RECOIL = { ...GEN_RECOIL, ...SIG_RECOIL }; // (and the newer signature moves')
import { MEGA_ABILITIES, FORM_ABILITIES } from "./mega-abilities.js";
import { FIXED_MOVES, WEIGHT, MULTI_POWER } from "./more-moves.js";
import { validGender } from "./gender.js";
import { STATS } from "./base-stats.js";
import { SPECIES_ABILITIES, ABILITY_KEYS, ABILITY_NAMES, ABILITY_TEXTS, MOVE_FLAGS } from "./ability-data.js";

const INDEX = new Map(ABILITY_KEYS.map((k, i) => [k, i]));
const strHash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
// A regional form its own (`form`: Hisuian Arcanine's Rock Head, not Justified: mega-abilities.js
// FORM_ABILITIES), else its species'.
export const slotsOf = (dex, form = null) => {
  const f = form && FORM_ABILITIES[`${parseInt(dex, 10)}f${form}`];
  return f ? f.map((k) => (k ? INDEX.get(k) ?? 0 : 0)) : SPECIES_ABILITIES[parseInt(dex, 10)] ?? [0, 0, 0];
};
export const hasHidden = (dex, form = null) => slotsOf(dex, form)[2] > 0;

// Its slot (0, 1, 2): its own if its species has one there, else one by `slotKey` (its save slot).
export function abilSlot(pick, slotKey = "") {
  const s = slotsOf(pick?.dex, pick?.form);
  if ((pick?.abil === 0 || pick?.abil === 1 || pick?.abil === 2) && s[pick.abil]) return pick.abil;
  if (pick?.abil === 1 && !s[1]) return 0; // (one with one ability only: its first)
  return s[1] ? strHash(`${slotKey}:ability`) % 2 : 0;
}
// Its ability's id ("blaze"), or "" for one with none known.
export function abilityOf(pick, slotKey = "") {
  const s = slotsOf(pick?.dex, pick?.form);
  return ABILITY_KEYS[s[abilSlot(pick, slotKey)] || s[0]] ?? "";
}
// A Mega's own ability (mega-abilities.js: Mega Charizard X's Tough Claws), by its fighter key
// ("6mX"); null for one that isn't a Mega. In a battle it has it while Mega Evolved.
export const megaAbility = (key) => MEGA_ABILITIES[key] ?? null;
// (Legends: Z-A's Mega abilities, not in PokeAPI's list: their names and words here.)
const ZA_NAMES = { "mega-sol": "Mega Sol", dragonize: "Dragonize", "piercing-drill": "Piercing Drill", eelevate: "Eelevate", "spicy-spray": "Spicy Spray" };
const ZA_TEXTS = { "mega-sol": "The Pokémon's moves and Abilities work as if the weather were harsh sunlight, whatever the weather.", "spicy-spray": "If the Pokémon is hit by an attack, the attacker is burned.",
  dragonize: "Normal-type moves become Dragon-type moves. The power of those moves is boosted a little.",
  "piercing-drill": "When the Pokémon uses a contact move on a target that is protecting itself, the move goes through the protection, dealing a quarter of its damage.",
  eelevate: "By floating in the air, the Pokémon receives full immunity to all Ground-type moves." }; // (my words for the Z-A and Champions Megas' texts; Eelevate as Levitate, Champions')
export const abilityName = (key) => ABILITY_NAMES[INDEX.get(key)] ?? ZA_NAMES[key] ?? "";
export const abilityText = (key) => ABILITY_TEXTS[INDEX.get(key)] ?? ZA_TEXTS[key] ?? "";
export const isHidden = (pick, slotKey = "") => abilSlot(pick, slotKey) === 2;

// A wild one's gender with Cute Charm leading (`lead`: { ab, pick }): 2 in 3 the other gender to the
// lead's, as the games' (one of only one gender, a genderless one: as rolled, `g`).
export function charmGender(lead, g, dex, rnd = Math.random) {
  if (lead?.ab !== "cute-charm" || !g || (lead.pick?.gender !== "m" && lead.pick?.gender !== "f")) return g;
  const want = lead.pick.gender === "m" ? "f" : "m";
  return validGender(dex, want) && rnd() < 2 / 3 ? want : g;
}
// A wild one's slot: one of its two (`hidden`: its hidden one, if it has one).
export function rollAbil(dex, rnd = Math.random, hidden = false, form = null) {
  const s = slotsOf(dex, form);
  if (hidden && s[2]) return 2;
  return s[1] && rnd() < 0.5 ? 1 : 0;
}
// An egg's: its mother's slot 4 in 5 (else the other), her hidden one 3 in 5 (else one of the two).
export function eggAbil(babyDex, motherSlot, rnd = Math.random) {
  const s = slotsOf(babyDex);
  if (motherSlot === 2 && s[2] && rnd() < 0.6) return 2;
  if (motherSlot === 2) return rollAbil(babyDex, rnd);
  if (!s[1]) return 0;
  return rnd() < 0.8 ? motherSlot : 1 - motherSlot;
}

// ---- in battle -------------------------------------------------------------------------------
// The games' priority: +1 Quick Attack, Mach Punch, Aqua Jet…; +2 Extreme Speed (first even before
// those). (Grassy Glide's +1 in Grassy Terrain: not here.)
export const PRIORITY = { "Ice Shard": 1, "Sucker Punch": 1, "Quick Attack": 1, "Mach Punch": 1, "Bullet Punch": 1, "Aqua Jet": 1, "Shadow Sneak": 1,
  "Vacuum Wave": 1, "Accelerock": 1, "Water Shuriken": 1, "Thunderclap": 1, "Extreme Speed": 2, // (first whatever the Speed)
  "Fake Out": 3, "First Impression": 2, // (moves.js ODD: only on its first turn out, abilities.js moveFails)
  "Protect": 4, "Detect": 4, "Counter": -5, "Mirror Coat": -5, // (abilities.js UTILITY, COUNTER: first to shield, last to return a blow)
  "Vital Throw": -1, "Beak Blast": -3, "Focus Punch": -3, "Avalanche": -4, "Revenge": -4, "Circle Throw": -6, "Dragon Tail": -6 }; // (last whatever the Speed)
// ---- Power, priority and abilities set aside (Mold Breaker, Neutralizing Gas), as the games' (Gen 9) ----
// Its move's priority as its ability makes it: Prankster a status move +1, Gale Wings a Flying move +1
// at full health, Triage a healing one +3 (Recover, Rest and the like; a draining move). `hp`: its
// health now (else the side's).
const HEALS = (name) => !!UTILITY[name]?.heal || !!UTILITY[name]?.rest || !!DRAIN[name];
export function priorityOf(side, move, hp = side?.hp ?? 1) {
  const p = PRIORITY[move?.name] ?? 0;
  if (!move?.name) return p;
  if (side?.ab === "prankster" && move.status) return p + 1;
  if (side?.ab === "gale-wings" && move.type === "flying" && !move.status && hp >= 0.999) return p + 1;
  if (side?.ab === "triage" && HEALS(move.name)) return p + 3;
  return p;
}
// Within its priority (a half step, never past the next): Quick Claw one time in five, Quick Draw a
// damaging move three in ten, first; Stall, and Mycelium Might's status moves, last. Rolls only for
// one that has it.
export function quickOf(side, move, rnd = Math.random) {
  const q = quickClaw(side, rnd);
  if (q) return q;
  if (side?.ab === "quick-draw" && move && !move.status && rnd() < 0.3) return 0.5;
  if (side?.ab === "stall" || (side?.ab === "mycelium-might" && move?.status)) return -0.5;
  return 0;
}
// Prankster: its status move given (a status: Thunder Wave, Will-O-Wisp) does nothing to a Dark type.
export const pranksterFails = (att, move, defTypes = []) => att?.ab === "prankster" && !!move?.status && !!move.inflict && defTypes.includes("dark");
// Queenly Majesty, Dazzling, Armor Tail: a move of the other's with priority (`pr`, priorityOf) above
// 0 aimed at it (a blow, a status) fails. Its key, or "".
const MAJESTY = new Set(["queenly-majesty", "dazzling", "armor-tail"]);
export const majestyStops = (def, att, move, pr = priorityOf(att, move)) => (MAJESTY.has(def?.ab) && pr > 0 && !!move && !(move.status && !move.inflict) ? def.ab : "");
// Mold Breaker, Turboblaze, Teravolt (any move of its), Mycelium Might (its status moves): the
// target's ability, while its move goes, as none, if it's one that can be (the games' "breakable":
// Levitate, Sturdy, Multiscale, Wonder Guard, the absorbers, Shield Dust, Inner Focus, Clear Body…;
// never Full Metal Body, Shadow Shield, Prism Armor, nor one that answers a hit: Rough Skin, Static,
// Justified).
const MOLD = new Set(["mold-breaker", "turboblaze", "teravolt"]);
export const BREAKABLE = new Set(["aroma-veil", "battle-armor", "big-pecks", "bulletproof", "clear-body", "contrary", "damp", "dazzling", "disguise", "dry-skin",
  "filter", "flash-fire", "flower-gift", "flower-veil", "fluffy", "friend-guard", "fur-coat", "good-as-gold", "grass-pelt", "heatproof", "heavy-metal", "hyper-cutter",
  "ice-face", "ice-scales", "illuminate", "immunity", "inner-focus", "insomnia", "keen-eye", "leaf-guard", "levitate", "light-metal", "lightning-rod", "limber",
  "magic-bounce", "magma-armor", "marvel-scale", "minds-eye", "mirror-armor", "motor-drive", "multiscale", "oblivious", "overcoat", "own-tempo", "pastel-veil",
  "punk-rock", "purifying-salt", "queenly-majesty", "armor-tail", "sand-veil", "sap-sipper", "shell-armor", "shield-dust", "simple", "snow-cloak", "solid-rock",
  "soundproof", "sticky-hold", "storm-drain", "sturdy", "suction-cups", "sweet-veil", "tangled-feet", "telepathy", "thermal-exchange", "thick-fat", "unaware",
  "vital-spirit", "volt-absorb", "water-absorb", "water-bubble", "water-veil", "well-baked-body", "white-smoke", "wind-rider", "wonder-guard", "wonder-skin",
  "earth-eater", "tera-shell", "eelevate"]);
export const breaks = (att, move) => MOLD.has(att?.ab) || (att?.ab === "mycelium-might" && !!move?.status);
// Its move under way: the target's ability set aside (as above); → a function that puts it back.
export function moldOff(att, def, move) {
  if (!def || !breaks(att, move) || !BREAKABLE.has(def.ab)) return () => {};
  const was = def.ab;
  def.ab = "";
  return () => { if (def.ab === "") def.ab = was; };
}
// Its weight now (hectograms): Heavy Metal ×2, Light Metal ×½ (Low Kick, Heavy Slam). `key`: its fighter key.
export const weightNow = (side, key) => { const w = weightOf(key); return side?.ab === "heavy-metal" ? w * 2 : side?.ab === "light-metal" ? Math.max(1, Math.floor(w / 2)) : w; };
// Slow Start: its first five turns out (`turns`, counted as each starts), its Attack and Speed halved.
export const slowNow = (side) => side?.ab === "slow-start" && (side.turns ?? 1) <= 5;
// Truant: every other turn it loafs (its turn lost), the first one in it moves. Called as it's about
// to move (asleep, frozen: not reached). True: loafing.
export function loafs(side) {
  if (side?.ab !== "truant") return false;
  if (side.loaf) { side.loaf = false; return true; }
  side.loaf = true;
  return false;
}
// The moves of 2 to 5 hits (more-moves.js MULTI_POWER: about 3 of them, all together): Skill Link 5.
const TWO_TO_FIVE = new Set(["Double Slap", "Comet Punch", "Fury Attack", "Pin Missile", "Spike Cannon", "Barrage", "Fury Swipes", "Bone Rush", "Arm Thrust", "Bullet Seed", "Icicle Spear", "Rock Blast", "Tail Slap", "Water Shuriken", "Scale Shot"]);
// Parental Bond: a damaging move of one hit strikes twice, the second at a quarter (not a multi-hit
// one, fixed damage, a self-KO or a two-turn move).
export const bonds = (att, move) => att?.ab === "parental-bond" && !!move && !move.status && !MULTI_POWER[move.name] && !FIXED_MOVES[move.name] && !SELF_KO.has(move.name) && !CHARGE[move.name];
// The chance of a move's added effect (a status, a flinch, a drop, confusion, its own rise by
// chance): Serene Grace twice it; Parental Bond's two blows each roll it.
export function effectChance(att, move, c) {
  let x = att?.ab === "serene-grace" ? Math.min(1, c * 2) : c;
  if (bonds(att, move)) x = 1 - (1 - x) ** 2;
  return x;
}
// Stench: a damaging move of its with no flinch of its own, 1 in 10 a flinch (Serene Grace: 2).
export const stenchChance = (att, move, own = null) => (att?.ab === "stench" && !move?.status && own !== "flinch" ? effectChance(att, move, 0.1) : 0);
// Abilities said as it comes in (the games' banners): Mold Breaker, Neutralizing Gas, the auras, the Ruins, Slow Start.
const ANNOUNCED = new Set(["cloud-nine", "air-lock", "mold-breaker", "turboblaze", "teravolt", "fairy-aura", "dark-aura", "aura-break", "tablets-of-ruin", "sword-of-ruin", "vessel-of-ruin", "beads-of-ruin", "slow-start"]);
// Trace: not these (the games' "can't be traced").
const NO_TRACE = new Set(["trace", "neutralizing-gas", "imposter", "illusion", "receiver", "power-of-alchemy", "flower-gift", "forecast", "hunger-switch", "protosynthesis", "quark-drive", "poison-puppeteer", "embody-aspect-teal", "embody-aspect-hearthflame", "embody-aspect-wellspring", "embody-aspect-cornerstone"]);
// Grassy Terrain halves these on one on the ground.
const QUAKES = new Set(["Earthquake", "Bulldoze", "Magnitude"]);
// Bulletproof: the ball and bomb moves.
export const BALL = new Set(["Shadow Ball", "Sludge Bomb", "Energy Ball", "Focus Blast", "Aura Sphere", "Seed Bomb", "Weather Ball", "Electro Ball", "Gyro Ball", "Pyro Ball", "Bullet Seed", "Rock Blast", "Zap Cannon", "Octazooka", "Mist Ball", "Egg Bomb", "Barrage", "Magnet Bomb", "Mud Bomb", "Acid Spray", "Beak Blast", "Pollen Puff", "Syrup Bomb", "Ice Ball", "Searing Shot"]);
// Draining moves: the share of what it dealt it heals (moves.js pickMove prefers them low; Triage +3).
export const DRAIN = { "Giga Drain": 0.5, "Drain Punch": 0.5, "Draining Kiss": 0.75, "Oblivion Wing": 0.75, "Dream Eater": 0.5, ...SIG_DRAIN };
const flag = (move, f) => (move?.name === "Struggle" ? "c" : MOVE_FLAGS[move?.name] ?? "").includes(f); // (Struggle touches, as the games')
// Its move touches the other (the contact flag): Long Reach's never do (no Rocky Helmet, Static,
// Rough Skin… on it), as the games'.
export const contact = (att, move) => flag(move, "c") && att?.ab !== "long-reach";
// Its move's added effects (a chance status, flinch, stat drop, confusion): none with Sheer Force
// (its power up for that, onHit), none on Shield Dust, as the games'.
export const sheerDrops = (att, move) => att?.ab === "sheer-force" && flag(move, "e");
export const shielded = (def) => def?.ab === "shield-dust";
const PINCH = { blaze: "fire", torrent: "water", overgrow: "grass", swarm: "bug" };
// Immune to a type (and what it gets from it: a quarter of its health back, a stage up, or its fire
// moves powered up).
const IMMUNE = {
  levitate: { type: "ground" }, eelevate: { type: "ground" }, "earth-eater": { type: "ground", heal: 0.25 },
  "flash-fire": { type: "fire", fire: true }, "well-baked-body": { type: "fire", stage: ["def", 2] },
  "water-absorb": { type: "water", heal: 0.25 }, "dry-skin": { type: "water", heal: 0.25 }, "storm-drain": { type: "water", stage: ["spa", 1] },
  "volt-absorb": { type: "electric", heal: 0.25 }, "lightning-rod": { type: "electric", stage: ["spa", 1] }, "motor-drive": { type: "electric", stage: ["spe", 1] },
  "sap-sipper": { type: "grass", stage: ["atk", 1] },
};
const WEATHER_SPEED = { "swift-swim": ["rain", "storm"], chlorophyll: ["sunny"], "slush-rush": ["snow"], "sand-rush": ["sand"] };
// Weather and terrain set as one comes in (meet, fieldIn below).
export const SETS_WEATHER = { drizzle: "rain", drought: "sunny", "orichalcum-pulse": "sunny", "sand-stream": "sand", "snow-warning": "snow", "delta-stream": "wind" };
export const SETS_TERRAIN = { "electric-surge": "electric", "hadron-engine": "electric", "grassy-surge": "grassy", "psychic-surge": "psychic", "misty-surge": "misty" };
const NO_INTIMIDATE = new Set(["inner-focus", "oblivious", "own-tempo", "scrappy"]);
// Abilities that do something here (the rest: their name and text in the Box, "no effect here").
export const WORKS = new Set([
  ...Object.keys(PINCH), ...Object.keys(IMMUNE), ...Object.keys(WEATHER_SPEED),
  "wonder-guard", "adaptability", "technician", "tough-claws", "iron-fist", "strong-jaw", "mega-launcher", "huge-power", "pure-power",
  "hustle", "sheer-force", "reckless", "solar-power", "steelworker", "transistor", "dragons-maw", "rocky-payload", "sharpness", "punk-rock",
  "gorilla-tactics", "protean", "libero", "aerilate", "pixilate", "refrigerate", "galvanize", "tinted-lens", "water-bubble",
  "thick-fat", "heatproof", "filter", "solid-rock", "prism-armor", "multiscale", "shadow-shield", "fur-coat", "fluffy", "ice-scales",
  "purifying-salt", "intimidate", "guard-dog", "defiant", "competitive", "rattled", "moxie", "chilling-neigh", "grim-neigh", "beast-boost",
  "speed-boost", "justified", "stamina", "weak-armor", "steam-engine", "water-compaction", "anger-point", "sturdy", "no-guard",
  "compound-eyes", "sniper", "super-luck", "battle-armor", "shell-armor", "inner-focus", "oblivious", "own-tempo", "scrappy", "rock-head", "magic-guard", "supreme-overlord",
  "guts", "quick-feet", "marvel-scale", "poison-heal", "heatproof", "limber", "water-veil", "immunity", "magma-armor",
  // out of battle (main.js): finding things, eggs, who walks by, a wild one's nature
  "pickup", "honey-gather", "flame-body", "magma-armor", "static", "magnet-pull", "harvest", "synchronize",
  "poison-point", // (Static, Flame Body too, in battle: a status on touching it, contactStatus)
  "regenerator", "natural-cure", // switching out (main.js): a third of its health back; its status gone
  "bad-dreams", // (the other asleep: an eighth of its health at each round's end, badDreams)
  "multitype", // (Arceus: its Plate's type, none Normal; Judgment that type: newSide, PLATES)
  // Stat stages (changeStages) and accuracy (accRoll).
  "contrary", "simple", "unaware", "clear-body", "white-smoke", "full-metal-body", "hyper-cutter", "big-pecks", "mirror-armor",
  "opportunist", "defeatist", "moody", "anger-shell", "berserk", "soul-heart", "cotton-down", "gooey", "tangling-hair", "steadfast",
  "intrepid-sword", "dauntless-shield", "download", "thermal-exchange", "electromorphosis", "wind-power", "wind-rider", "dancer",
  "keen-eye", "illuminate", "minds-eye", "sand-veil", "snow-cloak", "tangled-feet", "wonder-skin", "victory-star", "supersweet-syrup",
  // Statuses, touching and being hit (canStatus, onContact, selfHurt, roundEnd).
  "insomnia", "vital-spirit", "sweet-veil", "overcoat", "pastel-veil", "damp", "comatose", "soundproof", "shed-skin", "hydration",
  "early-bird", "leaf-guard", "cute-charm", "aroma-veil", "shield-dust", "effect-spore", "poison-touch", "toxic-chain", "poison-puppeteer",
  "toxic-boost", "flare-boost", "merciless", "corrosion", "magic-bounce", "good-as-gold", "cursed-body", "rough-skin", "iron-barbs",
  "aftermath", "innards-out", "liquid-ooze", "long-reach", "mummy", "lingering-aroma", "wandering-spirit", "perish-body", "spicy-spray", "toxic-debris",
  // Power, priority, abilities set aside (onHit, priorityOf, quickOf, moldOff, meet).
  "analytic", "stakeout", "normalize", "liquid-voice", "dragonize", "skill-link", "parental-bond", "rivalry", "heavy-metal", "light-metal", "bulletproof",
  "tera-shell", "steely-spirit", "neuroforce", "fairy-aura", "dark-aura", "aura-break", "tablets-of-ruin", "sword-of-ruin", "vessel-of-ruin", "beads-of-ruin",
  "serene-grace", "stench", "color-change", "trace", "mold-breaker", "turboblaze", "teravolt", "neutralizing-gas", "mycelium-might", "prankster", "gale-wings",
  "triage", "stall", "quick-draw", "slow-start", "truant", "queenly-majesty", "dazzling", "armor-tail", "unseen-fist", "piercing-drill",
  // Weather and terrain (SETS_WEATHER, SETS_TERRAIN, fieldIn, weatherIn, onHit, speedMul, roundEnd, canStatus).
  ...Object.keys(SETS_WEATHER), ...Object.keys(SETS_TERRAIN), "sand-spit", "seed-sower", "mega-sol", "cloud-nine", "air-lock", "rain-dish", "ice-body", "dry-skin",
  "sand-force", "protosynthesis", "quark-drive", "flower-gift", "grass-pelt", "surge-surfer",
  // Held items and catching (itemOf, steal, afterLanded, meet, speedMul; main.js: a ball's throw, Wimp Out).
  "klutz", "unburden", "sticky-hold", "magician", "pickpocket", "frisk", "forewarn", "anticipation",
  "shadow-tag", "arena-trap", "run-away", "ball-fetch", "wimp-out", "emergency-exit",
  // Forms and transformations (formIn, formMove, formEnd, onHit, onContact; main.js: Zero to Hero, Illusion).
  "zen-mode", "stance-change", "schooling", "disguise", "ice-face", "shields-down", "power-construct", "hunger-switch", "gulp-missile",
  "zero-to-hero", "forecast", "tera-shift", "imposter", "illusion",
]);
export const works = (key) => WORKS.has(key);

// A stat stage (−6..+6) as a multiplier, as in the games.
export const stageMul = (n) => (n >= 0 ? (2 + n) / 2 : 2 / (2 - n));
const clampStage = (n) => Math.max(-6, Math.min(6, n));
// One side of a battle: its ability, health and stages (kept while the two face each other).
// `gear`: { item (what it holds: BATTLE_ITEMS), nfe (it can still evolve: Eviolite) }.
// Multitype (Arceus) holding a Plate: that type (`typeAs`, as Protean's: its STAB, what hurts it and
// what can't) while it's in; none: Normal, its own.
// `gear.dfs`: its Defense and Sp. Def ([def, spd], base stats: the other's Download reads them).
// `gear.gender`: "m" | "f" (Cute Charm's infatuation: the two opposite).
// `gear.top`: its highest stat's key (topStat: Protosynthesis, Quark Drive).
// `hadItem`: it came in holding one (Unburden: once it's used or lost, ×2 Speed).
// `gear.key`: its fighter key as it comes in (`key0`: its form's changes from it, keyNow).
export const newSide = (ab, hp = 1, gear = {}) => ({ ab: ab || "", hp, st: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }, fire: false, item: gear.item || "", nfe: !!gear.nfe, used: false, locked: null,
  ...(gear.item ? { hadItem: true } : {}), ...(ab === "multitype" && PLATES[gear.item] ? { typeAs: PLATES[gear.item] } : {}), ...(gear.dfs ? { dfs: gear.dfs } : {}), ...(gear.gender ? { gender: gear.gender } : {}), ...(gear.top ? { top: gear.top } : {}), ...(gear.key != null ? { key0: gear.key } : {}) });

// What its item does in battle: Klutz, nothing (its item still held: Knock Off, Acrobatics, Frisk
// see it; Neutralizing Gas on Klutz, its item works), as the games'.
export const itemOf = (side) => (side?.ab === "klutz" ? "" : side?.item ?? "");
// The Plates, as the games' (Gen 9): held, its type's moves ×1.2; Arceus (Multitype) holding one is
// that type, and its Judgment too. Never knocked off Arceus.
export const PLATES = {
  "flame-plate": "fire", "splash-plate": "water", "zap-plate": "electric", "meadow-plate": "grass", "icicle-plate": "ice",
  "fist-plate": "fighting", "toxic-plate": "poison", "earth-plate": "ground", "sky-plate": "flying", "mind-plate": "psychic",
  "insect-plate": "bug", "stone-plate": "rock", "spooky-plate": "ghost", "draco-plate": "dragon", "dread-plate": "dark",
  "iron-plate": "steel", "pixie-plate": "fairy",
};
export const PLATE_NAMES = Object.fromEntries(Object.keys(PLATES).map((id) => [id, id.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ")]));
export const plateType = (item) => PLATES[item] ?? null;
// Judgment's type: its user's Plate's; none, Normal (as the games').
export const judgmentType = (item) => PLATES[item] ?? "normal";
// The Legend Plate (Pokémon Legends: Arceus): Arceus holding it, each Judgment the type that does
// most to the target (moves.js judgedType), and Arceus becomes that type (`typeAs`) from that move
// on; Normal till then. On any other: nothing.
export const LEGEND_PLATE = "legend-plate";
export const legendJudge = (side) => side?.ab === "multitype" && side.item === LEGEND_PLATE;

// Items held in battle, as the games' (their names; what each does, below and items.js itemAbout).
// One used up (Focus Sash, Weakness Policy, Air Balloon) is gone for the rest of the battle only, as
// the games' Battle Tower and link battles give it back after.
export const BATTLE_ITEMS = {
  "life-orb": "Life Orb", "choice-band": "Choice Band", "choice-specs": "Choice Specs", "choice-scarf": "Choice Scarf",
  "focus-sash": "Focus Sash", "expert-belt": "Expert Belt", "muscle-band": "Muscle Band", "wise-glasses": "Wise Glasses",
  "assault-vest": "Assault Vest", eviolite: "Eviolite", "rocky-helmet": "Rocky Helmet", "shell-bell": "Shell Bell",
  "quick-claw": "Quick Claw", "scope-lens": "Scope Lens", "weakness-policy": "Weakness Policy", "air-balloon": "Air Balloon",
  "flame-orb": "Flame Orb", "toxic-orb": "Toxic Orb",
};
export const CHOICE = new Set(["choice-band", "choice-specs", "choice-scarf"]);
// What's said of an ability or an item by its key (an item's words in a battle: "Life Orb").
// ("protean:grass", "color-change:fire" → "Protean: Grass"; "trace:levitate" → "Trace: Levitate".)
// ("frisk:life-orb", "magician:…", "pickpocket:…" → "Frisk: Life Orb"; "forewarn:Earthquake" → "Forewarn: Earthquake".)
export const itemName = (id) => BATTLE_ITEMS[id] ?? PLATE_NAMES[id] ?? ({ leftovers: "Leftovers", "legend-plate": "Legend Plate", "lucky-egg": "Lucky Egg", "soothe-bell": "Soothe Bell", "amulet-coin": "Amulet Coin", "exp-share": "Exp. Share" })[id] ?? id;
export const sayName = (key) => /^(frisk|magician|pickpocket):/.test(key) ? `${abilityName(key.split(":")[0])}: ${itemName(key.slice(key.indexOf(":") + 1))}` : /^forewarn:/.test(key) ? `Forewarn: ${key.slice(9)}` : /^(protean|libero|color-change):/.test(key) ? `${abilityName(key.split(":")[0])}: ${key.split(":")[1][0].toUpperCase()}${key.split(":")[1].slice(1)}` : /^trace:/.test(key) ? `Trace: ${abilityName(key.slice(6))}` : abilityName(key) || BATTLE_ITEMS[key] || (key === "leftovers" ? "Leftovers" : key === "drain" ? "Health drained!" : "");
// Quick Claw: one time in five it moves first among moves as quick (a step of priority, half).
export const quickClaw = (side, rnd = Math.random) => (itemOf(side) === "quick-claw" && rnd() < 0.2 ? 0.5 : 0);
// Leftovers: a sixteenth of its health back at the end of each exchange.
export const leftovers = (side) => (itemOf(side) === "leftovers" && side.hp > 0 && side.hp < 1 ? Math.min(1 / 16, 1 - side.hp) : 0);
// Choice items: locked into the move it first used while it stays in (moves.js pickMove `lock`).
export const locks = (side) => CHOICE.has(itemOf(side)) || side.ab === "gorilla-tactics"; // (Gorilla Tactics: as a Choice Band)
export const lockOf = (side) => (locks(side) ? side.locked : null);
// ---- Stat stages: one way in, as the games' (Gen 9) ----
// Every change of a stage goes through changeStages, whoever makes it (a move, an ability, an item):
// on `t` (its side), `list` [[stat, n]] (atk, def, spa, spd, spe; eva, its evasion: Supersweet
// Syrup's). `o.by`: "self" (its own move or ability: Swords Dance, Close Combat's cost, Moxie) or
// "other" (the other's: Intimidate, Crunch's drop, Cotton Down); `o.foe`: the other side.
// Contrary turns each change round, Simple doubles it. A drop by the other: Clear Body, White Smoke,
// Full Metal Body keep off any, Hyper Cutter its Attack's, Big Pecks its Defense's; Mirror Armor
// sends it back on the other (once: not back again). Each stat the other lowered: Defiant Attack +2,
// Competitive Sp. Atk +2. Its stats risen: the other's Opportunist rises the same (not one copied).
// Returns { out ([stat, n] as each took on `t`: none at ±6), said (`t`'s abilities that showed),
// foeOut (the other's changes: Mirror Armor's bounce, Opportunist's copy), foeSaid (the other's) }.
const STAT_GUARD = new Set(["clear-body", "white-smoke", "full-metal-body"]);
const ONE_GUARD = { "hyper-cutter": "atk", "big-pecks": "def" };
export function changeStages(t, list, o = {}) {
  const res = { out: [], said: [], foeOut: [], foeSaid: [] };
  const say = (l, k) => { if (!l.includes(k)) l.push(k); };
  const other = o.by === "other", drops = [];
  for (const [stat, n0] of list) {
    let n = t.ab === "contrary" ? -n0 : n0;
    if (t.ab === "simple") n *= 2;
    if (!n) continue;
    if (n < 0 && other) {
      if (STAT_GUARD.has(t.ab) || ONE_GUARD[t.ab] === stat) { say(res.said, t.ab); t.revealed = true; continue; }
      if (t.ab === "mirror-armor" && !o.bounced && o.foe) {
        say(res.said, "mirror-armor"); t.revealed = true;
        const b = changeStages(o.foe, [[stat, n]], { by: "other", foe: t, bounced: true });
        res.foeOut.push(...b.out); for (const k of b.said) say(res.foeSaid, k);
        res.out.push(...b.foeOut); for (const k of b.foeSaid) say(res.said, k);
        continue;
      }
    }
    const was = t.st[stat] ?? 0, now = clampStage(was + n);
    if (now === was) continue;
    t.st[stat] = now;
    res.out.push([stat, now - was]);
    if (now < was && other) drops.push(stat);
  }
  for (const _ of drops) {
    if (t.ab !== "defiant" && t.ab !== "competitive") break;
    const r = changeStages(t, [[t.ab === "defiant" ? "atk" : "spa", 2]], { by: "self", foe: o.foe, noCopy: true }); // (its rise copied below, with the rest)
    say(res.said, t.ab);
    res.out.push(...r.out); res.foeOut.push(...r.foeOut); for (const k of r.foeSaid) say(res.foeSaid, k);
  }
  const rises = res.out.filter(([, n]) => n > 0);
  if (rises.length && o.foe?.ab === "opportunist" && !o.noCopy) {
    const c = changeStages(o.foe, rises, { by: "self", foe: t, noCopy: true });
    if (c.out.length) { say(res.foeSaid, "opportunist"); res.foeOut.push(...c.out); }
  }
  return res;
}
// An ability's own rise (Moxie, Justified, Speed Boost): through changeStages, its key said (`by`);
// the other's Opportunist said in `theirs`.
function raise(side, stat, n, said, by = side.ab, foe = null, theirs = null) {
  const r = changeStages(side, [[stat, n]], { by: "self", foe });
  if (by) said.push(by);
  for (const k of r.said) if (!said.includes(k)) said.push(k);
  if (theirs) theirs.push(...r.foeSaid);
  return r;
}

// Two meet: Intimidate (theirs one stage of Attack down, through changeStages: Clear Body and the
// like keep it off, Mirror Armor sends it back, Defiant and Competitive answer it; Inner Focus and
// the like shrug it off, Rattled runs faster, Guard Dog's Attack goes up instead). Then what else
// works as one comes in: Download (Attack +1 if the other's Defense is the lower, else Sp. Atk +1,
// each with its stage: `dfs`), and, once a battle (`introUsed`), Intrepid Sword (Attack +1),
// Dauntless Shield (Defense +1), Supersweet Syrup (the other's evasion −1).
// Returns the abilities that showed, each side's: { a: [keys], b: [keys] }; `weather`, `terrain`: one
// it brought (Drizzle's "rain", Electric Surge's "electric": fieldIn).
// `stages`: { a, b } each side's stages as they changed ([stat, n]: Intimidate's Atk −1, Defiant's
// +2 after, net), for the words over it ("Atk↓").
// `only` ("a" or "b"): just that one came in (the other was already out: its Intimidate isn't again).
const ONCE_IN = { "intrepid-sword": [["atk", 1]], "dauntless-shield": [["def", 1]] };
// `ctx.sense` { a, b }: what each would sense of the other's moves as it comes in (moves.js foresight:
// { warn: Forewarn's move, shudder: Anticipation's }); left out, they say nothing.
export function meet(a, b, only = null, ctx = {}) {
  const said = { a: [], b: [], stages: { a: [], b: [] } };
  const was = { a: { ...a.st }, b: { ...b.st } };
  const add = (l, ks) => { for (const k of ks) l.push(k); };
  const scare = (x, y, sx, sy) => {
    if (x.ab !== "intimidate") return;
    sx.push("intimidate");
    x.revealed = true;
    if (NO_INTIMIDATE.has(y.ab)) { sy.push(y.ab); return; }
    if (y.ab === "guard-dog") { raise(y, "atk", 1, sy, "guard-dog", x, sx); return; }
    const r = changeStages(y, [["atk", -1]], { by: "other", foe: x });
    add(sy, r.said); add(sx, r.foeSaid);
    if (y.ab === "rattled") raise(y, "spe", 1, sy, "rattled", x, sx);
  };
  const comeIn = (x, y, sx, sy, k) => {
    if (ANNOUNCED.has(x.ab)) sx.push(x.ab);
    // Frisk: the other's item named ("Frisk: Life Orb"); Forewarn: its strongest move; Anticipation: one
    // that would hit it super-effectively, or a one-hit KO, shudders it (said by name).
    if (x.ab === "frisk" && heldItem(y)) sx.push(`frisk:${y.item}`);
    if (x.ab === "forewarn" && ctx.sense?.[k]?.warn) sx.push(`forewarn:${ctx.sense[k].warn}`);
    if (x.ab === "anticipation" && ctx.sense?.[k]?.shudder) sx.push("anticipation");
    // Drizzle, Drought, Sand Stream, the Surges…: the weather or terrain it brings (the caller's field, fieldIn).
    if (SETS_WEATHER[x.ab]) { sx.push(x.ab); if (said.weather !== "wind") said.weather = SETS_WEATHER[x.ab]; } // (strong winds: no other weather)
    if (SETS_TERRAIN[x.ab]) { sx.push(x.ab); said.terrain = SETS_TERRAIN[x.ab]; }
    if (x.ab === "download" && y.dfs) {
      const d = y.dfs[0] * stageMul(y.st.def), sd = y.dfs[1] * stageMul(y.st.spd);
      raise(x, d < sd ? "atk" : "spa", 1, sx, "download", y, sy);
    }
    if (x.introUsed) return;
    if (ONCE_IN[x.ab]) { x.introUsed = true; const [[stat, n]] = ONCE_IN[x.ab]; raise(x, stat, n, sx, x.ab, y, sy); }
    if (x.ab === "supersweet-syrup") {
      x.introUsed = true; sx.push("supersweet-syrup");
      const r = changeStages(y, [["eva", -1]], { by: "other", foe: x });
      add(sy, r.said); add(sx, r.foeSaid);
    }
  };
  // Neutralizing Gas: while it's in, the other's ability is none (`gassed`: its own, back once the gas
  // is gone; never one that can't be set aside: Multitype, Comatose…). First of all, as the games'.
  for (const [x, y] of [[a, b], [b, a]]) if (x.gassed !== undefined && y.ab !== "neutralizing-gas") { x.ab = x.gassed; delete x.gassed; }
  for (const [x, y, sx, k] of [[a, b, said.a, "a"], [b, a, said.b, "b"]]) {
    if (x.ab !== "neutralizing-gas" || y.gassed !== undefined || y.ab === "neutralizing-gas" || FIXED_ABILITIES.has(y.ab)) continue;
    if (only !== (k === "a" ? "b" : "a")) sx.push("neutralizing-gas");
    y.gassed = y.ab; y.ab = "";
  }
  // Trace: as it comes in, it takes the other's ability ("Trace: Levitate"), then that works as one
  // coming in (an Intimidate traced, at once).
  const trace = (x, y, sx) => { if (x.ab === "trace" && y.ab && !NO_TRACE.has(y.ab) && !FIXED_ABILITIES.has(y.ab)) { sx.push(`trace:${y.ab}`); x.ab = y.ab; } };
  if (only !== "b") trace(a, b, said.a);
  if (only !== "a") trace(b, a, said.b);
  if (only !== "b") scare(a, b, said.a, said.b);
  if (only !== "a") scare(b, a, said.b, said.a);
  if (only !== "b") comeIn(a, b, said.a, said.b, "a");
  if (only !== "a") comeIn(b, a, said.b, said.a, "b");
  for (const [k, x] of [["a", a], ["b", b]]) for (const s of new Set([...Object.keys(was[k]), ...Object.keys(x.st)])) if ((x.st[s] ?? 0) !== (was[k][s] ?? 0)) said.stages[k].push([s, (x.st[s] ?? 0) - (was[k][s] ?? 0)]);
  for (const k of ["a", "b"]) said[k] = [...new Set(said[k])];
  return said;
}
// Mega Evolving, as the games': it came in with its own ability (Gyarados' Intimidate, said as they
// met), then takes its Mega's (Mold Breaker); one that works as it comes in works again now (Mega
// Manectric's Intimidate: on the other as it is, its Clear Body and all). Returns { a: [keys] (its
// new one, and what it did), b: [the other's] }.
export function megaEvolve(side, other, megaAb) {
  const said = { a: [], b: [] };
  if (!megaAb || megaAb === side.ab) return said;
  if (side.gassed !== undefined) { side.gassed = megaAb; return said; } // (its Mega's ability, under the other's gas: none yet)
  side.ab = megaAb;
  const m = meet(side, other, "a");
  said.a.push(...(m.a.length ? m.a : [megaAb]));
  said.b.push(...m.b);
  said.stages = m.stages;
  if (m.weather) said.weather = m.weather; // (Mega Charizard Y's Drought)
  if (m.terrain) said.terrain = m.terrain;
  return said;
}
// Its Speed: its stage, its ability in the weather (×2; Mega Sol's own sun), Surge Surfer in Electric
// Terrain ×2, Protosynthesis or Quark Drive on its Speed ×1.5.
export function speedMul(side, weather, terrain = null) {
  const w = weatherFor(side, weather);
  return stageMul(side.st.spe) * (WEATHER_SPEED[side.ab]?.includes(w) ? 2 : 1) * (itemOf(side) === "choice-scarf" ? 1.5 : 1)
    * (side.ab === "surge-surfer" && terrain === "electric" ? 2 : 1) * (paradoxUp(side, w, terrain) === "spe" ? 1.5 : 1)
    * (side.ab === "quick-feet" && side.status ? 1.5 : side.status === "par" ? 0.5 : 1) // (paralysed: half; Quick Feet: ×1.5 instead)
    * (slowNow(side) ? 0.5 : 1) // (Slow Start: half, its first five turns)
    * (side.ab === "unburden" && side.hadItem && !heldItem(side) ? 2 : 1); // (Unburden: ×2 once its item is used up or lost, till it holds one again)
}
export const fastInWeather = (side, weather) => !!WEATHER_SPEED[side.ab]?.includes(weatherFor(side, weather));
// Whether `def`'s ability makes it immune to `move` (the attacker picks another, as the games' AI
// would: main.js asks again, twice at most).
// What the other side may count on (the AI, as a player would): its ability making nothing of a
// move only once it's shown in this battle (Levitate as Earthquake missed it, Intimidate as they
// met), or when its kind has only the one (Rotom's Levitate); its Air Balloon is in plain sight.
// `slots`: its kind's ability slots (slotsOf).
// A status move its ability spares it (Insomnia on Hypnosis, Soundproof on Sing) counts too.
// `att`: the one using it (its Mold Breaker: the other's ability nothing to it; a priority move on
// Queenly Majesty, shown, fails).
// `field`: { terrain, defTypes } (the terrain's rules, seen by all).
export function knownImmune(def, move, slots = null, att = null, field = null) {
  const only = slots && new Set(slots.filter(Boolean)).size === 1;
  if (itemOf(def) === "air-balloon" && !def.used && move?.type === "ground") return true;
  // The terrain, in plain sight (`field`: { terrain, defTypes }): Psychic's priority moves at one grounded,
  // Electric's sleep and Misty's every status on one grounded.
  if (field?.terrain && att && terrainStops(def, field.defTypes ?? [], att, move, field.terrain)) return true;
  if (field?.terrain && move?.status && move.inflict && terrainBlocks(move.inflict, def, field.defTypes ?? [], field.terrain)) return true;
  if (att && breaks(att, move) && BREAKABLE.has(def.ab)) return false;
  if (att && (def.revealed || only) && majestyStops(def, att, move)) return true;
  return !!(def.revealed || only) && (immuneTo(def, move) || (!!move?.inflict && (!!statusMoveAt(def, move) || !canStatus({ status: null, ab: def.ab, confused: 0 }, move.inflict, [], move.name))));
}
// A status move (one that gives a status: Spore, Will-O-Wisp) at `def`: "bounce" (Magic Bounce: back
// on its user), "gold" (Good as Gold: nothing), or null.
export const statusMoveAt = (def, move) => (!move?.status || !move.inflict ? null : def?.ab === "magic-bounce" ? "bounce" : def?.ab === "good-as-gold" ? "gold" : null);
// Wind moves, as the games' (Gen 9's wind flag; the damaging ones the mod's moves have).
export const WIND = new Set(["Aeroblast", "Air Cutter", "Bleakwind Storm", "Blizzard", "Fairy Wind", "Gust", "Heat Wave", "Hurricane", "Icy Wind", "Petal Blizzard", "Sandsear Storm", "Springtide Storm", "Twister", "Wildbolt Storm"]);
export function immuneTo(def, move, eff = move?.eff ?? 1) {
  if (IMMUNE[def.ab]?.type === move?.type) return true;
  if (def.ab === "wind-rider" && WIND.has(move?.name)) return true; // (Wind Rider: a wind move nothing, its Attack up)
  if (def.ab === "soundproof" && flag(move, "s")) return true; // (Soundproof: a sound move, Hyper Voice or Sing, nothing)
  if (def.ab === "bulletproof" && BALL.has(move?.name)) return true; // (Bulletproof: a ball or bomb, nothing)
  if (itemOf(def) === "air-balloon" && !def.used && move?.type === "ground") return true; // (its balloon up)
  return def.ab === "wonder-guard" && !move?.status && !move?.struggle && eff <= 1; // (Wonder Guard: damaging moves only, never a status move; Struggle hits it)
}

// Accuracy and evasion after the move's own roll (moves.js pickMove: its accuracy and the target's
// dodging by its size, weather.js sizeMiss), as the games' modifiers: Victory Star ×1.1; in sand Sand
// Veil, in snow Snow Cloak ×0.8 to hit it; confused, Tangled Feet ×0.5; its evasion stage
// (Supersweet Syrup's −1: ×4/3); a status move at Wonder Skin hits half the time at most. Keen Eye,
// Illuminate, Mind's Eye: the target's dodging and evasion stage nothing (Unaware: its stage).
// No Guard, one out of reach (`move.vanished`), one risen to its type's top (sure): as rolled.
// Each a share of the misses turned to hits, or of the hits to misses (as Compound Eyes'), rolled
// only when one is in play. `how.missRate`: the move's chance to miss; `how.dodge`: its size's.
// → { miss, att: [keys], def: [keys] } (the abilities that turned it).
const SEES = new Set(["keen-eye", "illuminate", "minds-eye"]);
const accStage = (n) => (n >= 0 ? (3 + n) / 3 : 3 / (3 - n));
export function accRoll(att, def, move, how = {}, rnd = Math.random, miss = !!move.miss) {
  const out = { miss, att: [], def: [] };
  if (att.ab === "no-guard" || def.ab === "no-guard" || move.vanished || move.risen) return out;
  const acc = 1 - (how.missRate ?? move.missRate ?? 0), dodge = move.status ? 0 : how.dodge ?? 0;
  const up = [], down = [];
  let mul = 1;
  if (att.ab === "victory-star") { mul *= 1.1; up.push("victory-star"); }
  if (def.ab === "sand-veil" && how.weather === "sand") { mul *= 0.8; down.push("sand-veil"); }
  if (def.ab === "snow-cloak" && how.weather === "snow") { mul *= 0.8; down.push("snow-cloak"); }
  if (def.ab === "tangled-feet" && (def.confused ?? 0) > 0) { mul *= 0.5; down.push("tangled-feet"); }
  const eva = SEES.has(att.ab) || att.ab === "unaware" ? 0 : def.st?.eva ?? 0;
  if (eva) mul *= accStage(-eva);
  let a1 = Math.min(1, acc * mul);
  if (move.status && def.ab === "wonder-skin" && a1 > 0.5) { a1 = 0.5; down.push("wonder-skin"); }
  const sees = SEES.has(att.ab) && dodge > 0;
  if (sees) up.push(att.ab);
  const h0 = acc * (1 - dodge), h1 = a1 * (sees ? 1 : 1 - dodge);
  if (miss && h1 > h0 && h0 < 1 && rnd() < (h1 - h0) / (1 - h0)) { out.miss = false; out.att.push(...up); }
  else if (!miss && h1 < h0 && h0 > 0 && rnd() < 1 - h1 / h0) { out.miss = true; out.def.push(...down); }
  return out;
}
// One hit from `att` at `def` with `move` (moves.js pickMove: its type, name, physical, stab, eff,
// crit, miss, mul): its type (one that changes it: Pixilate…), a hit or a miss now (No Guard,
// Compound Eyes, Hustle), and × on its damage from both abilities and their stages, or 0 (immune:
// and what it gets from that). `how.weather`: the weather's id (weatherIn); `how.terrain`: the terrain's,
// `how.attTypes`, `how.defTypes` the two's types now (on the ground or not); `how.missRate`: the move's chance to
// miss (moves.js missOf). `rnd` for the rolls the abilities add.
// Returns { mul, type, miss, crit, heal (to `def`, 0..1), said: { att: [keys], def: [keys] } }.
export function onHit(att, def, move, how = {}, rnd = Math.random) {
  const said = { att: [], def: [] };
  let type = move.type, crit = !!move.crit, miss = !!move.miss, eff = move.eff ?? 1;
  let base = 1; // its power (the crit, STAB and weather already in move.mul when it hits)
  // A Normal move made another type (×1.2).
  // (Dragonize, Mega Feraligatr's, the same: Dragon. Normalize: every move of its Normal, ×1.2.
  // Liquid Voice: its sound moves Water, no more.)
  const skin = { aerilate: "flying", pixilate: "fairy", refrigerate: "ice", galvanize: "electric", dragonize: "dragon" }[att.ab];
  if (skin && type === "normal") { type = skin; base *= 1.2; said.att.push(att.ab); eff = how.effOf ? how.effOf(type) : eff; }
  else if (att.ab === "normalize" && !move.fixed) { if (type !== "normal") { type = "normal"; eff = how.effOf ? how.effOf(type) : eff; } base *= 1.2; said.att.push("normalize"); }
  else if (att.ab === "liquid-voice" && flag(move, "s") && type !== "water") { type = "water"; said.att.push("liquid-voice"); eff = how.effOf ? how.effOf(type) : eff; }
  // Accuracy: No Guard never misses (one out of reach too: `move.vanished`, Shadow Force charging);
  // Compound Eyes ×1.3 (not on one out of reach); Hustle ×0.8.
  const acc = 1 - (how.missRate ?? 0);
  if (miss && (att.ab === "no-guard" || def.ab === "no-guard")) { miss = false; said[att.ab === "no-guard" ? "att" : "def"].push("no-guard"); }
  // (Of the misses, the share Compound Eyes turns to hits: so it hits acc × 1.3 of the time in all.)
  else if (miss && !move.vanished && att.ab === "compound-eyes" && acc < 1 && rnd() < (Math.min(1, acc * 1.3) - acc) / (1 - acc)) { miss = false; said.att.push("compound-eyes"); }
  if (!miss && att.ab === "hustle" && move.physical && rnd() < 0.2) miss = true;
  // The rest of accuracy and evasion (accRoll: Victory Star, Sand Veil, Keen Eye…).
  { const ar = accRoll(att, def, move, how, rnd, miss); miss = ar.miss; said.att.push(...ar.att); said.def.push(...ar.def); }
  // Crits: Merciless always on one poisoned; Super Luck a stage higher (1 in 8), Battle and Shell Armor none.
  if (!crit && att.ab === "merciless" && def.status === "psn") { crit = true; said.att.push("merciless"); }
  if (!crit && att.ab === "super-luck" && rnd() < 1 / 16) { crit = true; said.att.push("super-luck"); }
  if (!crit && itemOf(att) === "scope-lens" && rnd() < 1 / 16) { crit = true; said.att.push("scope-lens"); } // (a stage up: 1 in 8)
  if (crit && (def.ab === "battle-armor" || def.ab === "shell-armor")) { crit = false; said.def.push(def.ab); }
  // move.mul is 0 on a miss: what it'd be on a hit, from the move.
  let mul = miss ? 0 : (move.mul > 0 ? move.mul / (move.crit ? 1.5 : 1) : (move.stab ? 1.5 : 1)) * (crit ? 1.5 : 1);
  if (crit && att.ab === "sniper") { mul *= 1.5; said.att.push("sniper"); }
  // Protean, Libero: its type changes as it moves, before the move lands or misses (once a time in).
  if ((att.ab === "protean" || att.ab === "libero") && !att.typeAs) { att.typeAs = type; said.att.push(`${att.ab}:${type}`); }
  // The Legend Plate: Arceus becomes its Judgment's type, each Judgment (hit or miss).
  if (move.name === "Judgment" && legendJudge(att) && att.typeAs !== type) { att.typeAs = type; said.att.push(`multitype:${type}`); }
  if (miss) return { mul: 0, type, miss, crit, heal: 0, said };
  // Wind Rider: a wind move does nothing to it, and its Attack goes up.
  if (def.ab === "wind-rider" && WIND.has(move.name)) { said.def.push("wind-rider"); def.revealed = true; raise(def, "atk", 1, [], "", att, said.att); return { mul: 0, type, miss: false, crit, heal: 0, said }; }
  // Bulletproof: a ball or bomb (Shadow Ball, Sludge Bomb) does nothing to it.
  if (def.ab === "bulletproof" && BALL.has(move.name)) { said.def.push("bulletproof"); def.revealed = true; return { mul: 0, type, miss: false, crit, heal: 0, said }; }
  // Soundproof: a sound move (Hyper Voice, Boomburst) does nothing to it.
  if (def.ab === "soundproof" && flag(move, "s")) { said.def.push("soundproof"); def.revealed = true; return { mul: 0, type, miss: false, crit, heal: 0, said }; }
  // A one-hit KO (Fissure, Sheer Cold): Sturdy makes nothing of it, as the games'.
  if (OHKO.has(move.name) && def.ab === "sturdy") { said.def.push("sturdy"); def.revealed = true; return { mul: 0, type, miss: false, crit, heal: 0, said }; }
  // Immune: nothing, and what its ability takes from it.
  const im = IMMUNE[def.ab];
  if (im && im.type === type) {
    said.def.push(def.ab);
    def.revealed = true; // (now it's known: knownImmune)
    if (im.stage) raise(def, im.stage[0], im.stage[1], said.def, "", att, said.att);
    if (im.fire) def.fire = true;
    return { mul: 0, type, miss: false, crit, heal: im.heal ?? 0, said };
  }
  if (def.ab === "wonder-guard" && eff <= 1 && !move.struggle) { said.def.push("wonder-guard"); def.revealed = true; return { mul: 0, type, miss: false, crit, heal: 0, said }; }
  // Air Balloon: no Ground move touches it till a hit pops it (afterHit).
  if (itemOf(def) === "air-balloon" && !def.used && type === "ground") { said.def.push("air-balloon"); def.revealed = true; return { mul: 0, type, miss: false, crit, heal: 0, said }; }
  // Disguise, Ice Face (a physical one): the hit does nothing; Busted (an eighth of its health lost) or Noice (formShield).
  const shield = formShield(def, move, !!move.physical, eff);
  if (shield) { said.def.push(shield); def.revealed = true; return { mul: 0, type, miss: false, crit, heal: 0, said, ...(shield === "disguise" ? { chip: 1 / 8 } : {}), form: true }; }
  // Tera Shell: at full health, any damaging move on it not very effective (½), as the games'.
  if (def.ab === "tera-shell" && def.hp >= 0.999 && eff > 0 && eff !== 0.5) { base *= 0.5 / eff; eff = 0.5; said.def.push("tera-shell"); }
  // The attacker's.
  const physical = !!move.physical;
  const atk = (k, x) => { base *= x; said.att.push(k); };
  const wAtt = weatherFor(att, how.weather); // (Mega Sol: its own sun)
  // Protosynthesis (sun), Quark Drive (Electric Terrain): its highest stat ×1.3 (its Attack or Sp. Atk here).
  const upA = paradoxUp(att, wAtt, how.terrain);
  if ((upA === "atk" && physical) || (upA === "spa" && !physical)) atk(att.ab, 1.3);
  // A terrain (Gen 9): its type's moves ×1.3 from one on the ground (Electric, Grass, Psychic).
  if (how.terrain && type === { electric: "electric", grassy: "grass", psychic: "psychic" }[how.terrain] && grounded(att, how.attTypes)) base *= 1.3;
  // Its Protect up: Unseen Fist's contact move through it, Piercing Drill's at a quarter (blockedBy).
  if (def.protecting && contact(att, move) && (att.ab === "unseen-fist" || att.ab === "piercing-drill")) atk(att.ab, att.ab === "piercing-drill" ? 0.25 : 1);
  if (PINCH[att.ab] === type && att.hp <= 1 / 3) atk(att.ab, 1.5);
  switch (att.ab) {
    case "adaptability": if (move.stab) atk("adaptability", 2 / 1.5); break;
    // Protean, Libero (as Gen 9's): before its first move after it comes in, it becomes that move's
    // type, once (said then); STAB is that type's from then on (its own types' no more), and it's
    // hit as that type till it leaves (att.typeAs; main.js ctx.tt).
    // Multitype holding a Plate: as that one type, the same (newSide `typeAs`).
    case "protean": case "libero": case "multitype":
      if (!att.typeAs) break;
      if (type === att.typeAs && !move.stab) base *= 1.5;
      else if (type !== att.typeAs && move.stab) base /= 1.5;
      break;
    case "technician": if ((move.power ?? 80) <= 60) atk("technician", 1.5); break;
    case "tough-claws": if (contact(att, move)) atk("tough-claws", 1.3); break;
    case "iron-fist": if (flag(move, "p")) atk("iron-fist", 1.2); break;
    case "strong-jaw": if (flag(move, "b")) atk("strong-jaw", 1.5); break;
    case "mega-launcher": if (flag(move, "u")) atk("mega-launcher", 1.5); break;
    case "punk-rock": if (flag(move, "s")) atk("punk-rock", 1.3); break;
    case "sheer-force": if (flag(move, "e")) atk("sheer-force", 1.3); break;
    case "reckless": if (flag(move, "r")) atk("reckless", 1.2); break;
    // Supreme Overlord: ×1.1 for each of its side's fallen (`att.fallen`: yours down in this
    // trainer's battle, or the trainer's before it), five at most, as the games'.
    case "supreme-overlord": if ((att.fallen ?? 0) > 0) atk("supreme-overlord", 1 + 0.1 * Math.min(5, att.fallen)); break;
    case "sharpness": if (/Slash|Cut|Blade|Sword|Scissor|Aerial Ace|Air Cutter|Kowtow Cleave|Ceaseless Edge|Razor|Cleave|Leaf Blade|Night Slash|Psycho Cut|Fury Cutter|Stone Axe/.test(move.name ?? "")) atk("sharpness", 1.5); break;
    case "huge-power": case "pure-power": if (physical) atk(att.ab, 2); break;
    case "guts": if (att.status && physical) atk("guts", 1.5); break; // (and its burn doesn't halve it: below)
    case "toxic-boost": if (att.status === "psn" && physical) atk("toxic-boost", 1.5); break;
    case "flare-boost": if (att.status === "brn" && !physical) atk("flare-boost", 1.5); break;
    case "hustle": case "gorilla-tactics": if (physical) atk(att.ab, 1.5); break;
    case "solar-power": if (!physical && wAtt === "sunny") atk("solar-power", 1.5); break;
    // In the weather or a terrain: Sand Force Rock, Ground, Steel ×1.3 in sand; Orichalcum Pulse its Attack
    // ×4/3 in sun, Hadron Engine its Sp. Atk in Electric Terrain; Flower Gift its Attack ×1.5 in sun.
    case "sand-force": if (how.weather === "sand" && (type === "rock" || type === "ground" || type === "steel")) atk("sand-force", 1.3); break;
    case "orichalcum-pulse": if (physical && wAtt === "sunny") atk("orichalcum-pulse", 4 / 3); break;
    case "hadron-engine": if (!physical && how.terrain === "electric") atk("hadron-engine", 4 / 3); break;
    case "flower-gift": if (physical && wAtt === "sunny") atk("flower-gift", 1.5); break;
    case "steelworker": if (type === "steel") atk("steelworker", 1.5); break;
    case "transistor": if (type === "electric") atk("transistor", 1.3); break;
    case "dragons-maw": if (type === "dragon") atk("dragons-maw", 1.5); break;
    case "rocky-payload": if (type === "rock") atk("rocky-payload", 1.5); break;
    case "water-bubble": if (type === "water") atk("water-bubble", 2); break;
    case "tinted-lens": if (eff < 1) atk("tinted-lens", 2); break;
    // Analytic: moving after the other this turn (`how.last`) ×1.3; Stakeout: on one that came in this
    // turn (`how.newcomer`: switched in) ×2; Rivalry: ×1.25 on one of its gender, ×0.75 the other's.
    case "analytic": if (how.last) atk("analytic", 1.3); break;
    case "stakeout": if (how.newcomer) atk("stakeout", 2); break;
    case "rivalry": if (att.gender && def.gender) atk("rivalry", att.gender === def.gender ? 1.25 : 0.75); break;
    case "steely-spirit": if (type === "steel") atk("steely-spirit", 1.5); break;
    case "neuroforce": if (eff > 1) atk("neuroforce", 1.25); break;
    // Skill Link: a move of 2 to 5 hits always 5 (its power reckoned at about 3); Parental Bond: a
    // second blow at a quarter (bonds).
    case "skill-link": if (TWO_TO_FIVE.has(move.name)) atk("skill-link", 5 / 3); break;
    case "parental-bond": if (bonds(att, move)) atk("parental-bond", 1.25); break;
    case "slow-start": if (physical && slowNow(att)) atk("slow-start", 0.5); break;
  }
  // Fairy Aura, Dark Aura (either side's): that type's moves ×4/3 for both; Aura Break: ×3/4 instead.
  const auraKey = { fairy: "fairy-aura", dark: "dark-aura" }[type];
  if (auraKey && (att.ab === auraKey || def.ab === auraKey)) {
    const broke = att.ab === "aura-break" || def.ab === "aura-break";
    base *= broke ? 0.75 : 4 / 3;
    said[att.ab === auraKey ? "att" : "def"].push(auraKey);
    if (broke) said[att.ab === "aura-break" ? "att" : "def"].push("aura-break");
  }
  // The Ruins: the other's stat ×0.75 while it's in (Tablets its Attack, Vessel its Sp. Atk, Sword its
  // Defense, Beads its Sp. Def), not one that has the same.
  const ruin = (k, holder, other, x) => { if (holder.ab === k && other.ab !== k) { base *= x; said[holder === att ? "att" : "def"].push(k); } };
  if (physical) { ruin("tablets-of-ruin", def, att, 0.75); ruin("sword-of-ruin", att, def, 4 / 3); }
  else { ruin("vessel-of-ruin", def, att, 0.75); ruin("beads-of-ruin", att, def, 4 / 3); }
  if (att.fire && type === "fire") atk("flash-fire", 1.5);
  // Charged (Electromorphosis, Wind Power: hit, afterHit): its next Electric move twice as strong.
  if (att.charged && type === "electric") { base *= 2; att.charged = false; }
  // Defeatist: at half its health or less, its Attack and Sp. Atk halved.
  if (att.ab === "defeatist" && att.hp <= 0.5) atk("defeatist", 0.5);
  // The target's.
  const def_ = (k, x) => { base *= x; said.def.push(k); };
  switch (def.ab) {
    case "thick-fat": if (type === "fire" || type === "ice") def_("thick-fat", 0.5); break;
    case "heatproof": case "water-bubble": if (type === "fire") def_(def.ab, 0.5); break;
    case "filter": case "solid-rock": case "prism-armor": if (eff > 1) def_(def.ab, 0.75); break;
    case "multiscale": case "shadow-shield": if (def.hp >= 0.999) def_(def.ab, 0.5); break;
    case "fur-coat": if (physical) def_("fur-coat", 0.5); break;
    // (A contact Fire move: ½ × 2, as the games'; it was ×2.)
    case "fluffy": { const x = (contact(att, move) ? 0.5 : 1) * (type === "fire" ? 2 : 1); if (x !== 1) def_("fluffy", x); break; }
    case "ice-scales": if (!physical) def_("ice-scales", 0.5); break;
    case "purifying-salt": if (type === "ghost") def_("purifying-salt", 0.5); break;
    case "dry-skin": if (type === "fire") def_("dry-skin", 1.25); break;
    case "grass-pelt": if (physical && how.terrain === "grassy") def_("grass-pelt", 1 / 1.5); break;
    case "flower-gift": if (!physical && weatherFor(def, how.weather) === "sunny") def_("flower-gift", 1 / 1.5); break;
  }
  const upD = paradoxUp(def, weatherFor(def, how.weather), how.terrain);
  if ((upD === "def" && physical) || (upD === "spd" && !physical)) def_(def.ab, 1 / 1.3);
  // A sandstorm: a Rock type's Sp. Def ×1.5; snow: an Ice type's Defense ×1.5 (unsaid, as the games').
  if (how.weather === "sand" && !physical && how.defTypes?.includes("rock")) base /= 1.5;
  if (how.weather === "snow" && physical && how.defTypes?.includes("ice")) base /= 1.5;
  // On one on the ground: Misty Terrain Dragon moves ×0.5; Grassy Terrain Earthquake, Bulldoze, Magnitude ×0.5.
  if (how.terrain && grounded(def, how.defTypes) && ((how.terrain === "misty" && type === "dragon") || (how.terrain === "grassy" && QUAKES.has(move.name)))) base *= 0.5;
  // Burned: its physical moves halved (Guts: not).
  if (att.status === "brn" && physical && att.ab !== "guts" && move.name !== "Facade") base *= 0.5; // (Facade: not halved, the games')
  if (def.ab === "marvel-scale" && def.status && physical) def_("marvel-scale", 1 / 1.5);
  // Items: the attacker's (Life Orb ×1.3, a Choice Band or Specs ×1.5 on its side, Expert Belt ×1.2
  // super-effective, Muscle Band or Wise Glasses ×1.1), the target's (Assault Vest: Sp. Def ×1.5;
  // Eviolite, one that can still evolve: both ×1.5).
  const gear = { "life-orb": 1.3, "choice-band": physical ? 1.5 : 1, "choice-specs": physical ? 1 : 1.5, "expert-belt": eff > 1 ? 1.2 : 1, "muscle-band": physical ? 1.1 : 1, "wise-glasses": physical ? 1 : 1.1 }[itemOf(att)] ?? 1;
  if (gear !== 1) atk(att.item, gear);
  if (PLATES[itemOf(att)] && PLATES[itemOf(att)] === type) base *= 1.2; // (a Plate: its type's moves, unsaid, as the games' type-boosting items)
  if (itemOf(def) === "assault-vest" && !physical) def_("assault-vest", 1 / 1.5);
  if (itemOf(def) === "eviolite" && def.nfe) def_("eviolite", 1 / 1.5);
  // Stages: its Attack (or Sp. Atk) over the target's Defense (or Sp. Def). A crit ignores the
  // attacker's drops and the target's rises, as in the games.
  // Sacred Sword and the like (IGNORE_STAGES): the target's stages, up or down, count for nothing.
  // Unaware: the other's stages count for nothing, its on its hits and on hits on it.
  const a = def.ab === "unaware" ? 0 : physical ? att.st.atk : att.st.spa, d = IGNORE_STAGES.has(move.name) || att.ab === "unaware" ? 0 : physical ? def.st.def : def.st.spd;
  base *= stageMul(crit ? Math.max(0, a) : a) / stageMul(crit ? Math.min(0, d) : d);
  // Illusion: a damaging hit lands on it, it's itself again.
  if (def.illusion && mul * base > 0) { def.illusion = null; def.look = null; said.def.push("illusion"); }
  return { mul: mul * base, type, miss: false, crit, heal: 0, said };
}

// A raid strike (main.js raidStrike): its move through its own abilities and item as a blow would go
// (Adaptability, Technician, the skins, Tough Claws, Life Orb, Mold Breaker's none to set aside: the
// boss has none). `side`: its side (newSide); → the move as it lands ({ type, mul, miss, crit }).
export function raidMove(side, move, how = {}, rnd = Math.random) {
  const r = onHit(side, newSide("", how.bossHp ?? 1), move, { weather: how.weather, missRate: move.missRate }, rnd);
  return { ...move, type: r.type, mul: r.mul, miss: r.miss, crit: r.crit };
}
// Stage changes as short words ("Def↓ SpD↓", "Atk↑↑"), each stage an arrow.
const STAT_WORD = { atk: "Atk", def: "Def", spa: "SpA", spd: "SpD", spe: "Spe" };
export const stageWords = (list) => list.map(([s, n]) => `${STAT_WORD[s]}${(n > 0 ? "↑" : "↓").repeat(Math.min(3, Math.abs(n)))}`).join(" ");
// Its move's cost to its own user, as the games': recoil, a share of what it dealt (RECOIL: Brave
// Bird a third; `ratio`: the target's HP over its user's, as the share is of the target's health);
// a crash, half its health, for a kick that missed or did nothing (High Jump Kick). Rock Head
// spares it recoil, Magic Guard both. None for one risen to its type's strongest (1 in 8: a gift).
// Returns { hurt (its share of health), word ("Recoil!", "Crashed!"), said ([keys]) }.
export const CRASH = new Set(["Jump Kick", "High Jump Kick", "Axe Kick", "Supercell Slam"]);
// Items too (`def`: the target's side): Life Orb a tenth of its health each hit it lands, Rocky
// Helmet a sixth of the attacker's for a move that touches it, Shell Bell an eighth of what it dealt
// back (a negative hurt). `hurt` all together; `said` the abilities' and items' keys.
export const HALF_COST = new Set(["Chloroblast", "Steel Beam", "Mind Blown"]);
// Self-KO (Explosion, Self-Destruct, Misty Explosion): its user faints after its blow, hit or miss,
// as the games' (Magic Guard no help; Damp stops it before: moveFails).
export const SELF_KO = new Set(["Explosion", "Self-Destruct", "Misty Explosion"]);
// One-hit KOs (more-moves.js FIXED_MOVES "ohko": Fissure, Guillotine, Horn Drill, Sheer Cold).
export const OHKO = new Set(Object.keys(FIXED_MOVES).filter((n) => FIXED_MOVES[n][2] === "ohko"));
// The other's abilities too: Rough Skin and Iron Barbs an eighth of the attacker's health for a
// move that touches it; knocked out (`defDown`), Aftermath a quarter for one that touched it (none
// with Damp about), Innards Out what it had left (`dealt`, × `ratio`). Magic Guard spares it all.
// `chip`: the share of `hurt` that's the other's ability (a wild one being caught never faints of it).
export function selfHurt(att, move, r, dealt, ratio = 1, def = null, defDown = false) {
  const out = { hurt: 0, word: "", said: [], chip: 0 };
  const words = [];
  const landed = !r.miss && r.mul > 0;
  const guard = att.ab === "magic-guard";
  const crash = !move.risen && CRASH.has(move.name) && !landed;
  const recoil = !move.risen && !crash && landed && dealt > 0 && RECOIL[move.name];
  if (crash || recoil) {
    if (guard || (recoil && att.ab === "rock-head")) out.said.push(att.ab);
    else if (crash) { out.hurt += 0.5; words.push("Crashed!"); }
    else { out.hurt += dealt * recoil * ratio; words.push("Recoil!"); }
  }
  // Chloroblast: half its health, as it fires (Magic Guard spares it).
  if (!move.risen && HALF_COST.has(move.name) && !guard) { out.hurt += 0.5; words.push("It lost half its health!"); }
  if (!move.risen && SELF_KO.has(move.name)) { out.hurt += 1; words.push("It fainted!"); }
  if (landed && move.name === "Struggle" && !guard) { out.hurt += 0.25; words.push("Recoil!"); } // (a quarter of its health: Rock Head no help)
  if (landed && itemOf(att) === "life-orb" && !guard && !(att.ab === "sheer-force" && flag(move, "e"))) { out.hurt += 0.1; out.said.push("life-orb"); } // (Sheer Force: no Life Orb cost on a move it powers)
  if (landed && itemOf(def) === "rocky-helmet" && contact(att, move) && !guard) { out.hurt += 1 / 6; out.said.push("rocky-helmet"); }
  const chip = (x, k) => { out.hurt += x; out.chip += x; out.said.push(k); };
  if (landed && !guard && contact(att, move) && (def?.ab === "rough-skin" || def?.ab === "iron-barbs")) chip(1 / 8, def.ab);
  if (landed && !guard && defDown && def?.ab === "aftermath" && contact(att, move) && att.ab !== "damp") chip(1 / 4, "aftermath");
  if (landed && !guard && defDown && def?.ab === "innards-out" && dealt > 0) chip(dealt * ratio, "innards-out");
  if (landed && dealt > 0 && itemOf(att) === "shell-bell") { out.hurt -= (dealt * ratio) / 8; out.said.push("shell-bell"); }
  out.word = words.join(" ");
  return out;
}
// Statuses in a battle with a wild or trainer's Pokémon, as the games': burned (its physical moves
// halved, a sixteenth of its health each exchange), paralysed (a turn lost one time in four, its
// Speed halved), poisoned (an eighth each exchange), frozen (no move till it thaws, one time in
// five). One at a time; none on a type immune (Fire burns not, Electric isn't paralysed, Poison
// and Steel aren't poisoned, Ice doesn't freeze) or an ability that keeps it off (Limber, Water
// Veil, Immunity, Magma Armor…). Asleep (Gen 5 on): 1 to 3 turns lost (`side.sleep`: those left),
// then it wakes and moves that turn; Insomnia, Vital Spirit, Sweet Veil never; a Grass type and
// Overcoat not by a powder (Spore, Sleep Powder), Soundproof not by a sound (Sing, Grass Whistle).
// `side.status`: "brn" | "par" | "psn" | "frz" | "slp" | null.
const STATUS_TYPE_IMMUNE = { brn: ["fire"], par: ["electric"], psn: ["poison", "steel"], frz: ["ice"] };
const STATUS_ABIL_IMMUNE = { brn: ["water-veil", "water-bubble", "thermal-exchange"], par: ["limber"], psn: ["immunity", "pastel-veil"], frz: ["magma-armor"], slp: ["insomnia", "vital-spirit", "sweet-veil"] };
// The status moves that are powders or sounds (the games' flags), by name.
const POWDER_MOVES = new Set(["Spore", "Sleep Powder"]), SOUND_MOVES = new Set(["Sing", "Grass Whistle"]);
export const STATUS_NAMES_SHORT = { brn: "BRN", par: "PAR", psn: "PSN", frz: "FRZ", slp: "SLP" };
export const STATUS_SAY = { brn: "It's burned!", par: "It's paralyzed!", psn: "It's poisoned!", frz: "It's frozen solid!", slp: "It fell asleep!", cnf: "It became confused!", fatigue: "Confused by fatigue!" };
// Asleep: how many turns it loses (1 to 3), on the fight's rnd.
export const sleepTurns = (rnd = Math.random) => 1 + Math.floor(rnd() * 3);
// Confusion, as the games' (Gen 7 on): 2 to 5 turns; each, before its move, one time in three it
// hits itself instead (a typeless 40, physical, its own Attack on its own Defense). Switching out
// ends it. `side.confused`: its turns left.
export const confuseTurns = (rnd = Math.random) => 2 + Math.floor(rnd() * 4);
// Its turn, confused: "end" (it snapped out: it moves), "hurt" (it hit itself: no move), or null.
export function confusedTurn(side, rnd = Math.random) {
  if (!side.confused) return null;
  side.confused--;
  if (side.confused <= 0) { side.confused = 0; return "end"; }
  return rnd() < 1 / 3 ? "hurt" : null;
}
export const CONFUSE_POWER = 40;
// Rampage moves (Outrage, Petal Dance, Thrash, Raging Fury), as the games' (Gen 5 on): once used,
// it's locked into it for 2 or 3 turns in all (rolled as it starts), then confused by fatigue (Own
// Tempo: never). Its turn lost (asleep, fully paralysed, flinched, hurt in its confusion) or its
// move missed or doing nothing: the rampage ends there, no confusion. `side.rampage`: { move,
// left } (its turns still to come, this one counted). None for one risen to it (1 in 8: a gift).
export const RAMPAGE = new Set(["Outrage", "Petal Dance", "Thrash", "Raging Fury"]);
// After its move (`landed`: it hit and did something): true when it's now confused by fatigue.
export function rampageAfter(side, move, landed, rnd = Math.random) {
  if (!RAMPAGE.has(move?.name) || move.risen || !landed) { side.rampage = null; return false; }
  if (side.rampage?.move !== move.name) side.rampage = { move: move.name, left: 2 + Math.floor(rnd() * 2) };
  side.rampage.left--;
  if (side.rampage.left > 0) return false;
  side.rampage = null;
  if (!canStatus(side, "cnf")) return false;
  side.confused = confuseTurns(rnd);
  return true;
}
// Two-turn moves, as the games': a turn charging (no hit; `say`, the games' words), the hit the
// turn after. Solar Beam at once in the sun (`sun`); Shadow Force and Phantom Force out of reach
// while charging (`vanish`: moves miss it, as the games' semi-invulnerable turn; No Guard still
// hits). A turn lost on the hit's turn: the charge is gone (lostTurn). None risen to it (a gift).
// `side.charging`: the move it's charging.
// Skull Bash, Meteor Beam, Electro Shot: a stage up as it charges (`boost`); Solar Blade at once in
// the sun, Electro Shot in rain (`rain`: its boost all the same). Fly, Dig, Dive, Bounce out of reach
// too; a few moves still reach them, as the games' (REACH: Earthquake one underground, Surf one
// underwater, Thunder, Hurricane, Gust one in the sky; not twice as strong here).
export const CHARGE = {
  "Solar Beam": { say: "It took in sunlight!", sun: true },
  "Solar Blade": { say: "It took in sunlight!", sun: true },
  "Sky Attack": { say: "It became cloaked in a harsh light!" },
  "Razor Wind": { say: "It whipped up a whirlwind!" },
  "Skull Bash": { say: "It tucked in its head! Def↑", boost: [["def", 1]] },
  "Meteor Beam": { say: "It's overflowing with space power! SpA↑", boost: [["spa", 1]] },
  "Electro Shot": { say: "It absorbed electricity! SpA↑", boost: [["spa", 1]], rain: true },
  "Fly": { say: "It flew up high!", vanish: true },
  "Bounce": { say: "It sprang up!", vanish: true },
  "Dig": { say: "It burrowed under the ground!", vanish: true },
  "Dive": { say: "It hid underwater!", vanish: true },
  "Shadow Force": { say: "It vanished instantly!", vanish: true },
  "Phantom Force": { say: "It vanished instantly!", vanish: true },
  "Freeze Shock": { say: "Cloaked in a freezing light!" },
  "Ice Burn": { say: "Cloaked in freezing air!" },
};
const RAINY = new Set(["rain", "storm"]);
// ---- The counters, weight and the status moves that fit a battle of two (more-moves.js ODD_MOVES) ----
// Its weight, hectograms (more-moves.js WEIGHT: 69 is 6.9 kg), by its key's dex (a form as its species); 0 unknown.
export const weightOf = (key) => WEIGHT[parseInt(key, 10)] || 0;
// Low Kick, Grass Knot: by the target's weight (kg: under 10 20, 25 40, 50 60, 100 80, 200 100, else
// 120); Heavy Slam, Heat Crash: by its weight over the target's (×5 120, ×4 100, ×3 80, ×2 60, else 40).
export const weightPower = (hg) => { const kg = hg / 10; return kg < 10 ? 20 : kg < 25 ? 40 : kg < 50 ? 60 : kg < 100 ? 80 : kg < 200 ? 100 : 120; };
export const ratioPower = (self, target) => { const r = self / Math.max(1, target); return r >= 5 ? 120 : r >= 4 ? 100 : r >= 3 ? 80 : r >= 2 ? 60 : 40; };
// The counters, as the games': what it took this turn from the other's hit, returned (Counter ×2 a
// physical one, Mirror Coat ×2 a special one, Metal Burst and Comeuppance ×1.5 either), as a share of
// health (not the damage formula); nothing taken that way, it fails. Counter, Mirror Coat move last
// (PRIORITY −5); Metal Burst, Comeuppance at its own Speed, so only when it's hit first.
export const COUNTER = { Counter: { mul: 2, kind: "physical" }, "Mirror Coat": { mul: 2, kind: "special" }, "Metal Burst": { mul: 1.5 }, Comeuppance: { mul: 1.5 } };
// `took`: { dmg (its own health's share lost), physical } the other's hit on it this turn, or null;
// `ratio`: its max HP over the target's (trainer.js hpRatio). Its share of the target's health; 0 none.
export function counterShare(name, took, ratio = 1) {
  const c = COUNTER[name];
  if (!c || !took || !(took.dmg > 0) || (c.kind && (c.kind === "physical") !== !!took.physical)) return 0;
  return c.mul * took.dmg * ratio;
}
// Status moves that do something here (no team, no side, no switching: hazards, screens, Trick Room,
// Substitute, Encore, Taunt, Baton Pass left out): healing half its health (Synthesis, Morning Sun,
// Moonlight ⅔ in sun, ¼ in rain, snow or sand; Shore Up ⅔ in sand), Rest (healed in full and its
// status gone, asleep two turns), Protect and Detect (the other's move blocked this turn: priority
// +4; used again in a row, a third as likely each time), and the weather for WEATHER_TURNS turns in
// this battle (over the strip's).
export const UTILITY = {
  Recover: { heal: 0.5 }, Roost: { heal: 0.5 }, "Soft-Boiled": { heal: 0.5 }, "Slack Off": { heal: 0.5 }, "Milk Drink": { heal: 0.5 }, "Heal Order": { heal: 0.5 },
  Synthesis: { heal: "sun" }, "Morning Sun": { heal: "sun" }, Moonlight: { heal: "sun" }, "Shore Up": { heal: "sand" },
  Rest: { rest: true }, Protect: { protect: true }, Detect: { protect: true },
  "Rain Dance": { weather: "rain" }, "Sunny Day": { weather: "sunny" }, Sandstorm: { weather: "sand" }, Snowscape: { weather: "snow" },
};
export const WEATHER_TURNS = 5;
export const WEATHER_SAY = { rain: "It started to rain!", sunny: "The sunlight turned harsh!", sand: "A sandstorm kicked up!", snow: "It started to snow!", wind: "Mysterious strong winds are protecting Flying-type Pokémon!" };
const sameWeather = (a, b) => a === b || (a === "rain" && RAINY.has(b));
// ---- Weather and terrain, as the games' (Gen 9) ----
// The battle's field (main.js `v.wx`/`v.terrain`, spar.js `wx`/`terrain`; a friend's battle carries both
// in `stay`): a weather { id, left } over the strip's, and a terrain { id, left }, WEATHER_TURNS each.
// Set as one comes in (meet → `weather`, `terrain`): Drizzle rain, Drought and Orichalcum Pulse sun,
// Sand Stream sand, Snow Warning snow, the Surges and Hadron Engine their terrain; hit (afterHit
// `field`), Sand Spit a sandstorm, Seed Sower Grassy Terrain. Delta Stream's strong winds ("wind")
// blow while it's in (no other weather set meanwhile; Flying's weaknesses neutral: hitTypes).
// Cloud Nine, Air Lock: while it's in, the weather is none for everything (weatherIn); the strip's
// sky as it was.
export const TERRAIN_TURNS = 5;
export const TERRAIN_SAY = { electric: "An electric current ran across the battlefield!", grassy: "Grass grew to cover the battlefield!", psychic: "The battlefield got weird!", misty: "Mist swirled around the battlefield!" };
export const TERRAIN_NAMES = { electric: "Electric Terrain", grassy: "Grassy Terrain", psychic: "Psychic Terrain", misty: "Misty Terrain" };
const WIND_LEFT = 99; // (strong winds: while Delta Stream is in, not counted down)
// A weather set (`id`) on the field `wx`: the same already, or strong winds blowing (unless it's
// winds again), nothing new. → the field's weather.
export function setWeather(wx, id) {
  if (!id || wx?.id === id || (wx?.id === "wind" && id !== "wind")) return wx ?? null;
  return { id, left: id === "wind" ? WIND_LEFT : WEATHER_TURNS };
}
export const setTerrain = (tr, id) => (!id || tr?.id === id ? tr ?? null : { id, left: TERRAIN_TURNS });
// The field as one comes in (`set`: meet's { weather, terrain }): strong winds gone with Delta Stream
// gone (`a`, `b`: the two out), then what it sets. → { wx, terrain, said: [the words of what changed] }.
export function fieldIn(f = {}, set = {}, a = null, b = null) {
  let wx = f.wx ?? null, terrain = f.terrain ?? null;
  const said = [];
  if (wx?.id === "wind" && a?.ab !== "delta-stream" && b?.ab !== "delta-stream") wx = null;
  const w = setWeather(wx, set.weather), t = setTerrain(terrain, set.terrain);
  if (w !== wx) said.push(WEATHER_SAY[w.id]);
  if (t !== terrain) said.push(TERRAIN_SAY[t.id]);
  return { wx: w, terrain: t, said };
}
// An exchange (a round) over: the weather and terrain a turn less (strong winds not); over: null.
export const fieldTick = (x) => (!x || x.id === "wind" ? x ?? null : x.left - 1 > 0 ? { ...x, left: x.left - 1 } : null);
// Cloud Nine, Air Lock out (either side's): the weather does nothing.
export const airLocked = (a, b) => [a, b].some((s) => s?.ab === "cloud-nine" || s?.ab === "air-lock");
// The weather as everything reckons it: the battle's (`wx`) over the strip's (`strip`), none under Cloud Nine.
export const weatherIn = (wx, strip, a = null, b = null) => (airLocked(a, b) ? null : wx ? wx.id : strip);
// Its own weather (Mega Sol: its moves and abilities as in the sun, whatever the weather).
export const weatherFor = (side, weather) => (side?.ab === "mega-sol" ? "sunny" : weather);
// On the ground (terrain touches it): not a Flying type, nor Levitate, nor on an Air Balloon. `types` its own now.
export const grounded = (side, types = []) => !types.includes("flying") && side?.ab !== "levitate" && side?.ab !== "eelevate" && !(itemOf(side) === "air-balloon" && !side.used);
// A status the terrain keeps off one grounded: Electric Terrain sleep, Misty Terrain any (confusion too).
export const terrainBlocks = (what, side, types, terrain) => !!terrain && grounded(side, types) && ((terrain === "electric" && what === "slp") || terrain === "misty");
// Psychic Terrain: a move with priority above 0 at one grounded (a blow, a status) fails.
export const terrainStops = (def, defTypes, att, move, terrain, pr = priorityOf(att, move)) => terrain === "psychic" && pr > 0 && !!move && !(move.status && !move.inflict) && grounded(def, defTypes);
// The highest of its stats (Protosynthesis, Quark Drive): `stats` [hp, atk, def, spa, spd, spe] (trainer.js
// statsFull); a tie, the first (Attack before Defense…), as the games'.
export function topStat(stats) {
  if (!stats) return null;
  const ks = ["atk", "def", "spa", "spd", "spe"];
  let best = 0;
  for (let i = 1; i < 5; i++) if ((stats[i + 1] ?? 0) > (stats[best + 1] ?? 0)) best = i;
  return ks[best];
}
// Protosynthesis in the sun, Quark Drive in Electric Terrain: its highest stat's key, else null.
export const paradoxUp = (side, weather, terrain) => ((side?.ab === "protosynthesis" && weather === "sunny") || (side?.ab === "quark-drive" && terrain === "electric") ? side.top ?? null : null);
// Its share of health back (Recover ½; Synthesis by the weather), before what it lacks.
export function healShare(name, weather = null) {
  const h = UTILITY[name]?.heal;
  if (h === "sun") return weather === "sunny" ? 2 / 3 : RAINY.has(weather) || weather === "snow" || weather === "sand" ? 1 / 4 : 1 / 2;
  if (h === "sand") return weather === "sand" ? 2 / 3 : 1 / 2;
  return typeof h === "number" ? h : 0;
}
const NO_REST = new Set(["insomnia", "vital-spirit", "sweet-veil", "comatose", "purifying-salt"]);
// One used (it didn't fail: moveFails), on `side` (its own: protectRun): { heal (its share back), rest,
// protect (true: protected this turn; false: failed, used again in a row), weather (its id), say }.
// `c`: { hp (its health now), weather (as it is now) }.
export function useUtility(side, move, c = {}, rnd = Math.random) {
  const u = UTILITY[move?.name];
  if (!u) return null;
  const hp = c.hp ?? 1;
  if (u.heal) { const h = Math.max(0, Math.min(1 - hp, healShare(move.name, c.weather))); return { heal: h, say: `Healed! +${Math.round(h * 100)}%` }; }
  if (u.rest) return { heal: 1 - hp, rest: true, say: "It slept and became healthy!" };
  if (u.protect) {
    const run = side.protectRun ?? 0, ok = run === 0 || rnd() < 1 / 3 ** run;
    side.protectRun = ok ? run + 1 : 0;
    return ok ? { protect: true, say: "It protected itself!" } : { protect: false, say: "But it failed!" };
  }
  return { weather: u.weather, say: WEATHER_SAY[u.weather] };
}
// A move the other's Protect stops: one aimed at it (a blow, a status), not its own (Swords Dance, Recover).
// (Unseen Fist, Piercing Drill: its contact moves through it, `att`; Piercing Drill's at a quarter, onHit.)
export const blockedBy = (side, move, att = null) => !!side?.protecting && !!move && !(move.status && !move.inflict) && !((att?.ab === "unseen-fist" || att?.ab === "piercing-drill") && contact(att, move));
export const charges = (name, weather = null) => !!CHARGE[name] && !(CHARGE[name].sun && weather === "sunny") && !(CHARGE[name].rain && RAINY.has(weather));
// Its turn with `move` (a damaging one): true when it spends it charging (the hit next turn).
// (Its stage up as it charges, `boost`: on `side.st`, as a setup move's.)
export function chargeTurn(side, move, weather = null) {
  if (side.charging === move?.name) { side.charging = null; return false; }
  side.charging = null;
  if (move?.risen || !CHARGE[move?.name]) return false;
  const boost = () => { for (const [s2, n] of CHARGE[move.name].boost ?? []) if (side.st) stageBy(side, s2, n, []); };
  if (!charges(move.name, weather)) { boost(); return false; } // (Electro Shot in rain: boosted, at once)
  boost();
  side.charging = move.name;
  return true;
}
// Out of reach this turn (Shadow Force charging): the other's move misses it, unless it's one that
// reaches it there (`move`: REACH).
export const REACH = { Dig: ["Earthquake", "Magnitude", "Fissure"], Dive: ["Surf", "Whirlpool"], Fly: ["Thunder", "Hurricane", "Gust", "Twister", "Sky Uppercut", "Smack Down", "Thousand Arrows"] };
REACH.Bounce = REACH.Fly;
export const vanished = (side, move = null) => !!CHARGE[side?.charging]?.vanish && !REACH[side.charging]?.includes(move?.name);
// Moves that fail as the games' do (more-moves.js ODD_MOVES), and why ("" none): Fake Out and First
// Impression past its first turn out, Focus Punch once it's been hurt this turn, Dream Eater on one
// awake, Snore unless asleep, Last Resort till its other moves have all been used, Burn Up and Double
// Shock once it's lost that type, Poltergeist on one holding nothing, Synchronoise on one sharing no
// type, Explosion and Mind Blown with Damp on the field. `c`: { firstTurn, hurt, targetStatus,
// selfStatus, targetItem, used (its moves used this battle), known (its moves' names), selfTypes,
// targetTypes (as they are now: typesNow), damp }. (Unknown, it doesn't fail.)
export const LOSES_TYPE = { "Burn Up": "fire", "Double Shock": "electric" };
export function moveFails(move, c = {}) {
  const n = move?.name;
  if ((n === "Fake Out" || n === "First Impression") && c.firstTurn === false) return "first";
  if (n === "Focus Punch" && c.hurt) return "focus";
  if (n === "Dream Eater" && c.targetStatus !== undefined && c.targetStatus !== "slp") return "awake";
  if (n === "Snore" && c.selfStatus !== undefined && c.selfStatus !== "slp") return "snore";
  if (n === "Last Resort" && c.known) { const others = c.known.filter((x) => x !== n); if (!others.length || others.some((x) => !(c.used ?? []).includes(x))) return "resort"; }
  if (LOSES_TYPE[n] && c.selfTypes && !c.selfTypes.includes(LOSES_TYPE[n])) return "type";
  if (n === "Poltergeist" && c.targetItem !== undefined && !c.targetItem) return "item";
  if (n === "Synchronoise" && c.selfTypes && c.targetTypes && !c.selfTypes.some((t) => c.targetTypes.includes(t))) return "type";
  if ((SELF_KO.has(n) || n === "Mind Blown") && c.damp) return "damp";
  // The counters: not hit that way this turn (`took`: the other's hit on it, null none; unknown, guessing: no).
  if (COUNTER[n] && c.took !== undefined && !counterShare(n, c.took)) return "counter";
  // Healing at full health; Rest asleep already or kept awake (Insomnia); the weather it is already.
  const u = UTILITY[n];
  if (u && (u.heal || u.rest) && c.selfHp !== undefined && c.selfHp >= 0.999) return "full";
  if (u?.rest && (c.selfStatus === "slp" || NO_REST.has(c.selfAb) || (c.selfAb === "leaf-guard" && c.weather === "sunny"))) return "rest";
  if (u?.weather && c.weather !== undefined && (sameWeather(u.weather, c.weather) || c.weather === "wind")) return "weather"; // (strong winds: no other)
  if (u?.rest && (c.terrain === "electric" || c.terrain === "misty") && c.selfGrounded) return "rest"; // (Electric, Misty Terrain: no sleep on the ground)
  return "";
}
export const FAIL_SAY = { first: "But it failed!", focus: "It lost its focus and couldn't move!", awake: "But it failed!", snore: "But it failed!", resort: "But it failed!", type: "But it failed!", item: "But it failed!", damp: "Damp! It can't explode!",
  counter: "But it failed!", majesty: "It can't use that move!", psychic: "It's protected by the Psychic Terrain!", full: "Its HP is full!", rest: "But it failed!", weather: "But it failed!", protect: "It protected itself!" };
// Its types as they are now: Protean's one (`typeAs`), or its own less the one Burn Up or Double
// Shock took (`lost`; none left, typeless: every type neutral on it).
export const typesNow = (side, types) => (side?.typeAs ? [side.typeAs] : side?.lost ? types.filter((t) => t !== side.lost) : types);
// The types its target is hit as (trainer.js damage ctx.tt), or null for its own: the one Protean
// made it, Burn Up's lost one gone (typesNow); Scrappy's and Mind's Eye's Normal and Fighting moves
// hit a Ghost type as if it weren't one. `types`: the target's own.
// Strong winds (Delta Stream, `weather` "wind"): Electric, Ice and Rock moves hit a Flying type as if it
// weren't one (its weaknesses neutral, as the games').
export function hitTypes(att, def, types, type, weather = null) {
  let tt = def?.typeAs || def?.lost ? typesNow(def, types) : null;
  if ((att?.ab === "scrappy" || att?.ab === "minds-eye") && (type === "normal" || type === "fighting")) {
    const base = tt ?? types;
    if (base.includes("ghost")) tt = base.filter((t) => t !== "ghost");
  }
  if (weather === "wind" && (type === "electric" || type === "ice" || type === "rock")) {
    const base = tt ?? types;
    if (base.includes("flying")) tt = base.filter((t) => t !== "flying");
  }
  return tt;
}
// What it holds, if not used up (Focus Sash, Weakness Policy, Air Balloon spent: `used`): "" else.
export const heldItem = (side) => (side?.item && !side.used ? side.item : "");
// An item that can't be taken: Arceus' Plate (or the Legend Plate) off it; Sticky Hold's (Mold Breaker:
// the move's user sets it aside, moldOff).
const keeps = (side) => side.ab === "sticky-hold" || (side.ab === "multitype" && (!!PLATES[side.item] || side.item === LEGEND_PLATE));
// `to`, holding nothing, takes what `from` holds, for this battle (the pick's own `held` untouched,
// as a used-up item's back after it): Magician, Pickpocket. Whether it did.
export function steal(to, from) {
  if (heldItem(to) || !heldItem(from) || keeps(from)) return false;
  to.item = from.item; to.used = false; to.hadItem = true; to.locked = null;
  from.item = ""; from.used = false;
  return true;
}
// A move's power as the battle stands, as the games' (`move.power` its own): Facade ×2 with a
// status of its own (burned, paralysed, poisoned), Hex and Infernal Parade on one with any,
// Venoshock and Barb Barrage on one poisoned, Wake-Up Slap on one asleep, Smelling Salts on one
// paralysed, Brine on one at half its health or less, Acrobatics with nothing held, Knock Off ×1.5
// on one holding something, Bolt Beak and Fishious Rend moving first, Payback moving after,
// Avalanche and Revenge hit by the other first this turn, Assurance on one hurt already this turn;
// Dragon Energy (Eruption, Water Spout) 150 × its own health, Crush Grip 120 × the target's;
// Reversal and Flail by its health left, Gyro Ball and Electro Ball by the two's Speed.
// `c`: { selfStatus, targetStatus, selfHp, targetHp, selfItem, targetItem, first (it moves before
// the target this turn), hurt (the other's move hurt it this turn before it moved), targetHurt }.
export function powerNow(move, c = {}) {
  const p = move.power;
  switch (move.name) {
    case "Facade": return ["brn", "par", "psn"].includes(c.selfStatus) ? p * 2 : p;
    case "Hex": case "Infernal Parade": return c.targetStatus ? p * 2 : p;
    case "Venoshock": case "Barb Barrage": return c.targetStatus === "psn" ? p * 2 : p;
    case "Wake-Up Slap": return c.targetStatus === "slp" ? p * 2 : p;
    case "Smelling Salts": return c.targetStatus === "par" ? p * 2 : p;
    case "Brine": return (c.targetHp ?? 1) <= 0.5 ? p * 2 : p;
    case "Acrobatics": return c.selfItem ? p : p * 2;
    case "Knock Off": return c.targetItem ? p * 1.5 : p;
    case "Bolt Beak": case "Fishious Rend": return c.first ? p * 2 : p;
    case "Payback": return c.first === false ? p * 2 : p;
    case "Avalanche": case "Revenge": return c.hurt ? p * 2 : p;
    case "Assurance": return c.targetHurt ? p * 2 : p;
    case "Dragon Energy": case "Eruption": case "Water Spout": return Math.max(1, Math.floor(150 * (c.selfHp ?? 1)));
    case "Crush Grip": return Math.max(1, Math.floor(120 * (c.targetHp ?? 1)));
    // Reversal, Flail: stronger the less health it has (the games' bands, of 48ths).
    case "Reversal": case "Flail": { const x = Math.floor(48 * (c.selfHp ?? 1)); return x <= 1 ? 200 : x <= 4 ? 150 : x <= 9 ? 100 : x <= 16 ? 80 : x <= 32 ? 40 : 20; }
    // Gyro Ball: 25 × the target's Speed over its own, +1, 150 at most; Electro Ball: by its Speed over
    // the target's (×4 150, ×3 120, ×2 80, faster 60, else 40). (`selfSpeed`, `targetSpeed`.)
    case "Gyro Ball": return Math.min(150, Math.floor((25 * (c.targetSpeed ?? 1)) / Math.max(1, c.selfSpeed ?? 1)) + 1);
    case "Electro Ball": { const r = (c.selfSpeed ?? 1) / Math.max(1, c.targetSpeed ?? 1); return r >= 4 ? 150 : r >= 3 ? 120 : r >= 2 ? 80 : r >= 1 ? 60 : 40; }
    // Low Kick, Grass Knot by the target's weight; Heavy Slam, Heat Crash by the two's (`selfWeight`,
    // `targetWeight`: hectograms, weightOf). Unknown: as it was given.
    case "Low Kick": case "Grass Knot": return c.targetWeight ? weightPower(c.targetWeight) : p;
    case "Heavy Slam": case "Heat Crash": return c.selfWeight && c.targetWeight ? ratioPower(c.selfWeight, c.targetWeight) : p;
  }
  return p;
}
// After a hit landed on one still up: Knock Off takes what it holds ("knock"); Wake-Up Slap wakes
// one asleep ("woke"), Smelling Salts cures one paralysed ("cured"): `target` its side ({ item }),
// `st` its status holder ({ status, sleep }). What happened, or null.
export function afterLanded(move, target, st) {
  if (move.name === "Knock Off" && heldItem(target) && target.ab === "sticky-hold") return "sticky"; // (Sticky Hold: it stays, the name said)
  if (move.name === "Knock Off" && heldItem(target) && !keeps(target)) { target.item = ""; return "knock"; } // (Arceus' Plate stays)
  if (move.name === "Wake-Up Slap" && st.status === "slp") { st.status = null; st.sleep = 0; return "woke"; }
  if (move.name === "Smelling Salts" && st.status === "par") { st.status = null; return "cured"; }
  return null;
}
export const LANDED_SAY = { knock: "Its item was knocked off!", woke: "It woke up!", cured: "Its paralysis was cured!" };
// False Swipe: it never knocks one out (a sliver left, as the games' 1 HP).
export const SPARES = new Set(["False Swipe"]);
// The move it must use this turn, if one holds it (a rampage; a two-turn move's hit), else null.
export const forcedMove = (side) => side?.rampage?.move ?? side?.charging ?? null;
// Its turn lost before it could move: a rampage or a charge ends there (the games').
export const lostTurn = (side) => { side.rampage = null; side.charging = null; };
// `move`: the status move's name, if one gives it (a powder, a sound: who's spared).
// `c`: { weather (Leaf Guard: none in the sun), by (the side giving it: Corrosion poisons a Poison or
// Steel type), terrain (on one grounded: Electric no sleep, Misty none at all) }.
export function canStatus(side, what, types = [], move = null, c = {}) {
  // Confused (cnf): apart from the rest (a burned one can be confused too), while it's in; Own Tempo never.
  if (what === "cnf") return !side.confused && side.ab !== "own-tempo" && !terrainBlocks(what, side, types, c.terrain);
  if (!what || side.status) return false;
  if (terrainBlocks(what, side, types, c.terrain)) return false; // (Electric Terrain no sleep, Misty none, on one grounded)
  if (POWDER_MOVES.has(move) && (types.includes("grass") || side.ab === "overcoat")) return false;
  if ((SOUND_MOVES.has(move) || flag({ name: move }, "s")) && side.ab === "soundproof") return false;
  if (side.ab === "leaf-guard" && c.weather === "sunny") return false;
  if (STATUS_TYPE_IMMUNE[what]?.some((t) => types.includes(t)) && !(what === "psn" && c.by?.ab === "corrosion")) return false;
  if (STATUS_ABIL_IMMUNE[what]?.includes(side.ab) || side.ab === "comatose" || side.ab === "purifying-salt") return false;
  if (side.ab === "shields-down" && String(keyNow(side)) !== "774c") return false; // (Minior's Meteor Form: above half its health)
  return true;
}
// Its turn, if a status takes it: "frz" (still frozen), "par" (fully paralysed), "slp" (fast
// asleep), "thaw" (it thawed: it moves), "wake" (it woke up: it moves), or null. (Asleep: no roll,
// its turns counted down.)
// (`ab`: its ability, when its status is kept apart from its side: spar.js.)
export function statusSkip(side, rnd = Math.random, ab = side.ab) {
  // (Early Bird: its sleep counted down twice as fast, as the games'.)
  if (side.status === "slp") { if ((side.sleep ?? 0) > 0) { side.sleep -= ab === "early-bird" ? 2 : 1; if (side.sleep >= 0) return "slp"; } side.status = null; side.sleep = 0; return "wake"; }
  if (side.status === "frz") { if (rnd() < 0.2) { side.status = null; return "thaw"; } return "frz"; }
  if (side.status === "par" && rnd() < 0.25) return "par";
  return null;
}
// Touched (a contact move that lands): Static, Flame Body, Poison Point give the attacker a status
// three times in ten, as the games'. The status it gave, or null.
export const CONTACT_STATUS = { static: "par", "flame-body": "brn", "poison-point": "psn" };
export function contactStatus(def, att, move, landed, attTypes = [], rnd = Math.random, weather = null) {
  const what = CONTACT_STATUS[def.ab];
  if (!what || !landed || !contact(att, move)) return null;
  if (rnd() >= 0.3 || !canStatus(att, what, attTypes, null, { weather })) return null;
  att.status = what;
  return what;
}
// Abilities that can't be taken or changed (Mummy, Wandering Spirit: as the games' "cannot be
// suppressed or copied" ones the mod has).
const FIXED_ABILITIES = new Set(["multitype", "comatose", "schooling", "stance-change", "zen-mode", "shields-down", "disguise", "rks-system", "battle-bond", "power-construct", "ice-face", "gulp-missile", "zero-to-hero", "commander", "tera-shift", "as-one-glastrier", "as-one-spectrier"]);
// A hit landed (`o.landed`), its move touching the other or not (contact): what the two's abilities
// do then, as the games' (Gen 9), the rest of the attacker's cost in selfHurt.
// The target's, on the one that hit it: touched, Static, Flame Body, Poison Point a status 3 in 10,
// Effect Spore 3 in 10 asleep, paralysed or poisoned (11, 10, 9 in 100; a Grass type and Overcoat
// spared, a powder's), Cute Charm 3 in 10 infatuated (the two of opposite genders; Oblivious, Aroma
// Veil spared), Mummy and Lingering Aroma give it theirs, Wandering Spirit swaps the two, Perish
// Body both faint in three rounds after this one (`perish`); any hit, Cursed Body 3 in 10 that move disabled for
// four rounds (`disabled`; Aroma Veil spared), Spicy Spray burns it; a physical one, Toxic Debris
// leaves its side poison on the ground (`debris`: the caller's hazard). These from the target still
// up, the status ones (`o.defDown`: it fainted).
// The attacker's, on the target still up (Shield Dust spared): Poison Touch, touching it, 3 in 10
// poisoned; Toxic Chain, any hit, 3 in 10. Poison Puppeteer: one it poisons is confused too.
// `o`: { landed, defDown, attTypes, defTypes, weather, terrain (Misty: none on one grounded), rnd, attSt, defSt (who holds each one's
// status: the side itself unless kept apart, spar.js) }. Each status set on its holder ("slp" with
// its turns). → { said: { att, def }, attStatus, defStatus, defCnf, infatuated, perish, disabled,
// debris, swapped } (what happened, for the words).
export function onContact(att, def, move, o = {}) {
  const out = { said: { att: [], def: [] }, attStatus: null, defStatus: null, defCnf: false, infatuated: false, perish: false, disabled: null, debris: false, swapped: false };
  if (!o.landed) return out;
  const rnd = o.rnd ?? Math.random, attSt = o.attSt ?? att, defSt = o.defSt ?? def, touched = contact(att, move);
  const give = (h, side, what, types, by) => {
    if (!canStatus({ ...side, status: h.status ?? null }, what, types, null, { weather: o.weather, by, terrain: o.terrain })) return false;
    h.status = what; if (what === "slp") h.sleep = sleepTurns(rnd);
    return true;
  };
  // Gulp Missile: its catch spat at the one that hit it (gulpAfter), even as it faints.
  if (def.ab === "gulp-missile" && def.gulp && !move.status) {
    const g = def.gulp; def.gulp = null; out.said.def.push("gulp-missile");
    if (att.ab !== "magic-guard") out.gulp = 1 / 4;
    if (g === "par") { if (give(attSt, att, "par", o.attTypes ?? [])) out.attStatus = "par"; }
    else { const r = changeStages(att, [["def", -1]], { by: "other", foe: def }); out.gulpStages = r.out; out.said.att.push(...r.said); out.said.def.push(...r.foeSaid); }
  }
  if (touched && !o.defDown) {
    if (CONTACT_STATUS[def.ab] && rnd() < 0.3 && give(attSt, att, CONTACT_STATUS[def.ab], o.attTypes ?? [])) { out.attStatus = attSt.status; out.said.def.push(def.ab); }
    if (def.ab === "effect-spore" && !attSt.status && !(o.attTypes ?? []).includes("grass") && att.ab !== "overcoat") {
      const x = rnd(), what = x < 0.11 ? "slp" : x < 0.21 ? "par" : x < 0.3 ? "psn" : null;
      if (what && give(attSt, att, what, o.attTypes ?? [])) { out.attStatus = what; out.said.def.push("effect-spore"); }
    }
    if (def.ab === "cute-charm" && att.gender && def.gender && att.gender !== def.gender && !att.infatuated && att.ab !== "oblivious" && att.ab !== "aroma-veil" && rnd() < 0.3) {
      att.infatuated = true; out.infatuated = true; out.said.def.push("cute-charm");
    }
  }
  if (touched) {
    if ((def.ab === "mummy" || def.ab === "lingering-aroma") && att.ab !== def.ab && !FIXED_ABILITIES.has(att.ab)) { att.ab = def.ab; out.said.def.push(def.ab); }
    else if (def.ab === "wandering-spirit" && !FIXED_ABILITIES.has(att.ab) && att.ab !== "wandering-spirit") {
      out.said.def.push("wandering-spirit"); [att.ab, def.ab] = [def.ab, att.ab]; out.swapped = true;
    }
    if (def.ab === "perish-body" && !att.perish) {
      // (4: as the games' Perish Song, the count 3 as this round ends, roundEnd: it faints as the fourth ends.)
      att.perish = 4; if (!def.perish && !o.defDown) def.perish = 4;
      out.perish = true; out.said.def.push("perish-body");
    }
  }
  if (def.ab === "cursed-body" && !att.disabled && att.ab !== "aroma-veil" && move.name !== "Struggle" && rnd() < 0.3) {
    att.disabled = { move: move.base ?? move.name, left: 4 }; out.disabled = att.disabled.move; out.said.def.push("cursed-body");
  }
  if (def.ab === "spicy-spray" && give(attSt, att, "brn", o.attTypes ?? [])) { out.attStatus = "brn"; out.said.def.push("spicy-spray"); }
  if (def.ab === "toxic-debris" && move.physical) { out.debris = true; out.said.def.push("toxic-debris"); }
  if (!o.defDown && !shielded(def) && ((att.ab === "poison-touch" && touched) || att.ab === "toxic-chain") && rnd() < 0.3 && give(defSt, def, "psn", o.defTypes ?? [], att)) {
    out.defStatus = "psn"; out.said.att.push(att.ab);
    if (puppet(att, def, "psn", rnd)) out.defCnf = true;
  }
  return out;
}
// Poison Puppeteer: the other poisoned by it (a move, an ability) is confused too. True if so.
export function puppet(att, def, what, rnd = Math.random) {
  if (att?.ab !== "poison-puppeteer" || what !== "psn" || !canStatus(def, "cnf")) return false;
  def.confused = confuseTurns(rnd);
  return true;
}
// Infatuated (Cute Charm), its move lost one time in two while these two face each other. True: lost.
export const loveSkip = (side, rnd = Math.random) => !!side.infatuated && rnd() < 0.5;
// A draining move (Giga Drain) on Liquid Ooze: what it'd heal hurts its user instead (Magic Guard:
// nothing). × on the share it drains: 1, −1, or 0.
export const drainSign = (att, def) => (def?.ab === "liquid-ooze" ? (att?.ab === "magic-guard" ? 0 : -1) : 1);
// Toxic Debris' poison on the ground, one coming in on that side (`types` its own): "psn" (poisoned),
// "absorb" (a Poison type, grounded: gone), or null (it flies, floats, or can't be poisoned).
export function debrisIn(side, types = []) {
  if (types.includes("flying") || side.ab === "levitate" || side.ab === "eelevate" || (itemOf(side) === "air-balloon" && !side.used)) return null;
  if (types.includes("poison")) return "absorb";
  return canStatus(side, "psn", types) ? "psn" : null;
}
// What another may count as its status: Comatose asleep (Hex, Dream Eater, Wake-Up Slap, Bad Dreams).
export const seenStatus = (side, status = side?.status) => status ?? (side?.ab === "comatose" ? "slp" : null);
// The round's end, before its burn or poison: Shed Skin (1 in 3), Hydration (in rain) cure its
// status (`st`: its holder); Cursed Body's disable a round less; Perish Body's count down (0: it
// faints). → { said: [keys], cured (the status gone), perished }.
// The weather and terrain then (`f`: { terrain, types (its own now) }; `out.hp`: its health's change):
// Rain Dish (rain) and Ice Body (snow) a sixteenth back, Dry Skin an eighth back in rain and an eighth
// lost in sun, Solar Power an eighth lost in sun (Magic Guard: none lost); Grassy Terrain a sixteenth
// back on the ground (`grassy`). (Mega Sol: its own sun.)
// A sandstorm first: a sixteenth lost by any not Rock, Ground or Steel (Overcoat, Magic Guard, Sand
// Veil, Sand Rush, Sand Force: none), `sand` its share; snow (Gen 9) none.
const SAND_PROOF = new Set(["overcoat", "magic-guard", "sand-veil", "sand-rush", "sand-force"]);
export const sandChip = (side, weather, types = []) => (weather === "sand" && !SAND_PROOF.has(side?.ab) && !types.some((t) => t === "rock" || t === "ground" || t === "steel") ? 1 / 16 : 0);
export function roundEnd(side, weather = null, rnd = Math.random, st = side, f = {}) {
  const out = { said: [], cured: null, perished: false, hp: 0, grassy: false, sand: 0 };
  const w = weatherFor(side, weather), hp = side.hp ?? 1;
  const sc = Math.min(sandChip(side, weather, f.types ?? []), hp);
  if (sc > 0) { out.hp -= sc; out.sand = sc; }
  const wx = (side.ab === "rain-dish" && RAINY.has(w)) || (side.ab === "ice-body" && w === "snow") ? 1 / 16
    : side.ab === "dry-skin" && RAINY.has(w) ? 1 / 8
    : (side.ab === "dry-skin" || side.ab === "solar-power") && w === "sunny" && side.ab !== "magic-guard" ? -1 / 8 : 0;
  if (wx > 0 && hp + out.hp < 1 && hp + out.hp > 0) { out.hp += Math.min(wx, 1 - hp - out.hp); out.said.push(side.ab); }
  if (wx < 0) { out.hp += Math.max(wx, -hp - out.hp); out.said.push(side.ab); }
  if (f.terrain === "grassy" && grounded(side, f.types ?? []) && hp + out.hp < 1 && hp + out.hp > 0) { out.hp += Math.min(1 / 16, 1 - hp - out.hp); out.grassy = true; }
  if (st.status && ((side.ab === "hydration" && RAINY.has(weather)) || (side.ab === "shed-skin" && rnd() < 1 / 3))) {
    out.cured = st.status; st.status = null; st.sleep = 0; out.said.push(side.ab);
  }
  if (side.disabled && --side.disabled.left <= 0) side.disabled = null;
  if (side.perish && --side.perish <= 0) { side.perish = 0; out.perished = true; }
  return out;
}
export const SKIP_SAY = { frz: "Frozen solid!", par: "Fully paralyzed!", slp: "Fast asleep!", thaw: "It thawed out!", wake: "It woke up!" };
// The end of an exchange: its burn or poison (Poison Heal: an eighth back instead; Heatproof: a
// burn's halved; Magic Guard: none), as a health change (negative: hurt) and its words.
// Bad Dreams (Darkrai): the other asleep loses an eighth of its health at the round's end, as the
// games (Magic Guard: none; it can knock it out). → the share it loses, 0 for none.
export const badDreams = (holder, other) => (holder?.ab === "bad-dreams" && seenStatus(other) === "slp" && other?.ab !== "magic-guard" ? 1 / 8 : 0); // (Comatose: asleep to it)
export function statusEnd(side) {
  if (side.ab === "magic-guard") return { delta: 0, word: "" };
  if (side.status === "psn") return side.ab === "poison-heal" ? { delta: 1 / 8, word: "Poison Heal" } : { delta: -1 / 8, word: "Hurt by poison!" };
  if (side.status === "brn") return { delta: side.ab === "heatproof" ? -1 / 32 : -1 / 16, word: "Hurt by its burn!" };
  return { delta: 0, word: "" };
}
// A ball broken out of (catching, main.js): what holds the wild one (`wild`, its side; `types` its
// types) from running off, of yours last in to fight it (`own`): Shadow Tag (not a Ghost, nor another
// Shadow Tag), Arena Trap (one on the ground, not a Ghost); Run Away: nothing holds it. The key, or "".
export function trapped(own, wild, types = []) {
  if (!own || !wild || (own.hp ?? 1) <= 0.001 || wild.ab === "run-away" || types.includes("ghost")) return "";
  if (own.ab === "shadow-tag" && wild.ab !== "shadow-tag") return "shadow-tag";
  if (own.ab === "arena-trap" && grounded(wild, types)) return "arena-trap";
  return "";
}
// Wimp Out, Emergency Exit: a hit takes it from above half its health to half or less, still up (not
// by a move Sheer Force powers, as the games'): it leaves the battle (main.js: a wild one runs off).
export const wimps = (side, att, move, before, after, fainted = false) => (side?.ab === "wimp-out" || side?.ab === "emergency-exit") && !fainted && before > 0.5 && after <= 0.5 && after > 0 && !sheerDrops(att, move);
// Ball Fetch: yours last in to fight it, holding nothing, brings back the first ball that fails on a
// wild one, once an encounter (`fetched`: it did already).
export const fetches = (own, fetched = false) => !!own && own.ab === "ball-fetch" && (own.hp ?? 1) > 0.001 && !heldItem(own) && !fetched;
// A Flame Orb or Toxic Orb: it burns or poisons its holder at an exchange's end, if it can be.
export function orbStatus(side, types = [], weather = null, terrain = null) {
  const what = itemOf(side) === "flame-orb" ? "brn" : itemOf(side) === "toxic-orb" ? "psn" : null;
  return what && canStatus(side, what, types, null, { weather, terrain }) ? what : null;
}
// Sucker Punch: it fails unless the other is about to attack (it moved already, or uses a setup move,
// an item, a switch), as the games'. `other`: the other's move this turn; `otherFirst`: it moved first.
export const suckerFails = (move, other, otherFirst) => (move?.name === "Sucker Punch" || move?.name === "Thunderclap") && (!other || !!other.status || otherFirst);
// Moves that ignore the target's stat stages, as the games' (Sacred Sword, Darkest Lariat, Chip Away).
export const IGNORE_STAGES = new Set(["Sacred Sword", "Darkest Lariat", "Chip Away"]);
// A stage changed by a move, not an ability (nothing said by name): `n` stages of `stat`, kept in
// `out` ([stat, n] as it took: none at ±6), through changeStages (`o`: { by, foe }; by itself
// unless said). Returns changeStages' result (the abilities that showed).
export function stageBy(side, stat, n, out, o = {}) {
  const r = changeStages(side, [[stat, n]], o);
  out.push(...r.out);
  return r;
}
// After a hit landed (`r`: { fainted, crit, eff, before, after (the target's health before and
// after it) }): the stages it changes. Its move's on its own
// user first (move-stages.js SELF_STAGES, as the games': Close Combat's Defense and Sp. Def −1 even
// as the other faints, Power-Up Punch's Attack +1; `stages.att` [stat, n] for the words). Justified (a Dark hit),
// Stamina, Weak Armor, Rattled, Steam Engine, Water Compaction, Anger Point (a crit), Thermal
// Exchange (a Fire hit), Berserk and Anger Shell (taken to half or less), Electromorphosis and Wind
// Power (charged: abilities.js onHit); Cotton Down (any hit), Gooey and Tangling Hair (a contact
// one) the attacker's Speed −1, even as it faints; Moxie and the like, Soul-Heart (it knocked the
// other out). Returns { att: [keys], def: [keys], stages: { att, def }, field? { weather | terrain } (Sand Spit, Seed Sower) }.
export function afterHit(att, def, move, r, type = move.type, rnd = Math.random) {
  const said = { att: [], def: [], stages: { att: [], def: [] } };
  if (locks(att) && !att.locked && !move.struggle) att.locked = move.base ?? move.name; // (missed or not: it chose; Struggle never locks it)
  if (r.mul === 0 || r.miss) return said;
  if (itemOf(def) === "air-balloon" && !def.used) { def.used = true; said.def.push("air-balloon"); } // popped
  // Weakness Policy: hit super-effectively and still up, its Attack and Sp. Atk two stages up, once.
  if (itemOf(def) === "weakness-policy" && !def.used && !r.fainted && (r.eff ?? 1) > 1) { def.used = true; raise(def, "atk", 2, [], "", att, said.att); raise(def, "spa", 2, said.def, "weakness-policy", att, said.att); }
  // (Not on one risen to its type's own, 1 in 8: a gift, drawn as Close Combat or Draco Meteor
  // but struck as the move it rose from, physical or special: no cost of theirs.)
  const own = !move.risen && !(sheerDrops(att, move) && SELF_STAGES[move.name]?.[1].every(([, n]) => n > 0)) && SELF_STAGES[move.name]; // (Sheer Force: no rise of its own, Flame Charge's Speed, an added effect; Close Combat's cost all the same)
  if (own && (own[0] >= 1 || rnd() < effectChance(att, move, own[0]))) for (const [stat, n] of own[1]) { const x = stageBy(att, stat, n, said.stages.att, { by: "self", foe: def }); said.att.push(...x.said); said.def.push(...x.foeSaid); }
  // The attacker's Speed down by the target's (Cotton Down, Gooey, Tangling Hair).
  if (def.ab === "cotton-down" || ((def.ab === "gooey" || def.ab === "tangling-hair") && contact(att, move))) {
    said.def.push(def.ab);
    const x = changeStages(att, [["spe", -1]], { by: "other", foe: def });
    said.stages.att.push(...x.out); said.stages.def.push(...x.foeOut); said.att.push(...x.said); said.def.push(...x.foeSaid);
  }
  // Color Change: hit, it becomes that move's type (none it is already: `r.defTypes`, its types now).
  // Sand Spit: a sandstorm; Seed Sower: Grassy Terrain (`field`, the caller's: setWeather, setTerrain), even as it faints.
  if (def.ab === "sand-spit") { said.def.push("sand-spit"); said.field = { weather: "sand" }; }
  if (def.ab === "seed-sower") { said.def.push("seed-sower"); said.field = { terrain: "grassy" }; }
  // Magician: its hit, holding nothing, takes the target's item; Pickpocket: touched, holding nothing,
  // takes the attacker's (for this battle only: `steal`). (Not off one knocked out; Knock Off's own
  // first: Magician gets nothing from it.)
  if (!r.fainted && att.ab === "magician" && move.name !== "Knock Off" && steal(att, def)) said.att.push(`magician:${att.item}`);
  else if (!r.fainted && def.ab === "pickpocket" && contact(att, move) && steal(def, att)) said.def.push(`pickpocket:${def.item}`);
  if (def.ab === "color-change" && !r.fainted && type && def.typeAs !== type && !(!def.typeAs && r.defTypes?.length === 1 && r.defTypes[0] === type)) { def.typeAs = type; said.def.push(`color-change:${type}`); }
  if (r.fainted) {
    if (att.ab === "moxie" || att.ab === "chilling-neigh") raise(att, "atk", 1, said.att, att.ab, def, said.def);
    else if (att.ab === "grim-neigh" || att.ab === "soul-heart") raise(att, "spa", 1, said.att, att.ab, def, said.def);
    else if (att.ab === "beast-boost") raise(att, "atk", 1, said.att, att.ab, def, said.def);
    return said;
  }
  const mine = (stat, n, key = def.ab) => raise(def, stat, n, said.def, key, att, said.att);
  // Taken from above half to half or less (`r.before`, `r.after`): Berserk, Anger Shell (not by a
  // move Sheer Force powers, as the games').
  const halved = (r.before ?? 0) > 0.5 && (r.after ?? 1) <= 0.5 && !(att.ab === "sheer-force" && flag(move, "e"));
  switch (def.ab) {
    case "justified": if (type === "dark") mine("atk", 1); break;
    case "stamina": mine("def", 1); break;
    case "weak-armor": if (move.physical) { mine("def", -1); raise(def, "spe", 2, [], "", att, said.att); } break;
    case "rattled": if (["dark", "bug", "ghost"].includes(type)) mine("spe", 1); break;
    case "steam-engine": if (type === "fire" || type === "water") mine("spe", 6); break;
    case "water-compaction": if (type === "water") mine("def", 2); break;
    case "anger-point": if (r.crit) mine("atk", 6); break;
    case "thermal-exchange": if (type === "fire") mine("atk", 1); break;
    case "berserk": if (halved) mine("spa", 1); break;
    case "anger-shell": if (halved) { const x = changeStages(def, [["atk", 1], ["spa", 1], ["spe", 1], ["def", -1], ["spd", -1]], { by: "self", foe: att }); said.def.push("anger-shell", ...x.said); said.att.push(...x.foeSaid); } break;
    case "electromorphosis": def.charged = true; said.def.push("electromorphosis"); break;
    case "wind-power": if (WIND.has(move.name)) { def.charged = true; said.def.push("wind-power"); } break;
  }
  return said;
}
// The end of an exchange: Speed Boost; Moody (one stat +2, another −1, on `rnd`). Its keys; the
// other's (`foe`'s Opportunist) in `foeSaid`.
const MOODY_STATS = ["atk", "def", "spa", "spd", "spe"];
export function endTurn(side, rnd = Math.random, foe = null, foeSaid = []) {
  if (side.ab === "speed-boost") {
    const r = changeStages(side, [["spe", 1]], { by: "self", foe });
    foeSaid.push(...r.foeSaid);
    return r.out.length ? ["speed-boost"] : [];
  }
  if (side.ab === "moody") {
    const ups = MOODY_STATS.filter((s) => side.st[s] < 6), up = ups.length ? ups[Math.floor(rnd() * ups.length)] : null;
    const downs = MOODY_STATS.filter((s) => s !== up && side.st[s] > -6), down = downs.length ? downs[Math.floor(rnd() * downs.length)] : null;
    const r = changeStages(side, [...(up ? [[up, 2]] : []), ...(down ? [[down, -1]] : [])], { by: "self", foe });
    foeSaid.push(...r.foeSaid);
    return r.out.length ? ["moody"] : [];
  }
  return [];
}
// Flinched (its move lost): Steadfast, Speed +1. Its keys (the other's in `foeSaid`).
export function flinchedUp(side, foe = null, foeSaid = []) {
  if (side.ab !== "steadfast") return [];
  const r = changeStages(side, [["spe", 1]], { by: "self", foe });
  foeSaid.push(...r.foeSaid);
  return r.out.length ? ["steadfast"] : [];
}
// The other used a dance (Swords Dance, Dragon Dance, Quiver Dance, Victory Dance): Dancer dances it
// too at once, its own stages up the same. → { said: [keys], out: [stat, n], foeSaid }.
export const DANCES = new Set(["Swords Dance", "Dragon Dance", "Quiver Dance", "Victory Dance", "Feather Dance", "Teeter Dance", "Fiery Dance", "Revelation Dance", "Petal Dance", "Lunar Dance", "Aqua Step", "Clangorous Soul"]);
export function dancer(side, move, foe = null) {
  if (side.ab !== "dancer" || !DANCES.has(move?.name) || !move.status || !move.stages?.length || move.inflict || move.utility) return null;
  const r = changeStages(side, move.stages, { by: "self", foe });
  return { said: ["dancer"], out: r.out, foeSaid: r.foeSaid };
}
// Sturdy: at full health, one hit can't knock it out (it hangs on with a sliver).
// Focus Sash too, once a battle: what held it ("sturdy", "focus-sash"), or "".
export function sturdyHolds(side, hpBefore) {
  if (hpBefore < 0.999) return "";
  if (side.ab === "sturdy") return "sturdy";
  if (itemOf(side) === "focus-sash" && !side.used) { side.used = true; return "focus-sash"; }
  return "";
}

// Forms in a battle, as the games' (Gen 9). A side's fighter key now: `formKey` over the one it came
// in as (`key0`, newSide gear.key: what its stats, types and damage go by while it's in); `look` how
// it's drawn ({ dex, form }: that form's sprite; none: its own). A form with no sprite here (Minior's
// Core) keeps its look, its stats all the same. Back to its own after the battle (the caller's sides
// are the battle's). A Mega never changes form.
// Zen Mode (Darmanitan; the Galarian one: no Zen form here, it stays), Stance Change (Aegislash: Blade
// as it uses a damaging move; King's Shield, which the mod hasn't, back), Schooling (Wishiwashi: no
// levels here, it always schools), Disguise (Mimikyu: Busted), Ice Face (Eiscue: Noice), Hunger
// Switch (Morpeko: Hangry), Zero to Hero (Palafin: Hero), Power Construct (Zygarde: Complete),
// Tera Shift (Terapagos: Terastal), Forecast (Castform: the weather's), Shields Down (Minior: Core).
const FORM_KEYS = {
  555: { base: 555, zen: "555f0001" }, 681: { base: 681, blade: "681f0001" }, 746: { base: 746, school: "746f0001" }, 778: { base: 778, busted: "778f0001" },
  875: { base: 875, noice: "875f0001" }, 877: { base: 877, hangry: "877f0001" }, 964: { base: 964, hero: "964f0001" }, 718: { complete: "718f0002" },
  1024: { terastal: "1024f0001" }, 351: { base: 351, sunny: "351f0001", rain: "351f0002", storm: "351f0002", snow: "351f0003" }, 774: { base: 774, core: "774c" },
};
const FORM_AB = { "zen-mode": 555, "stance-change": 681, schooling: 746, disguise: 778, "ice-face": 875, "hunger-switch": 877, "zero-to-hero": 964, "power-construct": 718, "tera-shift": 1024, forecast: 351, "shields-down": 774 };
// Its fighter key now (`key`: its own, when the side doesn't say).
export const keyNow = (side, key = side?.key0) => side?.formKey ?? key;
// How a fighter key is drawn ({ dex, form }); a Mega's as its species; one with no sprite ("774c"), null.
export const lookOf = (key) => { const m = /^(\d+)(?:f(\d+))?(?:m[XY]?)?$/.exec(String(key)); return m ? { dex: Number(m[1]), form: m[2] ?? null } : null; };
// Its form's key by name for its kind (ZEN…), if it has its ability and isn't Mega Evolved.
const formsFor = (side) => {
  const k = side?.key0, dex = k != null ? parseInt(k, 10) : NaN;
  if (FORM_AB[side?.ab] !== dex || /m/.test(String(k))) return null;
  if (dex === 555 && String(k) === "555f0002") return null; // (Galarian Darmanitan: no Zen form here)
  return FORM_KEYS[dex] ?? null;
};
const is = (side, key) => String(keyNow(side)) === String(key);
// Into the form `key` (its own key: back), said by `ab` into `said`. True if it changed.
function toForm(side, key, said = null, ab = side.ab) {
  if (key == null || is(side, key)) return false;
  side.formKey = String(key) === String(side.key0) ? null : key;
  const l = lookOf(key);
  if (side.formKey == null) side.look = null; else if (l) side.look = l; // (no sprite for it: drawn as it was)
  if (said) said.push(ab);
  return true;
}
// Its max HP's share as its form's HP changes (Power Construct): what it had and the difference.
const hpBase = (k) => (STATS[k] ?? STATS[String(parseInt(k, 10))] ?? [70])[0];
const hpMax = (b) => Math.floor(((2 * b + 31) * 50) / 100) + 60;
// Castform's form in this weather (the battle's as everything reckons it, Cloud Nine's none).
const forecastKey = (F, weather) => F[weather] ?? F.base;
// As it comes in (after the field's set: Drizzle's rain for Forecast): Imposter (it becomes the other:
// its key, look, ability, stages and type; the caller gives it the other's moves, `copied`), Tera
// Shift (Terastal, its Tera Shell), Schooling, Shields Down, Zero to Hero (`side.hero`: it was
// switched out before), Forecast, Ice Face back in snow. `o.otherLook`: how the other's drawn, if
// not as its key (a regional form's pick). → [keys said].
export function formIn(side, other, weather = null, o = {}) {
  const said = [];
  if (side.ab === "imposter" && other && !side.copied && other.key0 != null) {
    side.formKey = keyNow(other); side.look = other.look ?? o.otherLook ?? lookOf(keyNow(other));
    side.ab = other.ab === "imposter" || other.ab === "illusion" ? side.ab : other.ab;
    side.st = { ...other.st }; if (other.typeAs) side.typeAs = other.typeAs; else delete side.typeAs;
    side.copied = true; said.push("imposter");
    return said;
  }
  const F = formsFor(side);
  if (F) {
    const hp = side.hp ?? 1;
    if (side.ab === "tera-shift") { toForm(side, F.terastal, said); side.ab = "tera-shell"; }
    if (side.ab === "schooling") toForm(side, hp > 1 / 4 ? F.school : F.base, said);
    if (side.ab === "shields-down") toForm(side, hp > 1 / 2 ? F.base : F.core, said);
    if (side.ab === "zero-to-hero" && side.hero) toForm(side, F.hero, said);
    if (side.ab === "forecast") toForm(side, forecastKey(F, weather), said);
    if (side.ab === "ice-face" && weather === "snow") toForm(side, F.base, said);
  }
  side.lastWx = weather;
  return said;
}
// As it uses a move: Stance Change, Blade for a damaging one. → [keys said].
export function formMove(side, move) {
  const F = formsFor(side), said = [];
  if (F && side.ab === "stance-change" && move && !move.status) toForm(side, F.blade, said);
  return said;
}
// The weather changed in a round (Rain Dance): Forecast at once. → [keys said].
export function formWeather(side, weather) {
  const F = formsFor(side), said = [];
  if (F && side.ab === "forecast" && (side.hp ?? 1) > 0) toForm(side, forecastKey(F, weather), said);
  return said;
}
// As the round ends (still up): Zen Mode (½ or less: Zen; above: back), Schooling (¼), Shields Down
// (½), Power Construct (½ or less: Complete, its HP's share risen as its max HP rose), Hunger
// Switch (flips), Forecast, Ice Face back as snow starts. → { said, hp (its health now, if changed) }.
export function formEnd(side, weather = null) {
  const out = { said: [] }, F = formsFor(side), hp = side.hp ?? 1;
  const wx0 = side.lastWx; side.lastWx = weather;
  if (!F || hp <= 0) return out;
  if (side.ab === "zen-mode") toForm(side, hp <= 1 / 2 ? F.zen : F.base, out.said);
  if (side.ab === "schooling") toForm(side, hp > 1 / 4 ? F.school : F.base, out.said);
  if (side.ab === "shields-down") toForm(side, hp > 1 / 2 ? F.base : F.core, out.said);
  if (side.ab === "hunger-switch") toForm(side, is(side, F.hangry) ? F.base : F.hangry, out.said);
  if (side.ab === "forecast") toForm(side, forecastKey(F, weather), out.said);
  if (side.ab === "ice-face" && weather === "snow" && wx0 !== "snow") toForm(side, F.base, out.said);
  if (side.ab === "power-construct" && hp <= 1 / 2) {
    const was = keyNow(side);
    if (toForm(side, F.complete, out.said)) {
      const h0 = hpMax(hpBase(was)), h1 = hpMax(hpBase(F.complete));
      out.hp = side.hp = Math.min(1, (hp * h0 + Math.max(0, h1 - h0)) / h1);
    }
  }
  return out;
}
// Disguise, Ice Face on a hit (onHit): it takes nothing; Busted (an eighth of its health lost, Gen 8+)
// or Noice. → the key said, or "".
function formShield(def, move, physical, eff) {
  const F = formsFor(def);
  if (!F || eff <= 0 || move.status) return "";
  if (def.ab === "disguise" && is(def, F.base)) { toForm(def, F.busted); return "disguise"; }
  if (def.ab === "ice-face" && physical && is(def, F.base)) { toForm(def, F.noice); return "ice-face"; }
  return "";
}
// Gulp Missile (Cramorant): after Surf or Dive it holds its catch (above half its health an Arrokuda,
// else a Pikachu: `side.gulp` "def" | "par"); hit by a damaging move, it spits it at the one that hit
// it: a quarter of that one's health (Magic Guard: none), and its Defense a stage down or paralysed.
// No Gulping form drawn (the mod has no sprite): its effect only.
export const GULP_MOVES = new Set(["Surf", "Dive"]);
export function gulpAfter(side, move) {
  if (side?.ab === "gulp-missile" && GULP_MOVES.has(move?.name) && !side.gulp) side.gulp = (side.hp ?? 1) > 1 / 2 ? "def" : "par";
}
// Illusion: a trainer's Zorua or Zoroark looks like its team's last (`look`: { dex, form }; the AI
// sees those types), till a damaging hit lands on it. Set as it comes in (the caller).
export function illusionIn(side, look) {
  if (side?.ab === "illusion" && look && !side.copied) { side.illusion = look; side.look = look; }
}
