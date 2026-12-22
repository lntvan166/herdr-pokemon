// pokemon-herd: every agent is a pixel-art Pokémon roaming a strip (or several rows of one).
// Working ones walk around, idle ones stroll and nap, blocked ones stop and call for you; they
// react when their agent changes or you focus it. Click one to go to its agent; right-click to
// choose which Pokémon it is.
import { View, div, image } from "gpui-kit";
import { h_flex, v_flex, InputState, Input, v_virtual_list, Scrollbar, HoverCard } from "gpui-base";
import { agents, spaces, theme, settings, run, props, shared, setShared, openOverlay, closeOverlay, nextCommand, layout, playSound, terminals, setAgentOrder, readTextFile, appHome, window as herdrWindow } from "herdr";
import { placesIn, placeOf, placeBlock, rowsOf, blockProps, hiddenAlong, setRows, setBlockProps, partyPlace, placeParty, swapAgents, unswapAgents, agentsSwapped, hasAgentsList, usesMod, toastMod, setToast, usesPokemonSidebar, toPokemonSidebar, fromPokemonSidebar, SIDEBAR_MOD } from "./place.js";
import { nightness, palette, features, isLight, treeParts, overHead, seasonAt, snowAt, weatherOf, rainAt, lightning, sunAt, rainbowArcs, rainbowFade, RAINBOW_MS } from "./scene.js";
import { statusChange, record, loadStats, summary, duration, statLine } from "./stats.js";

const stats = () => loadStats(shared(STATS_KEY));
import { isNewer, shouldAutoUpdate } from "./update.js";
import { evolutionsOf, fold, hasShiny, dexNo, megaForm, megaForms, setMegas, fullName, nameOf, searchEntries, REGIONS, regionOf, chainOf, formsOf, dressAs, hasForm } from "./dex.js";
import { EVOLVES_FROM } from "./species.js";
import { MOD, LEGACY_KEY, VERSION, REPO, STATS_KEY, BAG_KEY, SETTINGS_KEY, FOLDERS_KEY, SINCE_KEY, FAVORITES_KEY } from "./id.js";
const HP_KEY = `${MOD}-hp`; // yours hurt: { pane: { hp, at, rest? } } (trainer.js healthNow), shared so a Berry fed anywhere heals it
const SPAR_KEY = `${MOD}-spar-records`; // each pair's sparring record today (spar.js withResult)
// Battle a friend (lan.js): the room asked for in the Box, which the strip's leader opens or joins
// and plays: null or { role: "host" | "guest", code, name, team: [3 fighters], at, seed?, phase:
// "open" | "joining" | "matched" | "playing" | "done" | "error", error?, opp?: { name, team }, result? }.
const LAN_KEY = `${MOD}-lan`;
const LAN_NAME_KEY = `${MOD}-lan-name`; // your trainer name, as typed once (never the machine's user name: it goes to a public relay)
const LAN_RECORDS_KEY = `${MOD}-lan-records`; // matches won and lost by the other trainer's name (lan.js withLanResult)
const LAN_BUSY = ["open", "joining", "matched", "playing"]; // a room in progress: no second one
// The relay a friend's battle goes through: ntfy.sh, sleeping with the task's own cx (a mod has no
// timers of its own); the tests hand in theirs (globalThis.__lanRelay).
const lanRelay = (cx) => globalThis.__lanRelay ?? makeRelay(ntfyDeps((ms) => cx.sleep(ms)));
const lanHolds = () => ["matched", "playing"].includes(shared(LAN_KEY)?.phase); // a match about to play, or playing: nothing new comes on the strip
const GUIDE_KEY = `${MOD}-guide-seen`; // Settings opened once: it opens on the Guide that time
const COPIES = new Map(); // every strip copy ticking, for leaderOf (the module is shared by copies)
if (globalThis.__freezePicks) globalThis.__copies = COPIES; // (tests: cleared for each, a view the strip that counts)
import { loadFavorites, toggleFavorite, isFavorite, favoriteEntries } from "./favorites.js";
import { loadSettings, withSetting, VISIT_EVERY } from "./settings.js";
import { updateNow, updateProgress, sidebarState, patchSidebar, WHY_MAX } from "./selfupdate.js";
import { PHASE_TEXT } from "./update.js";
import { actFor, HALT, ICON, wants, NEAR, GRUMPY_HIT, TEASE_PURSE, FLEE_SPEED, DASH_SPEED } from "./wildacts.js";
import { rivalTrainer, rivalPay, loadRival, rivalNext, rivalStarter, rivalGreet, RIVAL_BEATEN, RIVAL_WON, RIVAL_LIVES, RIVAL_RETRY_MS, RIVAL_POTIONS, RIVAL_POTION_AT, RIVAL_POTION } from "./trainers.js";
import { newTrainer, trainerPay, TRAINER_ODDS, WAIT_MS, TEAM_EFFORT, towerTrainer, towerWin, loadTower, raidHealDue, TOWER_LIVES, TOWER_NEXT_MS, TOWER_HEALS, TOWER_BENCH_HEALS, TOWER_HEAL_IDS, TOWER_SWITCH, TRAINER_HEALS } from "./trainers.js";
// A trainer's Pokémon as the strip draws it: a Mega one shown Mega (its kind), a legendary as itself.
// What a trainer says, beaten (its class's words; one of them by its name, the same each time).
const BEATEN_SAYS = {
  ace: ["You're really strong!", "I'll train harder."], hiker: ["Rock solid… but not enough!", "I'm crumbling!"],
  swimmer: ["I'm all washed up!", "Swept away!"], blackbelt: ["Hoo-ah! A fine fight!", "My fists failed me!"],
  psychic: ["I foresaw this… it still stings.", "My mind went blank!"], bugcatcher: ["My bugs! Aww…", "Bugged out!"],
  kindler: ["I got burned!", "My fire's out…"], punk: ["Tch. Not bad.", "Whatever. You win."],
  engineer: ["Short-circuited!", "Back to the drawing board."], birdkeeper: ["My birds, grounded!", "Clipped my wings…"],
  rival: RIVAL_BEATEN,
};
// What it says, winning (one of yours down to it).
const WON_SAYS = {
  ace: ["Better luck next time!"], hiker: ["Solid as a rock!"], swimmer: ["Smooth sailing!"], blackbelt: ["Train harder!"],
  psychic: ["I saw this coming."], bugcatcher: ["My bugs win!"], kindler: ["Too hot for you!"], punk: ["Heh. Too easy."],
  engineer: ["Works like a charm!"], birdkeeper: ["Flying high!"], rival: RIVAL_WON,
};
const wonSay = (tr) => { const l = WON_SAYS[tr.cls] ?? ["I win!"]; return l[(tr.meets ?? 0) % l.length]; };
const beatenSay = (tr) => { const l = BEATEN_SAYS[tr.cls] ?? ["You win!"]; return l[[...tr.name].reduce((a, c) => a + c.charCodeAt(0), 0) % l.length]; };
// A beaten trainer, one thing at a time: its words (till WIN_SAY_MS), then its pay rising (till
// WIN_PAY_END) while it turns and walks off (from WIN_WALK_AT, over WIN_WALK_MS). Gone at WIN_PAY_END.
// A trainer's next Pokémon sent out: its ball arcs from the trainer (up till SEND_APEX, down till
// SEND_OPEN), opens in a white flash, and it's there. A shiny walking in: two sparkles (the games').
const OWN_FAINT_MS = 1400; // one of yours fainting: greyed out this long
const SEND_APEX = 280, SEND_OPEN = 540, SHINY_IN = [0, 380];
const SHINY_STYLE = { glow: "#fff4b0", core: "#ffe27a", mid: "#fffbe0", hot: "#ffffff", look: "star" };
// The strip's corner buttons (☰, 🔊: right 6..46, top 4..22): what a trainer says and pays, by
// the right corner where it stands, keeps left of them (it covered ☰ for seconds).
const CORNER_W = 56;
const WIN_SAY_MS = 2200, WIN_WALK_AT = 2500, WIN_WALK_MS = 1300, WIN_PAY_END = 4800;
const trainerMon = (m) => ({ dex: m.dex, nature: m.nature, trainer: true, size: 1, ...(m.held ? { held: m.held } : {}), ...(m.moves ? { moves: m.moves } : {}), ...(m.mega != null ? { mega: "on", ...(m.mega ? { megaKind: m.mega } : {}) } : { mega: "off" }), ...(m.legend ? { legend: true } : {}), ...(m.alpha ? { alpha: true } : {}) });
import { loadPicks, assign, randomEntry, gainJob, EVOLVE_JOBS, evolveJobs, CANDY_JOBS, MAX_HEARTS, withHearts, itemUse, useItem, HEAL, REVIVE, needsText, evolveNeeds, takeHeld, HELD_IDS, familyOf, youngOf, subAgents, cardOf, withFriend, friendOf, FRIEND, FRIEND_MAX, fromFolders, leaderOf, boxList, raised, rivalsOf, agentOfToast, switchedPick, trimPanes, fromBox, boxOnSwitch, rollShiny, nameFor, cleanNick, sessionUsed, sayingOf, TIRED_AT, heartsText, holdersOf, visitorPick, expShareTarget, allJobs, canPurify, purified, PURIFY_HEARTS, PURIFY_PAY } from "./picks.js";
import { ITEMS, STONES, loadBag, addItem, mark, PRICE, money, sell, sellPrice, visitorGift, maxBuy, grouped, groupOf, jobPay, backPay, addMoney, buy, loadBoosts, withBoost, BOOST_MS, pickup, pickupDelay, CANDY_JOB_MS, shinyOdds, badges, badgeSet, perks, CHARM_JOBS, CHARM_ART, itemAbout, takersOf, holdOrder, HOLD_SHOWN, badgeGifts, badgeProgress, nextBadge, MAX_ITEM, GROUPS } from "./items.js";
import { forEachSafe, logOnce } from "./safe.js";
import { layoutTags } from "./tags.js";
import { releasePay, releasable, SORTS, sortBox, duplicates } from "./box.js";
import { pickMove, struggle, CRIT, movesetOf, learnableOf, chosenOf, MAX_MOVES, MOVES, TOP_MOVE, powerOf, missOf, PRIORITY, DRAIN, EXCLUSIVE, NO_REPEAT, isOdd, foresight } from "./moves.js";
import { MULTI_POWER, FIXED_MOVES, ODD_MOVES } from "./more-moves.js";
import { SELF_STAGES as GEN_SELF, RECOIL as GEN_RECOIL, RECHARGE, CONFUSE } from "./move-stages.js";
import { SIG_SELF, SIG_RECOIL } from "./sig-moves.js";
import { FORM_ITEM_IDS, REGION_MAPS, KEPT_ITEMS } from "./form-items.js";
const SELF_STAGES = { ...GEN_SELF, ...SIG_SELF }, RECOIL = { ...GEN_RECOIL, ...SIG_RECOIL };
import { MOVE_FLAGS } from "./ability-data.js";
import { plateType, PLATE_NAMES, LEGEND_PLATE, moveFails, FAIL_SAY, typesNow, LOSES_TYPE, REACH, COUNTER, counterShare, UTILITY, useUtility, blockedBy, WEATHER_TURNS, weightOf, healShare } from "./abilities.js";
import { keyNow, formIn, formMove, formEnd, formWeather, gulpAfter, illusionIn, priorityOf, quickOf, pranksterFails, majestyStops, moldOff, weightNow, loafs, effectChance, stenchChance, raidMove, onContact, roundEnd, loveSkip, drainSign, debrisIn, seenStatus, statusMoveAt, puppet, sheerDrops, shielded, charmGender, hitTypes, changeStages, accRoll, flinchedUp, dancer, badDreams, locks, rampageAfter, forcedMove, lostTurn, RAMPAGE, chargeTurn, vanished, CHARGE, powerNow, afterLanded, heldItem, SPARES, LANDED_SAY, confuseTurns, confusedTurn, CONFUSE_POWER, sleepTurns, abilityOf, abilityName, abilityText, rollAbil, isHidden, works, newSide, meet, speedMul, immuneTo, onHit, afterHit, endTurn, sturdyHolds, stageBy, stageWords, selfHurt, sayName, quickClaw, leftovers, lockOf, slotsOf, megaAbility, megaEvolve, suckerFails, knownImmune, trapped, fetches, wimps, CRASH, IGNORE_STAGES, CHOICE, canStatus, statusSkip, statusEnd, orbStatus, STATUS_SAY, SKIP_SAY, STATUS_NAMES_SHORT, fieldIn, fieldTick, setWeather, setTerrain, weatherIn, weatherFor, airLocked, terrainStops, grounded, topStat, SETS_WEATHER, SETS_TERRAIN, WEATHER_SAY, TERRAIN_SAY } from "./abilities.js";
import { RAID_REST, RAID_WORK, MAX_EGGS, EGG_MS, eggsOn, outbreakOfDay, outbreakAt, outbreakPick, outbreakPace, newRaid, loadRaid, raidPhase, laysEgg, raidHit, cooldownLeft, raidReward, bossPick, BOSS_SIZE, COUNTER_MS, BOSS_PUSH } from "./events.js";
import { restSpot, roomAt, campSeats } from "./rest.js";
import { typeOf, TYPE_ICON, TYPES, TYPE_COLOR, typeText, typeLabel } from "./types.js";
import { statsFull, damage, moveHow, OWN_TAKE, hpRatio, effectOn, effectOnTypes, sixStats, gameDamage, isFixed } from "./trainer.js"; // (damage, moveHow: a move's average damage, for picking as the games' trainers)
import { effortOf, speedOf, healthNow, healed, baitFor, AUTO_BAIT, withEvolved, hitWild, hitBack, typesOf, bestType, bestEffect, fighterKey, isFormKey, RED, OVERKILL, OVERKILL_GREEN, OWN_REST, ALPHA_SIZE, dayOf, LEGENDARY, BALLS, BAIT, LEGEND_THROWS, purse, PURSE_CHANCE, TIP, allowance, isLegendary, isLocked, wildPick, throwBall, ballFor, catchChance, natureOf, natureMul, natureText, caughtPick, loadDex, withSeen, withCaught, shinyUnlocked, dueGoals, nextGoal, goalText, dexByRegion, DEX_TOTAL, DEX_GOALS, trainerEntries, trainerKeys, openEntries, loadDaily, progress, taskText, taskPay, payText, recapText, BONUS, NATURES } from "./trainer.js";
import { wrapRow, exitX, entryX, wrapOk, clearWalk } from "./wrap.js";
import { sparTurns, withResult, recordOf, whoOf, NOTE_TEXT, STATUS_COLOR, SIDE_EFFECTS } from "./spar.js";
import { newCode, parseCode, fighterOf, clampFighter, trainerName, LAN_ROOM_MS, LAN_STEP_MS, LAN_SAY_MS, LAN_NOBODY, lanStartAt, lanErrorText, lanLine, lanPick, lanPlay, lanResultText, withLanResult, lanRecordOf } from "./lan.js";
import { makeRelay, ntfyDeps, hostRoom, joinRoom, RelayTimeout } from "./lan-relay.js";
const STAGE_STATS = ["atk", "def", "spa", "spd", "spe"];
import { duel } from "./react.js";
import { reactionAnim, focusEdge, onFocus, onStatus, onSeason, onFidget, onCelebrate, battle, battleSpots, reactIcon, sparPair, teasePair, attackPair, teaseSpot, onPoke, TEASE_GAP, shaken, dropTarget, onDizzy, SPAR_GAP, onCombo, COMBO_GAP, onStir, sleepAfter, effectiveMood, pose, megaShown } from "./react.js";
import { blowWord, MAX_GAP, EVOLVE_MS, EVOLVE_BURST, EVOLVE_WHITE, EVOLVE_SWAPS, evolveShape, MEGA_MS, MEGA_BURST, HATCH_SHAKE, HATCH_MS, RAINBOW, MEGA_STYLE, GOLD_STYLE, residueOf, RESIDUE_FROM, RESIDUE_MS, RESIDUE_FADE, statusAura, AURA_GIVEN, AURA_TICK, AURA_SKIP, AURA_THAW, VOLLEY, ARC_PEAK, dashAt, HITSTOP, MEGA_SHORT, megaTiming, megaParts, megaTimes, fightGap, specialParts, specialTimes, stopOf, stopOfMove, physicalParts, physicalTimes, signatureParts, signatureTimes, MISS_WORD, MISS_KNOCK, slashParts, speedLines, CHARGE_MS, travelOf, chargeParts, damageText, launchSound, hitSound, moveStyle, shotParts, power, burstParts, knockOf, effectWord, wildSpot, KNOCK_OUT, KNOCK_BACK, SHAKE_MS, THROW_UP, THROW_DOWN, INTO_BALL, SHAKE_FROM, SHAKE_EVERY, WOBBLE, wobbling, throwEnd, MOVE } from "./fx.js";
import { rollGender, genderFrom, genderMark, femaleSprite, GENDER_COLOR } from "./gender.js";
import { loadCare, careWork, hatchPick, canBreed, whyNot, LAY_MIN, LAY, hatchMinutes, groupsOf, BORN_KEPT } from "./breed.js";
import { weatherNow, battleBoost, BATTLE_WEATHER, boosts, WEATHER_HIT, WEATHER_SHARE, weatherText, rollSize, sizeClass, drawSize, withRecord, sizeText, knockMul, recordSize, sizeMiss } from "./weather.js";
import { ensureMegaMark, MEGA_MARK_REL, ensureTrainer } from "./sprites.js";
import { ensureScene } from "./sprites.js";
import { cachedIcons, ensureRing, RING_REL, AURA_REL, loadSprite, ensureIcon, iconPath, ensureArt, artPath, ensureCry, ensureQuietCry, ensureWhite, whitePath, imageMagick, savedMegas, refreshMegas, latestVersion } from "./sprites.js";

const SLOT = 128; // width of one Pokémon's box (sprite, bubble)
const AMBIENT_MS = 1000; // snow, leaves, a rainbow: redrawn once a second (each redraw is the whole window)
const APPEAR_MS = 3500; // "A wild … appeared!" in the corner it walks in from, this long
const REST_GAP = 60; // a resting Pokémon keeps this far from the others on its row: room for a name
const NAME_GAP = 100; // one stepping out of a trainer's or a raid boss's way: room for a whole name
const WRAP_CHANCE = 0.3; // with rows: how often a walk goes off the edge onto the next row
const OFF = 40; // how far past the edge it walks before it turns up on the next row
const EDGE = 28; // how close to the strip's edges a Pokémon walks (its tag has its own layer)
// A friend's battle on the strip (lanShow): each team's places either side of the middle (the
// first nearest), the band kept clear for it, how fast they walk, the pause between beats, and
// how long the sprites are waited on before it starts anyway.
const LAN_HOME = 150, LAN_APART = 50, LAN_BAND = LAN_HOME + 2 * LAN_APART + 30, LAN_PAUSE_MS = 700, LAN_LOAD_MS = 10000;
// A friend's battle keeps time with the friend's screen: each walk takes as long whatever the
// strip's width (in and off, up to meet, back), each step from when the one before was due to end.
const LAN_IN_MS = 3500, LAN_MEET_MS = 1400, LAN_BACK_MS = 1400;
const LAN_ERROR_MS = 20000; // what went wrong stays on the strip this long, unless OK'd
const LABEL_H = 18; // name tag under the feet
const TAG_LINES = 2; // lines kept under each row for names: fixed, so the ground lines never move
const FEET = 24; // ground line, px above the strip's bottom
const SPEED = { working: 70, idle: 32 }; // px per second
const SEASON_CHANCE = 0.3;
const MOVED_KEY = `${MOD}-sidebar-moved`; // when cards in the sidebar were moved onto Pokémon Sidebar, once
const CARD_OPEN_KEY = "agent-card-open"; // Pokémon Sidebar asks for one's Box card: { address, at }
const CARDS_KEY = `${MOD}-cards-default`; // when a new player's agents were first put as cards
const SHIPPED = ["main", "terminals", "win98"];
// Whether Pokémon Sidebar (this repo's mods/pokemon-sidebar) is installed next to this mod.
const sidebarModHere = () => readTextFile(`${appHome()}/mods/${SIDEBAR_MOD}/mod.json`).then((raw) => raw !== null, () => false); // Herdr's built-in layouts: a mod can't change them
const BOOSTS_KEY = `${MOD}-boosts`; // Shop boosts on now: { <item id>: until }
const FESTIVAL_KEY = `${MOD}-festival`; // when a Festival Ticket was last used
const FESTIVAL_MS = 6000; // its fireworks
const BOOST_GAP = 30000; // with X Attack: how soon one may spar again
const DEX_KEY = `${MOD}-dex`; // the Pokédex (trainer.js loadDex)
const DAILY_KEY = `${MOD}-daily`; // the day's Research (trainer.js loadDaily)
const AUTO_KEY = `${MOD}-auto-update`; // { tried: version, at }: the version last updated to by itself
const UPDATED_KEY = `${MOD}-updated`; // { from, to, at }: just updated by itself (the strip says so)
const BALL_KEY = `${MOD}-ball`; // the ball chosen to throw (Bag, or right-click a visitor); none: Auto
const RAID_KEY = `${MOD}-raid`; // the raid on now (events.js), the same in every window
const OUTBREAK_KEY = `${MOD}-outbreak`; // an outbreak called on top of the day's: { dex, from, until }
const BAIT_KEY = `${MOD}-bait`; // the Berry fed before each ball (Bag), while there are some
const LEGEND_KEY = `${MOD}-legend`; // when the Research last called a legendary Pokémon over
const RIVAL_KEY = `${MOD}-rival`; // the Rival: its record, its starter, when it comes next (trainers.js loadRival)
const CARE_KEY = `${MOD}-daycare`; // the Day Care: two of the Box left together, their egg (breed.js loadCare)
const TOWER_KEY = `${MOD}-tower`; // the Battle Tower: the climb on now and the best one (trainers.js loadTower)
const towerNow = () => loadTower(shared(TOWER_KEY));
// A climb's lives: TOWER_LIVES, or as many of yours as are on screen if fewer (two of them: two
// lives; it waited, three lives and nobody left to send, till its trainer gave up).
// Set when the climb begins (`run.lives`); more agents opened in it add theirs, three at most
// (kept, once added, should one close).
const towerLives = (run = null) => run?.lives ?? Math.min(TOWER_LIVES, Math.max(1, new Set(agents().map((a) => a.pane).filter(Boolean)).size));
const saveTower = (t) => setShared(TOWER_KEY, t);
const VISITOR_KEY = `${MOD}-visitor`; // the wild one or trainer here, as last settled: { at, v } (keepVisitor), back after a reload
const VISITOR_KEEP_MS = 10 * 60000; // kept that long at most
const HONEY_KEY = `${MOD}-honey`; // when Honey was last used (the strip calls a visitor over)
// A wild one crosses the strip in CROSS_S seconds, however wide it is (45 px/s on a 1750 px strip,
// as it always walked there; a sidebar's 400 px took 9 s, gone before you could catch it), never
// slower than MIN_WALK px/s (it'd look stuck). `stripWidth`: the strip's, as the visit sees it.
const CROSS_S = 39, MIN_WALK = 15;
let stripWidth = 1750;
const VISIT_SPEED = 45; // px per second (a raid's boss walking off)
// A legendary takes its time (half as fast): longer to go after it with its 20 balls.
const walkSpeed = (pick) => Math.max(MIN_WALK, stripWidth / CROSS_S) * (pick?.legend ? 0.5 : 1);
// A wild one's own pace: dashing (wildacts.js), or running off laughing after a tease.
const paceOf = (v) => walkSpeed(v.pick) * (v.speedK ?? 1);
const SPAR_CHANCE = 1 / 240;
const TEASE_CHANCE = 1 / 480; // per tick: about every 2 minutes while one is asleep near an idle one
const FIDGET_CHANCE = 0.15; // idle, about to stroll: how often it fidgets instead (nods, sits, twirls…)
const COMBO_CHANCE = 1 / 480; // per tick: about every 2 minutes while an agent and its sub-agent both work
const CAMP_GAP = 46; // px between seats round the campfire // per tick (4 a second): about once a minute while a pair is ready // idle, about to stroll: how often it reacts to the season instead
// props.rows (> 1): agents take turns across that many rows; each roams its whole row, passing
// the others, and the block grows to fit the rows.

// ---- who is which Pokémon -------------------------------------------------------

const slotOf = (a) => a.pane || a.address;
// Every entry the picker can list (species and their forms), for fetching icons in the background.
const ALL_ENTRIES = searchEntries("", Infinity).entries;
const entryKey = (e) => `${e.dex}${e.form ? `-${e.form}` : ""}`;
// (A Mega is keyed by the X or Y really shown, so a Mega Y drawn later replaces the X stand-in.)
// Drawn with its own female sprite (gender.js): a female of one of the 59, in its usual form.
const asFemale = (pick, mega = false) => !mega && !pick.form && pick.gender === "f" && femaleSprite(pick.dex, pick.shiny);
const spriteKey = (pick, mega = false) => `${pick.dex}${pick.form ? `f${pick.form}` : ""}${mega ? `m${megaForm(pick.dex, pick.megaKind)?.kind ?? ""}` : ""}${asFemale(pick, mega) ? "g" : ""}${pick.shiny ? "s" : ""}`;

// Saved picks, live: the picker (another copy of this mod) writes them too.
// Every Pokémon saved, read and checked (loadPicks): a few ms with a full Box (300), and a
// render asks many times (the picker's preview a dozen). Read once per render or tick and
// kept till it ends (`readOnce`: nothing is saved while a view draws): a preview with ~250 in
// the Box went past Herdr's time for a render ("This view could not be re-rendered:
// interrupted", in loadPicks), and its buttons did nothing.
// The same for the Pokédex (read and checked: 6 times in a preview) and the favourites: `kept`,
// by key, dropped when this mod saves that key (`forgetKept`).
const kept = new Map();
let reading = false; // a render or tick under way (readOnce)
function keptRead(key, load) {
  if (!reading) return load();
  if (!kept.has(key)) kept.set(key, load());
  return kept.get(key);
}
const forgetKept = (key) => kept.delete(key);
// And from one tick to the next: every save stamps PICKS_REV_KEY (a small number, cheap to
// read); the same stamp as last read, the same Pokémon, kept (`picksCache`) instead of read and
// checked again (~250 of them, a 47 KB copy: most of a tick's time, 40–900 ms with the machine
// busy). Never changed in place (tests freeze it: `globalThis.__freezePicks`).
const PICKS_REV_KEY = `${MOD}-picks-rev`;
let picksCache = null; // { rev, panes }
function picksNow() {
  const rev = shared(PICKS_REV_KEY) ?? 0; // (none yet: 0, till the first save)
  if (picksCache?.rev === rev) return picksCache.panes;
  const panes = loadPicks(shared(MOD), null).panes;
  if (globalThis.__freezePicks) { for (const p of Object.values(panes)) Object.freeze(p); Object.freeze(panes); }
  picksCache = { rev, panes };
  return panes;
}
// After a save: a new stamp, so every copy (the picker, the Bag, another window) reads them again.
function picksSaved() {
  picksCache = null;
  setShared(PICKS_REV_KEY, Date.now() * 1000 + Math.floor(Math.random() * 1000));
  forgetKept(MOD);
}
const savedPicks = () => keptRead(MOD, picksNow);
// Each render and tick starts afresh (they are never nested). Herdr stops one that runs too long
// with an error no `finally` sees ("interrupted"): a depth counted up and down stayed up after it,
// and that copy kept its first read for good: the strip never saw a Pokémon brought out from a
// menu, and its next save (a job done) wrote the old ones back, the Box with them.
function readOnce(f) {
  reading = true;
  kept.clear();
  try { return f(); } finally { reading = false; kept.clear(); }
}

function savePicks(update) {
  // The newest 300 panes are kept; what a forgotten one's Pokémon held goes back into the Bag.
  // Saved panes go last (the most recent), so the ones forgotten first are the longest untouched;
  // panes on screen and those being saved now are never forgotten.
  const next = { ...savedPicks() };
  for (const k of Object.keys(update)) delete next[k];
  Object.assign(next, update);
  let onScreen = [];
  try { onScreen = agents().map((a) => a.pane).filter(Boolean); } catch {}
  const { panes, returned } = trimPanes(next, 300, new Set([...onScreen, ...Object.keys(update)]));
  setShared(MOD, { v: 2, panes });
  picksSaved(); // (a render that saves reads them again)
  if (returned.length) {
    let b = bag();
    for (const id of returned) b = addItem(b, id);
    saveBag(b);
  }
}

// Each agent's folder now (its program's working folder, else where its terminal started).
function foldersNow() {
  try {
    return Object.fromEntries(terminals().filter((x) => x?.address).map((x) => [x.address, x.foreground?.cwd ?? x.cwd]).filter(([, c]) => typeof c === "string"));
  } catch {
    return {};
  }
}

// What each agent says it's doing now (its status message), by address.
function sayingsNow() {
  try {
    return Object.fromEntries(terminals().filter((x) => x?.address).map((x) => [x.address, sayingOf(x)]).filter(([, m]) => m));
  } catch {
    return {};
  }
}

// What the badges read from the Pokémon on screen now: the most hearts, and how close the
// closest one is to evolving (0..1).
function liveForBadges(saved = savedPicks()) {
  const picks = agents().map((a) => a.pane && saved[a.pane]).filter(Boolean);
  return {
    best: Math.max(0, ...picks.map((p) => p.hearts ?? 0)),
    evolve: Math.max(0, ...picks.map((p) => cardOf(p).progress ?? 0)),
    caught: pokedex().caught.length, // kinds in the Pokédex (Cascade, Earth)
    towerBest: towerNow().best, // (Volcano)
  };
}
// The badges' perks now (items.js perks), looked up every few seconds.
let perkCache = { at: 0, v: null };
function perkNow() {
  if (!perkCache.v || Date.now() - perkCache.at > 5000) perkCache = { at: Date.now(), v: perks(badgeSet(summary(stats(), 0), bag().marks, liveForBadges())) };
  return perkCache.v;
}

// The favourite Pokémon (the picker's ★), shared by every pane.
const favs = () => keptRead(FAVORITES_KEY, () => loadFavorites(shared(FAVORITES_KEY)));
const setFavs = (keys) => { setShared(FAVORITES_KEY, { v: 1, keys }); forgetKept(FAVORITES_KEY); };

// Every agent on the strip: herdr's agents, and (Settings: Sub-agents) the sub-agents it leaves out.
function herdAgents() {
  const list = agents();
  if (!settingsNow().family) return list;
  let terms = [];
  try { terms = terminals(); } catch {}
  return [...list, ...subAgents(list, terms)];
}

// Takes panes out of the saved picks (a Pokémon that moved to a new pane of its folder).
function forgetPanes(keys) {
  if (!keys.length) return;
  const next = { ...savedPicks() };
  for (const k of keys) delete next[k];
  setShared(MOD, { v: 2, panes: next });
  picksSaved();
}

const paneless = {}; // sub-agents' picks: not saved, only kept while the app runs
// Who is which Pokémon. Only the counting strip (`write`, its leader: see electLeader) saves what
// this decides (a folder's Pokémon given back, who each folder has); everyone else (dialogs,
// other strips) reads the same answer without writing.
const assignAll = (list, { write = false } = {}) => {
  const keys = Object.keys(paneless);
  for (let i = 0; i < keys.length - 200; i++) delete paneless[keys[i]]; // forget the oldest
  let terms = [];
  try { terms = terminals(); } catch {}
  // A new agent in a folder that had a Pokémon before gets it back (fromFolders).
  const raw = shared(FOLDERS_KEY);
  const folders = raw?.v === 1 && raw.folders && typeof raw.folders === "object" ? raw.folders : {};
  const cwdOf = Object.fromEntries(terms.filter((t) => t?.address && typeof t.cwd === "string").map((t) => [t.address, t.cwd]));
  const saved = savedPicks(); // read once (it was twice: ~25 KB parsed and checked each time)
  const back = fromFolders(list, saved, folders, cwdOf);
  let panesNow = saved;
  if (Object.keys(back.inherit).length) {
    if (write) { savePicks(back.inherit); forgetPanes(back.forget); }
    panesNow = { ...panesNow, ...back.inherit };
  }
  if (write && JSON.stringify(back.folders) !== JSON.stringify(folders)) {
    const keys = Object.keys(back.folders);
    for (let i = 0; i < keys.length - 300; i++) delete back.folders[keys[i]]; // forget the oldest folders
    setShared(FOLDERS_KEY, { v: 1, folders: back.folders });
  }
  // Settings → New agents: Favorites: a new agent's Pokémon is one of the favourites.
  // Trainer mode: what you caught (and the starters); otherwise any species but the legendaries
  // not caught yet (unless Settings opened them).
  const st = settingsNow();
  const d = pokedex();
  const open = (e) => !isLocked(e.dex, d, st.legendsOpen);
  const pool = st.trainer ? trainerEntries(d)
    : st.newFrom === "favorites" ? favoriteEntries(favs()).filter(open)
    : st.legendsOpen ? null : openEntries(d);
  const r = assign(list, write ? savedPicks() : panesNow, paneless, charmOdds(), pool);
  // Sub-agents (Settings: on): their agent's Pokémon, younger. `family`: child -> parent address.
  r.family = {};
  if (settingsNow().family) {
    r.family = familyOf(list, terms);
    for (const [child, parent] of Object.entries(r.family)) if (r.ids[parent]) r.ids[child] = youngOf(r.ids[parent]);
  }
  return r;
};

// The Bag (items.js), shared by every pane and window.
const bag = () => loadBag(shared(BAG_KEY));
const saveBag = (b) => setShared(BAG_KEY, b);
const isNight = (d = new Date()) => nightness(d.getHours() + d.getMinutes() / 60) >= 0.5;
const seasonNow = () => { const s = seasonAt(new Date()); return s.t < 0.5 ? s.a : s.b; };
// Shiny Charm: the odds for new agents' Pokémon, from all jobs done (looked up once a minute).
let odds = { v: 64, at: 0 };
function charmOdds() {
  if (Date.now() - odds.at > 60000) odds = { v: Math.max(8, Math.round(shinyOdds(summary(stats(), 0).jobs) / perkNow().shiny)), at: Date.now() }; // (the Earth Badge: ×1.25)
  return odds.v;
}
// Bring out: the boxed Pokémon `boxSlot` goes to `pane` (the picker's In the Box, the Bag's Box
// tab). The one there goes to the Box if raised (the same species too); its Everstone stays with
// the pane, and what it holds too unless the boxed one holds something (then it goes back into
// the Bag). `mega`: the Mega setting to give it (the picker's), else its own. False if it's gone.
// A Battle Tower climb on: one of yours swapped for another (brought out of the Box, or a new
// kind chosen) comes in with its agent's health as it stands, less TOWER_SWITCH (fresh ones from
// a full Box made a climb as long as you liked). Down (fainted), it stays down.
function towerSwap(pane) {
  if (!pane || !towerNow().run) return;
  const hp = hpOf(pane);
  if (hp == null) return;
  keepHp(pane, { hp: Math.max(0.01, hp - TOWER_SWITCH), at: Date.now() });
}
function bringOut(boxSlot, pane, mega) {
  const saved = savedPicks();
  const b = saved[boxSlot];
  if (!b || boxSlot === pane) return false;
  const cur = saved[pane];
  if (cur?.held && b.held) saveBag(addItem(bag(), cur.held));
  const next = { ...b, ...(mega ? { mega } : {}), ...(b.held || !cur?.held ? {} : { held: cur.held }), ...(cur?.stay ? { stay: true } : {}) };
  const away = cur ? boxOnSwitch(cur, b, Date.now(), { same: true }) : null;
  savePicks({ ...(away ? { [away.key]: away.pick } : {}), [pane]: next });
  forgetPanes([boxSlot]);
  towerSwap(pane);
  return true;
}

// Two of yours on screen trade places: each goes to the other's agent, with its health, what it
// holds, its moves and hearts (all it is: its saved pick, its kept health). False if either has none.
function swapPanes(a, b) {
  const saved = savedPicks();
  const pa = saved[a], pb = saved[b];
  if (!a || !b || a === b || !pa || !pb) return false;
  savePicks({ [a]: pb, [b]: pa });
  const hp = { ...(shared(HP_KEY) ?? {}) }, ha = hp[a], hb = hp[b];
  delete hp[a]; delete hp[b];
  setShared(HP_KEY, { ...hp, ...(hb ? { [a]: hb } : {}), ...(ha ? { [b]: ha } : {}) });
  // A climb on: one out of it (fainted in it) stays out, wherever it goes.
  const tw = towerNow();
  if (tw.run?.out?.some((x) => x === a || x === b)) saveTower({ ...tw, run: { ...tw.run, out: tw.run.out.map((x) => (x === a ? b : x === b ? a : x)) } });
  return true;
}
// Agents on screen besides `slot`'s, with a Pokémon (a menu's Swap row): [{ pane, pick, tag }].
const swapMates = (slot) => { const tabs = tabsById(); return herdAgents().filter((a) => a.pane && a.pane !== slot && savedPicks()[a.pane]?.dex).map((a) => ({ pane: a.pane, pick: savedPicks()[a.pane], tag: tagOf(a, tabs) })); };
// One pane's saved Pokémon, changed by f (null: leave it). Returns the new one.
function updatePick(slot, f) {
  const cur = slot && savedPicks()[slot];
  const next = cur && f(cur);
  if (!next) return null;
  savePicks({ [slot]: next });
  if ((next.hearts ?? 0) >= MAX_HEARTS && !bag().marks.fullHearts) saveBag(mark(bag(), { fullHearts: true }));
  return next;
}
// The moves chosen for one of yours as `key` (fighterKey: it, or its Mega), names or null (its
// own four): as it is, `moves`; as a Mega, that Mega's (`megaMoves`, by kind: "X", "Y", "M" for
// the one Mega), never the others' (a Mega with none chosen fights with its own four).
const megaSlot = (kind) => kind || "M";
function chosenFor(pick, key) {
  const kind = /^\d+m([XY]?)$/.exec(String(key))?.[1];
  return (kind !== undefined ? pick?.megaMoves?.[megaSlot(kind)] : pick?.moves) ?? null;
}
const movesFor = (pick, key) => movesetOf(key, chosenFor(pick, key));
// Its types as it fights: Arceus (Multitype) holding a Plate, that type (abilities.js PLATES); else its own.
const heldTypes = (pick, key, slot = "") => (plateType(pick?.held) && abilityOf(pick, slot) === "multitype" ? [plateType(pick.held)] : typesOf(key));
// One of yours as it fights as `key` (spar.js's side): a spar on the strip, a friend's battle from
// the Box. `slot`: whose ability (its pane, or its Box slot).
const fightSide = (p, k, slot) => ({ key: k, alpha: !!p.alpha, shadow: !!p.shadow, hearts: p.hearts ?? 0, size: p.size, effort: effortOf(p), nature: p.nature, moves: chosenFor(p, k) /* its Mega's own when it fights as one (its base four drew Solar Beam on Mega X) */, ab: abilityOf(p, slot), megaAb: megaAbility(k) /* its own first, then its Mega's: spar.js */, held: p.held, nfe: !!p.dex && evolutionsOf(p.dex).length > 0 && k === fighterKey(p.dex, { form: p.form }), ...(p.gender ? { gender: p.gender } : {}) /* (Cute Charm) */ });
// What a visitor kept says (keepVisitor): "none" when there's none to keep.
// (A trainer's Pokémon fainted, its next not out yet: kept as last settled (KEEP_AS_IS), not
// "none": a reload then lost the whole trainer, the Rival too.)
const KEEP_AS_IS = "keep";
// Yours down in a fight with a wild one or a trainer's: its blow, or its own move's recoil.
// Protean's words ("protean:fairy"): said apart, before its move.
const PRO_KEY = /^(protean|libero):/;
const PROTEAN = ["protean", "libero"];
// The types its target is hit as (hitWild, hitBack ctx.tt): the one Protean made it; and Scrappy's
// Normal and Fighting moves hit a Ghost type (as if it weren't one).
// (abilities.js hitTypes: Mind's Eye's too.)
function ttOf(att, def, defKey, type, weather = null) {
  const tt = hitTypes(att, def, typesOf(defKey), type, weather); // (strong winds: a Flying type's weaknesses neutral)
  return tt ? { tt } : {};
}
const ownDown = (fx) => !!(fx?.back?.fainted || fx?.ownRecoil?.fainted || fx?.endDown);
const visitorSig = (v) => (v?.trainer && v.fainted && !v.trainer.beaten && !v.trainer.leaving ? KEEP_AS_IS
  : !v || v.raid || v.fainted || v.trainer?.beaten || v.trainer?.leaving ? "none"
  : JSON.stringify([v.id, v.pick?.hp, v.pick?.dex, v.throws, v.gift, v.paid, v.start, v.halt?.kind, v.halt?.until, v.trainer?.idx, v.trainer?.fighter]));
// A trainer's battle under way (fought, not over): its id and the heals used in it (TRAINER_HEALS:
// shared, so the Bag, a menu or the Box anywhere count alike), else null.
const TRAINER_HEALS_KEY = `${MOD}-trainer-heals`;
// The one of yours facing a trainer's Pokémon that can strike it now (out, not fainted, the battle
// not over): { id, pane } or null, kept by the strip that counts (syncFighting). Only its heals go
// without limit, each its turn (fighterPane); between its Pokémon or once it's beaten, no one is.
const FIGHTING_KEY = `${MOD}-fighting`;
const CHOOSE_MS = 6000; // Choose moves: this long to pick, then it picks itself
const SETUP_NOTE_MS = 1400;
const PRO_MS = 900; // Protean's "Protean: Grass", before its move's name (its move this much later)
const SWAP_ROW = 6; // a Pokémon menu's Swap row: this many a line (58 + 4 px each, 400 wide)
const HOVER_OPEN = 350, HOVER_CLOSE = 120; // a hover card: after resting this long; gone this long after leaving // a setup move's words (Swords Dance! Atk↑↑), this long
// A wild one a fight left asleep: it lies still where it is (a "slp" stop) till it wakes, each ball
// one of its sleeping turns, as the games'; untouched this long, it wakes by itself. Its "It woke
// up!" over its head this long.
const SLEEP_HALT_MS = 30000, WOKE_MS = 1600;
const ITEM_TURN_MS = 700, ITEM_TURN_FRESH = 30000; // its turn after an item: this soon; an item this old, none
function trainerFight() {
  const v = shared(VISITOR_KEY)?.v;
  if (!v?.trainer?.fought || v.trainer.beaten || v.trainer.leaving) return null;
  const h = shared(TRAINER_HEALS_KEY);
  return { id: v.id, used: h?.id === v.id ? h.n : 0 };
}
// The pane of yours fighting a trainer now, or null.
function fighterPane() {
  const f = shared(FIGHTING_KEY);
  return f?.pane && f.id === shared(VISITOR_KEY)?.v?.id ? f.pane : null;
}
// A climb on: healing one of yours not fighting (hurt, or out of it: a Berry, a Revive) only
// TOWER_BENCH_HEALS a floor; the one fighting, as often as you like (each takes its turn). A Revive
// counts as for one not fighting (the one that fainted in the fight too).
function healBlocked(slot, id) {
  if (!TOWER_HEAL_IDS.includes(id)) return false;
  const run = towerNow().run;
  if (!run || (slot === fighterPane() && !REVIVE[id])) return false; // (a Revive: fainted, it's out of the fight, as the games')
  const hp = hpOf(slot);
  return (hp == null || hp < 1) && (run.benchHeals ?? 0) >= TOWER_BENCH_HEALS;
}
// Uses an item from the Bag on one of yours (the Bag, the picker, its menu, the Box): it as saved
// now, never a stale copy. What it held goes back in the Bag. The result (useItem's), or null.
function useOn(slot, id) {
  const live = slot && savedPicks()[slot];
  if (!live || !hasItem(id) || healBlocked(slot, id)) return null;
  const bench = slot !== fighterPane() || !!REVIVE[id];
  // A Battle Tower climb on: TOWER_HEALS healing items a floor (Berries, Revives).
  const climb = TOWER_HEAL_IDS.includes(id) ? towerNow() : null;
  // (No limit, in a climb or a trainer's battle: each one takes your turn, as the games'.)
  const fight = TOWER_HEAL_IDS.includes(id) ? trainerFight() : null;
  const r = useItem(live, slot, id, { night: isNight(), day: dayOf(Date.now()), hpOf }, Date.now());
  if (!r) return null;
  // (Revived in a climb: back in it, to fight again; the life it cost stays lost.)
  if (climb?.run && (r.heal || r.revive)) saveTower({ ...climb, run: { ...climb.run, heals: climb.run.heals + 1, benchHeals: (climb.run.benchHeals ?? 0) + (bench ? 1 : 0), out: r.revive ? climb.run.out.filter((x) => x !== slot) : climb.run.out } });
  // (Only one used on the one fighting takes its turn; one not in the fight, its floor's heal in a climb.)
  if (fight && (r.heal || r.revive) && slot === fighterPane()) setShared(TRAINER_HEALS_KEY, { id: fight.id, n: fight.used + 1, at: Date.now() }); // (`at`: the strip gives the trainer its turn)
  savePicks({ [slot]: r.pick });
  healBy(slot, r.heal);
  reviveBy(slot, r.revive);
  saveBag(addItem(addItem(bag(), id, KEPT_ITEMS.has(id) ? 0 : -1), r.back ?? id, r.back ? 1 : 0)); // (a tool or a Map: kept)
  if (r.evolved) noteEvolved();
  if ((r.pick.hearts ?? 0) >= MAX_HEARTS && !bag().marks.fullHearts) saveBag(mark(bag(), { fullHearts: true }));
  if (id === "berry" || id === "sitrus-berry") research("berry");
  return r;
}
// What it holds, back into the Bag. True if it held something.
function takeFrom(slot) {
  const now = slot && savedPicks()[slot];
  const r = now && takeHeld(now);
  if (!r) return false;
  savePicks({ [slot]: r.pick });
  saveBag(addItem(bag(), r.back));
  return true;
}

// dev.js (git-ignored): commands for trying things on this machine; absent elsewhere.
let dev = null;
import("./dev.js").then((m) => { dev = m; }, () => {});
const devApi = { bag: () => bag(), savePicks: (u) => savePicks(u), research: (ev, n, dex) => research(ev, n, dex), saveBag: (b) => saveBag(b), addItem, buyItem: (id, n = 1) => { const b = buy(bag(), id, n); if (b) saveBag(b); return !!b; }, useOn: (slot, id) => useOn(slot, id), shared, setShared, HONEY_KEY, LEGEND_KEY, openBag: (t, sel) => openBag(t, sel), herdAgents: () => herdAgents(), picks: () => savedPicks(), openMon: (slot, pick, tag, mega) => openMon(slot, pick, tag, mega), openPick: (slot, pick, tag, more) => openOverlay({ mod: MOD, kind: "dialog", width: 640, height: 760, props: { picker: true, slot, current: pick, tag, ...more } }) };

// The Pokédex and the day's Research (trainer.js), shared by every window.
const pokedex = () => keptRead(DEX_KEY, () => loadDex(shared(DEX_KEY)));
const saveDex = (d) => { setShared(DEX_KEY, d); forgetKept(DEX_KEY); };
// The types of the Pokémon on screen (the Research's type task names one of them).
function typesOnScreen() {
  try {
    const saved = savedPicks();
    return [...new Set(agents().map((a) => a.pane && saved[a.pane]).filter(Boolean).map((p) => typeOf(p.dex)))];
  } catch { return []; }
}
const dailyNow = (now = Date.now()) => loadDaily(shared(DAILY_KEY), now, { wild: settingsNow().visitors !== "off", types: typesOnScreen() });
// What a task, a Pokédex goal or the bonus pays: Pokédollars or items, into the Bag.
function payOut(p) {
  let b = bag();
  if (p.money) b = addMoney(b, p.money);
  if (p.item) b = addItem(b, p.item, p.count ?? 1);
  saveBag(b);
}
// Something the Research counts happened (`ev`: job, type, work, quick, pet, catch, gift, berry,
// spar; `dex`: whose). Pays each task as it is done; all three give an Azure Flute (a legendary
// called when you choose: it came at once, and a task done by agents' work alone, nobody watching,
// lost it). Returns
// what was finished, for a note on the strip.
function research(ev, n = 1, dex = null) {
  const r = progress(dailyNow(), ev, n, dex);
  setShared(DAILY_KEY, r.daily);
  for (const t of r.done) payOut(taskPay(t));
  if (r.bonus) { payOut(BONUS); payOut({ item: "azure-flute", count: 1 }); }
  return r;
}
// Pokédollars from clicking about (a visitor's purse, "purse"; a pat or a spar, "tip"), within the
// day's cap (trainer.js DAY_CAP). Returns how much it paid.
function earn(kind, amount) {
  const d = dailyNow();
  const got = allowance(d, kind, amount);
  if (!got) return 0;
  saveBag(addMoney(bag(), got));
  setShared(DAILY_KEY, progress(d, kind, got).daily);
  return got;
}
// The Pokédex's goals reached: paid, once each.
function payDexGoals() {
  const d = pokedex();
  const due = dueGoals(d);
  if (!due.length) return;
  for (const g of due) payOut(g);
  saveDex({ ...d, goals: [...d.goals, ...due.map((g) => g.n)] });
}
// A health bar (0..1) centred on x: green, amber, then red (blinking: one more hit may be the last).
// ---- battle effects (fx.js works them out; these draw them) ----
// One part of an effect, centred at (cx, cy) plus its offset.
const fxPart = (p, cx = 0, cy = 0) => div().absolute().left(cx + p.x - p.w / 2).top(cy + p.y - p.h / 2).w(p.w).h(p.h)
  .when(!!p.round, (el) => el.rounded_full())
  .when(!!p.ring, (el) => el.border_2().border_color(p.color))
  .when(!p.ring, (el) => el.bg(p.color))
  .opacity(p.opacity ?? 1)
  .when(!!p.flicker, (el) => el.loop("opacity", { from: (p.opacity ?? 1) * 0.55, to: p.opacity ?? 1, period: Math.max(100, p.flicker) })); // GPUI: at least 100 ms
// A dash (fx.js dashAt) with what draws its streaks: the move's look, and when it set off.
const lungeOf = (d, move, at) => d && { ...d, style: moveStyle(move?.type, move?.blue), type: move?.type, at };
// A move flying from (x0, y) to (x1, y), under one transition: drawn where it sets off the first
// time (`first`), at the far end after that.
const fxShot = (id, style, x0, x1, y, ms, first) => div().id(id).absolute().top(y).left(first ? x0 : x1).w(1).h(1)
  .transition("left", { duration: Math.max(1, ms), easing: "linear" })
  .children(shotParts(style, x1 >= x0 ? 1 : -1).map((p) => fxPart(p)));
// One leg of a thrown rock's arc, (xa, ya) to (xb, yb): up easing out, down easing in.
const fxArcLeg = (id, style, xa, ya, xb, yb, ms, first, ease) => div().id(id).absolute().left(first ? xa : xb).top(first ? ya : yb).w(1).h(1)
  .transition("left", { duration: Math.max(1, ms), easing: "linear" }).transition("top", { duration: Math.max(1, ms), easing: ease })
  .children(shotParts(style, xb >= xa ? 1 : -1, 1.15).map((p) => fxPart(p)));
// Where a blow lands, at (x, y): a flash and a ring swelling and fading, sparks flying out.
// Drawn small the first time (`first`), then swollen, faded, flown, under transitions.
function fxBurst(id, style, p, x, y, first, seed) {
  const b = burstParts(style, p, seed);
  const grow = (part, key, opacity, ms) => {
    const d = first ? part.from : part.to;
    return div().id(`${id}-${key}`).absolute().left(x - d / 2).top(y - d / 2).w(d).h(d).rounded_full()
      .when(key === "ring", (el) => el.border_2().border_color(part.color)).when(key !== "ring", (el) => el.bg(part.color))
      .opacity(first ? opacity : 0)
      .transition("left", { duration: ms, easing: "ease-out" }).transition("top", { duration: ms, easing: "ease-out" })
      .transition("width", { duration: ms, easing: "ease-out" }).transition("height", { duration: ms, easing: "ease-out" })
      .transition("opacity", { duration: ms, easing: "ease-in" });
  };
  return div().absolute().left(0).top(0)
    .child(grow(b.ring, "ring", 0.8, 360))
    .child(grow(b.flash, "flash", 0.95, 220))
    .children(b.sparks.map((sp, k) => div().id(`${id}-s${k}`).absolute()
      .left(x + (first ? 0 : sp.dx) - (sp.w ?? sp.size) / 2).top(y + (first ? 0 : sp.dy) - (sp.h ?? sp.size) / 2).w(sp.w ?? sp.size).h(sp.h ?? sp.size)
      .when(sp.round, (el) => el.rounded_full()).bg(sp.color).opacity(first ? 1 : 0)
      .transition("left", { duration: 380, easing: "ease-out" }).transition("top", { duration: 380, easing: "ease-out" })
      .transition("opacity", { duration: 420, easing: "ease-in" })));
}
// The word the games say ("Super effective!"), popping up over (x, top) and fading.
const fxWord = (id, [text, color], x, top, phase) => div().id(id).absolute().left(x - 110).w(220).top(phase === 0 ? top + 8 : top) // (wide enough for an ability with it)
  .opacity(phase === 1 ? 1 : 0)
  .transition("top", { duration: 160, easing: "ease-out" }).transition("opacity", { duration: phase === 2 ? 260 : 120 })
  .flex().justify_center()
  .child(div().px(6).h(16).rounded(5).bg("#000000b8").flex().items_center().text_size(11).font_bold().text_color(color).child(text));
// A move gathering power at (x, y): sparks drawn in from round it, a glow swelling (first: drawn
// out round it, faint; after: in at the mouth).
const fxCharge = (id, style, x, y, first) => {
  const ms = CHARGE_MS - 40;
  const tr = (el, ease = "ease-in") => el.transition("left", { duration: ms, easing: ease }).transition("top", { duration: ms, easing: ease })
    .transition("width", { duration: ms, easing: ease }).transition("height", { duration: ms, easing: ease }).transition("opacity", { duration: 200 });
  const orb = (key, d0, d1, color, op0, op1) => {
    const d = first ? d0 : d1;
    return tr(div().id(`${id}-${key}`).absolute().left(x - d / 2).top(y - d / 2).w(d).h(d).rounded_full().bg(color).opacity(first ? op0 : op1));
  };
  return div().absolute().left(0).top(0)
    .children(chargeParts(style, 5).map((p, k) => tr(div().id(`${id}-${k}`).absolute()
      .left(x + (first ? p.dx : 0) - p.size / 2).top(y + (first ? p.dy : 0) - p.size / 2).w(p.size).h(p.size).rounded_full().bg(p.color).opacity(first ? 0.25 : 1))))
    .child(orb("glow", 4, 24, style.glow, 0.15, 0.45))
    .child(orb("core", 2, 10, style.hot, 0.4, 1));
};
// A beam from x0 to x1 at height y (ice, steel, electric, fairy): a rail drawn out to the target
// over `ms` (phase 0: not yet, 1: out, 2: fading thin), a bright head racing along it.
function fxBeam(id, style, x0, x1, y, ms, phase) {
  const len = Math.abs(x1 - x0), back = x1 < x0;
  const w = phase === 0 ? 0 : len;
  const left = back ? (phase === 0 ? x0 : x1) : x0;
  const layer = (key, h, color, op) => {
    const hh = phase === 2 ? Math.max(1, h * 0.3) : h;
    return div().id(`${id}-${key}`).absolute().left(left).top(y - hh / 2).w(w).h(hh).rounded(hh / 2).bg(color).opacity(phase === 2 ? 0 : op)
      .transition("width", { duration: ms, easing: "ease-out" }).transition("left", { duration: ms, easing: "ease-out" })
      .transition("height", { duration: 260 }).transition("top", { duration: 260 }).transition("opacity", { duration: 260 });
  };
  const hx = phase === 0 ? x0 : x1;
  return div().absolute().left(0).top(0)
    .child(layer("glow", 16, style.glow, 0.3))
    .child(layer("core", 6, style.core, 0.9))
    .child(layer("hot", 2, style.hot, 1))
    .child(div().id(`${id}-head`).absolute().left(hx - 7).top(y - 7).size(14).rounded_full().bg(style.hot).opacity(phase === 2 ? 0 : 0.95)
      .transition("left", { duration: ms, easing: "ease-out" }).transition("opacity", { duration: 200 }));
}
// The damage a blow did ("-23%"), floating up from (x, top) and fading.
const fxNumber = (id, [text, color], x, top, first) => div().id(id).absolute().left(x - 30).w(60).top(first ? top : top - 22)
  .opacity(first ? 1 : 0).flex().justify_center()
  .transition("top", { duration: 900, easing: "ease-out" }).transition("opacity", { duration: 450, delay: 450 })
  .child(div().px(4).h(15).rounded(4).bg("#00000080").flex().items_center().text_size(11.5).font_bold().text_color(color).child(text));
// What a move leaves on its target (fx.js RESIDUE), over its body (cx; headY to ground), `t` ms
// in: flames flickering, sparks crackling, frost, rising bubbles, dots circling its head, drips,
// leaves, dust, sparkles; faded out at the end.
function fxResidue(id, kind, style, cx, headY, ground, t, first, ms = RESIDUE_MS) {
  const mid = (headY + ground) / 2, fading = t >= ms - RESIDUE_FADE;
  const dot = (k, x, y, w, h, color, round = true) => div().id(`${id}-${k}`).absolute().left(x - w / 2).top(y - h / 2).w(w).h(h).bg(color).when(round, (el) => el.rounded_full());
  const flick = (el, p) => el.loop("opacity", { from: 0.25, to: 1, period: Math.max(100, p) });
  const bob = (el, y, dy, p) => el.loop("top", { from: y, to: y + dy, period: Math.max(100, p) });
  const parts = {
    burn: () => [[-10, 4, 230], [9, -6, 270], [0, -14, 310]].map(([dx, dy, p], k) => bob(flick(dot(k, cx + dx, mid + dy, 5, 8, k % 2 ? style.mid : style.core), p), mid + dy - 4, -4, p * 2)),
    shock: () => [[-14, -10], [13, -4], [-11, 8], [12, 10]].map(([dx, dy], k) => flick(dot(k, cx + dx, mid + dy, 8, 2, style.mid, false), 110 + k * 20)),
    freeze: () => [dot("ice", cx, mid, 34, Math.max(12, ground - headY - 6), "#bfefff").rounded(7).opacity(0.32),
      ...[[-9, -8], [10, 2], [-3, 10]].map(([dx, dy], k) => flick(dot(k, cx + dx, mid + dy, 3, 3, "#ffffff", false), 300 + k * 90))],
    poison: () => [[-10, 0, 520], [6, 4, 640], [12, -6, 580], [-4, -10, 700]].map(([dx, dy, p], k) => bob(dot(k, cx + dx, mid + dy, 4, 4, k % 2 ? style.mid : style.core).opacity(0.85), mid + dy, -12, p)),
    dizzy: () => [[0, 600, 300], [1, 700, 350], [2, 800, 400]].map(([k, pl, pt]) =>
      dot(k, cx, headY - 2, 4, 4, k === 1 ? style.hot : style.mid).loop("left", { from: cx - 14, to: cx + 10, period: pl }).loop("top", { from: headY - 8, to: headY + 2, period: pt })),
    drip: () => [[-8, 420], [4, 520], [11, 470]].map(([dx, p], k) => bob(dot(k, cx + dx, mid, 3, 4, style.mid).opacity(0.9), mid, ground - mid - 4, p)),
    leaf: () => [[-12, 700], [3, 820], [12, 760]].map(([dx, p], k) => bob(dot(k, cx + dx, headY + 4, 6, 3, k % 2 ? style.core : style.mid, false).loop("left", { from: cx + dx - 3, to: cx + dx + 3, period: p / 2 }), headY + 4, ground - headY - 10, p)),
    dust: () => [[-14, 0], [0, 2], [14, 0]].map(([dx, dy], k) => {
      const d = first ? 4 : 16;
      return dot(k, cx + dx, ground - 4 + dy, d, d * 0.7, "#b8ad9a").opacity(first ? 0.7 : 0)
        .transition("width", { duration: 700, easing: "ease-out" }).transition("height", { duration: 700, easing: "ease-out" })
        .transition("left", { duration: 700, easing: "ease-out" }).transition("top", { duration: 700, easing: "ease-out" }).transition("opacity", { duration: 800 });
    }),
    // Asleep (fallen asleep, a turn lost to it): its sleeping balloon (art/emotes zz) over its head, drifting up a little.
    sleep: () => [emote("zz").id(`${id}-zz`).absolute().left(cx - EMOTE_PX / 2 + 6).top(first ? headY - EMOTE_PX - 2 : headY - EMOTE_PX - 8).opacity(0.85)
      .transition("top", { duration: Math.max(200, ms - RESIDUE_FADE), easing: "ease-out" })],
    // Thawing: its ice breaking, bits flying off.
    thaw: () => [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1.4]].map(([sx, sy], k) => fxOnce(`${id}-${k}`, first,
      { x: cx + sx * 7, y: mid + sy * 7, w: 6, h: 5, o: 0.95 }, { x: cx + sx * 24, y: mid + sy * 18 + 6, w: 3, h: 3, o: 0 }, 600, (el) => el.bg("#d8f6ff"))),
    sparkle: () => [[-12, -8], [11, -2], [-6, 9], [8, 12]].map(([dx, dy], k) => flick(dot(k, cx + dx, mid + dy, 3, 3, k % 2 ? style.hot : style.mid, false), 260 + k * 70)),
  }[kind];
  return div().id(id).absolute().left(0).top(0).opacity(fading ? 0 : 1).transition("opacity", { duration: RESIDUE_FADE })
    .children(parts ? parts() : []);
}
// A one-shot part: drawn as `a` the first time, then moving to `b` under transitions (ms).
const fxOnce = (id, first, a, b, ms, extra = (el) => el) => {
  const s = first ? a : b;
  return extra(div().id(id).absolute().left(s.x - s.w / 2).top(s.y - s.h / 2).w(s.w).h(s.h).opacity(s.o ?? 1)
    .transition("left", { duration: ms, easing: "ease-out" }).transition("top", { duration: ms, easing: "ease-out" })
    .transition("width", { duration: ms, easing: "ease-out" }).transition("height", { duration: ms, easing: "ease-out" })
    .transition("opacity", { duration: ms, easing: "ease-in" }));
};
// One part of a signature move (fx.js signatureParts): drawn as `a` the first time, then
// moving to `b` over its ms.
const fxSig = (id, p, first) => {
  const s = first ? p.a : p.b, ease = p.ease ?? "ease-out";
  return div().id(id).absolute().left(s.x - s.w / 2).top(s.y - s.h / 2).w(s.w).h(s.h).opacity(s.o ?? 1)
    .when(!!p.round, (el) => el.rounded_full())
    .when(!!p.ring, (el) => el.border_2().border_color(p.color))
    .when(!p.ring, (el) => el.bg(p.color))
    .transition("left", { duration: p.ms, easing: ease }).transition("top", { duration: p.ms, easing: ease })
    .transition("width", { duration: p.ms, easing: ease }).transition("height", { duration: p.ms, easing: ease })
    .transition("opacity", { duration: p.ms, easing: "ease-in" });
};
// Evolving (`t` ms in): a column of light over it, motes rising, rings swelling out; the burst
// comes at EVOLVE_BURST (fxBurst, drawn by the caller) and "Evolved!".
function fxEvolve(id, cx, headY, ground, t, firstRing) {
  const top = Math.max(0, headY - 34), h = ground - top;
  const glowing = t < EVOLVE_BURST;
  const col = (k, w, color, p) => div().id(`${id}-col${k}`).absolute().left(cx - w / 2).top(top).w(w).h(h).rounded(w / 2).bg(color)
    .opacity(glowing ? 0.85 : 0).transition("opacity", { duration: 400 }).when(glowing, (el) => el.loop("opacity", { from: 0.3, to: 0.85, period: p }));
  const motes = [[-14, 700], [-6, 900], [5, 800], [13, 1000], [-10, 1100], [10, 650]].map(([dx, p], k) =>
    div().id(`${id}-m${k}`).absolute().left(cx + dx - 1.5).top(ground - 6).size(3).rounded_full().bg(k % 2 ? "#fff2a8" : "#ffffff")
      .opacity(glowing ? 1 : 0).transition("opacity", { duration: 300 }).when(glowing, (el) => el.loop("top", { from: ground - 6, to: top, period: p })));
  const ring = (k, first) => fxOnce(`${id}-r${k}`, first, { x: cx, y: (headY + ground) / 2, w: 10, h: 8, o: 0.9 }, { x: cx, y: (headY + ground) / 2, w: 90, h: 60, o: 0 }, 900,
    (el) => el.rounded_full().border_2().border_color("#ffe9a8"));
  return div().absolute().left(0).top(0)
    .child(col(0, 22, "#ffe9a855", 500)).child(col(1, 10, "#fff6c8", 380)).child(col(2, 4, "#ffffff", 300))
    .children(motes)
    .when(t < 1000, (el) => el.child(ring(0, firstRing)));
}
// A gentle style for a plain strike (no type): white and gold.
const STRIKE = { glow: "#fff6c8", core: "#ffd23a", mid: "#fff2a8", hot: "#ffffff", look: "star" };
const GOLD = { glow: "#ffe9a8", core: "#ffd75e", mid: "#fff2c0", hot: "#ffffff", look: "star" };
const FX_GAP = 84; // how far apart yours and a wild one battle

// `lost`: { id, prev, first } just after a hit: what it lost shows white, draining away.
// Where a word over one's head goes (`h` tall, `below` px further down when under it): above its
// health bar (healthBar at headY − 6) when the strip has room, else just under the bar. (Pinned to
// the strip's top, a big one's move name and ability sat on its bar and hid it.)
const WALK_REDRAW = 2000, LOST_FRAMES = 3500; // a walking visitor: a frame asked this often; none this long, the window was hidden
const RIVAL_INTRO_MS = 2600; // the Rival's entrance: its bars and challenge, then its words
const ENTRY_MS = 900; // an ability as two meet (Intimidate): over its owner's head this long, before the moves
const ABIL_COLOR = "#ffe08a";
// The games' emote balloons (art/emotes, drawn for the mod): "!" needs you, "✓" done, and the acts'
// icons; the egg (art/egg) for the Day Care. Anything else stays its emoji or text.
const EMOTE_OF = { "!": "bang", "✓": "check", zZ: "zz", "❓": "question", "💗": "heart", "💢": "anger", "❗": "trainer", "…": "dots",
  // (💫 🎉 😜 💨 and the seasons' stay emoji: clearer at this size than their balloons, and the
  // seasons' come to many at once; their drawn balloons are kept in art/emotes, unused.)
};
// (Drawn 20×20 at a whole pixel only: its picture is 4× that, so each of its pixels lands on 4×4 of
// the file; at 16 or 19 px, or half a pixel off, they blurred together.)
const EMOTE_PX = 20;
const emote = (name) => image(`mods/${MOD}/art/emotes/${name}.png`).w(EMOTE_PX).h(EMOTE_PX).flex_none();
// A balloon facing the way its Pokémon faces, as the games': its body ahead of its head, its tail
// back down to it (the art's tail is down-left: facing right as drawn; left, mirrored, *-r).
const balloon = (name, faceR) => emote(faceR ? name : `${name}-r`);
const BALLOON_AHEAD = 5; // px its body sits ahead of the head's middle
const iconOrEmote = (icon, size) => (EMOTE_OF[icon] ? emote(EMOTE_OF[icon]) : div().text_size(size).child(icon));
// The egg: still; near hatching (80%) wobbling, by the second; nearly out (95%), cracked.
// (24 px is its own size, crisp; smaller ones are blended, as small as they are.)
const eggArt = (h, frac = 0, now = Date.now()) => image(`mods/${MOD}/art/egg/${frac >= 0.95 ? "egg-crack" : frac >= 0.8 && Math.floor(now / 1000) % 2 ? "egg-wobble" : "egg"}.png`)
  .w(Math.round((h * 21) / 24)).h(h).flex_none();
// A hit's words with the abilities that touched it: "Super effective! · Levitate" (alone: theirs).
const withAbil = (word, names = []) => (!names.length ? word : word ? [`${word[0]} · ${names.join(" · ")}`, word[1]] : [names.join(" · "), ABIL_COLOR]);
const wordTop = (headY, h, below = 0) => { const bar = Math.max(1, headY - 6); return bar - 8 - h >= 2 ? bar - 8 - h : bar + 7 + below; };
// A status's tag beside a health bar (BRN, PAR, PSN, FRZ), in its colour.
// Its six stats (trainer.js sixStats): each its base as a bar (coloured by how high, as the games'
// summary), the number, and what it is at level 50 with its nature (▲ ×1.1, ▼ ×0.9) and hearts.
// `w`: the bar's full width (a base of 180).
const STAT_BAR = (b) => (b < 50 ? "#f34444" : b < 80 ? "#ff7f0f" : b < 100 ? "#ffdd57" : b < 120 ? "#a0e515" : b < 150 ? "#23cd5e" : "#00c2b8");
function statsBlock(k, pick, t, w = 150) {
  const rows = sixStats(k, { nature: pick?.nature, effort: effortOf(pick) });
  const total = rows.reduce((n, r) => n + r.base, 0);
  return v_flex().gap(1)
    .children(rows.map((r) => h_flex().h(12).gap(5).items_center()
      .child(div().w(24).flex_none().text_size(9.5).font_semibold().text_color(t.dim).child(r.name))
      .child(div().w(22).flex_none().text_size(10).text_color(t.foreground).child(String(r.base)))
      .child(div().w(w).h(5).flex_none().rounded(3).bg(t.border)
        .child(div().h(5).rounded(3).w(Math.max(2, Math.round(Math.min(1, r.base / 180) * w))).bg(STAT_BAR(r.base))))
      .child(div().text_size(9.5).text_color(r.nat > 0 ? "#ff6b6b" : r.nat < 0 ? "#6ba8ff" : t.dim)
        .child(`${r.value}${r.nat > 0 ? " ▲" : r.nat < 0 ? " ▼" : ""}`))))
    .child(div().text_size(9.5).text_color(t.dim).child(`Total ${total} · at Lv. 50: the right-hand numbers`));
}
const statusTag = (x, top, st) => div().absolute().left(x + 20).top(Math.max(0, top - 3)).h(10).px(2).rounded(2).flex().items_center()
  .bg(STATUS_COLOR[st] ?? "#888888").text_size(7.5).font_bold().text_color("#1d1d1f").child(STATUS_NAMES_SHORT[st] ?? st);
// Its main status in a spar or a friend's battle at `now` (m.sparStatus: duelOn), or null: none, or the fight over.
const sparStatusAt = (m, now) => {
  const s = m.sparStatus;
  if (!s || !(now < s.until)) return null;
  const last = s.steps.filter((st) => now >= st.at).at(-1);
  return last ? last.status : s.start ?? null;
};
// The type Protean made it (left of its health bar, while it's in): "GRA" in Grass's colour.
const typeTag = (x, top, ty) => div().absolute().left(x - 42).top(Math.max(0, top - 3)).h(10).px(2).rounded(2).flex().items_center()
  .bg(TYPE_COLOR[ty] ?? "#888888").text_size(7.5).font_bold().text_color(typeText(ty)).child(typeLabel(ty).slice(0, 3).toUpperCase());
// The type it shows now: the one before this exchange till its move sets off (fx.typeWas), then its own.
const typeShown = (side, was, now) => (was && now < was.at ? was.from : side?.typeAs ?? null);
// How it's drawn at `now` ({ dex, form }: its form in a battle, abilities.js formIn…): in a fight, its
// look then (fight.looks: { from, steps }); else its side's; null its own.
const lookShown = (side, L, now) => { if (!L) return side?.look ?? null; const st = L.steps.filter((x) => now >= x.at); return st.length ? st.at(-1).look : L.from; };
// The same in a spar or a friend's battle (m.sparLook: duelOn, react.js duel `looks`): undefined, none.
// A trainer's Zorua or Zoroark out, its battle not begun (its side not made yet): shown as its team's last
// (Illusion), as it will be in it (abilities.js illusionIn); else null.
const illusionLook = (v) => {
  const tr = v?.trainer;
  if (!tr || (v.abil?.idx ?? -1) === tr.idx || !(tr.idx < tr.team.length - 1) || abilityOf(v.pick, v.id) !== "illusion") return null;
  const l = tr.team.at(-1);
  return { dex: l.dex, form: l.form ?? null };
};
const sparLookAt = (m, now) => { const s = m.sparLook; if (!s || !(now < s.until)) return undefined; const st = s.steps.filter((x) => now >= x.at); return st.length ? st.at(-1).look : s.from; };
// The type it is at `now` in a spar or a friend's battle (m.sparType: duelOn, from each move that
// changed it, the Legend Plate's Judgment, as it sets off), or null: its own, or the fight over.
const sparTypeAt = (m, now) => {
  const s = m.sparType;
  if (!s || !(now < s.until)) return null;
  return s.steps.filter((st) => now >= st.at).at(-1)?.type ?? null;
};
const healthBar = (x, top, hp, lost = null) => div().absolute().left(x - 18).top(Math.max(1, top)).w(36).h(5).rounded(2).bg("#00000066").overflow_hidden()
  .when(hp <= RED, (el) => el.loop("opacity", { from: 0.35, to: 1, period: 600 }))
  .when(!!lost, (el) => el.child(div().id(lost.id).absolute().left(0).top(0).h_full().w(Math.round(36 * (lost.first ? lost.prev : hp))).bg("#ffffff").opacity(0.85)
    .transition("width", { duration: 450, delay: 250, easing: "ease-in" })))
  .child(div().absolute().left(0).top(0).h_full().w(Math.max(1, Math.round(36 * hp))).bg(hp > 0.5 ? "#46c46a" : hp > RED ? "#e8b062" : "#e5484d"));
// Yours after a wild one hit back: its health (0..1), coming back over OWN_REST.
// Updating by hand, for when Update now can't (an older copy's updater is broken, a write was
// refused): what to ask an agent, and the same as one command for this system's shell, into this
// copy's own folder. Shown in Settings → Updates (fields to select and copy).
// The command that installs ImageMagick here (it is found within a minute, no restart).
const magickHint = () => {
  const p = (() => { try { return herdrWindow().platform; } catch { return ""; } })();
  return p === "macos" ? "brew install imagemagick" : p === "windows" ? "winget install ImageMagick.ImageMagick" : "sudo apt install imagemagick";
};
const manualUpdate = () => {
  const dir = `${appHome()}/mods/${MOD}`;
  const tgz = `https://codeload.github.com/${REPO}/tar.gz/refs/heads/main`;
  const windows = (() => { try { return herdrWindow().platform === "windows"; } catch { return false; } })();
  const side = `${appHome()}/mods/pokemon-sidebar`, win = (p) => p.replace(/\//g, "\\");
  return {
    agent: `Read ~/.config/herdr-app/AGENTS.md, then update the Pokerdr mod in ${dir} from https://github.com/${REPO}: copy its mods/pokemon-herd over that folder (keep the folder's name) and its mods/pokemon-sidebar over mods/pokemon-sidebar.`,
    shell: windows
      ? `cd $env:TEMP; curl.exe --ssl-no-revoke -sfL ${tgz} -o pokerdr.tgz; tar -xzf pokerdr.tgz; Copy-Item -Recurse -Force herdr-pokemon-main\\mods\\pokemon-herd\\* "${win(dir)}"; New-Item -ItemType Directory -Force "${win(side)}" | Out-Null; Copy-Item -Recurse -Force herdr-pokemon-main\\mods\\pokemon-sidebar\\* "${win(side)}"`
      : `cd /tmp && curl -sfL ${tgz} | tar -xz && cp -R herdr-pokemon-main/mods/pokemon-herd/. "${dir}/" && mkdir -p "${side}" && cp -R herdr-pokemon-main/mods/pokemon-sidebar/. "${side}/"`,
  };
};
// Its health kept for the Bag (a Berry heals it): fully healed ones dropped.
const keepHp = (pane, rec) => {
  if (!pane) return;
  const now = Date.now();
  const all = Object.fromEntries(Object.entries(shared(HP_KEY) ?? {}).filter(([, r]) => r && (now < (r.rest ?? 0) || healthNow(r, now, towerNow().run?.at ?? null, raidThaw()) < 1))); // (a climb on: as it stands)
  setShared(HP_KEY, { ...all, [pane]: rec });
};
// A Battle Tower climb on: health stays as it is (no healing by itself) from when it began (`climbFrom`,
// the strip's, set each tick; hpOf reads it itself: the Bag and the menus have no tick).
let climbFrom = null, climbThaw = null;
// A raid in the climb (the climb waits for it): healing as usual from its egg (or the climb's start)
// to its end, [from, to] (trainer.js healed); after it, the team healed in full (raidHealDue).
const raidThaw = (run = towerNow().run) => {
  const r = run && loadRaid(shared(RAID_KEY));
  if (!r || !Number.isFinite(r.at)) return null;
  const from = Math.max(r.at, run.at), to = Number.isFinite(r.beaten) ? r.beaten : r.until;
  return Number.isFinite(to) && to > from ? [from, to] : null;
};
const hpOf = (slot) => healthNow(shared(HP_KEY)?.[slot], Date.now(), towerNow().run?.at ?? null, raidThaw());
// A Berry eaten: `amount` more health (the strip it's on picks it up: care).
const healBy = (slot, amount) => { const hp = hpOf(slot); if (amount && hp != null && hp < 1) keepHp(slot, { hp: Math.min(1, hp + amount), at: Date.now() }); };
// A Revive: up from fainting at once, with `amount` of its health (its rest kept no more).
const reviveBy = (slot, amount) => { if (amount && hpOf(slot) === null) keepHp(slot, { hp: amount, at: Date.now() }); };
const ownHp = (m, now) => (Number.isFinite(m?.hp) ? Math.min(1, m.hp + healed(m.hpAt ?? now, now, climbFrom, climbThaw) / OWN_REST) : 1);
// A climb over: each one's health as it stood, from now on healing again.
function unfreezeHp(from, now, thaw = null) {
  const all = shared(HP_KEY) ?? {};
  const next = {};
  for (const [pane, r] of Object.entries(all)) {
    if (!r) continue;
    const hp = healthNow(r, now, from, thaw);
    next[pane] = hp == null ? r : { ...r, hp, at: now };
  }
  setShared(HP_KEY, next);
}
// An Alpha: a red glow behind it (breathing), and a red α by its head.
const ALPHA_RED = "#e5484d";
// The ring's picture (sprites.js ensureRing), made once at start.
const RING = { ready: false };
const MEGA_MARK = { ready: false }; // the Mega symbol's picture (sprites.js ensureMegaMark)
ensureMegaMark().then(() => { MEGA_MARK.ready = true; }, () => {});
ensureRing().then(() => { RING.ready = true; }, () => {});
// The scenery's pictures (sprites.js ensureScene: trees by season, a bush, a rock, flowers, the
// campfire), each with its night copy; till they're in (or without ImageMagick), flat shapes.
let SCENE = null;
ensureScene().then((s) => { SCENE = s; }, () => {});
// `shadow`: a Shadow Pokémon's (some Alphas): its motes dark violet, a dark aura flickering behind it.
// `still`: one of yours, on the strip all day: its ring only, not breathing, no motes (the moving
// glow is for a wild one or a raid boss, there a moment).
const alphaGlow = (mid, ground, box, scale, shadow = false, still = false) => {
  // As in Legends: Arceus: a red aura behind it, breathing (not a Shadow one: its violet flames);
  // a soft red ring on the ground under its feet (wider than its shadow), breathing; and red
  // motes rising round it, each a bright core in a red glow.
  const w = Math.max(26, box.w * scale * 1.15), h = Math.max(9, 11 * scale);
  const aw = box.w * scale * 1.6, ah = box.h * scale * 1.35;
  // [x across its width, how high it starts (of its height), how far it rises (px), period ms, size px].
  const motes = [[-0.5, 0.15, 22, 1900, 3], [0.45, 0.3, 26, 2300, 2], [-0.25, 0.45, 18, 1700, 2],
    [0.3, 0.1, 24, 2100, 3], [0.05, 0.6, 16, 2600, 2], [-0.4, 0.7, 14, 1500, 2]];
  return div().absolute().left(0).top(0)
    .when(RING.ready && !shadow, (el) => el.child(image(AURA_REL).absolute().left(mid - aw / 2).top(ground - box.h * scale * 1.18).w(aw).h(ah)
      .when(!still, (e2) => e2.loop("opacity", { from: 0.6, to: 1, period: 2600 })).when(still, (e2) => e2.opacity(0.8))))
    .child((RING.ready ? image(RING_REL) : div().rounded_full().border_2().border_color("#ff4a4a").bg("#ff5a5a44"))
      .absolute().left(mid - w / 2).top(ground - h / 2 - 1).w(w).h(h).when(!still, (el) => el.loop("opacity", { from: 0.55, to: 1, period: 1400 })).when(still, (el) => el.opacity(0.8)))
    .children((still ? [] : motes).map(([dx, dy, rise, period, size], k) => {
      const y = ground - dy * box.h * scale;
      const core = shadow ? (k % 2 ? "#c9a0ff" : "#9a5aff") : k % 3 === 2 ? "#ffd2a0" : "#ffb0a0";
      const glow = shadow ? "#7a3ad866" : k % 3 === 2 ? "#ff8a3a66" : "#ff3a3a66";
      const g = size + 4;
      return div().absolute().left(mid + dx * box.w * scale - g / 2).top(y).size(g).rounded_full().bg(glow).flex().items_center().justify_center()
        .loop("top", { from: y, to: y - rise, period, easing: "linear" })
        .loop("opacity", { from: 0, to: 0.95, period: period / 2 })
        .child(div().size(size).rounded_full().bg(core));
    }))
    // Shadow: dark violet flames standing behind it, slowly.
    .when(shadow, (el) => el.children([[-0.32, 0.9, 1700], [0, 1.05, 2100], [0.3, 0.85, 1900]].map(([dx, hh, period]) => {
      const fw = Math.max(8, box.w * scale * 0.34), fh = box.h * scale * hh;
      return div().absolute().left(mid + dx * box.w * scale - fw / 2).top(ground - fh).w(fw).h(fh).rounded(fw / 2).bg("#5a2a8a")
        .when(!still, (el) => el.loop("opacity", { from: 0.12, to: 0.4, period })).when(still, (el) => el.opacity(0.25));
    })));
};
// A "Sure?" asked by a first click takes a second one at least ARM_MS later: a double click on the
// same spot isn't a yes.
const ARM_MS = 400;
// The rare ones among Pokémon about to be released, for the "Sure?": ", incl. 2 ✨ 1 α 1 ✦".
const rareIn = (xs) => {
  const n = (f) => xs.filter((x) => f(x.pick)).length;
  const parts = [[n((p) => p.shiny), "✨"], [n((p) => p.alpha), "α"], [n((p) => isLegendary(p.dex)), "✦"]].filter(([k]) => k).map(([k, m]) => `${k} ${m}`);
  return parts.length ? `, incl. ${parts.join(" ")}` : "";
};
// What was just released or sold, for its Undo (UNDO_MS): { at, text, picks?: { slot: pick },
// items: { id: n } (back into the Pokémon, or the Bag), money (taken back) }.
const UNDO_MS = 10000;
// Selling `n` of `id`, kept for its Undo (`view.undo`). Returns whether it sold.
function sellSome(view, id, n) {
  const before = bag();
  const next = sell(before, id, n);
  if (!next) return false;
  saveBag(next);
  const k = (before.items[id] ?? 0) - (next.items[id] ?? 0);
  view.undo = { at: Date.now(), text: `Sold ${k} ${ITEMS[id].name}${k === 1 ? "" : "s"} for ${money(next.money - before.money)}`, items: { [id]: -k }, money: next.money - before.money };
  return true;
}
// Undoes view.undo: the Pokémon back in the Box (each with what it held, if the Bag still has
// it), the items back, the money given back. Not once the money's been spent.
function undoLast(view) {
  const u = view.undo;
  if (!u || Date.now() - u.at > UNDO_MS) return;
  let b = bag();
  if ((b.money ?? 0) < u.money) return;
  b = addMoney(b, -u.money);
  for (const [id, n] of Object.entries(u.items ?? {})) b = addItem(b, id, -n);
  const picks = {};
  for (const [slot, p] of Object.entries(u.picks ?? {})) {
    if (p.held && !((b.items[p.held] ?? 0) > 0)) { const { held: _h, ...rest } = p; picks[slot] = rest; continue; }
    if (p.held) b = addItem(b, p.held, -1);
    picks[slot] = p;
  }
  saveBag(b);
  if (Object.keys(picks).length) savePicks(picks);
  view.undo = null;
}
// Whether the Bag still has `n` of `id`, read at the click (not when the dialog was drawn:
// another window, or a hungry one's meal, may have used the last one since).
const hasItem = (id, n = 1) => (bag().items[id] ?? 0) >= n;
// A picker entry's types ({ dex, form }), as it fights: its form's (Rotom's Heat: Electric/Fire).
const entryTypes = (e) => typesOf(fighterKey(e.dex, e.form ? { form: e.form } : {}));
// Its types as badges in their colours (`h` px high, text `size`): the picker's grid and the Box.
// (`e.megaNow`: its Mega's kind, "X", "Y" or "": the Mega's types.)
const typeBadges = (e, h, size) => h_flex().gap(2).flex_none().children((e.megaNow != null ? typesOf(fighterKey(e.dex, { mega: e.megaNow })) : entryTypes(e)).map((ty) => div().h(h).px(h > 12 ? 5 : 3).rounded(h > 12 ? 4 : 3).flex().items_center()
  .bg(TYPE_COLOR[ty]).text_size(size).font_bold().text_color(typeText(ty)).child(typeLabel(ty))));
// What a boxed one looks like for its animations: its own form, shine and gender, no Mega.
const boxLook = (p) => ({ dex: p.dex, ...(p.form ? { form: p.form } : {}), shiny: !!p.shiny, ...(p.gender ? { gender: p.gender } : {}), ...(p.held ? { held: p.held } : {}), mega: "off" }); // (what it holds: Arceus wears its Plate)
// Its moves in a battle (react.js duel: one per turn; a raid strike's single one), and the one
// showing at `now` (from its gathering, CHARGE_MS before it flies, till just after it lands).
const shotsOf = (m) => m?.react?.shots ?? (m?.react?.shot ? [m.react.shot] : []);
const shotAt = (m, now, after = 300) => shotsOf(m).find((sh) => now >= sh.at - CHARGE_MS && now < sh.until + after) ?? null;
// "a Poké Ball", "an Ultra Ball".
const an = (name) => `${/^[AEIOU]/.test(name) ? "an" : "a"} ${name}`;
// The α in an Alpha's name tag (before its name).
// The shiny mark, in colour as the games draw it (Herdr's font draws ✨ in one colour, the text's).
const SHINY_GOLD = "#ffd23f";
// A line with ✨, ♂ or ♀ in it: each in its colour (✨ gold, ♂ blue, ♀ pink, as the games draw
// them), the rest as the text around it.
const MARK_COLOR = { "✨": SHINY_GOLD, "♂": "#6ab0ff", "♀": "#ff8ab8" };
const sparkled = (text) => (typeof text !== "string" || !/[✨♂♀]/.test(text) ? text
  : h_flex().min_w(0).items_center().children(text.split(/([✨♂♀])/).filter(Boolean).map((part) => MARK_COLOR[part] ? div().flex_none().text_color(MARK_COLOR[part]).child(part) : div().flex_none().child(part))));
const alphaTag = () => div().flex_none().h(12).px(3).rounded(3).flex().items_center().bg(ALPHA_RED).text_size(9).font_bold().text_color("#ffffff").child("α");
const alphaMark = (x, y) => div().absolute().left(x).top(Math.max(0, y)).h(14).px(3).rounded(4).flex().items_center()
  .bg(ALPHA_RED).text_size(10).font_bold().text_color("#ffffff").child("α");
const noteEvolved = () => { const b = bag(); saveBag(mark(b, { evolutions: b.marks.evolutions + 1 })); };
// Deerling and Sawsbuck wear this season's coat; Arceus its Plate's type, or the Legend Plate's
// in a battle (`typeNow`: its last Judgment's) (sprites only; its name and pick stay as they are: dex.js dressAs).
const dressed = (pick, typeNow = null) => dressAs(pick, seasonNow(), typeNow);
const HEART = "#e5484d"; // a heart it has
// "<1m", "12m", "3h", "2d": how long ago, as the sidebar's own Agents list says it.
function ago(ms) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "<1m";
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}
const PET_MS = 30 * 60000; // a click on a Pokémon adds a heart at most this often
const HUNGRY_MS = 5 * 60000; // waiting on you this long: it gets hungry (a heart down)
const QUICK_MS = 60000; // answered within this: a heart up
const petAt = {}; // pane -> when it last got a heart from a click or a quick answer
// The Settings dialog's choices, live (any window may change them).
// Read a dozen times a tick and as many a frame: parsed once per quarter second (every writer of
// it is this module, which drops the copy as it writes).
let settingsMemo = null;
const settingsNow = () => {
  const now = Date.now();
  // (Read at most every 250 ms: asked many times a tick, a read each time doubled the tick, 26 → 54 ms.
  // A change here, setSetting, shows at once; one from another window within 250 ms; the clock set back, at once.)
  if (!settingsMemo || Math.abs(now - settingsMemo.at) >= 250) settingsMemo = { at: now, s: loadSettings(shared(SETTINGS_KEY)) };
  return settingsMemo.s;
};
const setSetting = (key, value) => { const s = withSetting(settingsNow(), key, value); settingsMemo = null; setShared(SETTINGS_KEY, s); };
const openSettings = (update, tab) => openOverlay({ mod: MOD, kind: "dialog", width: 520, height: 600, props: { settings: true, update, ...(tab ? { tab } : {}) } });
// A Pokémon's cry (downloaded and converted once); at most one every 2 s, so a burst of agents
// finishing together doesn't turn into a chorus.
let lastCry = 0;
// What makes a wild one rare, for the note in the corner: a legendary, an Alpha, a shiny; or null.
const rareOf = (pick) => isLegendary(pick.dex) ? { mark: "✦", what: "Legendary", color: "#f2c94c" }
  : pick.alpha ? { mark: "α", what: pick.shadow ? "Shadow Alpha" : "Alpha", color: pick.shadow ? "#c08aff" : "#ff8a80" }
  : pick.shiny ? { mark: "✨", what: "Shiny", color: "#ffffff" } : null;
// `quiet`: the soft one (a rare wild one walking in), not the one that calls you to an agent.
function cry(dex, quiet = false) {
  const now = Date.now();
  if (now - lastCry < 2000) return;
  lastCry = now;
  (quiet ? ensureQuietCry(dex) : ensureCry(dex)).then((path) => { if (path) playSound(path); }).catch(() => null);
}
// The Bag: a dialog of its own (menu, or keys.json "pokemon-herd.bag").
// Item art known to be on disk (ensureArt), shared by every view: the strip, the menu, dialogs.
const ART_READY = new Set();
const ART_ASKED = new Set();
// Every item's art, looked up (and fetched if missing) once; resolves when they're all known.
let artAll = null;
const EGG_ART = "pokemon/egg"; // a raid's egg
function readyArt() {
  artAll ??= Promise.all([...Object.values(ITEMS).map((x) => x.art), EGG_ART].map((a) => ensureArt(a).then(() => { ART_READY.add(a); ART_ASKED.add(a); }).catch(() => null)));
  return artAll;
}
// Looked up as the mod loads (an update, a reinstall), not when a menu first opens: a menu opened
// then drew emoji in place of the balls and Berries, and kept them if its redraw was cut short.
readyArt();
// What the right-click menu offers from the Bag: the balls and catching Berries there are (and
// which are set), and Honey or the Azure Flute to call a visitor (only with visitors on).
function menuParts(b = bag()) {
  const balls = BALLS.filter((id) => b.items[id]);
  const baits = Object.keys(BAIT).filter((id) => b.items[id]);
  const chosen = shared(BALL_KEY), fed = shared(BAIT_KEY);
  const visitors = settingsNow().visitors !== "off";
  return {
    balls, baits,
    ball: balls.includes(chosen) ? chosen : null,
    bait: baits.includes(fed) ? fed : fed === null ? null : AUTO_BAIT, // unset: Auto
    calls: visitors ? ["honey", "azure-flute"].filter((id) => b.items[id]) : [],
  };
}
// How many Pokémon wait in the Box (the right-click menu's count).
const boxCount = () => { try { return boxList(savedPicks(), new Set(agents().map((a) => a.pane).filter(Boolean))).length; } catch { return 0; } };
// Those waiting in the Box, as the picker's row and a Pokémon's menu show them: your favourite
// kinds (★) first, then the locked ones (🔒, kept on purpose), each part latest first.
const waitingNow = () => {
  const all = boxList(savedPicks(), new Set(agents().map((a) => a.pane).filter(Boolean)));
  const fav = favs();
  const rank = (x) => (isFavorite(fav, x.pick.form ? { dex: x.pick.dex, form: x.pick.form } : { dex: x.pick.dex }) ? 0 : x.pick.locked ? 1 : 2);
  return all.map((x, i) => [x, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([x]) => x);
};
const WAIT_ROW = 7;
const CHIPS_ROW = 6; // the menu's ball or Berry chips on one line (Auto and 5), more wrap
const PREVIEW_BOX = 3; // a preview's own kind waiting in the Box, at most this many listed
// The kinds waiting in the Box ("6", "6-0001"…, as the picker's entries go), for its 📦 Box filter.
const boxKinds = () => [...new Set(waitingNow().map((x) => (x.pick.form ? `${x.pick.dex}-${x.pick.form}` : String(x.pick.dex))))];
// One of yours, right-clicked: its menu (what it is; items to use on it now; one waiting in the
// Box to bring out in its place; another kind; its card in the Box). Sized to what it shows.
const MON_ITEMS = ["revive", "max-revive", "berry", "sitrus-berry", "rare-candy", "ability-capsule", "ability-patch", ...STONES.map((k) => `${k}-stone`), "scroll-of-waters", ...FORM_ITEM_IDS, ...Object.keys(REGION_MAPS), ...HELD_IDS];
const monUsable = (pick, slot, b = bag()) => {
  const climb = towerNow().run; // (this floor's heal used: no healing item till the next)
  const fight = trainerFight();
  const spent = false; // (no limit any more: each heal takes your turn)
  return MON_ITEMS.filter((id) => b.items[id] && !(spent && TOWER_HEAL_IDS.includes(id)) && !healBlocked(slot, id) && itemUse(pick, slot, id, { night: isNight(), day: dayOf(Date.now()), hpOf }));
};
const openPick = (slot, pick, tag) => openOverlay({ mod: MOD, kind: "dialog", width: 640, height: 760, props: { picker: true, slot, current: pick, tag } });
function openMon(slot, pick, tag, megaNow = null, allHold = false) {
  const live = savedPicks()[slot] ?? pick;
  const usable = live?.dex ? monUsable(live, slot) : [];
  const uses = usable.filter((id) => !HELD_IDS.includes(id)).length, holdN = usable.length - uses;
  const holds = (allHold ? holdN : Math.min(holdN, HOLD_SHOWN)) + (holdN > HOLD_SHOWN ? 1 : 0) + (live?.held ? 1 : 0); // (More: a chip too)
  const waiting = waitingNow().filter((x) => x.slot !== slot).length;
  const section = (n) => (n ? 26 + 30 * Math.ceil(n / 3) : 0);
  const mates = swapMates(slot).length;
  const height = 20 + 60 + section(uses) + (uses && towerNow().run && slot !== fighterPane() ? 18 : 0) + section(holds) + (waiting ? 26 + 74 : 0) + (mates ? 26 + 70 * Math.ceil(mates / SWAP_ROW) + 4 : 0) + 10 + 2 * 32;
  openOverlay({ mod: MOD, kind: "popup", width: 400, height, props: { mon: true, slot, current: pick, tag, ...(megaNow != null ? { megaNow } : {}), ...(allHold ? { allHold } : {}) } });
} // the picker's and a Pokémon's menu's row of those waiting in the Box
// `sel`: the Box opened on that slot (its card showing).
// (780 tall: a card with its moves open ran out of room at 672, over the badges.)
const openBag = (tab, sel = null) => openOverlay({ mod: MOD, kind: "dialog", width: 600, height: 780, props: { bag: true, ...(typeof tab === "string" ? { tab } : {}), ...(sel ? { sel } : {}) } });

function tabsById() {
  const out = {};
  for (const s of spaces()) for (const t of s.tabs) out[t.id] = { ...t, space_name: s.name };
  return out;
}

function tagOf(a, tabs) {
  const t = tabs[a.tab];
  const tag = t?.named ? t.name : a.space_name || a.tab_name || a.address;
  return a.pane ? tag : `↳ ${tag}`; // a sub-agent: its parent's tag, marked
}

// What the Pokémon is doing: walks while working, strolls while idle, sleeps when idle long
// (`after`: sleepAfter, sooner at night).
function moodOf(a, tabs, now, after) {
  if (a.status === "blocked") return "blocked";
  if (a.status === "done") return "done";
  if (a.status === "working") return "working";
  // changed_at is null when nothing in the tab changed since the app started: idle all along.
  const changed = tabs[a.tab]?.changed_at;
  return changed == null || now - changed > after ? "sleep" : "idle";
}

const PICK_COLS = 6; // the picker's grid: columns, cell width and gap, row height
const PICK_W = 92;
const PICK_GAP = 6;
const PICK_ROW = 102;
const PREVIEW_WAIT = 300; // ms a preview is shown before its animations are asked for
const BOX_COLS = 6, BOX_ROW = 110;
const TRAINER_DRAW_H = 56; // a trainer's drawn picture, this tall (×the strip's scale)
const BOSS_CLEAR = 80; // px each side of a raid boss kept clear of yours (×the strip's scale) // the Box's grid: 84 px cells, 6 apart
const ICON_JOBS = 8; // icon downloads at once
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const rand = (lo, hi) => lo + Math.random() * (hi - lo);
const zoom = () => (Number(settings()?.zoom) > 0 ? Number(settings().zoom) : 1);
// How big the Pokémon are drawn: props.scale (Settings → Strip → Size), small by default.
const DEFAULT_SCALE = 0.75;
const SIZES = [[0.5, "Tiny"], [0.75, "Small"], [1, "Medium"], [1.25, "Large"]];
const scaleIn = (p) => (Number.isFinite(Number(p?.scale)) && Number(p.scale) > 0 ? Number(p.scale) : DEFAULT_SCALE);
const scaleOf = () => scaleIn(props());
// One row's height at a scale: the sprites, the ground, and the lines for names.
const rowHeight = (scale) => Math.round(88 * scale) + FEET + (TAG_LINES - 1) * LABEL_H;

// Its ability in a line ("Ability: Guts: …"), as the Box says it: hidden marked, and if it does
// nothing here. `slot`: its save slot (which of its species' it has).
const abilLine = (pick, slot) => { const ab = abilityOf(pick, slot); return ab ? `Ability: ${abilityName(ab)}${isHidden(pick, slot) ? " (hidden)" : ""}: ${abilityText(ab)}${works(ab) ? "" : " (No effect here.)"}` : ""; };
// A move's facts, as the games' move info shows them, for `key` (the one that'd use it): its kind
// and power, accuracy, priority, what it does besides and what it costs, what it rises to (1 in 8),
// and how well it suits this one (its own type ×1.5, its stronger side). Lines.
const STAT_NAME = { atk: "Attack", def: "Defense", spa: "Sp. Atk", spd: "Sp. Def", spe: "Speed" };
const AILMENT = { par: "paralyse", brn: "burn", psn: "poison", frz: "freeze", flinch: "make it flinch", cnf: "confuse", slp: "put it to sleep" };
// Its power as the battle stands (abilities.js powerNow, afterLanded, SPARES; moves.js WEATHER_BALL), in a line.
const CONDITION_SAY = {
  Facade: "Twice as strong with a status of its own; a burn doesn't halve it", Hex: "Twice as strong on one with a status", "Infernal Parade": "Twice as strong on one with a status",
  Venoshock: "Twice as strong on one poisoned", "Barb Barrage": "Twice as strong on one poisoned", "Wake-Up Slap": "Twice as strong on one asleep, and wakes it",
  "Smelling Salts": "Twice as strong on one paralysed, and cures it", Brine: "Twice as strong on one at half its health or less", Acrobatics: "Twice as strong holding nothing",
  "Knock Off": "×1.5 on one holding an item, and knocks it off", "Bolt Beak": "Twice as strong moving first", "Fishious Rend": "Twice as strong moving first",
  Payback: "Twice as strong moving after the target", Avalanche: "Twice as strong if the target hit it first", Revenge: "Twice as strong if the target hit it first",
  Assurance: "Twice as strong on one already hurt this turn", "Dragon Energy": "Weaker as its own health falls (150 × its share left)", "Crush Grip": "Weaker as the target's health falls (120 × its share left)",
  "False Swipe": "Never knocks it out: leaves a sliver", "Weather Ball": "In rain Water, in sun Fire, in snow Ice: power 100",
  // (Those with a rule of their own, more-moves.js ODD_MOVES: abilities.js powerNow, moveFails.)
  Eruption: "Weaker as its own health falls (150 × its share left)", "Water Spout": "Weaker as its own health falls (150 × its share left)",
  Reversal: "Stronger the less health it has (20 at full, 200 at a sliver)", Flail: "Stronger the less health it has (20 at full, 200 at a sliver)",
  "Gyro Ball": "Stronger the slower it is than the target (25 × their Speed over its own, 150 at most)", "Electro Ball": "Stronger the faster it is than the target (40 to 150)",
  "Fake Out": "Only on its first turn out; always makes it flinch", "First Impression": "Only on its first turn out",
  "Focus Punch": "Fails if it's hurt before it moves", "Dream Eater": "Only on one asleep", Snore: "Only while asleep (it can use it asleep)",
  "Last Resort": "Fails till its other moves have all been used this battle", "Burn Up": "Only for a Fire type; it's Fire no more after",
  "Double Shock": "Only for an Electric type; it's Electric no more after", Poltergeist: "Fails on one holding nothing", Synchronoise: "Only on one sharing a type with it",
  "Steel Beam": "Costs half its health, hit or miss", "Mind Blown": "Costs half its health, hit or miss (not with Damp about)",
  Explosion: "It faints after, hit or miss (not with Damp about)", "Self-Destruct": "It faints after, hit or miss (not with Damp about)", "Misty Explosion": "It faints after, hit or miss (not with Damp about)",
  // (By weight, abilities.js powerNow; the counters, abilities.js COUNTER.)
  "Low Kick": "Stronger the heavier the target (20 under 10 kg to 120 from 200 kg)", "Grass Knot": "Stronger the heavier the target (20 under 10 kg to 120 from 200 kg)",
  "Heavy Slam": "Stronger the heavier it is than the target (40 to 120 at 5× its weight)", "Heat Crash": "Stronger the heavier it is than the target (40 to 120 at 5× its weight)",
  Counter: "Moves last; returns twice the physical damage it took this turn (else fails)", "Mirror Coat": "Moves last; returns twice the special damage it took this turn (else fails)",
  "Metal Burst": "Returns 1.5× the damage it took this turn, so only when slower (else fails)", Comeuppance: "Returns 1.5× the damage it took this turn, so only when slower (else fails)",
};
// A status move with a rule of its own (abilities.js UTILITY): what it does, in a line.
function utilityLine(name) {
  const u = UTILITY[name];
  if (u.heal === "sun") return `Status move: heals ${Math.round(healShare(name) * 100)}% of its health (⅔ in sun, ¼ in rain, snow or sand); never misses`;
  if (u.heal === "sand") return "Status move: heals 50% of its health (⅔ in a sandstorm); never misses";
  if (u.heal) return `Status move: heals ${Math.round(u.heal * 100)}% of its health; never misses${name === "Roost" ? " (it stays Flying here)" : ""}`;
  if (u.rest) return "Status move: heals it fully and cures its status, then it sleeps 2 turns (not with Insomnia)";
  if (u.protect) return "Status move · priority +4: blocks the other's move this turn; again in a row, a third as likely each time";
  const w = BATTLE_WEATHER[u.weather];
  return `Status move: ${w.name.toLowerCase()} for ${WEATHER_TURNS} turns of this battle, over the strip's weather (${w.types.map((t) => t[0].toUpperCase() + t.slice(1)).join(", ")} ×1.2${u.weather === "rain" ? "; Thunder never misses" : u.weather === "sunny" ? "; Solar Beam at once" : u.weather === "snow" ? "; Blizzard never misses" : ""})`;
}
// Its power as shown: a fixed-damage one's "—", as the games (Super Fang).
// (One whose power varies, Reversal, Gyro Ball: "—" too.)
const powerText = (name) => (isFixed(name) || COUNTER[name] || (isOdd(name) && !ODD_MOVES[name][2]) ? "—" : String(powerOf(name)));
function moveFacts(m, key) {
  const out = [];
  const pct = (x) => `${Math.round(x * 100)}%`;
  if (UTILITY[m.name]) return [utilityLine(m.name)];
  if (m.status && m.inflict) return [`Status move: may ${m.inflict === "slp" ? "put it to sleep" : `${AILMENT[m.inflict] ?? m.inflict} it`} (${Math.round(100 * (1 - missOf(m.name)))}% accuracy)${m.inflict === "cnf" ? ": 2 to 5 turns, 1 in 3 it hits itself" : m.inflict === "slp" ? ": 1 to 3 turns" : ""}`];
  if (m.status) {
    out.push(`Setup move: raises its own ${m.stages.filter(([, n]) => n > 0).map(([st, n]) => `${STAT_NAME[st]} ${"+".repeat(n)}${n}`).join(", ")}${m.stages.some(([, n]) => n < 0) ? `, lowers ${m.stages.filter(([, n]) => n < 0).map(([st, n]) => `${STAT_NAME[st]} ${n}`).join(", ")}` : ""}. No damage; kept while it stays in.`);
    return out;
  }
  const acc = 1 - missOf(m.name), pr = PRIORITY[m.name] ?? 0;
  // Fixed damage (trainer.js fixedDamage): its own line; its type only for what it can't touch.
  if (isFixed(m.name)) {
    const what = FIXED_MOVES[m.name][2];
    out.push(`${m.physical ? "Physical" : "Special"} · fixed damage · accuracy ${acc >= 1 ? "never misses" : pct(acc)}`);
    out.push(what === "ohko" ? `Knocks it out in one hit (Sturdy: none${m.name === "Sheer Cold" ? "; not an Ice type" : ""}; never when catching)` : what === "half" ? "Halves its current health (never knocks it out)" : what === 50 ? "Always 50 HP of damage (its level)" : `Always ${what} HP of damage`);
    if ((MOVE_FLAGS[m.name] ?? "").includes("c")) out.push("Makes contact (abilities like Rough Skin, Static go by it)");
    return out;
  }
  out.push(`${m.physical ? "Physical" : "Special"} · power ${powerText(m.name)}${MULTI_POWER[m.name] ? " (all its hits)" : ""} · accuracy ${acc >= 1 ? "never misses" : pct(acc)}${pr > 0 ? ` · priority +${pr} (moves first)` : pr < 0 ? ` · priority ${pr} (moves last)` : ""}`);
  const fl = MOVE_FLAGS[m.name] ?? "";
  const tags = [fl.includes("c") && "contact", fl.includes("p") && "punch", fl.includes("b") && "bite", fl.includes("s") && "sound", fl.includes("u") && "pulse"].filter(Boolean);
  if (tags.length) out.push(`Makes ${tags.join(", ")} (abilities like Tough Claws, Iron Fist go by it)`);
  const [what, chance] = SIDE_EFFECTS[m.name] ?? [];
  if (what) out.push(`Effect: ${pct(chance)} to ${AILMENT[what] ?? `lower its ${STAT_NAME[what]} a stage`}`);
  if (DRAIN[m.name]) out.push(`Heals it ${pct(DRAIN[m.name])} of what it deals`);
  const self = SELF_STAGES[m.name];
  if (self) out.push(`${self[0] < 1 ? `${pct(self[0])}: ` : ""}its own ${self[1].map(([st, n]) => `${STAT_NAME[st]} ${n > 0 ? "+" : ""}${n}`).join(", ")}`);
  if (RECOIL[m.name]) out.push(`Recoil: it takes ${pct(RECOIL[m.name])} of what it deals (Rock Head: none)`);
  if (CRASH.has(m.name)) out.push("Missed: it crashes, half its health");
  if (IGNORE_STAGES.has(m.name)) out.push("Ignores the target's stat changes");
  if (m.name === "Sucker Punch" || m.name === "Thunderclap") out.push("Fails unless the target is about to attack");
  if (EXCLUSIVE[m.name]?.seBoost) out.push("Super effective: a third stronger");
  if (EXCLUSIVE[m.name]?.fickle) out.push("1 in 3: twice as strong");
  if (EXCLUSIVE[m.name]?.sun) out.push("Stronger in the sun");
  if (m.name === "Chloroblast") out.push("Costs half its health");
  const cond = CONDITION_SAY[m.name];
  if (cond) out.push(cond);
  if (m.name === "Plasma Fists") out.push("Once it lands: Normal moves after it this turn are Electric");
  if (EXCLUSIVE[m.name]?.judgment) out.push("Its type: its Plate's (none: Normal); the Legend Plate: whichever does most to the target, and Arceus becomes it");
  if (EXCLUSIVE[m.name]?.flying) out.push("Hits Flying types too (no Ground immunity), for neutral damage");
  if (RECHARGE.includes(m.name)) out.push("Must rest its next turn (not when risen 1 in 8)");
  if (RAMPAGE.has(m.name)) out.push("Locks it in 2 to 3 turns, then confuses it (not Own Tempo)");
  if (NO_REPEAT.has(m.name)) out.push("Can't be used twice in a row");
  if (CHARGE[m.name]) out.push(`Charges a turn, then hits${CHARGE[m.name].vanish ? ` (out of reach meanwhile${REACH[m.name] ? `, but for ${REACH[m.name].slice(0, 3).join(", ")}` : ""})` : ""}${CHARGE[m.name].boost ? `; ${CHARGE[m.name].boost.map(([st, n]) => `${STAT_NAME[st]} +${n}`).join(", ")} as it charges` : ""}${CHARGE[m.name].sun ? "; at once in sun" : ""}${CHARGE[m.name].rain ? "; at once in rain" : ""} (not when risen 1 in 8)`);
  if (["Thunder", "Hurricane"].includes(m.name)) out.push("Never misses in rain; 50% in sun");
  if (m.name === "Blizzard") out.push("Never misses in snow");
  if (EXCLUSIVE[m.name]) out.push(`Its own move${EXCLUSIVE[m.name].crit === "always" ? " · always a critical hit" : EXCLUSIVE[m.name].crit === "high" ? " · critical hits often" : ""}`);
  else if (TOP_MOVE[m.type] && TOP_MOVE[m.type] !== m.name && !isOdd(m.name)) out.push(`1 in 8: rises to ${TOP_MOVE[m.type]} (${powerOf(TOP_MOVE[m.type])}, never misses)`);
  if (key) {
    const st = statsFull(key), side = m.physical ? st[1] : st[3], other = m.physical ? st[3] : st[1];
    out.push(`For it: ${typesOf(key).includes(m.type) ? "its own type ×1.5" : "not its type"} · ${side >= other ? `its stronger side (${m.physical ? "Atk" : "Sp. Atk"} ${side})` : `its weaker side (${m.physical ? "Atk" : "Sp. Atk"} ${side} < ${other})`}`);
  }
  return out;
}
// Its Megas' own abilities ([{ label: "As Mega X", ab }]), for one with Megas (not a form).
const megaAbils = (pick) => (pick?.form ? [] : megaForms(pick?.dex)).map(({ kind }) => ({ kind, ab: megaAbility(fighterKey(pick.dex, { mega: kind })) }))
  .filter((x) => x.ab).map(({ kind, ab }) => ({ label: `As Mega${kind ? ` ${kind}` : ""}`, ab }));
// A species' abilities, all it can have ("Blaze · Solar Power (hidden)"), those that work here first.
// Each with its label ([{ k, label }]: "Pressure (hidden)", "Mega X: Tough Claws").
const speciesAbilList = (dex, form = null) => { // (a regional form's own: Hisuian Arcanine's Rock Head)
  const out = [];
  for (const i of [0, 1, 2]) { const k = abilityOf({ dex, form, abil: i }); if (k && slotsOf(dex, form)[i] && !out.some((x) => x.k === k)) out.push({ k, label: `${abilityName(k)}${i === 2 ? " (hidden)" : ""}` }); }
  return [...out, ...(form ? [] : megaAbils({ dex })).map((x) => ({ k: x.ab, label: `${x.label.replace("As ", "")}: ${abilityName(x.ab)}` }))];
};
const speciesAbils = (dex, form = null) => speciesAbilList(dex, form).map((x) => x.label).join(" · ");

// ---- the view -------------------------------------------------------------------

export default class PokemonHerd extends View {
  init(_p, cx) {
    // A notification (the layout root's "toast" is this mod): props { title, body, level, icon, action }.
    this.toastView = !!props() && "title" in props() && !props().view;
    if (this.toastView) return this.initToast(cx);
    this.picker = !!props()?.picker;
    this.pickTab = props()?.tab === "cur" ? "cur" : null; // (the picker opened on This one)
    this.menu = !!props()?.menu;
    this.monView = !!props()?.mon; // one of yours, right-clicked: its menu
    this.allHold = !!props()?.allHold; // its menu: every item to hold, not the best few
    this.bagView = !!props()?.bag;
    this.settingsView = !!props()?.settings;
    this.partyView = props()?.view === "party";
    if (this.partyView) return this.initParty(cx);
    if (this.bagView) return this.initBag(cx);
    if (this.settingsView) return this.initSettings(cx);
    if (this.monView) return this.initMon(cx);
    if (!this.menu) this.loadMegas(cx, !this.picker); // the strip refreshes them; the picker only reads
    if (this.picker) return this.initPicker(cx);
    if (this.menu) {
      // Its chips' item art: on disk already, but each menu is a view of its own; look them up
      // at once and draw them as soon as they're known (not the emoji, every time).
      cx.spawn(async (cx) => { await readyArt(); cx.notify(); });
      return;
    }
    // The picker's icons, every one not downloaded yet, fetched quietly here, one at a time: the
    // picker then finds them all on disk (fetching many there itself blanked its list).
    cx.spawn(async () => {
      const have = await cachedIcons();
      for (const e of ALL_ENTRIES) if (!have.has(entryKey(e))) await ensureIcon(e.dex, e.form).catch(() => null);
    });
    this.width = 900;
    this.sized = false; // Pokémon are placed only once the real width is known
    this.height = 112;
    // Switching over from the upstream mod: its agents keep their Pokémon.
    const start = loadPicks(shared(MOD), shared(LEGACY_KEY));
    if (start.migrated) { setShared(MOD, { v: 2, panes: start.panes }); picksSaved(); }
    this.mons = {}; // address -> { x, from, target, dir, moving, start, dur, pauseUntil, mood }
    this.sprites = {}; // dex number -> meta | "loading" | { error }
    this.hover = null;
    this.magick = null; // null: not checked yet
    // Asked again each minute while it says no: one check that failed for a moment (herdr-core not up
    // yet at start, a slow machine) said "Install ImageMagick" for good though it was there.
    const checkMagick = () => cx.spawn(async (cx) => {
      this.magick = !!(await imageMagick().catch(() => false));
      cx.notify();
    });
    checkMagick();
    cx.timer.every(60000, () => { if (this.magick === false) checkMagick(); });
    this.errSeen = new Map(); // error message -> when it was last logged
    sidebarModHere().then((v) => { this.sidebarMod = v; });
    // The timer must never see a throw: one would stop every Pokémon for good.
    cx.timer.every(60000, (cx) => cx.notify()); // the sky follows the clock
    cx.timer.every(250, (cx) => {
      try {
        const t0 = dev?.slow ? Date.now() : 0;
        climbFrom = towerNow().run?.at ?? null; climbThaw = climbFrom == null ? null : raidThaw(); // (health stays as it is while a climb is on, but in a raid)
        readOnce(() => this.tick(cx)); // (each save reads them again)
        if (this.leader) { this.keepVisitor(); this.cardAsked(); }
        if (t0) dev.slow("tick", Date.now() - t0);
      } catch (e) {
        logOnce(e, console.log, Date.now(), this.errSeen);
      }
    });
    // keys.json: "alt-shift-p": "pokemon-herd.pick" chooses the focused agent's Pokémon.
    cx.spawn(async (cx) => {
      // Each command on its own: one that throws is logged, and the next still comes (a throw
      // here ended the loop, and every later command, the keys' too, did nothing till a restart).
      for (;;) {
        let c;
        try { c = await nextCommand(); } catch (e) { logOnce(e, console.log, Date.now(), this.errSeen); await cx.sleep(1000); continue; }
        try {
          if (c === "bag") { openBag(); continue; }
          if (dev?.command?.(c, devApi)) continue; // dev.js, on this machine only
          if (c === "settings") { openSettings(this.update()); continue; }
          if (c === "about") { openSettings(this.update(), "about"); continue; } // Settings → About
          if (c !== "pick") continue;
          const list = herdAgents();
          const a = list.find((x) => x.focused) ?? list[0];
          if (a) this.openPicker(a, assignAll(list).ids[a.address], tagOf(a, tabsById()));
        } catch (e) { logOnce(e, console.log, Date.now(), this.errSeen); }
      }
    });
  }

  // Megas drawn since this release (SpriteCollab adds one every few weeks): the saved list at
  // once, then, from the strip, the tracker again when that list is a day old.
  loadMegas(cx, refresh) {
    cx.spawn(async (cx) => {
      try {
        const saved = await savedMegas();
        if (saved) { setMegas(saved.megas); cx.notify(); }
        if (!refresh) return;
        const fresh = await refreshMegas(saved);
        if (fresh) { setMegas(fresh); cx.notify(); }
        this.latest = await latestVersion(); // a newer release on GitHub: the strip offers it
        cx.notify();
      } catch (e) {
        logOnce(e, console.log, Date.now(), (this.errSeen ??= new Map()));
      }
    });
  }

  // One row's Scenery: a flat sky, stars and moon (night) or clouds (day), hills, then grass on
  // the ground line. It stops just under the grass: the names below keep the strip's colour.
  scenery(top, ground, row) {
    const now = new Date();
    const light = isLight(theme().chrome);
    const hour = now.getHours() + now.getMinutes() / 60;
    const bright = props()?.sky === "bright"; // Settings → Sky
    const p = palette(nightness(hour), light, seasonAt(now), bright ? "bright" : "muted");
    const weather = this.weather ?? "clear";
    const storm = weather === "storm";
    const se = seasonAt(now), night = nightness(hour);
    // One of the scenery's pictures standing on `bottom`, `h` tall, at `op`: its day look, its
    // night look over it as night falls.
    const scenePic = (name, x, bottom, h, op) => {
      const a = SCENE?.[name];
      if (!a || op <= 0.02) return [];
      const w = Math.round((h * a.w) / a.h);
      const at = (path, o) => image(path).absolute().left(x).top(bottom - h).w(w).h(h).opacity(o);
      return night > 0.02 ? [at(a.day, op), at(a.night, op * night)] : [at(a.day, op)];
    };
    // Snow and leaves fall: the strip redraws once a second for them (tick: AMBIENT_MS) and each
    // flake slides there over that second. Rain stays still (it fell too fast to slide: it took a
    // redraw four times a second, the whole window each time, while an agent waited).
    this.snowing = p.snow > 0.05 || p.leaves > 0.05;
    const sec = Math.floor(now.getTime() / AMBIENT_MS) * AMBIENT_MS / 1000;
    const key = `v5|${Math.round(this.width)}|${ground}|${row}`; // bump when features() changes shape
    // Clouds and the moon fade over a Pokémon's head (its bubble stays readable): where heads were
    // on the last frame, which is a quarter second at most.
    const heads = this.heads?.[row] ?? [];
    const fade = (box) => (overHead(box, heads) ? 0.15 : 1);
    // Only this width's (a resize made a new entry for every width it passed, ~38 KB each, for good).
    if (this.sceneWidth !== Math.round(this.width)) { this.sceneWidth = Math.round(this.width); this.sceneCache = {}; }
    this.sceneCache ??= {};
    const f = (this.sceneCache[key] ??= features(Math.round(this.width), ground, row));
    const line = ground + 4; // the ground line, as the plain background draws it
    const box = div().absolute().left(0).top(top).w(this.width).h(line + 6).overflow_hidden().bg(p.sky);
    // Bright: the sky in four flat bands down to the horizon, and the sun on its arc by the clock.
    const bandH = Math.ceil(line / 4);
    const sun = bright && sunAt(hour);
    const sunX = sun ? Math.round(sun.x * (this.width - 16)) : 0;
    const sunY = sun ? Math.round(4 + sun.y * Math.max(1, line - 34)) : 0;
    return box
      .when(!!p.bands, (el) => el.children(p.bands.map((c, i) => div().absolute().left(0).top(i * bandH).w(this.width).h(bandH + 1).bg(c))))
      .when(!!sun && p.clouds > 0.05, (el) => el
        .child(div().absolute().left(sunX - 3).top(sunY - 3).size(20).rounded_full().bg("#fff6c8").opacity(0.35 * p.clouds * fade({ x: sunX, y: sunY, w: 14, h: 14 })))
        .child(div().absolute().left(sunX).top(sunY).size(14).rounded_full().bg("#ffe27a").opacity(p.clouds * fade({ x: sunX, y: sunY, w: 14, h: 14 }))))
      .when(p.stars > 0.05, (el) => el
        .children(f.stars.filter((s) => s.y < line - 20).map((s) => div().absolute().left(s.x).top(s.y).size(s.bright ? 2 : 1).bg(s.bright ? "#ffeebb" : "#cfd8ff").opacity(p.stars * p.starAlpha)))
        .child(div().absolute().left(f.moon.x).top(f.moon.y).size(10).rounded_full().bg("#e9e5c8").opacity(p.stars * 0.85 * fade({ x: f.moon.x, y: f.moon.y, w: 10, h: 10 }))))
      .when(p.clouds > 0.05, (el) => el.children(f.clouds.filter((c) => c.y + 10 < line - 24).map((c) => div()
        .absolute().left(c.x).top(c.y).w(c.w).h(12).opacity(p.clouds * p.cloudAlpha * fade({ x: c.x, y: c.y, w: c.w, h: 12 }))
        .child(div().absolute().left(0).top(4).w(c.w).h(8).rounded(4).bg("#ffffff"))
        .child(div().absolute().left(Math.round(c.w * 0.25)).top(0).w(Math.round(c.w * 0.45)).h(9).rounded(5).bg("#ffffff")))))
      // A rainbow after the rain, by day, its feet behind the hills.
      .when(!!this.rainbow && p.clouds > 0.05, (el) => {
        const strength = rainbowFade(now.getTime() - this.rainbow.at) * p.clouds * 0.8;
        const r = Math.round(Math.max(20, Math.min(line - 6, this.width * 0.12)));
        return el.children(rainbowArcs(Math.round(this.rainbow.x * this.width), line, r).map((a) => div()
          .absolute().left(a.x).top(a.y).size(a.size).rounded_full().border_2().border_color(a.color).opacity(strength)));
      })
      .children(f.hills.map((h) => div().absolute().left(Math.round(h.cx - h.rx)).top(line - h.ry).w(Math.round(2 * h.rx)).h(Math.round(2 * h.ry)).rounded_full().bg(p.hill)))
      // Trees: their pictures by season (blending into the next as it comes), darker by night; flat
      // shapes till the pictures are in.
      .children(SCENE ? f.trees.flatMap((t) => {
        const h = Math.round(t.h * 1.15);
        const names = t.kind === "pine" ? ["pine", "pine", "pine", "pine-winter"] : ["tree-spring", "tree-summer", "tree-autumn", "tree-winter"];
        return [[se.a, 1 - se.t], [se.b, se.t]].filter(([, w]) => w > 0.02).flatMap(([i, w]) => scenePic(names[i], t.x, line - 1, h, w));
      }) : f.trees.flatMap((t) => treeParts(t, line - 3).map(([x, y, w, h, c, round]) => {
        const el = div().absolute().left(x).top(y).w(w).h(h).bg(p[c]);
        return round ? el.rounded_full() : el;
      })))
      // A bush or a rock now and then.
      .when(!!SCENE, (el) => el.children(f.rocks.flatMap((k) => scenePic(k.kind, k.x, line + 1, Math.round((k.kind === "bush" ? 12 : 10) * k.s), 1))))
      .child(div().absolute().left(0).right(0).top(line - 3).h(7).bg(p.grass))
      .children(f.tufts.map((u) => div().absolute().left(u.x).top(line - 3 - u.h).w(1).h(u.h).bg(u.dark ? p.dark : p.grass)))
      .when(p.flowers > 0.05, (el) => el.children(f.flowers.map((w) => div()
        .absolute().left(w.x).top(line - 4).size(2).bg(w.pink ? "#f2a6c8" : "#f4e27a").opacity(p.flowers * (light ? 1 : 0.75)))))
      // Spring: now and then a cluster of flowers among them.
      .when(p.flowers > 0.05 && !!SCENE, (el) => el.children(f.flowers.filter((_, i) => i % 6 === 3).flatMap((w) => scenePic(w.pink ? "flowers-pink" : "flowers-yellow", w.x - 4, line + 1, 8, p.flowers))))
      .child(div().absolute().left(0).right(0).top(line + 4).h(2).bg(p.dark))
      // Falling snow, or autumn leaves (every other flake, slower): each slides to where it is
      // next; back at the top, it is a new one.
      .when(this.snowing, (el) => el.children(snowAt(f.flakes, now.getTime() / 1000, line - 2).map((s, i) => [s, i])
        .filter(([, i]) => p.snow > 0.05 || i % 2 === 0)
        .map(([s, i]) => div()
        .id(`flake-${row}-${i}-${s.fall}`).absolute().left(s.x).top(s.y).size(2).rounded_full()
        .bg(p.snow >= p.leaves ? "#ffffff" : i % 4 ? "#d9822b" : "#b0461f")
        .opacity(p.snow >= p.leaves ? p.snow * (light ? 0.9 : 0.55) : p.leaves * (light ? 0.9 : 0.7))
        .transition("top", { duration: AMBIENT_MS, easing: "linear" })
        .transition("left", { duration: AMBIENT_MS, easing: "linear" }))))
      // Weather (agents waiting on you): the sky darkens, rain streaks it (still); a storm slants
      // it, and flashes once as it breaks (not every few seconds: it went on while you were away).
      .when(weather !== "clear", (el) => el
        .child(div().absolute().left(0).top(0).w(this.width).h(line + 6).bg("#0b1020").opacity(storm ? 0.32 : 0.18))
        .children(rainAt(f.drops, 0, line - 2, storm).map((d) => div()
          .absolute().left(d.x).top(d.y).w(1).h(storm ? 7 : 5).bg("#a9c3ff").opacity(light ? 0.6 : 0.4)))
        .when(storm && now.getTime() - (this.stormAt ?? 0) < 250, (e2) => e2.child(div().absolute().left(0).top(0).w(this.width).h(line + 6).bg("#ffffff").opacity(0.35))));
  }

  // The sprite set to draw: its Mega while megaShown and once loaded, else its usual one.
  // (A Mega set is marked megaShown, so the tick can tell when it changes.)
  // `typeNow`: the type it is in a battle (the Legend Plate's Arceus: its Judgment's), worn once
  // that sprite is in (asked for ahead, want); till then its usual one, never a blank.
  spriteFor(pick, status, typeNow = null) {
    const worn = typeNow && dressed(pick, typeNow);
    if (worn && spriteKey(worn) !== spriteKey(dressed(pick))) { const s = this.sprites[spriteKey(worn)]; if (s?.walkR) return s; }
    pick = dressed(pick);
    if (megaShown(pick, status)) {
      const mega = this.sprites[spriteKey(pick, true)];
      if (mega?.walkR) { mega.megaShown = true; return mega; }
    }
    return this.sprites[spriteKey(pick)];
  }

  // The status its Mega follows: battling a wild one, it Mega Evolves as if working (unless its
  // Mega is Off), for the fight and a few seconds after.
  megaStatus(a) {
    return (this.mons[a.address]?.battleUntil ?? 0) > Date.now() ? "working" : a.status;
  }

  // Shiny, and really shown as one (not the normal sprite standing in for a shiny that failed).
  showsShiny(pick) {
    pick = dressed(pick);
    return pick.shiny && this.sprites[spriteKey(pick)]?.shiny !== false;
  }

  // Loads one Pokémon's sprites in the background; a failed one retries after a minute.
  // A shiny whose shiny sprite can't be had shows the normal one.
  want(pick, cx, mega = false, typeNow = null) {
    pick = dressed(pick, typeNow);
    const key = spriteKey(pick, mega);
    const form = mega ? megaForm(pick.dex, pick.megaKind)?.form : asFemale(pick) ? "female" : (pick.form ?? null); // its Mega (X or Y), its female sprite, or its regional form
    const cur = this.sprites[key];
    if (cur === "loading" || (cur && !cur.error)) return;
    // Failed: tried again after 1, 5, then 30 minutes (offline, it was every minute all day).
    if (cur?.error && Date.now() - cur.at < [60000, 300000, 1800000][Math.min(2, (cur.tries ?? 1) - 1)]) return;
    this.sprites[key] = "loading";
    cx.spawn(async (cx) => {
      try {
        // It shows as soon as it can walk; its reactions come in a moment later.
        const early = (meta) => { if (this.sprites[key] === "loading") { this.sprites[key] = meta; cx.notify(); } };
        this.sprites[key] = await loadSprite(pick.dex, pick.shiny, form, early).catch((e) => {
          if (form === "female") return loadSprite(pick.dex, pick.shiny, null, early); // no female sprite after all: its usual one
          if (!pick.shiny) throw e;
          return loadSprite(pick.dex, false, form, early);
        });
        // A Mega set: its white silhouettes made now, for the cocoon it Mega Evolves in (made the
        // moment it began, they came a second late: its colours showed through).
        const got = this.sprites[key];
        if (mega && got?.walkR) for (const c of [got.idleR, got.idleL, got.idleD, got.walkR, got.walkL, got.sleep]) if (c?.path) this.wantWhite(c.path);
      } catch (e) {
        this.sprites[key] = { error: String(e?.message ?? e), at: Date.now(), tries: (cur?.tries ?? 0) + 1 };
      }
      cx.notify();
    });
  }

  // The rows for n agents (props.rows > 1), or null for the classic single strip.
  grid(n) {
    const want = Math.floor(Number(props()?.rows));
    if (!(want >= 1)) return null; // no props.rows: the classic strip (as auto-docked at the bottom)
    const rows = Math.min(want, Math.max(1, n));
    return { rows, rowH: rowHeight(scaleOf()) };
  }

  // Moves the dragged Pokémon under the pointer, once it has moved a few px (else it's a click).
  dragTo(e, g, cx) {
    const d = this.drag;
    const m = d && this.mons[d.addr];
    if (!m) return;
    if (!d.moved && Math.hypot(e.position.x - d.start.x, e.position.y - d.start.y) < 5) return;
    // Picked up while its move waits on you (Choose moves): no chips, no countdown; the battle
    // waits on you. Dropped back on the trainer's Pokémon (it or another of yours): a fresh one.
    const tr = this.visitor?.trainer;
    if (!d.moved && tr?.choosing?.addr === d.addr) { tr.choosing = null; tr.nextAt = null; }
    d.moved = true;
    this.dropped = d.addr; // whichever comes first, the click that ends this drag is ignored
    const z = zoom();
    const x = clamp(e.local_position.x / z, EDGE, Math.max(EDGE, this.width - EDGE));
    // Shaking it about: each time the pointer turns back (after 6 px one way) counts.
    if (d.lastX === undefined) d.lastX = x;
    else if (Math.abs(x - d.lastX) >= 6) {
      const way = Math.sign(x - d.lastX);
      if (d.way && way !== d.way) (d.flips ??= []).push(Date.now());
      d.way = way;
      d.lastX = x;
    }
    m.x = m.target = m.from = x;
    clearWalk(m); // grabbed mid-walk (even mid-wrap): it's simply where you put it
    m.dur = 1;
    if (g) m.row = clamp(Math.floor(e.local_position.y / z / g.rowH), 0, g.rows - 1);
    cx.notify();
  }

  // Drops it: it stays where it was put for a while, and the click that ends a drag is ignored.
  dragEnd(cx) {
    const d = this.drag;
    this.drag = null;
    if (!d?.moved) return;
    const m = this.mons[d.addr];
    if (m) m.pauseUntil = Date.now() + 20000;
    // What it was dropped on (or how hard it was shaken) plays out on the next tick.
    this.dropAt = { addr: d.addr, dizzy: shaken(d.flips, Date.now()), ...(this.visitor?.trainer?.owedTurn ? { item: true } : {}) }; // (an item's turn still owed: paid now)
    cx.notify();
  }

  // A working agent's minutes, counted once a minute as they go (they counted only when it stopped:
  // a long run, or the day's last ones, left the Research and the raid egg behind). The species'
  // stats still take the whole run when it ends (count).
  creditWork(a, m, now) {
    if (!this.leader || !a.pane || m.status !== "working" || m.run?.since == null) return;
    const ran = now - m.run.since, add = ran - (m.workCounted ?? 0);
    if (add < 60000) return;
    m.workCounted = ran;
    // All agents' minutes in one write a minute (each write redraws every mod).
    this.workPending = (this.workPending ?? 0) + add;
    if (now - (this.workFlushed ?? 0) < 60000) return;
    this.workFlushed = now;
    const before = dailyNow().count.work ?? 0;
    research("work", this.workPending / 60000);
    this.dayCare(this.workPending / 60000, now);
    this.workPending = 0;
    this.raidEgg(before, dailyNow().count.work ?? 0, now);
  }

  // Its agent changed status: the work it did goes to its species' stats, and a finished job
  // to its pane's count towards evolving (sub-agents' Pokémon don't evolve).
  count(a, pick, m, next, now) {
    const c = statusChange(m.run, m.status, next, now);
    m.run = c.run;
    if (!this.leader) return; // another strip counts
    if (pick && (c.ms || c.job)) setShared(STATS_KEY, record(stats(), pick.dex, c));
    if (c.ms && a.pane) {
      // What's left of the run (creditWork counted the rest as it went).
      const add = c.ms - (m.workCounted ?? 0);
      m.workCounted = 0;
      if (add > 0) {
        const before = dailyNow().count.work ?? 0;
        research("work", add / 60000);
        this.dayCare(add / 60000, now);
        this.raidEgg(before, dailyNow().count.work ?? 0, now); // every 2½ hours of all agents' work, an egg
      }
    } else if (c.ms) m.workCounted = 0;
    if (!c.job) return;
    if (a.pane) research("job", 1, pick?.dex); // the day's Research: a job, and its Pokémon's type
    // Paid for the job, by how long it took (twice with an Amulet Coin): "+₽25" over its head.
    const pay = jobPay(c.task, savedPicks()[a.pane]?.held === "amulet-coin");
    saveBag(addMoney(bag(), pay));
    this.note(m, `+${money(pay)}`, now, 4000);
    const d = new Date(now);
    if (d.getHours() < 5 && !bag().marks.nightJob) saveBag(mark(bag(), { nightJob: true }));
    if (c.task >= CANDY_JOB_MS) { saveBag(addItem(bag(), "rare-candy")); this.note(m, "🍬", now, 5000, "rare-candy"); } // a long job: a Rare Candy
    let evolved = false;
    const evolve = settingsNow().evolve; // off: jobs are still counted, nothing evolves
    const sharing = savedPicks()[a.pane]?.held === "exp-share";
    updatePick(a.pane, (cur) => {
      const r = gainJob(evolve ? cur : { ...cur, stay: true }, a.pane, { night: isNight(d) }, now);
      evolved = r.evolved;
      const { stay: _s, ...p } = r.pick;
      return evolve || cur.stay ? r.pick : p;
    });
    if (evolved) noteEvolved(); // the strip flashes it from its evolvedAt
    // Exp. Share: the job counts for the Pokémon on screen furthest from evolving too.
    if (sharing && evolve) {
      const saved = savedPicks();
      const onScreen = Object.fromEntries(agents().filter((x) => x.pane && saved[x.pane]).map((x) => [x.pane, saved[x.pane]]));
      const to = expShareTarget(onScreen, a.pane);
      let shared2 = false;
      if (to) updatePick(to, (cur) => { const r = gainJob(cur, to, { night: isNight(d) }, now); shared2 = r.evolved; return r.pick; });
      if (shared2) noteEvolved();
    }
    if (this.giveBadgeGifts()) this.note(m, "🏅", now, 8000);
  }

  // A Bag from before Pokédollars (no "money" in it yet): paid once for the jobs done till then.
  backPayOnce() {
    const raw = shared(BAG_KEY);
    if (raw && typeof raw === "object" && "money" in raw) return;
    saveBag(addMoney(bag(), backPay(summary(stats(), 0))));
  }

  // A badge earned for the first time: an item to hold, in the Bag. Checked when a job finishes
  // and every half minute (a badge may come from the Bag: a stone, a Berry). True when one came.
  giveBadgeGifts() {
    const g = badgeGifts(summary(stats(), 0), bag().marks, liveForBadges());
    if (!g.gifts.length) return false;
    let b = mark(bag(), { seen: g.seen });
    for (const id of g.gifts) b = addItem(b, id);
    saveBag(b);
    return true;
  }

  // Settings: Pokémon in the sidebar. Each agent's portrait (downloaded once) goes to shared
  // "agent-icons" { address: path }, and with its name, hearts and way to evolve to
  // "agent-cards" { address: { icon, name, shiny, hearts, maxHearts, progress, note } }:
  // Better Sidebar (patched) draws the card in place of the agent's row. Written only when it
  // changes; emptied when the setting is off.
  publishIcons(list, ids, cx) {
    const on = settingsNow().sidebar || usesPokemonSidebar(layout()); // Better Sidebar (patched), or Pokémon Sidebar
    this.portraits ??= {}; // entry key -> "loading" | "ready" | "failed"
    const icons = {};
    const cards = {};
    if (on) {
      for (const a of list) {
        const p = ids[a.address];
        if (!p) continue;
        const key = entryKey(p);
        if (this.portraits[key] === "ready") {
          icons[a.address] = iconPath(p.dex, p.form);
          const rivals = (this.rivals?.[a.address] ?? []).map((x) => list.find((b) => b.address === x)).filter(Boolean);
          const warn = rivals.length ? `⚔ same folder as ${rivals.map((b) => tagOf(b, tabsById())).join(", ")}` : "";
          // What it holds: its art beside the name (`held`, a path; the emoji till that's in).
          const heldArt = p.held && ITEMS[p.held]?.art, heldReady = heldArt && ART_READY.has(heldArt);
          if (a.pane) cards[a.address] = { icon: icons[a.address], name: `${nameFor(p)}${p.held && !heldReady ? ` ${ITEMS[p.held].icon}` : ""}`, ...(heldReady ? { held: artPath(heldArt), heldName: ITEMS[p.held].name } : {}), shiny: !!p.shiny, ...cardOf(p), ...(warn ? { warn } : {}) };
          continue;
        }
        if (this.portraits[key]) continue;
        this.portraits[key] = "loading";
        cx.spawn(async () => {
          try { await ensureIcon(p.dex, p.form); this.portraits[key] = "ready"; } catch { this.portraits[key] = "failed"; }
        });
      }
    }
    const json = JSON.stringify([icons, cards]);
    if (json !== this.iconsJson) {
      this.iconsJson = json;
      setShared("agent-icons", icons);
      setShared("agent-cards", cards);
    }
  }

  // The Battle Tower: one of yours fainted in a climb (it's out of it); TOWER_LIVES of them and the
  // climb is over.
  // Yours down in a trainer's battle (once an exchange: fx.ownCounted): it cheers; Supreme
  // Overlord counts it; a climb's life; the Rival's lives (none left: it wins and goes). True if
  // the battle's over.
  ownFell(v, fx, now) {
    if (!ownDown(fx) || fx.ownCounted) return false;
    fx.ownCounted = true;
    v.trainer.gloat = now; v.trainer.fallen = (v.trainer.fallen ?? 0) + 1;
    if (v.trainer.tower && this.leader) this.towerFaint(fx.own, now);
    if (v.trainer.rival && !v.trainer.leaving && --v.trainer.lives <= 0) { this.trainerWins(v, now); return true; }
    return !this.visitor || !!v.trainer.leaving;
  }
  // The trainer wins (the Rival's record a loss of yours) and goes, gloating; a climb ends.
  trainerWins(v, now) {
    if (v.trainer.rival && this.leader) { const r = loadRival(shared(RIVAL_KEY), now); setShared(RIVAL_KEY, { ...r, losses: r.losses + 1, nextAt: rivalNext(now) }); }
    v.trainer.won = now;
    if (v.trainer.tower) { this.towerEnd(now, "no one left"); return; }
    this.trainerLeave(v, now);
  }
  towerFaint(addr, now) {
    const t = towerNow();
    if (!t.run) return;
    const pane = agents().find((x) => x.address === addr)?.pane;
    const run = { ...t.run, faints: t.run.faints + 1, out: pane && !t.run.out.includes(pane) ? [...t.run.out, pane] : t.run.out };
    const left = new Set(agents().map((a) => a.pane).filter(Boolean)).size - run.out.length;
    if (run.faints >= towerLives(run) || left <= 0) return this.towerEnd(now, run.faints >= TOWER_LIVES ? "three down" : "no one left", run);
    saveTower({ ...t, run });
  }
  // The climb ends (lost, left, or given up in the menu): its wins kept as the best if they are,
  // the trainer gone, a note saying how far it got.
  towerEnd(now, why, run = towerNow().run) {
    const t = towerNow();
    if (!run) return;
    saveTower({ ...t, best: Math.max(t.best, run.wins), run: null });
    unfreezeHp(run.at, now, raidThaw(run)); // healing again, from as they stood
    climbFrom = null; climbThaw = null;
    this.towerOver = { at: now, wins: run.wins, best: run.wins > t.best, why };
    if (this.visitor?.trainer?.tower) this.trainerLeave(this.visitor, now);
    this.visitAt = now + 60000;
  }

  // A trainer sending out its next Pokémon (`v.sentOut`): a Poké Ball from its hand, up then down to
  // where its Pokémon stands (two legs, each under one transition), then a white flash as it opens.
  sendOutFx(v, mid, ground, headY, scale, now) {
    const t = now - v.sentOut.at, key = `send-${v.id}-${v.sentOut.at}`;
    const tx = mid + this.trainerGap(v, scale), size = this.trainerSize(v, scale);
    const from = { x: tx - 6 * scale, y: ground - (size?.h ?? 40) * 0.55 };
    const end = { x: mid, y: ground - 10 * scale }, apex = { x: (from.x + end.x) / 2, y: Math.min(from.y, end.y) - 26 * scale };
    const ball = (id, a, b, ms, ease) => {
      const first = this.fxFirst(id), p = first ? a : b;
      return div().id(id).absolute().left(p.x - 7).top(p.y - 7).size(14)
        .transition("left", { duration: ms, easing: "linear" }).transition("top", { duration: ms, easing: ease })
        .child(this.itemMark("poke-ball", 14));
    };
    const out = div().absolute().left(0).top(0);
    if (t < SEND_APEX) return out.child(ball(`${key}-a`, from, apex, SEND_APEX, "ease-out"));
    if (t < SEND_OPEN) return out.child(ball(`${key}-b`, apex, end, SEND_OPEN - SEND_APEX, "ease-in"));
    const id = `${key}-open`;
    return out.child(fxBurst(id, MOVE.normal, 0.8, mid, Math.round((headY + ground) / 2), this.fxFirst(id), v.sentOut.at % 9973));
  }

  // A trainer going (it won the climb, or waited long enough): it stops a moment (WIN_SAY_MS, its
  // words, if it just won), then walks off to the right, out of the strip, and is gone.
  // The Rival comes (trainers.js): its starter chosen the first time (against your most-worked
  // Pokémon), its team as it is after the times it came; till it's fought, again in a few hours
  // if ignored.
  rivalComes(now, megaOf) {
    const r = loadRival(shared(RIVAL_KEY), now);
    if (r.starter == null) {
      const top = Object.entries(stats().species ?? {}).sort((a, b) => (b[1].jobs ?? 0) - (a[1].jobs ?? 0))[0]?.[0];
      r.starter = rivalStarter(top ? Number(top) : null);
    }
    const yours = herdAgents().map((a) => savedPicks()[a.pane || a.address]?.dex).filter(Boolean); // (its two others against these)
    // Its words and your record as it stands before this visit (counted below: the first visit's
    // greeting was never said).
    const tr = { ...rivalTrainer(Math.random, now, r, { megaOf, yours }), greet: rivalGreet(r), record: [r.wins, r.losses] };
    if (this.leader) setShared(RIVAL_KEY, { ...r, meets: r.meets + 1, nextAt: now + RIVAL_RETRY_MS });
    return tr;
  }

  trainerLeave(v, now) {
    if (!v?.trainer || v.trainer.leaving) return;
    v.trainer.leaving = now;
    v.trainer.fighter = null;
    v.trainer.nextAt = null;
    const said = v.trainer.gloat && now - v.trainer.gloat < WIN_SAY_MS ? WIN_SAY_MS - (now - v.trainer.gloat) : 300;
    v.halt = { kind: "trainerLeave", x: Number.isFinite(v.x) ? v.x : v.from, at: now, until: now + said, face: "L" };
  }

  // The visitor kept (VISITOR_KEY) whenever it settles into something new: its health, balls
  // thrown, a gift taken, the trainer's next Pokémon or fighter, a stop. Not mid-hit or mid-throw
  // (then the last settled state: a hit or ball lost to a reload is taken again), not a raid's
  // boss (the raid keeps itself); gone (fled, fainted, beaten, caught): none.
  keepVisitor() {
    const v = this.visitor;
    if (v && (v.fight || v.throw || !v.start)) return;
    const sig = visitorSig(v);
    if (sig === KEEP_AS_IS || sig === this.visitorSig) return;
    this.visitorSig = sig;
    setShared(VISITOR_KEY, sig === "none" ? null : { at: Date.now(), v: JSON.parse(JSON.stringify({ ...v, fight: null, throw: null, hpLost: undefined, blink: undefined, sentOut: undefined })) });
  }

  // ---- Battle a friend (lan.js, lan-relay.js): the room the Box asked for (LAN_KEY) ----
  // Its relay side, by the strip that counts: one run a room (opened, or joined), stopped when the
  // room goes (Cancel: hostRoom posts a cancel on its way out), what came of it written back. A
  // room a reload left is taken up again while it may still be (an open one already posted is
  // listened to, not posted twice), and said lost once it can't.
  lanRoom(now, cx) {
    const room = shared(LAN_KEY), run = this.lanRun;
    // The room gone (Cancel: an open one posts its cancel), or this copy no longer the one that
    // counts (handed over: no cancel, the new leader takes it up): its run stops, no second poller.
    if (run && (room?.code !== run.code || !this.leader)) { run.signal.handoff = room?.code === run.code; run.signal.aborted = true; this.lanRun = null; }
    if (!room || !this.leader) return;
    // The result said long enough: done with. What went wrong too, a little longer (OK sooner).
    if (room.phase === "done" && now - (room.doneAt ?? 0) > LAN_SAY_MS) { setShared(LAN_KEY, null); return; }
    if (room.phase === "error") {
      if (!Number.isFinite(room.errorAt)) setShared(LAN_KEY, { ...room, errorAt: now });
      else if (now - room.errorAt > LAN_ERROR_MS) setShared(LAN_KEY, null);
      return;
    }
    // A match that never got a free strip (a raid held it ten minutes) or never finished playing:
    // its result is known all the same (and the friend's screen played it), so it's finished here
    // without the show, the record written once.
    if ((room.phase === "playing" && now - (room.playAt ?? 0) > LAN_ROOM_MS) || (room.phase === "matched" && now - (room.matchedAt ?? room.at ?? 0) > LAN_ROOM_MS)) {
      const play = lanPlay(room);
      if (play) this.lanFinish(room, play, now); else setShared(LAN_KEY, null);
      return;
    }
    const host = room.phase === "open", code = room.code;
    if ((!host && room.phase !== "joining") || this.lanRun) return;
    // A guest message already posted before a reload: the host has it and plays, so this side is
    // in (its host message kept with the room), whatever the clock says.
    if (!host && room.posted && room.opp && Number.isFinite(room.seed)) { this.lanSet(code, { phase: "matched", matchedAt: Date.now() }); return; }
    // (One being posted when the reload came: asked again as the same guest, the ten minutes a room lasts.)
    if (!(now - room.at <= (host || room.posting ? LAN_ROOM_MS : LAN_STEP_MS))) { this.lanSet(code, { phase: "error", error: host ? LAN_NOBODY : lanErrorText(new RelayTimeout()) }); return; }
    const signal = { aborted: false };
    this.lanRun = { code, signal };
    cx.spawn(async (cx) => {
      const relay = lanRelay(cx), { name, team } = room;
      try {
        if (host) {
          const until = relay.now() + Math.max(0, room.at + LAN_ROOM_MS - Date.now());
          const { guest, time } = await hostRoom(relay, { code, name, team, seed: room.seed, ver: VERSION, resume: !!room.posted, signal, until },
            (st) => { if (st === "waiting" && !signal.aborted) { this.lanSet(code, { posted: true }); cx.notify(); } });
          this.lanSet(code, { phase: "matched", matchedAt: Date.now(), startAt: lanStartAt(time, Date.now()), opp: { name: guest.name, team: guest.team } });
        } else {
          // joinRoom keeps no clock of its own: given up LAN_STEP_MS after it was asked for, unless
          // its guest message is on its way or posted (the host may be playing it: this side waits
          // for joinRoom, which is bounded, to say).
          let committed = !!room.posting;
          const late = { aborted: false };
          const deadline = cx.sleep(Math.max(0, room.at + LAN_STEP_MS - Date.now())).then(() => {
            if (committed) return new Promise(() => {});
            late.aborted = true;
            throw new RelayTimeout();
          });
          deadline.catch(() => {}); // (lost to joinRoom: nobody waits on it)
          // Its guest id kept with the room first: a run again (a reload, another strip counting) is
          // the same guest, and finds its own message ours, not the room taken.
          const was = shared(LAN_KEY), id = (was?.code === code && typeof was.id === "string" && was.id) || Math.random().toString(36).slice(2, 12);
          this.lanSet(code, { id });
          // Given up: its deadline past, this run stopped, or the room cancelled (the Box) since: read
          // right before posting, so nothing is posted for a room this side has dropped.
          const sig = { get aborted() { return signal.aborted || late.aborted || shared(LAN_KEY)?.code !== code; } };
          // (Kept even if this run was stopped meanwhile: lanSet writes only while the room is this one.)
          const said = (st, h, time) => {
            if (st === "posting") { committed = true; this.lanSet(code, { posting: true }); }
            if (st === "posted") { committed = true; this.lanSet(code, { posted: true, seed: h.seed, startAt: lanStartAt(time, Date.now()), opp: { name: h.name, team: h.team } }); }
          };
          const { host: h, time } = await Promise.race([joinRoom(relay, { code, name, team, ver: VERSION, id, signal: sig }, said), deadline]);
          this.lanSet(code, { phase: "matched", matchedAt: Date.now(), seed: h.seed, startAt: time ? lanStartAt(time, Date.now()) : shared(LAN_KEY)?.startAt ?? lanStartAt(0, Date.now()), opp: { name: h.name, team: h.team } });
        }
      } catch (e) {
        if (!signal.aborted) this.lanSet(code, { phase: "error", error: host && e?.name === "RelayTimeout" && shared(LAN_KEY)?.posted ? LAN_NOBODY : lanErrorText(e) });
      } finally {
        if (this.lanRun?.signal === signal) this.lanRun = null;
      }
      cx.notify();
    });
  }
  // The room, while it is still this one and still opening or joining, with `next` written over it.
  lanSet(code, next) {
    const r = shared(LAN_KEY);
    if (r?.code === code && (r.phase === "open" || r.phase === "joining")) setShared(LAN_KEY, { ...r, ...next });
  }
  // Cancel (a room open) or OK (what went wrong said): the room forgotten. The strip that runs it
  // sees it gone and stops (an open one posts its cancel).
  lanDrop() {
    if (this.lanRun) { this.lanRun.signal.aborted = true; this.lanRun = null; }
    setShared(LAN_KEY, null);
  }
  // The match over (played out, or finished without the show): the record (once: the room is
  // "done" after) and the result said.
  lanFinish(room, play, now) {
    const opp = room.opp.name, recs = withLanResult(shared(LAN_RECORDS_KEY), opp, play.won);
    setShared(LAN_RECORDS_KEY, recs);
    setShared(LAN_KEY, { ...room, phase: "done", doneAt: now, result: lanResultText(play, opp, lanRecordOf(recs, opp)) });
  }
  // The six drawn with the agents while a friend's battle is on: { address, status, lanTag }.
  lanAgents() {
    const s = this.lanShown;
    return s && !["load", "gone"].includes(s.step) ? Object.keys(s.picks).filter((k) => this.mons?.[k]).map((address) => ({ address, status: "idle", lanTag: s.tags[address] })) : [];
  }

  // The match on this strip. Each copy plays it; the counting one moves the room on and keeps the
  // record (once). Once the strip is free (no visitor, no other battle) and their sprites are in,
  // both teams walk in, yours from the left; then winner stays (lanPlay's meetings): each side's
  // first meet in the middle for a spar's battle (duelOn); the one that faints walks back to its
  // place and its side's next walks in to the one that won, which stays where it stands, its
  // health bar carrying on; the result; and they walk off.
  // Their mons live in this.mons as the agents' do (`live` keeps them). → whether to redraw.
  lanShow(now, cx, duelOn, live) {
    const room = shared(LAN_KEY);
    let s = this.lanShown;
    if (s && s.code !== room?.code) { this.lanShown = null; return true; } // the room gone: they go with it
    if (!room || !["matched", "playing", "done"].includes(room.phase) || (!s && room.phase === "done")) return false;
    if (!s) {
      const play = lanPlay(room);
      if (!play) { if (this.leader) setShared(LAN_KEY, { ...room, phase: "error", error: lanErrorText(null) }); return false; }
      const picks = {}, tags = {};
      for (const [who, team] of [["me", play.mine], ["them", play.theirs]]) {
        team.forEach((f, i) => {
          const plate = plateType(f.side.held) || f.side.held === LEGEND_PLATE; // (its Plate: Arceus wears its type)
          const k = `lan:${who}:${i}`, p = (picks[k] = { ...lanPick(f.look), ...(plate ? { held: f.side.held } : {}) }), name = p.nick ?? fullName(p.dex, p.form);
          tags[k] = who === "me" ? name : `${room.opp.name}: ${name}`;
        });
      }
      s = this.lanShown = { code: room.code, play, picks, tags, step: "load", at: now, i: 0, next: 0 };
    }
    // Finished without the show (a raid held it past LAN_ROOM_MS): nobody walks in.
    if (s.step === "load" && room.phase === "done") { s.step = "gone"; return true; }
    // Meeting i's two on this screen (yours, theirs), and each one's health as it comes in.
    const meeting = s.play.match.meetings[s.i];
    const [mi, ti] = meeting ? (s.play.host ? [meeting.h, meeting.g] : [meeting.g, meeting.h]) : [0, 0];
    const [me, them] = [`lan:me:${mi}`, `lan:them:${ti}`];
    const prev = s.play.match.meetings[s.i - 1];
    // Who stays from the meeting before (its winner, still standing): "me", "them" or null.
    const hostStays = !!prev && !!meeting && prev.h === meeting.h, guestStays = !!prev && !!meeting && prev.g === meeting.g;
    const stays = hostStays ? (s.play.host ? "me" : "them") : guestStays ? (s.play.host ? "them" : "me") : null;
    const hpIn = (k) => (stays === k ? prev.result.hp[(k === "me") === s.play.host ? "a" : "b"] : 1);
    const addrs = Object.keys(s.picks), hi = Math.max(EDGE, this.width - EDGE), mid = this.width / 2;
    if (!["load", "gone"].includes(s.step)) {
      if (addrs.some((k) => !this.mons[k])) { s.step = "gone"; return true; }
      for (const k of addrs) live.add(k);
    }
    const mine = (k) => k.startsWith("lan:me:");
    const home = (k) => clamp(mid + (mine(k) ? -1 : 1) * (LAN_HOME + Number(k.split(":")[2]) * LAN_APART), EDGE, hi);
    // From `at` (when it was due: a tick late, it catches up), for `dur`.
    const walk = (k, to, at, dur) => {
      const m = this.mons[k];
      if (Math.abs(to - m.x) < 1) return;
      Object.assign(m, { from: m.x, target: to, dir: to > m.x ? "r" : "l", start: at, dur, moving: true });
    };
    const still = () => addrs.every((k) => !this.mons[k].moving);
    let changed = false;
    // Their walks end, their reactions run out (what the agents' loop does for theirs).
    if (s.step !== "load") {
      for (const k of addrs) {
        const m = this.mons[k];
        if (!m) continue;
        if (m.moving && now >= m.start + m.dur) { m.x = m.target; m.moving = false; m.backstep = false; changed = true; }
        if (m.react && now >= m.react.until) { m.react = null; changed = true; }
        if (m.react) changed = true;
      }
    }
    switch (s.step) {
      case "load": {
        for (const p of Object.values(s.picks)) { this.want(p, cx); if (p.mega === "on") this.want(p, cx, true); }
        const ready = now - s.at > LAN_LOAD_MS || Object.values(s.picks).every((p) => (p.mega === "on" ? [false, true] : [false]).every((mg) => {
          const v = this.sprites[spriteKey(dressed(p), mg)];
          return !!v && v !== "loading";
        }));
        if (room.phase === "matched") {
          // (A raid's egg or battle counts: between strikes no agent is mid-battle, but its boss holds the middle.)
          const raid = ["egg", "battle"].includes(raidPhase(loadRaid(shared(RAID_KEY)), now));
          if (raid !== !!this.lanRaidHeld) { this.lanRaidHeld = raid; changed = true; } // ("Waiting for the raid…" on the strip meanwhile)
          const busy = !!this.visitor || raid || Object.entries(this.mons).some(([k, m]) => !k.startsWith("lan:") && m.battleUntil > now);
          // (At the time both agreed on: the friend's screen starts it then too.)
          if (this.leader && ready && !busy && !(now < room.startAt)) setShared(LAN_KEY, { ...room, phase: "playing", playAt: now - room.startAt < 5000 ? room.startAt : now }); // (on time: from the agreed moment, as the friend's)
          if (now < room.startAt) changed = true; // (its countdown)
          return changed;
        }
        this.lanRaidHeld = false;
        if (!ready) return false;
        const t0 = Number.isFinite(room.playAt) && room.playAt <= now ? room.playAt : now; // (the agreed start: a late tick catches up)
        for (const k of addrs) {
          const x = mine(k) ? -OFF : this.width + OFF;
          // Drawn as it fights from the first (its Mega too): no Mega Evolving on the way.
          this.mons[k] = { x, from: x, target: x, dir: mine(k) ? "r" : "l", moving: false, start: now, dur: 1, pauseUntil: Infinity, mood: "idle", status: "idle", react: null, awakeUntil: Infinity, row: 0, mega: megaShown(s.picks[k], "idle") };
          walk(k, home(k), t0, LAN_IN_MS);
          live.add(k);
        }
        s.step = "in";
        s.end = t0 + LAN_IN_MS;
        return true;
      }
      case "in": if (now >= s.end) { s.step = "walk"; s.next = s.end + LAN_PAUSE_MS; } break;
      // The two meet in the middle, as far apart as their moves need; the one that won the meeting
      // before stays where it stands, and the new one walks up to it.
      case "walk": if (now >= s.next) {
        const gap = fightGap(this.drawnWidth(s.picks[me], "idle"), this.drawnWidth(s.picks[them], "idle"));
        if (stays === "me") walk(them, clamp(this.mons[me].x + gap, EDGE, hi), s.next, LAN_MEET_MS);
        else if (stays === "them") walk(me, clamp(this.mons[them].x - gap, EDGE, hi), s.next, LAN_MEET_MS);
        else { walk(me, mid - gap / 2, s.next, LAN_MEET_MS); walk(them, mid + gap / 2, s.next, LAN_MEET_MS); }
        s.end = s.next + LAN_MEET_MS;
        s.step = "meet";
        changed = true;
      } break;
      // The host's is side a (both screens play the same turns); the one staying with the health it had left.
      case "meet": if (now >= s.end) {
        const [a, b] = s.play.host ? [me, them] : [them, me];
        const [fa, fb] = s.play.host ? [s.play.mine[mi], s.play.theirs[ti]] : [s.play.theirs[ti], s.play.mine[mi]];
        for (const k of [a, b]) delete this.mons[k].sparWin; // ("won!" this meeting's only)
        for (const k of [a, b]) Object.assign(this.mons[k], { x: this.mons[k].target, moving: false }); // (where it was due to be by now)
        duelOn(this.mons[a], this.mons[b], s.picks[a], s.picks[b], fa.side.key, fb.side.key, meeting.result, "idle", "idle", { a: hpIn(s.play.host ? "me" : "them"), b: hpIn(s.play.host ? "them" : "me") }, s.end);
        s.next = Math.max(this.mons[a].react.until, this.mons[b].react.until) + LAN_PAUSE_MS;
        s.step = "fight";
        changed = true;
      } break;
      // The one that fainted walks back to its place (both, down together); the last meeting over, all.
      case "fight": if (now >= s.next) {
        const r = meeting.result, w = r.winner === "a" ? (s.play.host ? me : them) : (s.play.host ? them : me);
        s.i++;
        const last = s.i >= s.play.match.meetings.length;
        for (const k of [me, them]) if (last || k !== w || r.hp[r.winner] <= 0) walk(k, home(k), s.next, LAN_BACK_MS);
        s.end = s.next + LAN_BACK_MS;
        s.step = last ? "end" : "back";
        changed = true;
      } break;
      case "back": if (now >= s.end) { s.step = "walk"; s.next = s.end + LAN_PAUSE_MS; } break;
      case "end": if (now >= s.end) {
        if (this.leader && room.phase === "playing") {
          this.lanFinish(room, s.play, now);
          changed = true;
        } else if (room.phase === "done") {
          for (const k of addrs) walk(k, mine(k) ? -OFF : this.width + OFF, now, LAN_IN_MS);
          s.step = "off";
          changed = true;
        }
      } break;
      case "off": if (still()) { s.step = "gone"; changed = true; } break;
    }
    return changed;
  }

  // Visitors (Settings → Visitors): now and then a wild Pokémon nobody has walks across a row,
  // edge to edge, and is gone. Idle ones near it turn to watch it go by. Returns whether to redraw.
  visit(list, ids, g, now, cx) {
    const pace = VISIT_EVERY[settingsNow().visitors]; // [from, to] minutes; null: off
    if (!pace || !this.sized || this.width < 200) { this.visitor = null; return false; }
    // No longer the strip that counts (another took over): its visitor goes, and the new one takes
    // it back as last settled (keepVisitor; a fight under way is fought again there), so its pay
    // and the Rival's record are written once, by it. (This one fought on unpaid, unrecorded.)
    if (!this.leader) { const had = !!this.visitor; this.visitor = null; this.visitorBack = false; return had; }
    stripWidth = this.width; // (its walk: across in CROSS_S, whatever the width)
    { const il = illusionLook(this.visitor); if (il) this.want(this.visitor.pick, cx, false, il); } // (a trainer's Zoroark: its team's last's sprite, Illusion)
    if (this.leader && !shared(RIVAL_KEY)) setShared(RIVAL_KEY, loadRival(null, now)); // (its first visit two hours on, kept)
    // A Mass Outbreak (events.js): its species walks by every 2–3 minutes while it lasts.
    const outbreak = settingsNow().outbreaks ? outbreakAt(now, shared(OUTBREAK_KEY)) : null;
    const every = outbreak ? outbreakPace(pace) : pace;
    if (outbreak && this.outbreakFrom !== outbreak.from) { this.outbreakFrom = outbreak.from; this.visitAt = Math.min(this.visitAt ?? Infinity, now + 15000); }
    const next = () => now + rand(every[0], every[1]) * 60000;
    // The first within 5 minutes; a faster pace chosen since: the next one comes at that pace.
    if (this.visitAt === undefined || this.visitAt > now + every[1] * 60000) this.visitAt = Math.min(next(), now + rand(2, 5) * 60000);
    let v = this.visitor;
    // Back after a reload (an update, Update now, a reinstall): the wild one or the trainer here
    // before, as it was when last settled (keepVisitor: its health, balls thrown, the trainer's
    // team and who fights it), not lost mid-battle or mid-catch.
    if (!v && this.leader && !this.visitorBack) {
      this.visitorBack = true;
      const kept = shared(VISITOR_KEY);
      if (kept?.v?.pick && now - (kept.at ?? 0) < VISITOR_KEEP_MS) {
        v = this.visitor = kept.v;
        this.visitorSig = visitorSig(v);
        this.want(v.pick, cx);
        const tr = v.trainer;
        if (tr) {
          for (const m of tr.team) if (m.mega != null) this.want(trainerMon(m), cx, true);
          cx.spawn(async (cx) => { this.trainerArt ??= {}; this.trainerArt[tr.cls] = await ensureTrainer(tr.cls).catch(() => null); cx.notify(); });
        }
      }
    }
    // Honey (from the Bag): a visitor right away, or right after the one walking by now.
    const honey = shared(HONEY_KEY) ?? 0;
    const called = this.honeySeen !== undefined && honey > this.honeySeen; // used since we last looked (not before start)
    this.honeySeen = honey;
    if (called && v) this.honeyNext = true;
    else if (called) this.visitAt = now;
    if (called) this.coming ??= "honey"; // a pill says it's on its way (its sprite may take a while)
    // The day's Research all done: a legendary Pokémon comes next (once per call).
    const legend = shared(LEGEND_KEY) ?? 0;
    if (this.legendSeen !== undefined && legend > this.legendSeen) { this.legendNext = true; this.coming = "legend"; if (!v) this.visitAt = now; }
    this.legendSeen = legend;
    // A raid on: no other visitors meanwhile (its boss is the one to watch).
    const raidOn = ["egg", "battle"].includes(raidPhase(loadRaid(shared(RAID_KEY)), now));
    const lanOn = lanHolds(); // a friend's battle about to play, or playing: nobody new
    // Only the leader's strip has wild ones: one per window, each catchable, made one Azure Flute
    // or Honey a catch per window.
    // The Battle Tower climbing: its trainers only, one after another (the next TOWER_NEXT_MS
    // after a win); no other visitor meanwhile (Honey waits).
    const tower = towerNow().run;
    if (v?.trainer?.tower && !tower && !v.trainer.leaving) this.trainerLeave(v, now); // given up (the menu): it goes
    // A raid in the climb, over (its boss fought meanwhile): the team healed in full, as the games'
    // Battle Tower between battles (not mid-battle: once the trainer on now is done). Those out of
    // the climb stay out.
    if (tower && this.leader && !v?.trainer) {
      const r = loadRaid(shared(RAID_KEY));
      if (raidHealDue(tower, r, raidPhase(r, now))) {
        // (Full health kept for each, newer than its hurt or faint: every strip's care() picks it up, 💚 / 💊.)
        const all = shared(HP_KEY) ?? {};
        setShared(HP_KEY, Object.fromEntries(Object.entries(all).map(([pane, rec]) => [pane, tower.out.includes(pane) ? rec : { hp: 1, at: now }])));
        const t = towerNow();
        saveTower({ ...t, run: { ...t.run, raidHealed: r.id } });
      }
    }
    // None of yours left to send (the rest closed, or out): the climb is over. More opened: more
    // lives, three at most.
    if (tower && this.leader) {
      const panes = new Set(agents().map((a) => a.pane).filter(Boolean));
      const lives = Math.min(TOWER_LIVES, Math.max(tower.lives ?? 0, panes.size));
      if (lives !== tower.lives) { const t = towerNow(); saveTower({ ...t, run: { ...t.run, lives } }); }
      if (![...panes].some((p) => !tower.out.includes(p))) { this.towerEnd(now, "no one left", tower); return true; }
    }
    // A climb just begun with a wild one here (not fought, no ball on it): it hurries off, out of
    // the way of the Tower's trainer (it waited for it to walk the whole strip: a minute or more).
    if (tower && v && !v.trainer && !v.raid && !v.fight && !v.throw && !v.fainted && !v.hurry && v.start && Number.isFinite(v.x)) {
      v.hurry = true;
      v.halt = null;
      v.act = v.act ? { ...v.act, done: true } : v.act;
      v.from = v.x;
      v.to = v.dir === "r" ? this.width + OFF : -OFF;
      v.speedK = 4;
      v.start = now;
      v.dur = (Math.abs(v.to - v.from) / paceOf(v)) * 1000;
      v.walkFrom = undefined;
      v.leg = (v.leg ?? 0) + 1;
      return true;
    }
    if (!v && tower && !raidOn && !lanOn && this.leader && now >= tower.nextAt) { // (a raid first: the climb waits)
      const megaOf = (d) => megaForm(d)?.kind ?? null;
      const tr = towerTrainer(Math.random, now, tower.wins + 1, { megaOf });
      const pick = trainerMon(tr.team[0]);
      for (const m of tr.team) if (m.mega != null) this.want(trainerMon(m), cx, true);
      cx.spawn(async (cx) => { this.trainerArt ??= {}; this.trainerArt[tr.cls] = await ensureTrainer(tr.cls).catch(() => null); cx.notify(); });
      const from = this.width - EDGE - 60;
      v = this.visitor = { id: `${now}-tower-${tr.tower}`, purse: 0, pick, dir: "l", row: 0, from, to: from - 1, start: 0, dur: 1000, asked: now,
        act: { kind: "trainer", f: 0.4, ms: WAIT_MS, icon: "❗" }, gift: "none", giftAt: 0,
        // The one of yours that won the last: it goes on against this one, once it's in.
        trainer: { ...tr, idx: 0, ...(this.towerFighter ? { fighter: this.towerFighter, nextAt: now + 4000 } : {}) } };
      this.towerFighter = null;
      this.want(pick, cx);
    }
    if (!v && now >= this.visitAt && !raidOn && !lanOn && !tower && this.leader) {
      let pick = wildPick(new Set(Object.values(ids).map((p) => p.dex)), Math.random, { legend: !!this.legendNext, shinyOdds: charmOdds(), caught: new Set(pokedex().caught), ...this.lure() });
      this.legendNext = false;
      if (outbreak) pick = outbreakPick(pick, outbreak);
      dev?.wild?.(pick, devApi); // dev.js: a wild one asked for
      // Its size and gender, once its species is settled (an outbreak's, one asked for).
      pick = { ...pick, ...(pick.size ? {} : { size: rollSize() }), ...(pick.gender !== undefined ? {} : ((g) => (g ? { gender: g } : {}))(charmGender(this.lead(), rollGender(pick.dex), pick.dex))) }; // XXS..XXL (weather.js), ♂/♀ (gender.js; a Cute Charm lead: 2 in 3 the other gender, abilities.js charmGender)
      const seen = withSeen(pokedex(), [pick.dex]); // the Pokédex has seen it
      if (seen) saveDex(seen);
      const dir = (Math.random() < 0.5 ? "r" : "l");
      const [from, to] = dir === "r" ? [-OFF, this.width + OFF] : [this.width + OFF, -OFF];
      // `id`: its own, for every element drawn for it (a second visitor under the first one's ids
      // kept that one's picture: only its 🎁 showed).
      // Its purse, shown over its head while the day's purses last.
      // Now and then a trainer instead (trainers.js): its first Pokémon walks in with it, stops
      // halfway and waits for a battle; it can't be caught. Not one called (Honey, a legendary).
      const megaOf = (d) => megaForm(d)?.kind ?? null; // the Mega it can take (dex.js), or null
      // What you have (its stars the likelier for it: trainers.js starOdds).
      const owned = { legends: pokedex().caught.filter((d) => isLegendary(d)).length, megas: new Set(Object.entries(savedPicks()).filter(([, p]) => p && megaForm(p.dex)).map(([k]) => k)).size, alphas: Object.values(savedPicks()).filter((p) => p?.alpha).length };
      // The Rival, when its time has come (about once a week: trainers.js), in place of a wild one.
      const rivalDue = (!outbreak && !pick.legend && !pick.devAct && !called && now >= loadRival(shared(RIVAL_KEY), now).nextAt) || pick.devTrainer === "rival";
      const tr = rivalDue ? this.rivalComes(now, megaOf)
        : (!outbreak && !pick.legend && !pick.devAct && !called && Math.random() * TRAINER_ODDS < 1) || pick.devTrainer ? newTrainer(Math.random, now, { megaOf, owned, ...(typeof pick.devTrainer === "string" ? { force: pick.devTrainer } : {}) }) : null;
      delete pick.devTrainer;
      if (tr) {
        pick = trainerMon(tr.team[0]);
        for (const m of tr.team) if (m.mega != null) this.want(trainerMon(m), cx, true); // its Mega's sprites, ahead
        cx.spawn(async (cx) => { this.trainerArt ??= {}; this.trainerArt[tr.cls] = await ensureTrainer(tr.cls).catch(() => null); cx.notify(); });
      }
      // What it does besides walking by (wildacts.js): a dash sets its pace now, a tease a bigger purse.
      const act = tr ? { kind: "trainer", f: 0.35 + Math.random() * 0.15, ms: WAIT_MS, icon: "❗" }
        : pick.devAct ? { kind: pick.devAct, ms: pick.devAct === "nap" ? 20000 : 4000, icon: "☀️" } // dev.js: one asked for
        : outbreak ? null : actFor(pick, { boosted: this.boostNow().types, working: list.some((a) => a.status === "working") });
      delete pick.devAct;
      v = this.visitor = { id: `${now}-${pick.dex}`, purse: allowance(dailyNow(now), "purse", purse(pick, Math.random, PURSE_CHANCE[settingsNow().visitors] ?? 1)), pick, dir, row: g ? Math.floor(Math.random() * g.rows) : 0, from, to, start: 0, dur: 0, asked: now, act, ...(act?.kind === "dash" ? { speedK: DASH_SPEED } : {}) };
      if (act?.kind === "tease" && v.purse) v.purse = Math.round(v.purse * TEASE_PURSE);
      // A trainer doesn't walk by: it waits in the strip's right corner, its Pokémon before it.
      if (tr) { v.trainer = { ...tr, idx: 0, ...(tr.rival ? { lives: RIVAL_LIVES, potions: RIVAL_POTIONS } : {}) }; if (tr.rival) v.speedK = 2; v.purse = 0; v.gift = "none"; v.giftAt = 0; v.dir = "l"; v.row = 0; v.from = this.width - EDGE - 60; v.to = v.from - 1; v.dur = 1000; }
      v.dur = (Math.abs(to - from) / paceOf(v)) * 1000;
      this.want(pick, cx);
    }
    if (!v) return false;
    // The one of yours fighting a trainer's Pokémon stays where it is, facing it, between blows and
    // while its next one comes out, till the battle's over or you drag it away (then it waits for
    // another dropped on it): it wandered off after each blow, and as the next one came out.
    if (v.trainer?.fighter && !v.trainer.beaten && !v.trainer.leaving && this.drag?.addr !== v.trainer.fighter) {
      const fm = this.mons[v.trainer.fighter];
      if (fm && !(fm.restUntil > now)) { fm.pauseUntil = Math.max(fm.pauseUntil ?? 0, now + 2500); fm.battleUntil = Math.max(fm.battleUntil ?? 0, now + 2500); fm.dir = v.x > fm.x ? "r" : "l"; }
    }
    // Attacked by one of yours: it stands and takes the hit (its health drops halfway through),
    // then walks on from there; at 0 it faints, and is gone in a moment.
    if (v.fight) {
      const fx = v.fight;
      v.x = fx.x;
      if (now >= (fx.hitAt ?? fx.at + 500) && v.pick.hp !== fx.hp) { v.hpLost = { prev: Number.isFinite(v.pick.hp) ? v.pick.hp : 1, at: now }; v.pick.hp = fx.hp; }
      // It hits back: yours loses health (and faints at 0: it rests OWN_REST, 💫).
      const own = fx.back && this.mons[fx.own];
      if (own && !fx.backDone && now >= (fx.backHit ?? fx.at + 1500)) {
        fx.backDone = true;
        own.hpLost = { prev: ownHp(own, now), at: now };
        own.hp = fx.back.hp;
        own.hpAt = now;
        // (Hit, it flinches and is knocked back: its battle's steps and blows, set when it began.)
        if (fx.back.fainted) { own.restUntil = now + OWN_REST; own.faintAt = now; own.react = { anim: null, until: now + 3000, icon: "💫" }; }
        keepHp(agents().find((x) => x.address === fx.own)?.pane, { hp: own.hp, at: now, ...(fx.back.fainted ? { rest: own.restUntil } : {}) });
      }
      // Its recoil (Brave Bird; Life Orb), as its own blow lands: its health then (the last, if it
      // struck after yours: fx.hp too, so it isn't put back).
      if (fx.wildRecoil && !fx.wildRecoilDone && now >= (fx.backHit ?? fx.at + 1500)) {
        fx.wildRecoilDone = true;
        v.hpLost = { prev: Number.isFinite(v.pick.hp) ? v.pick.hp : 1, at: now };
        v.pick.hp = fx.wildRecoil.hp;
        if (fx.wildRecoil.final) fx.hp = fx.wildRecoil.hp;
      }
      // Its own move's recoil (Brave Bird) or crash (High Jump Kick missed), as its move lands.
      const hurt = fx.ownRecoil && this.mons[fx.own];
      if (hurt && !fx.recoilDone && now >= (fx.hitAt ?? fx.at + 500)) {
        fx.recoilDone = true;
        hurt.hpLost = { prev: ownHp(hurt, now), at: now };
        hurt.hp = fx.ownRecoil.hp;
        hurt.hpAt = now;
        if (fx.ownRecoil.fainted) { hurt.restUntil = now + OWN_REST; hurt.faintAt = now; hurt.react = { anim: null, until: now + 3000, icon: "💫" }; }
        keepHp(agents().find((x) => x.address === fx.own)?.pane, { hp: hurt.hp, at: now, ...(fx.ownRecoil.fainted ? { rest: hurt.restUntil } : {}) });
      }
      if (now < fx.until) return true;
      // Leftovers, as the exchange ends: a sixteenth back to each that holds them and is up.
      if (fx.left && !fx.leftDone) {
        fx.leftDone = true;
        const lo = fx.left.own && this.mons[fx.own];
        if (lo && !(lo.restUntil > now)) {
          lo.hpLost = { prev: ownHp(lo, now), at: now };
          lo.hp = clamp(ownHp(lo, now) + fx.left.own, 0, 1); lo.hpAt = now;
          // Down to its burn or poison: it faints as from a blow (fx.endDown: ownDown).
          if (lo.hp <= 0.001) { fx.endDown = true; lo.restUntil = now + OWN_REST; lo.faintAt = now; lo.react = { anim: null, until: now + 3000, icon: "💫" }; }
          keepHp(agents().find((x) => x.address === fx.own)?.pane, { hp: lo.hp, at: now, ...(fx.endDown ? { rest: lo.restUntil } : {}) });
        }
        if (fx.left.wild && !fx.fainted) {
          fx.hp = v.pick.hp = clamp((Number.isFinite(v.pick.hp) ? v.pick.hp : 1) + fx.left.wild, 0, 1);
          if (fx.hp <= 0.001) fx.fainted = true; // (down to its burn or poison: it faints)
        }
      }
      if (fx.fainted) {
        // Yours down in the same exchange (its recoil, its burn, both at once): counted too (the
        // Tower's lives, the Rival's, Supreme Overlord's), once (it was missed: a climb went on
        // with none of yours left and nothing healing).
        if (v.trainer && !v.trainer.beaten && this.ownFell(v, fx, now)) return true;
        v.fainted ??= now;
        const tr = v.trainer;
        if (tr && now >= v.fainted + 2200 && !tr.beaten) {
          // A trainer: its next Pokémon out, or beaten (its pay, once, from the counting strip).
          if (tr.idx + 1 < tr.team.length) {
            // The Rival sends the one that suits the fight best against yours in now (the games'
            // smart trainers: one that hits yours hard, little hurt back, faster); its starter, its
            // ace, kept for last unless it's far the better (−0.75).
            const yours = ids[fx.own];
            if (tr.rival && yours && tr.idx + 2 < tr.team.length) {
              const ok = fighterKey(yours.dex, { form: yours.form });
              const last = tr.team.length - 1;
              const fit = (m, j) => { const k = fighterKey(m.dex, {}); return bestEffect(k, ok) - 0.5 * bestEffect(ok, k) + (speedOf(k, { nature: m.nature, effort: tr.effort ?? TEAM_EFFORT }) > speedOf(ok, { nature: yours.nature, effort: effortOf(yours) }) ? 0.25 : 0) - (j === last ? 0.75 : 0); };
              let best = tr.idx + 1;
              for (let j = tr.idx + 1; j <= last; j++) if (fit(tr.team[j], j) > fit(tr.team[best], best)) best = j;
              if (best !== tr.idx + 1) [tr.team[tr.idx + 1], tr.team[best]] = [tr.team[best], tr.team[tr.idx + 1]];
            }
            tr.idx++;
            const nx = tr.team[tr.idx];
            v.pick = trainerMon(nx);
            this.want(v.pick, cx);
            v.sentOut = { at: now, dex: nx.dex };
            if (tr.fighter) tr.nextAt = now + 2700; // yours goes on against the next one
            v.fainted = undefined;
            v.fight = null;
            v.halt = { kind: "trainer", x: Math.min(fx.x, Math.max(EDGE, this.width - EDGE - 20 * scaleOf() - this.trainerGap(v, scaleOf()))), at: now, until: Math.max(now + 60000, tr.at + WAIT_MS), icon: "❗", face: "L" };
            return true;
          }
          tr.beaten = now;
          tr.winner = fx.own; // (it cheers: care)
          // The Tower: each floor paid once a day (towerWin); one more win, the next one up soon.
          const t = tr.tower ? towerNow() : null;
          const tw = tr.tower ? towerWin(tr.tower, t.paid, dayOf(now)) : null;
          tr.paid = tw ? tw.pay : tr.rival ? rivalPay(((r) => ({ ...r, meets: Math.max(0, r.meets - 1) }))(loadRival(shared(RIVAL_KEY), now))) /* (as it was before this visit, counted as it came) */ : trainerPay(tr);
          if (tr.rival && this.leader) { const r = loadRival(shared(RIVAL_KEY), now); setShared(RIVAL_KEY, { ...r, wins: r.wins + 1, nextAt: rivalNext(now) }); } // you won: its record, and a week or so till the next
          // (The Marsh Badge: trainers pay 10% more.)
          if (tr.paid.money) tr.paid = { ...tr.paid, money: Math.round(tr.paid.money * perkNow().trainerPay) };
          if (this.leader) {
            saveBag(mark(bag(), { trainers: (bag().marks.trainers ?? 0) + 1 })); // (the Marsh Badge counts them)
            if (tr.paid.money) payOut({ money: tr.paid.money });
            for (const [id, n] of tr.paid.items) payOut({ item: id, count: n });
            if (tr.tower && t.run) saveTower({ ...t, paid: tw.paid, best: Math.max(t.best, tr.tower), run: { ...t.run, wins: tr.tower, heals: 0, benchHeals: 0, nextAt: now + TOWER_NEXT_MS } }); // (a new floor: its heal back)
            if (tr.tower) this.towerFighter = tr.fighter ?? null; // it takes on the next one too
          }
        }
        if (now >= (tr?.beaten ? tr.beaten + WIN_PAY_END : v.fainted + (tr ? 4500 : 2200))) { this.visitor = null; this.visitAt = this.honeyNext || this.legendNext ? now : now + rand(every[0], every[1]) * 60000; this.honeyNext = false; }
        return true;
      }
      if (v.trainer) {
        // A trainer's battle goes on by itself, exchange after exchange, till one is down; yours
        // down, it waits for another of yours (its team keeps the health it has).
        v.fight = null;
        v.halt = { kind: "trainer", x: fx.x, at: now, until: Math.max(now + 60000, v.trainer.at + WAIT_MS), icon: "❗", face: "L" };
        // (Yours fainted: it stops, unless another was switched in meanwhile.)
        if (this.ownFell(v, fx, now)) return true;
        if (!this.visitor || v.trainer.leaving) return true; // (the climb is over: it's going)
        if (ownDown(fx) && v.trainer.fighter === fx.own) v.trainer.fighter = null;
        else if (v.trainer.fighter) v.trainer.nextAt = now + 500;
        return true;
      }
      v.fight = null;
      // Wimp Out, Emergency Exit: hit to half its health or less, it runs off (as after a tease), out
      // of the battle and past catching, as the games' wild one (abilities.js wimps).
      if (v.wimped && !v.raid) { v.speedK = FLEE_SPEED; v.fleeUntil = now + 2500; v.halt = null; }
      // Left asleep (its turns to sleep yet): it lies still where it was hit till it wakes, as the
      // games' (balls thrown meanwhile: one of its turns each). A raid's boss: as before.
      else if (!v.raid && v.pick.status === "slp") { // (0 turns left: still asleep, it wakes on its next turn: a ball)
        v.halt = { kind: "slp", x: fx.x, at: now, until: now + SLEEP_HALT_MS, icon: ICON.nap };
        return true;
      }
      v.from = fx.x;
      v.start = now;
      v.dur = (Math.abs(v.to - v.from) / paceOf(v)) * 1000;
      v.walkFrom = undefined;
      v.leg = (v.leg ?? 0) + 1;
    }
    // A ball thrown: it holds still while the ball shakes; then caught (gone in a moment), or it
    // breaks out and walks on from there.
    if (v.throw) {
      const th = v.throw;
      const end = th.at + throwEnd(th.shakes);
      if (now < end) return true;
      // A legendary after its last ball: it flees.
      if (!th.caught && v.pick.legend && (v.throws ?? 0) >= LEGEND_THROWS) th.fled = true;
      if (th.caught || th.fled) {
        if (th.caught && !th.saved) { th.saved = true; this.caught(v); }
        if (now >= end + 2500) { this.visitor = null; this.visitAt = this.honeyNext || this.legendNext ? now : this.visitAt > now ? this.visitAt : now + rand(every[0], every[1]) * 60000; this.honeyNext = false; }
        return true;
      }
      // Asleep, lying still: the ball took one of its turns; its last, it wakes and walks on.
      if (v.halt?.kind === "slp") {
        v.throw = null;
        // (As a turn of its: turns still to lose, one lost, asleep yet; none, it wakes, as statusSkip counts.)
        if ((v.pick.sleep ?? 0) > 0) { v.pick.sleep -= 1; return true; }
        this.wake(v, now, th.x);
        v.from = th.x;
        v.start = now;
        v.dur = (Math.abs(v.to - v.from) / paceOf(v)) * 1000;
        v.walkFrom = undefined;
        v.leg = (v.leg ?? 0) + 1;
        return true;
      }
      v.from = th.x;
      // Abra, Ralts…: out of the ball, it teleports elsewhere on the strip (a flash at each end).
      if (v.act?.kind === "teleport") {
        const lo = EDGE, hi = Math.max(lo + 1, this.width - EDGE);
        let x = lo + Math.random() * (hi - lo);
        if (Math.abs(x - th.x) < 160) x = th.x < this.width / 2 ? Math.min(hi, th.x + 200 + Math.random() * 120) : Math.max(lo, th.x - 200 - Math.random() * 120);
        v.blink = { at: now, from: th.x, to: x };
        v.from = x;
      }
      v.start = now;
      v.dur = (Math.abs(v.to - v.from) / paceOf(v)) * 1000;
      v.walkFrom = undefined;
      v.leg = (v.leg ?? 0) + 1;
      v.broke = now;
      v.throw = null;
    }
    const meta = this.spriteFor(v.pick, "idle");
    if (!v.start) {
      // It sets off once its sprite is in; one that can't be had in a minute doesn't come.
      // A moment after its sprite is in, so the picture is up when it shows.
      if (meta?.walkR) {
        v.ready ??= now;
        if (now - v.ready >= 500) {
          v.start = now;
          // A rare one: its cry (once, from the leading strip), so it isn't missed while you work.
          if (rareOf(v.pick) && !v.trainer && this.leader && settingsNow().cryRare) cry(v.pick.dex, true); // softly
          if (this.coming === "honey" || (this.coming === "legend" && v.pick.legend)) this.coming = null;
        }
      } else if (now - v.asked > 60000) {
        // Its sprite couldn't be had: another one comes instead (a called legendary is never lost).
        this.visitor = null;
        if (v.pick.legend && this.coming === "legend") this.legendNext = true;
        this.visitAt = this.coming ? now : next();
      }
      return false;
    }
    // A trainer: waiting in its corner from the moment it's there.
    // The trainer's battle going on: the next exchange, with the same one of yours, if it's still
    // there and up (as if dropped on it again).
    const trv = v.trainer;
    // None of yours left able to fight it (all resting after fainting, or out of the climb): it
    // wins, as the games' (it waited for ever: a player with three, all down, stuck with it).
    if (trv?.fought && !trv.beaten && !trv.leaving && !trv.won && !v.fight && !trv.choosing && this.leader) {
      const out = new Set(trv.tower ? (towerNow().run?.out ?? []) : []);
      const able = agents().filter((a) => this.mons[a.address] && !(this.mons[a.address].restUntil > now) && !out.has(a.pane));
      if (!able.length) { this.trainerWins(v, now); return true; }
    }
    // Choose moves: picked, or time's up (the AI's then): the exchange with it.
    if (trv?.choosing && (trv.choosing.chosen || now >= trv.choosing.until) && !v.fight) {
      const ch = trv.choosing; trv.choosing = null;
      if (!trv.beaten && !trv.leaving) this.dropAt = { ...ch.drop, manual: true, ...(ch.chosen ? { move: ch.chosen } : {}) };
    }
    // An item used on yours in its battle (useOn: a Berry, a Revive) took your turn, as the games':
    // its Pokémon strikes the one of yours facing it, yours doesn't (an exchange with `item`).
    // (Healed for free, a Berry a blow kept yours up for ever.)
    const used = trv?.fought && shared(TRAINER_HEALS_KEY);
    // (A moment after: the heal on the strip first. Only a fresh one: after a reload, not again.)
    if (used?.id === v.id && (used.at ?? 0) > (trv.itemSeen ?? 0) && (used.at ?? 0) > (trv.itemPaid ?? 0) && now - used.at < ITEM_TURN_FRESH && trv.fighter && !v.fight && !v.throw && !trv.beaten && !trv.leaving) {
      trv.itemSeen = used.at;
      trv.itemTurn = true;
      trv.nextAt = now + ITEM_TURN_MS;
    } else if (trv?.fighter && trv.nextAt && now >= trv.nextAt && !v.fight && !v.throw && !trv.beaten && !trv.leaving) {
      const fm = this.mons[trv.fighter];
      trv.nextAt = null;
      const item = !!trv.itemTurn; trv.itemTurn = false;
      const held = this.drag?.addr === trv.fighter;
      if (fm && !held && !(fm.restUntil > now) && Math.abs(fm.x - v.x) <= MAX_GAP + 30) this.dropAt = { addr: trv.fighter, dizzy: false, item };
      else {
        // Not there to take it (picked up to be healed, walked off): the turn the item cost is still
        // owed, paid by the next one of yours dropped on it (it strikes; yours doesn't).
        if (item && !(fm?.restUntil > now)) trv.owedTurn = true;
        trv.fighter = null;
      }
    }
    // (Its Pokémon placed so the trainer, beyond it, stays inside the strip, however wide it is.)
    const cornerX = () => Math.max(EDGE, this.width - EDGE - 20 * scaleOf() - this.trainerGap(v, scaleOf()));
    if (v.trainer && !v.trainer.waited) {
      v.trainer.waited = true; if (v.act) v.act.done = true; v.from = v.x = cornerX(); v.halt = { kind: "trainer", x: v.from, at: now, until: now + WAIT_MS, icon: "❗", face: "L" };
      // The Rival: its entrance (a sweep across the strip, its challenge, its words: renderVisitor).
      if (v.trainer.rival) { v.trainer.introAt = now; v.speedK = 1; }
      v.sentOut = { at: now, dex: v.pick.dex }; // its first Pokémon, out of its ball too
    }
    // Stopped for its act (wildacts.js): still where it stopped, till it walks on.
    if (v.halt) {
      v.x = v.halt.x;
      if (now < v.halt.until) return false;
      const h = v.halt;
      v.halt = null;
      v.pick.asleep = false;
      if (h.kind === "slp") this.wake(v, now, h.x); // (asleep this long untouched: it wakes by itself)
      if (h.kind === "trainer") { if (v.trainer?.tower) this.towerEnd(now, "left waiting"); else this.trainerLeave(v, now); return true; } // waited long enough: it goes
      if (h.kind === "trainerLeave") { v.dir = "r"; v.to = this.width + OFF; } // off to the right, out of the strip
      if (h.kind === "tease") { v.speedK = FLEE_SPEED; v.fleeUntil = now + 2500; } // off it runs, laughing
      if (h.kind === "challenge" && this.mons[h.target]) this.dropAt = { addr: h.target, dizzy: false }; // they fight, as if dropped on it
      v.from = h.x;
      v.start = now;
      v.dur = (Math.abs(v.to - v.from) / paceOf(v)) * 1000;
      v.walkFrom = undefined;
      v.leg = (v.leg ?? 0) + 1;
      return true;
    }
    const f = (now - v.start) / v.dur;
    if (f >= 1) { this.visitor = null; this.visitAt = this.honeyNext || this.legendNext ? now : next(); this.honeyNext = false; return true; }
    v.x = v.from + (v.to - v.from) * f;
    // Its act, once: a nap or the weather halfway along; the others by one of yours it reaches.
    const act = v.act;
    if (act && !act.done && now - v.start > 1500 && v.x > EDGE && v.x < this.width - EDGE) {
      const stop = (kind, ms, more = {}) => { act.done = true; v.halt = { kind, x: v.x, at: now, until: now + ms, ...more }; };
      act.f ??= 0.3 + Math.random() * 0.3;
      if ((act.kind === "nap" || act.kind === "weather" || act.kind === "trainer") && f >= act.f) {
        stop(act.kind, act.ms ?? 4000, { icon: act.icon });
        if (act.kind === "nap") v.pick.asleep = true; // easier to catch while it sleeps
        return true;
      }
      if (HALT[act.kind]) {
        const hit = list.find((a, i) => {
          const m = this.mons[a.address];
          const row = g ? Math.min(m?.row ?? i % g.rows, g.rows - 1) : 0;
          return m && row === v.row && Math.abs(m.x - v.x) < NEAR && wants(act.kind, m);
        });
        if (hit) {
          const m = this.mons[hit.address];
          stop(act.kind, HALT[act.kind], { target: hit.address, face: m.x > v.x ? "R" : "L" });
          m.dir = m.x > v.x ? "l" : "r"; // it turns to the wild one
          if (act.kind === "tease") m.react = { anim: null, until: now + 1800, icon: "💢" };
          if (act.kind === "friendly") { m.react = { anim: null, until: now + 2500, icon: "💗" }; v.pick.friendly = true; }
          return true;
        }
      }
    }
    // Idle ones on its row, standing within 220 px, turn to watch it.
    let turned = false;
    list.forEach((a, i) => {
      const m = this.mons[a.address];
      const row = g ? Math.min(m?.row ?? i % g.rows, g.rows - 1) : 0;
      const dir = v.x > (m?.x ?? 0) ? "r" : "l";
      if (m && !m.moving && m.mood === "idle" && row === v.row && Math.abs(m.x - v.x) < 220 && m.dir !== dir) { m.dir = dir; turned = true; }
    });
    // It walks on one transition, set as it sets off: a redraw only when something shows a change
    // (one turning to watch it, its first steps, its tag following it while hovered), not every
    // tick of its walk (that was the whole window four times a second, for a minute).
    // (And one now and then, WALK_REDRAW: a strip that's shown draws it, so one not drawn for
    // longer than LOST_FRAMES really was hidden: render sets it off again from where it is.)
    const hovered = this.visitorHover?.id === v.id && now < this.visitorHover.until;
    const waking = !!v.woke && now - v.woke.at < WOKE_MS + 300; // (its "It woke up!" rising and fading)
    return turned || now - v.start < 600 || hovered || waking || now - (this.drawnAt ?? 0) > WALK_REDRAW;
  }

  // A Pokémon's body (its box SLOT wide, `body` inside) with the blows landing on it (`blows`:
  // [{ at, dir, p, style, word? }], fx.js): knocked back `dir` and back, shaking for a big one;
  // the burst where it's hit; the word over its head.
  // `lunge`: { px, ms } while it rushes in to strike (a dash, fx.js dashAt) and back.
  // `st`: { auras (a status given, hurting, a turn lost: fx.js statusAura), frozen (tinted, still) }.
  withBlows(key, blows, body, cx, headY, ground, now, lunge = null, st = {}) {
    const auras = (st.auras ?? []).filter((a) => now >= a.at && now < a.at + a.ms);
    const jolt = auras.some((a) => a.jolt);
    const b = (blows ?? []).filter((x) => now >= x.at && now < x.at + 1300).at(-1);
    const k0 = b && (b.miss ? MISS_KNOCK : knockOf(b.p));
    const k = k0 && { ...k0, px: Math.round(k0.px * (b.kb ?? 1)) }; // a heavy one flies less (weather.js knockMul)
    const stop = stopOf(b); // a heavy blow: held still a moment before it's knocked back
    const out = !!b && now >= b.at + stop && now < b.at + stop + KNOCK_OUT;
    const wrap = div().absolute().left((out ? b.dir * k.px : 0) + (lunge?.px ?? 0)).top(0).w(SLOT).h(ground + 10)
      .transition("left", { duration: lunge ? lunge.ms : out ? 70 : KNOCK_BACK, easing: lunge ? (lunge.px ? "ease-in" : "ease-out") : "ease-out" })
      .when(!!b && k.shake && now >= b.at + stop && now < b.at + stop + SHAKE_MS, (el) => el.loop("top", { from: -2, to: 2, period: 100 }))
      .when(jolt && !(b && k.shake), (el) => el.loop("top", { from: -1, to: 1, period: 60 })) // (fully paralysed: a jolt)
      .child(body);
    // Frozen: an ice block over it, still, till it thaws.
    if (st.frozen) wrap.child(div().absolute().left(cx - 19).top(headY - 2).w(38).h(Math.max(14, ground - headY + 2)).rounded(7)
      .bg("#bfefff").border_1().border_color("#e8fbff").opacity(0.3));
    // A status: given, hurting, a turn lost, thawing (fx.js statusAura), over it a moment.
    for (const a of auras) {
      const id = `aura-${key}-${a.at}-${a.kind}`;
      wrap.child(fxResidue(id, a.kind, moveStyle(a.type), cx, headY, ground, now - a.at, this.fxFirst(id), a.ms));
    }
    // Rushing in: streaks trailing behind it, carried with it.
    if (lunge?.px && lunge.style) {
      const sid = `sl-${key}-${lunge.at}`;
      const f = this.fxFirst(sid);
      wrap.child(div().id(sid).absolute().left(0).top(0).opacity(f ? 0 : 1).transition("opacity", { duration: 120 })
        .children(speedLines(lunge.style, Math.sign(lunge.px)).map((p) => fxPart(p, cx, Math.round((headY + ground) / 2)))));
      // Brave Bird: wrapped in light as it flies in.
      if (lunge.type === "flying") wrap.child(div().absolute().left(cx - 30).top(headY - 4).w(60).h(ground - headY + 8).rounded_full()
        .border_2().border_color(lunge.style.hot).bg(`${lunge.style.glow}55`).loop("opacity", { from: 0.5, to: 1, period: 120 }));
    }
    // A physical move's own mark on it (fx.js physicalParts), from just before it lands.
    const midY0 = Math.round((headY + ground) / 2);
    const marks = [];
    for (const x of blows ?? []) {
      if (!x.physical || !x.type || x.miss || now < x.at - 150 || now >= x.at + 700) continue;
      for (const [j, p] of physicalParts(x.type, cx, midY0, ground - 2, x.dir, x.at % 100000, x.style, x.name).entries()) {
        const t = x.at + p.at;
        if (now >= t && now < t + p.ms + 60) marks.push(fxSig(`pm-${key}-${x.at}-${j}`, p, this.fxFirst(`pm-${key}-${x.at}-${j}`)));
      }
    }
    if (!b) return marks.length ? div().absolute().left(0).top(0).child(wrap).children(marks) : wrap;
    // A miss: it hops aside, "Missed!" over it, nothing else.
    if (b.miss) {
      const id = `${key}-${b.at}`;
      return div().absolute().left(0).top(0).child(wrap)
        .child(fxWord(`word-${id}`, MISS_WORD, cx, Math.max(2, headY - 30), this.fxFirst(`word-${id}`) ? 0 : now < b.at + 900 ? 1 : 2));
    }
    // Knocked back hard: dust kicked up at its feet.
    if (k.px >= 10 && now < b.at + 650) {
      const f = this.fxFirst(`kd-${key}-${b.at}`);
      wrap.child(div().absolute().left(0).top(0).children([[-6, 0], [4, -2], [12, 0]].map(([dx, dy], j) =>
        fxOnce(`kd-${key}-${b.at}-${j}`, f, { x: cx - b.dir * 4 + dx, y: ground - 3 + dy, w: 4, h: 3, o: 0.8 },
          { x: cx - b.dir * (14 + j * 6) + dx, y: ground - 7 + dy, w: 12, h: 8, o: 0 }, 550, (el) => el.rounded_full().bg("#c8bca8")))));
    }
    // What the move leaves on it, for a moment after (fx.js residueOf).
    const res = b.type && residueOf(b.type);
    const rt = now - (b.at + RESIDUE_FROM);
    if (res && rt >= 0 && rt < RESIDUE_MS) wrap.child(fxResidue(`res-${key}-${b.at}`, res, b.style, cx, headY, ground, rt, this.fxFirst(`res-${key}-${b.at}`)));
    const id = `${key}-${b.at}`;
    const midY = Math.round((headY + ground) / 2);
    return div().absolute().left(0).top(0)
      .child(wrap)
      .when(now < b.at + 470, (el) => el.child(fxBurst(`burst-${id}`, b.style, b.physical && b.type ? b.p * 0.5 : b.p, cx - b.dir * 6, midY, this.fxFirst(`burst-${id}`), b.at % 100000)))
      .children(marks)
      // A plain strike: claw marks across it, fading (a named physical move has its own, above).
      .when(!!b.physical && !b.type && !!b.style && now < b.at + 520, (el) => {
        const f = this.fxFirst(`slash-${id}`);
        return el.child(div().id(`slash-${id}`).absolute().left(0).top(0).opacity(f ? 1 : 0).transition("opacity", { duration: 480, easing: "ease-in" })
          .children(slashParts(b.style, b.dir, b.p).map((p) => fxPart(p, cx - b.dir * 4, midY - 4))));
      })
      .when(!!b.word, (el) => el.child(fxWord(`word-${id}`, b.word, cx, Math.max(2, headY - 30),
        this.fxFirst(`word-${id}`) ? 0 : now < b.at + 560 ? 1 : 2))) // gone before a move named over it
      .when(!!b.num && now < b.at + 1000, (el) => el.child(fxNumber(`num-${id}`, b.num, cx + b.dir * 40, Math.max(2, headY + 8), this.fxFirst(`num-${id}`))));
  }

  // A move from x0 to x1 at height y: gathering at x0 (CHARGE_MS before `launch`), then its flight
  // (a shot; a beam for ice, steel, electric, fairy) landing at `land` (fx.js).
  // `noDash`: one that can't rush in (the boss) fires a shot instead.
  fxMove(id, move, x0, x1, y, launch, land, now, noDash = false) {
    const style = move ? moveStyle(move.type, move.blue) : MOVE.normal;
    const out = [];
    let kind = travelOf(move?.type, move?.dash ?? move?.physical);
    if (kind === "dash" && noDash) kind = "orb";
    if (now >= launch - CHARGE_MS && now < launch) out.push(fxCharge(`${id}-c`, style, x0, y, this.fxFirst(`${id}-c`)));
    // A signature move: its own look (fx.js signatureParts), timed to land when it's hit.
    if (move?.ultimate) {
      for (const [k, p] of signatureParts(move.type, x0, x1, y, land % 100000, style, move.name).entries()) {
        const t = land + p.at;
        if (now >= t && now < t + p.ms + 60) out.push(fxSig(`${id}-g${k}`, p, this.fxFirst(`${id}-g${k}`)));
      }
      return out;
    }
    // A special move: its own look as it flies (fx.js specialParts).
    if (move?.type && kind !== "dash") {
      for (const [k, p] of specialParts(move.type, x0, x1, y, land % 100000, style, move.name).entries()) {
        const t = land + p.at;
        if (now >= t && now < t + p.ms + 60) out.push(fxSig(`${id}-s${k}`, p, this.fxFirst(`${id}-s${k}`)));
      }
      return out;
    }
    if (kind === "beam") {
      if (now >= launch && now < land + 280) out.push(fxBeam(`${id}-b`, style, x0, x1, y, Math.max(1, land - launch), this.fxFirst(`${id}-b`) ? 0 : now < land ? 1 : 2));
    } else if (kind === "arc") {
      // Thrown up and over, coming down on it.
      const mid = launch + (land - launch) / 2, xm = (x0 + x1) / 2, ym = y - ARC_PEAK;
      if (now >= launch && now < mid) out.push(fxArcLeg(`${id}-a1`, style, x0, y, xm, ym, mid - now, this.fxFirst(`${id}-a1`), "ease-out"));
      else if (now >= mid && now < land + 60) out.push(fxArcLeg(`${id}-a2`, style, xm, ym, x1, y, land - now, this.fxFirst(`${id}-a2`), "ease-in"));
    } else if (kind === "volley") {
      // Three, one after another, a little above and below.
      for (const [k, [delay, dy]] of VOLLEY.entries()) {
        const a = launch + delay, b = land + delay;
        if (now >= a && now < b + 60) out.push(fxShot(`${id}-v${k}`, style, x0, x1, y + dy, Math.max(1, b - now), this.fxFirst(`${id}-v${k}`)));
      }
    } else if (kind === "orb" && now >= launch && now < land + 60) {
      out.push(fxShot(`${id}-o`, style, x0, x1, y, Math.max(1, land - now), this.fxFirst(`${id}-o`)));
    }
    return out;
  }
  // A move's name over the one using it, from when it gathers to just after it flies; a signature
  // move in gold.
  moveLabel(key, move, x, top, launch, now) {
    if (!move?.name || now < launch - CHARGE_MS || now >= launch + 560) return null;
    const phase = this.fxFirst(key) ? 0 : now < launch + 280 ? 1 : 2; // fading as the word over the other pops up
    return fxWord(key, [`${move.pro ? `${move.pro} · ` : ""}${move.name}!${move.boosted ? ` ${move.boosted}` : ""}`, move.ultimate ? "#ffd23f" : "#ffffff"], x, top, phase); // (a spar's Protean: "Protean: Dark · Foul Play!")
  }
  // The weather now (weather.js): the strip's rain, night, season.
  boostNow(now = new Date()) {
    const hour = now.getHours() + now.getMinutes() / 60;
    return weatherNow(this.weather ?? "clear", seasonAt(now), nightness(hour));
  }
  // A move with the weather's boost: ×WEATHER_HIT and the weather's icon by its name.
  boosted(move) {
    const w = this.boostNow();
    return move && boosts(w, move.type) ? { ...move, mul: move.mul * WEATHER_HIT, boosted: w.icon } : move;
  }
  // How many notes stand in the top-left corner (the raid's, the outbreak's, the boosts'): the
  // next one goes under them.
  leftNotes(now) {
    const st = settingsNow();
    const raidUp = st.raids && !!raidPhase(loadRaid(shared(RAID_KEY)), now);
    const obUp = st.outbreaks && VISIT_EVERY[st.visitors] && !!outbreakAt(now, shared(OUTBREAK_KEY));
    const boosts = Object.keys(loadBoosts(shared(BOOSTS_KEY), now)).length > 0;
    return (raidUp ? 1 : 0) + (obUp ? 1 : 0) + (boosts ? 1 : 0);
  }
  // How wide a Pokémon is drawn on the strip (px): its sprite's box at its scale (a sub-agent's
  // smaller, an Alpha bigger); 40 before its sprite is in.
  drawnWidth(pick, status) {
    const meta = pick && this.spriteFor(pick, status);
    const box = (meta?.idleR ?? meta?.idleL)?.box;
    if (!box) return 40;
    return box.w * scaleOf() * (pick.young ? 0.75 : pick.alpha ? ALPHA_SIZE : 1) * drawSize(pick.size);
  }
  // The white of a health bar's loss, for a moment after it's hit (`l`: { prev, at }).
  lostOf(key, l, now) {
    if (!l || now - l.at > 1000) return null;
    const id = `${key}-${l.at}`;
    return { id, prev: l.prev, first: this.fxFirst(id) };
  }

  // True the first time an effect is drawn (it starts small, here, faded…; next frame it moves).
  fxFirst(id) {
    this.fxSeen ??= new Map();
    if (this.fxSeen.has(id)) return false;
    this.fxSeen.set(id, Date.now());
    this.fxKick = true;
    return true;
  }

  // Effects move between frames, and the strip draws four a second: a frame is asked for right
  // when a blow lands, a shot sets off, a ball lands or shakes, so nothing waits a quarter second.
  fxSchedule(cx, now) {
    const times = [];
    const sounds = []; // [key, when, name]: the battle's sounds (fx.js SOUNDS), on the leading strip
    const blowTimes = (b, key) => {
      const st = stopOf(b);
      if (st) times.push(b.at + st, b.at + st + KNOCK_OUT + 5, b.at + st + SHAKE_MS + 5);
      if (b.physical && b.type && !b.miss) for (const t of physicalTimes(b.type, b.name)) times.push(b.at + t);
      times.push(b.at, b.at + 40, b.at + KNOCK_OUT + 5, b.at + SHAKE_MS + 5, b.at + 470, b.at + 560, b.at + 900, b.at + 1000, b.at + 1300,
        b.at + RESIDUE_FROM, b.at + RESIDUE_FROM + 40, b.at + RESIDUE_FROM + RESIDUE_MS - RESIDUE_FADE, b.at + RESIDUE_FROM + RESIDUE_MS);
      if (!b.miss) sounds.push([`${key}-hit-${b.at}`, b.at, hitSound(b.p)]);
    };
    const auraTimes = (a) => times.push(a.at, a.at + 40, a.at + a.ms - RESIDUE_FADE, a.at + a.ms);
    // A move: it gathers (a frame as it starts, one to set it moving), fires, lands.
    const moveTimes = (key, type, launch, land, physical = false, ultimate = false, name = null) => {
      times.push(launch - CHARGE_MS, launch - CHARGE_MS + 40, launch, launch + 40, launch + 280, launch + 560, land, land + 70, land + 290);
      if (ultimate) for (const t of signatureTimes(type, name)) times.push(land + t);
      else if (!physical && type) for (const t of specialTimes(type, name)) times.push(land + t);
      sounds.push([`${key}-c`, launch - CHARGE_MS, "charge"], [`${key}-l`, launch, launchSound(type, physical)]);
    };
    for (const [addr, m] of Object.entries(this.mons ?? {})) {
      if (m.sparWin) times.push(m.sparWin.at, m.sparWin.at + 40, m.sparWin.at + 1200, m.sparWin.at + 1500);
      for (const n of m.sparNotes ?? []) times.push(n.at, n.at + 40, n.until - 300, n.until);
      if (m.sparHp) times.push(m.sparHp.until);
      if (m.sparStatus) times.push(m.sparStatus.until, ...m.sparStatus.steps.map((st) => st.at));
      for (const b of m.blows ?? []) blowTimes(b, addr);
      for (const a of m.auras ?? []) auraTimes(a);
      if (m.react && now < m.react.until + 400) for (const sh of shotsOf(m)) moveTimes(`shot-${addr}-${sh.at}`, sh.move?.type, sh.at, sh.until, sh.move?.physical, sh.move?.ultimate, sh.move?.name);
    }
    const v = this.visitor;
    if (v?.start) times.push(v.start + APPEAR_MS); // its "appeared!" goes
    // Its act's moments (wildacts.js): an icon going (running off, a dash), a teleport's flash.
    if (v) for (const t of [v.sentOut ? v.sentOut.at + 2500 : null, v.fleeUntil, v.start && v.act?.kind === "dash" ? v.start + 2500 : null, v.blink ? v.blink.at + 40 : null, v.blink ? v.blink.at + 600 : null]) if (Number.isFinite(t)) times.push(t);
    if (v?.trainer?.introAt) { const a = v.trainer.introAt; times.push(a, a + 40, a + 250, a + 900, a + RIVAL_INTRO_MS - 300, a + RIVAL_INTRO_MS, a + RIVAL_INTRO_MS + 4500); }
    if (v?.fight?.entry) times.push(v.fight.entry.at, v.fight.entry.at + 40, v.fight.entry.until - 260, v.fight.entry.until);
    if (v?.trainer?.choosing) { const c = v.trainer.choosing; times.push(c.at, c.at + 40, c.until); for (let k = c.at + 250; k < c.until; k += 250) times.push(k); } // (its bar and seconds running down)
    for (const a of v?.fight?.auras ?? []) auraTimes(a);
    if (v?.fight?.wildStatus) times.push(v.fight.wildStatus.at, v.fight.wildStatus.at + 40, v.fight.wildStatus.until - 260, v.fight.wildStatus.until);
    if (v?.fight?.wildCost) times.push(v.fight.wildCost.at, v.fight.wildCost.at + 40, v.fight.wildCost.until - 260, v.fight.wildCost.until);
    if (v?.fight?.wildNote) times.push(v.fight.wildNote.at, v.fight.wildNote.at + 40, v.fight.wildNote.until - 260, v.fight.wildNote.until);
    if (v?.fainted) { times.push(v.fainted + 40, v.fainted + 620); sounds.push([`faint-${v.id}`, v.fainted, "faint"]); }
    const egg = loadRaid(shared(RAID_KEY));
    if (egg) times.push(egg.hatch - HATCH_SHAKE, egg.hatch, egg.hatch + 40, egg.hatch + 480, egg.hatch + HATCH_MS);
    // Its last minute (to hatch, or left to fight it) counted in seconds: a redraw each second.
    if (egg) for (const end of [egg.hatch, egg.until]) if (end - now < 61000 && end > now) for (let k = 1; k <= 60; k++) if (end - k * 1000 > now) times.push(end - k * 1000);
    for (const m of Object.values(this.mons ?? {})) {
      if (m.evolveFx) times.push(m.evolveFx.at + 40, m.evolveFx.at + EVOLVE_WHITE, ...EVOLVE_SWAPS.map((s) => m.evolveFx.at + s), m.evolveFx.at + EVOLVE_BURST - 60, m.evolveFx.at + EVOLVE_BURST, m.evolveFx.at + EVOLVE_BURST + 40, m.evolveFx.at + EVOLVE_MS - 300, m.evolveFx.at + EVOLVE_MS);
      if (m.megaFx) for (const t of m.megaFx.on ? [...megaTimes(m.megaFx.full), megaTiming(m.megaFx.full).total, megaTiming(m.megaFx.full).total - 300] : [40, 470]) times.push(m.megaFx.at + t);
    }
    for (const [addr, m] of Object.entries(this.mons ?? {})) if (m.faintAt) { sounds.push([`faint-${addr}-${m.faintAt}`, m.faintAt, "faint"]); times.push(m.faintAt + 40, m.faintAt + OWN_FAINT_MS); }
    // A trainer's ball in flight and opening; a shiny's sparkles walking in.
    if (v?.sentOut) times.push(v.sentOut.at + 40, v.sentOut.at + SEND_APEX, v.sentOut.at + SEND_OPEN, v.sentOut.at + SEND_OPEN + 40, v.sentOut.at + SEND_OPEN + 200, v.sentOut.at + SEND_OPEN + 500);
    if (v?.pick?.shiny && v.start) for (const d of SHINY_IN) times.push(v.start + d, v.start + d + 40);
    if (v?.fight) {
      const f = v.fight;
      times.push(f.at, f.hitAt, f.backAt);
      if (f.back && f.wildMove) moveTimes(`wild-${f.at}`, f.wildMove.type, f.backLaunch, f.backHit, f.wildMove.physical, f.wildMove.ultimate, f.wildMove.name);
      if (f.blow) blowTimes(f.blow, `wild-${v.id}`);
    }
    // A raid's blows: each hit, the boss's answer, the push back.
    for (const b of this.bossBlows ?? []) blowTimes(b, "boss");
    const raid = loadRaid(shared(RAID_KEY));
    for (const h of raid?.hits ?? []) {
      times.push(h.at);
      if (h.back) moveTimes(`boss-${h.at}`, h.back.type, h.at + COUNTER_MS, h.at + COUNTER_MS + 320, false, h.back.ultimate, h.back.physical ? null : h.back.name);
    }
    for (const m of Object.values(this.mons ?? {})) if (m.raidPush) times.push(m.raidPush.at);
    if (v?.throw) {
      const a = v.throw.at, th = v.throw, end = a + throwEnd(th.shakes);
      times.push(a + 40, a + THROW_UP, a + THROW_UP + 40, a + THROW_UP + THROW_DOWN, a + THROW_UP + THROW_DOWN + 40, a + SHAKE_FROM + 40, end, end + 40, end + 520);
      for (let k = 0; k < 3; k++) times.push(a + SHAKE_FROM + k * SHAKE_EVERY, a + SHAKE_FROM + k * SHAKE_EVERY + WOBBLE);
      sounds.push([`throw-${a}`, a, "throw"], [`absorb-${a}`, a + THROW_UP + THROW_DOWN, "absorb"],
        ...Array.from({ length: th.shakes }, (_, k) => [`shake-${a}-${k}`, a + SHAKE_FROM + k * SHAKE_EVERY, "shake"]),
        [`end-${a}`, end, th.caught ? "gotcha" : "break"]);
    }
    this.wakes ??= new Set();
    for (const t of times) {
      if (!Number.isFinite(t) || t <= now || t > now + 300 || this.wakes.has(t)) continue;
      this.wakes.add(t);
      cx.timer.after(t - now, (c) => { this.wakes.delete(t); c.notify(); });
    }
    // Sounds (Settings → Sound → Battle sounds; the 🔇 on the strip): each once, right on time.
    if (this.leader && settingsNow().battleSounds) {
      this.sounded ??= new Map();
      for (const [key, t, name] of sounds) {
        if (!Number.isFinite(t) || t < now - 120 || t > now + 300 || this.sounded.has(key)) continue;
        this.sounded.set(key, t);
        const play = () => { try { playSound(`mods/${MOD}/sfx/${name}.mp3`); } catch {} };
        if (t <= now) play(); else cx.timer.after(t - now, play);
      }
    }
    // Forget old ones: blows, effects drawn, sounds played.
    for (const m of Object.values(this.mons ?? {})) if (m.blows?.length) m.blows = m.blows.filter((b) => now < b.at + 3000);
    for (const m of Object.values(this.mons ?? {})) if (m.auras?.length) m.auras = m.auras.filter((a) => now < a.at + a.ms + 1000);
    if (this.bossBlows?.length) this.bossBlows = this.bossBlows.filter((b) => now < b.at + 3000);
    if (this.fxSeen) for (const [id, at] of this.fxSeen) if (now - at > 15000) this.fxSeen.delete(id);
    if (this.sounded) for (const [k, t] of this.sounded) if (now - t > 15000) this.sounded.delete(k);
  }


  // ---- raids (events.js) ----
  // A fighter's key for a pick, as it looks in a battle (its Mega, its regional form).
  keyFor(pick) {
    return fighterKey(pick.dex, { form: pick.form, mega: megaShown(pick, "working") ? (megaForm(pick.dex, pick.megaKind)?.kind ?? "") : null });
  }
  // The day's work went from `before` to `after` minutes (the counting strip): every 2½ hours of
  // of all agents' work together (2 a day at most), with none on, an egg; its boss as sturdy as the agents open (each a Pokémon to hit it).
  // The Day Care (breed.js): `minutes` more of your agents' work, its egg nearer hatching or a try
  // at one; hatched, into the Box (and the Pokédex, as caught), said in the strip's corner.
  dayCare(minutes, now) {
    const care = loadCare(shared(CARE_KEY));
    if (!care.egg && care.pair.length < 2) return;
    // One with Flame Body (Magma Armor, Steam Engine) on the strip: its egg hatches twice as fast.
    const all = savedPicks();
    const warm = herdAgents().some((a) => a.pane && all[a.pane] && ["flame-body", "magma-armor", "steam-engine"].includes(abilityOf(all[a.pane], a.pane)));
    // Only those in the Box (not one with an agent on screen) can be at the Day Care.
    const inBox = { ...all };
    for (const a of herdAgents()) if (a.pane) delete inBox[a.pane];
    const r = careWork(care, inBox, minutes, now, Math.random, (d) => learnableOf(d).map((m) => m.name), warm ? 2 : 1);
    let next = r.care;
    if (r.hatched) {
      const dex = r.hatched.dex, keys = Object.keys(NATURES);
      const pick = hatchPick(r.hatched, now, { shiny: Math.random() * charmOdds() < 1 && hasShiny(dex), size: rollSize(), gender: rollGender(dex), nature: keys[Math.floor(Math.random() * keys.length)] });
      const slot = `box-${now}-${dex}`;
      savePicks({ [slot]: pick });
      saveDex(withCaught(pokedex(), pick));
      payDexGoals();
      next = { ...next, last: { dex, shiny: pick.shiny, at: now, slot }, born: [...next.born, { dex, slot, at: now, ...(pick.shiny ? { shiny: true } : {}) }].slice(-BORN_KEPT) };
    }
    setShared(CARE_KEY, next);
  }

  raidEgg(before, after, now) {
    if (!settingsNow().raids || lanHolds()) return; // (none laid while a friend's battle is about to play, or playing)
    const r = loadRaid(shared(RAID_KEY));
    const day = dayOf(now), laid = eggsOn(r, day); // the day's eggs so far: 2 at most, however many agents
    if (!laysEgg(before, after, raidPhase(r, now), laid)) return;
    // Its bulk: by the Pokémon that can hit it, every agent open (by those working, a boss hatched
    // with most agents done was the least, and seven beat it in three hits).
    const agentsNow = herdAgents().filter((x) => x.pane).length;
    setShared(RAID_KEY, newRaid(now, Math.random, { caught: new Set(pokedex().caught), agents: agentsNow, day, eggs: laid }));
  }
  // One of yours (`a`, its agent; `pick`) hits the boss at `at` (harder while its agent works).
  // Strikes held for a Mega Evolution, each made when its time comes (tick).
  pendingRaid(now) {
    if (!this.pendingStrikes?.length) return;
    const due = this.pendingStrikes.filter((x) => now >= x.at - 320);
    this.pendingStrikes = this.pendingStrikes.filter((x) => now < x.at - 320);
    for (const x of due) this.raidStrike(x.a, x.pick, x.at);
  }
  raidStrike(a, pick, at) {
    const r = loadRaid(shared(RAID_KEY));
    if (raidPhase(r, at) !== "battle" || !pick || !a.pane) return;
    const sm = this.mons[a.address];
    if (sm) sm.awakeUntil = Math.max(sm.awakeUntil ?? 0, at + 20000); // awake for the strike and a while after
    const key = this.keyFor(pick);
    const live = savedPicks()[a.pane] ?? pick;
    let types = heldTypes(live, key, a.pane); // (Arceus' Plate: its type, its Judgment's)
    // (Its own ability and item on the blow, as a battle's: abilities.js raidMove; the boss has none.)
    const ab = abilityOf(live, a.pane);
    const move = raidMove(newSide(ab, 1, { item: live.held }), this.boosted(pickMove(key, r.boss.dex, Math.random, { moves: chosenFor(live, key), weather: this.boostNow().id, held: live.held, selfTypes: types })), { weather: this.boostNow().id, bossHp: r.hp });
    if (live.held === LEGEND_PLATE && move.name === "Judgment" && ab === "multitype") types = [move.type]; // (the Legend Plate: Arceus becomes its Judgment's type)
    const { raid } = raidHit(r, key, a.pane, move.type, at, Math.random, { types, alpha: !!live.alpha, shadow: !!live.shadow, hearts: live.hearts ?? 0, working: a.status === "working", drop: true, move, effort: effortOf(live), nature: live.nature, weather: this.boostNow().id, agents: herdAgents().filter((x) => x.pane).length });
    setShared(RAID_KEY, raid);
    if (raid.beaten) this.raidWon(raid);
  }
  // Beaten: paid once (money, Ultra Balls), wherever the last blow landed.
  raidWon(r) {
    if (r.paid) return;
    payOut(raidReward(r.boss));
    setShared(RAID_KEY, { ...r, paid: true });
  }
  // Every strip: its boss's sprite fetched; each hit played out (yours fires its type at the boss,
  // which flinches; then the boss fires back, and yours is knocked away from it and loses health);
  // beaten, the boss walks off weakened, to be caught. Returns whether to redraw.
  raidTick(list, ids, now, cx) {
    const r = loadRaid(shared(RAID_KEY));
    const ph = raidPhase(r, now);
    if (!ph) return false;
    const pick = bossPick(r.boss);
    this.want(pick, cx);
    const bx = this.width / 2;
    // The egg's picture (PokeAPI), fetched once.
    if (!ART_ASKED.has(EGG_ART)) { ART_ASKED.add(EGG_ART); ensureArt(EGG_ART).then(() => { ART_READY.add(EGG_ART); }).catch(() => null); }
    const hiX = Math.max(EDGE, this.width - EDGE);
    this.raidSeen ??= new Set();
    // Redrawn only when something shows a change: its phase, a new hit, one thrown back, the boss to
    // catch walking off, and twice a minute for its minutes left (every tick, all through a raid,
    // was four redraws a second for over half an hour).
    let changed = ph !== this.raidPhSeen || now - (this.raidDrawn ?? 0) >= 30000;
    if (changed) { this.raidPhSeen = ph; this.raidDrawn = now; }
    for (const h of r.hits) {
      const k = `${r.id}-${h.at}`;
      if (this.raidSeen.has(k)) continue;
      this.raidSeen.add(k);
      if (now - h.at > 2500) continue;
      changed = true;
      const a = list.find((x) => x.pane === h.pane);
      const m = a && this.mons[a.address];
      if (!m) continue;
      // It stops where it is (or where it's headed), faces the boss and lets fly.
      const x = m.moving ? m.target : m.x;
      m.x = m.from = m.target = x;
      m.moving = false;
      m.dur = 150;
      m.dir = bx > x ? "r" : "l";
      const meta = this.spriteFor(ids[a.address], a.status);
      const has = new Set(Object.keys(meta?.react ?? {}));
      const sp = reactionAnim("special", has) ?? reactionAnim("spar", has);
      const ms = sp && meta?.react?.[sp] ? Math.max(600, meta.react[sp].ms) : 700;
      const launch = h.at + CHARGE_MS, land = launch + 260; // it gathers, then fires
      const seq = [{ at: h.at, until: h.at + ms, anim: sp }];
      const blue = h.key === "6mX";
      (this.bossBlows ??= []).push({ at: land, dir: bx > x ? 1 : -1, p: h.ultimate || h.crit ? Math.max(0.85, power(h.eff)) : power(h.eff), style: moveStyle(h.type, blue), word: blowWord(h.eff, h.crit), num: damageText(h.dmg, h.eff), type: h.type, miss: h.miss, physical: h.physical });
      if (h.back) {
        // The boss's answer lands on it; it's thrown back, away from the boss.
        const hitBackAt = h.at + COUNTER_MS + 320;
        seq.push({ at: hitBackAt, until: hitBackAt + 600, anim: reactionAnim("startle", has) });
        (m.blows ??= []).push({ at: hitBackAt, dir: bx > x ? -1 : 1, p: Math.max(0.85, power(h.back.eff)), style: moveStyle(h.back.type), word: blowWord(h.back.eff, h.back.crit), num: damageText(h.back.dmg, h.back.eff, true), type: h.back.type, miss: h.back.miss });
        // Away from the boss: to BOSS_PUSH from it, or 30 px further if it stood further off already.
        const away = x < bx ? Math.min(x - 30, bx - BOSS_PUSH) : Math.max(x + 30, bx + BOSS_PUSH);
        m.raidPush = { at: hitBackAt + 120, to: clamp(away, EDGE, hiX), back: h.back.dmg };
      }
      m.react = { seq, until: (h.back ? h.at + COUNTER_MS + 1100 : h.at + ms + 200), face: m.dir, shot: { at: launch, until: land, from: x, to: bx, move: { type: h.type, eff: h.eff, blue, name: h.name, physical: h.physical, ultimate: h.ultimate, boosted: h.boosted } } };
      m.pauseUntil = h.at + 6000;
      m.battleUntil = h.at + 6000; // it Mega Evolves for it
    }
    // Thrown back: it slides away from the boss and loses health (at 0 it faints and rests).
    for (const m of Object.values(this.mons)) {
      const p = m.raidPush;
      if (!p || now < p.at) continue;
      changed = true;
      m.raidPush = null;
      clearWalk(m);
      m.from = m.x;
      m.target = p.to;
      m.start = now;
      m.dur = 420;
      m.moving = true;
      m.backstep = true;
      const hp = Math.max(0, ownHp(m, now) - p.back);
      m.hpLost = { prev: ownHp(m, now), at: now };
      m.hp = hp;
      m.hpAt = now;
      if (hp <= 0.001) { m.restUntil = now + RAID_REST; m.faintAt = now; m.react = { anim: null, until: now + 3000, icon: "💫" }; }
      keepHp(agents().find((x) => this.mons[x.address] === m)?.pane, { hp, at: now, ...(hp <= 0.001 ? { rest: m.restUntil } : {}) });
    }
    // Beaten: the boss walks off slowly, a sliver of health, for the Ultra Balls it paid.
    if (ph === "beaten" && !r.caught && this.raidVisitor !== r.id && this.leader) { // one boss to catch, not one per window
      this.raidVisitor = r.id;
      changed = true;
      const dir = Math.random() < 0.5 ? "r" : "l";
      const to = dir === "r" ? this.width + OFF : -OFF;
      this.visitor = { id: `raid-${r.id}`, purse: 0, pick, dir, row: 0, from: bx, to, start: 0, dur: (Math.abs(to - bx) / (VISIT_SPEED / 2)) * 1000, asked: now,
        gift: "ultra-ball", giftN: 0, giftAt: now - 5000, raid: r.id };
      const seen = withSeen(pokedex(), [pick.dex]);
      if (seen) saveDex(seen);
    }
    return changed;
  }

  // The boss's picture; just hatched (HATCH_MS), it grows from a third of its size, feet on the
  // ground.
  bossImage(r, s, mid, ground, k, now) {
    const growing = now - r.hatch < HATCH_MS;
    const first = growing && this.fxFirst(`boss-grow-${r.id}`);
    const kk = first ? k * 0.3 : k;
    const ms = 450;
    return image(s.path).id(`boss-img-${r.id}`).absolute().left(mid - (s.box.x + s.box.w / 2) * kk).top(ground - (s.box.y + s.box.h) * kk).w(s.w * kk).h(s.h * kk)
      .when(growing, (el) => el.transition("left", { duration: ms, easing: "ease-out" }).transition("top", { duration: ms, easing: "ease-out" })
        .transition("width", { duration: ms, easing: "ease-out" }).transition("height", { duration: ms, easing: "ease-out" }));
  }
  // The egg hatching (`t` ms in): a flash and a burst, rays of light, the shell flying apart.
  fxHatch(r, bx, ground, t) {
    const y = ground - 22, key = `hatch-${r.id}`;
    const f = this.fxFirst(`${key}-shell`);
    const ray = (j, w, h) => fxOnce(`${key}-ray${j}`, f, { x: bx, y, w: w * 0.2, h: h * 0.2, o: 1 }, { x: bx, y, w, h, o: 0 }, 700, (el) => el.rounded(3).bg("#fff6c8"));
    return div().absolute().left(0).top(0)
      .when(t < 470, (el) => el.child(fxBurst(`${key}-b`, GOLD_STYLE, 1, bx, y, this.fxFirst(`${key}-b`), 41)))
      .child(ray(0, 150, 4)).child(ray(1, 4, 90)).child(ray(2, 100, 3)).child(ray(3, 3, 70))
      .children([[-34, -26], [30, -30], [-22, 10], [26, 6], [0, -40]].map(([dx, dy], j) =>
        fxOnce(`${key}-s${j}`, f, { x: bx, y, w: 9, h: 7, o: 1 }, { x: bx + dx, y: y + dy + 26, w: 7, h: 5, o: 0 }, 650 + j * 40, (el) => el.rounded(2).bg(j % 2 ? "#f4efe4" : "#a8d88a"))));
  }

  // The raid in the strip: the egg (wobbling as it's about to hatch), or the boss (big, its health
  // bar, its blows), and a note in the corner.
  renderRaid(root, grounds, scale, now, t) {
    const r = loadRaid(shared(RAID_KEY));
    const ph = settingsNow().raids ? raidPhase(r, now) : null;
    if (!ph) return 0;
    const ground = grounds[0];
    const bx = this.width / 2;
    const name = `${r.boss.alpha ? "Alpha " : ""}${r.boss.shiny ? "✨ " : ""}${fullName(r.boss.dex)}`;
    // Minutes; its last one in seconds (redrawn each second then: raidSeconds).
    const mins = (ms) => (ms < 60000 ? `${Math.max(1, Math.ceil(ms / 1000))}s` : `${Math.ceil(ms / 60000)}m`);
    const note = ph === "egg" ? `🥚 Raid egg · hatches in ${mins(r.hatch - now)}`
      : ph === "battle" ? `⚔ Raid: ${name} · ${mins(r.until - now)} left` // how: the Guide, the Today tab
      : ph === "beaten" ? (r.caught ? `⚔ Raid won: ${name} caught!` : `⚔ Raid won! ${money(raidReward(r.boss).money)}, 3 Ultra Balls · catch it before it's gone`)
      : `${name} got away…`;
    root.child(div().id("pokemon-raid").absolute().left(6).top(4).h(16).px(6).rounded(8).max_w(Math.max(120, this.width - 70)).overflow_hidden()
      .flex().items_center().text_size(10).font_semibold().bg("#000000a0").text_color(ph === "gone" ? "#c8ccd4" : "#ffd23f")
      .child(sparkled(note)));
    if (ph === "egg") {
      // The games' Egg (PokeAPI's sprite: 96 px, the egg itself 28×30 at 34,34), on the ground.
      const soon = r.hatch - now < 30000, hatching = r.hatch - now < HATCH_SHAKE;
      const k = 1.2 * scale, d = 96 * k, x0 = bx - 48 * k;
      root.child(div().id(`raid-egg-${r.id}`).absolute().left(x0).top(ground - 64 * k).w(d).h(d)
        .when(soon, (el) => el.loop("left", hatching ? { from: x0 - 4, to: x0 + 4, period: 120 } : { from: x0 - 2, to: x0 + 2, period: 260 }))
        // About to hatch: cracks across it, glowing.
        .when(hatching, (el) => el.child(div().absolute().left(0).top(0).size_full()
          .children([[40, 46, 7, 2], [45, 44, 2, 6], [50, 50, 6, 2], [42, 56, 5, 2]].map(([cx2, cy2, w2, h2], j) =>
            div().absolute().left(cx2 * k).top(cy2 * k).w(w2 * k).h(h2 * k).bg(j % 2 ? "#fff6c8" : "#3a3328")
              .loop("opacity", { from: 0.4, to: 1, period: 180 + j * 40 })))))
        .child(ART_READY.has(EGG_ART) ? image(artPath(EGG_ART)).w(d).h(d)
          : div().absolute().left(34 * k).top(34 * k).w(28 * k).h(30 * k).rounded_full().bg("#f4efe4").border_1().border_color("#3a3328")));
      return 1;
    }
    if (ph !== "battle") return 1;
    if (now - r.hatch < HATCH_MS) root.child(this.fxHatch(r, bx, ground, now - r.hatch));
    const meta = this.spriteFor(bossPick(r.boss), "idle");
    if (!meta?.walkR) return 1;
    // It faces whoever hit it last; flinches as a blow lands; turns and strikes as it answers.
    const xOf = (pane) => { const a = herdAgents().find((x) => x.pane === pane); const m = a && this.mons[a.address]; return m ? (m.moving ? m.target : m.x) : null; };
    const last = [...r.hits].reverse().find((h) => h.at <= now);
    const lx = last ? xOf(last.pane) : null;
    const face = lx === null ? null : lx > bx ? "R" : "L";
    const answering = last?.back && now >= last.at + COUNTER_MS - 250 && now < last.at + COUNTER_MS + 450;
    const flinching = last && now >= last.at + 450 && now < last.at + 1000;
    const pickAnim = (...names) => names.map((n) => meta.react?.[`${n}${face ?? ""}`] ?? meta.react?.[n]).find(Boolean);
    const s = (answering && face ? pickAnim("SpAttack", "Shoot", "Attack") : flinching && face ? pickAnim("Hurt") : null)
      ?? (face ? meta[`idle${face}`] : null) ?? meta.idleD ?? meta.idleL;
    const k = scale * BOSS_SIZE;
    const mid = SLOT / 2;
    const headY = ground - s.box.h * k;
    // Its other poses drawn unseen, so turning to strike or flinch never blinks while one loads.
    const poses = ["SpAttack", "Shoot", "Attack", "Hurt"].flatMap((n) => ["L", "R"].map((f) => meta.react?.[`${n}${f}`])).filter((p) => p && p !== s);
    const body = div()
      .children(poses.map((p) => image(p.path).absolute().left(0).top(0).w(p.w * k).h(p.h * k).opacity(0)))
      .child(div().absolute().left(mid - s.box.w * 0.4 * k).top(ground - 3 * k).w(s.box.w * 0.8 * k).h(6 * k).rounded_full().bg("#00000035"))
      .when(!!r.boss.alpha, (el) => el.child(alphaGlow(mid, ground, s.box, k)))
      .child(this.bossImage(r, s, mid, ground, k, now))
      .when(true, (el) => {
        for (const n of ["HurtL", "HurtR", "Hurt"]) this.wantWhite(meta.react?.[n]?.path);
        const lb = (this.bossBlows ?? []).filter((b) => !b.miss && now >= b.at - 1500 && now < b.at + 200).at(-1);
        const wf = lb && this.whiteFlash(`boss-${r.id}`, s.path, mid - (s.box.x + s.box.w / 2) * k, ground - (s.box.y + s.box.h) * k, s.w * k, s.h * k, lb.at, now);
        return wf ? el.child(wf) : el;
      });
    // Its health as the blows land (not as they're thrown), the last one's loss white, draining.
    const barW = 80;
    const landAt = (h) => h.at + CHARGE_MS + 260;
    const shown = Math.min(1, r.hp + r.hits.filter((h) => landAt(h) > now).reduce((s, h) => s + h.dmg, 0));
    const landed = r.hits.filter((h) => landAt(h) <= now && now - landAt(h) < 1000).at(-1);
    const lost = landed ? this.lostOf(`boss-${r.id}`, { prev: Math.min(1, shown + landed.dmg), at: landAt(landed) }, now) : null;
    const hpColor = shown > 0.5 ? "#46c46a" : shown > 0.2 ? "#e8b062" : "#e5484d";
    root.child(div().id(`raid-boss-${r.id}`).absolute().top(0).h(ground + 10).w(SLOT).left(bx - mid)
      .child(this.withBlows(`boss-${r.id}`, this.bossBlows, body, mid, headY, ground, now))
      .child(div().absolute().left(mid - barW / 2).top(Math.max(2, headY - 10)).w(barW).h(6).rounded(3).bg("#00000088").overflow_hidden()
        .when(!!lost, (el) => el.child(div().id(lost.id).absolute().left(0).top(0).h_full().w(Math.round(barW * (lost.first ? lost.prev : shown))).bg("#ffffff").opacity(0.85)
          .transition("width", { duration: 450, delay: 250, easing: "ease-in" })))
        .child(div().absolute().left(0).top(0).h_full().w(Math.max(2, Math.round(barW * shown))).bg(hpColor))));
    // The boss's answers, flying at whoever hit it.
    for (const h of r.hits) {
      if (!h.back) continue;
      const a = herdAgents().find((x) => x.pane === h.pane);
      const m = a && this.mons[a.address];
      const from = h.at + COUNTER_MS, until = from + 320;
      if (!m || now < from - CHARGE_MS || now >= until + 280) continue;
      const tx = m.moving ? m.from : m.x;
      const dir = tx > bx ? 1 : -1;
      const lb = this.moveLabel(`mvb-${r.id}-${h.at}`, h.back, bx, wordTop(headY, 16), from, now);
      if (lb) root.child(lb);
      root.children(this.fxMove(`bossshot-${r.id}-${h.at}`, { type: h.back.type, eff: h.back.eff, ultimate: h.back.ultimate, name: h.back.physical ? null : h.back.name }, bx + dir * 22, tx - dir * 12, Math.round((headY + ground) / 2), from, until, now, true));
    }
    return 1;
  }

  // White silhouettes (sprites.js ensureWhite), made the first time one is wanted.
  wantWhite(path) {
    if (!path) return;
    this.whites ??= {};
    if (this.whites[path]) return;
    this.whites[path] = "loading";
    ensureWhite(path).then(() => { this.whites[path] = "ready"; }, () => { this.whites[path] = "failed"; });
  }
  // As a blow lands (`at`), the sprite drawn at (left, top) flashes white and fades (170 ms).
  // Its silhouette not made yet: asked for, and no flash this once.
  whiteFlash(key, path, left, top, w, h, at, now) {
    if (at === undefined || now < at - 1500 || now >= at + 200) return null;
    if (this.whites?.[path] !== "ready") { this.wantWhite(path); return null; }
    if (now < at) return null;
    const id = `wf-${key}-${at}`;
    const first = this.fxFirst(id);
    return image(whitePath(path)).id(id).absolute().left(left).top(top).w(w).h(h).opacity(first ? 0.95 : 0)
      .transition("opacity", { duration: 170, easing: "ease-in" });
  }

  // The raid's boss in battle, on the first row, near enough to `m` (dropped there) to be hit.
  raidNear(m, row, now) {
    if (!settingsNow().raids || row !== 0) return false;
    return raidPhase(loadRaid(shared(RAID_KEY)), now) === "battle" && Math.abs(m.x - this.width / 2) <= 90;
  }

  // A wild one walking by on `row`, near enough to `m` (dropped there) to be attacked; not while
  // a ball shakes, it's already being hit, or it has fainted.
  wildNear(m, row, now) {
    const v = this.visitor;
    if (!v?.start || v.throw || v.fight || v.fainted || v.trainer?.leaving || !Number.isFinite(v.x)) return false; // (a trainer going: no more battles)
    const rows = this.grid(herdAgents().length)?.rows ?? 1;
    // (The one fighting a trainer's, going on: from where it fought, a battle's gap away.)
    const reach = v.trainer?.fighter && this.mons[v.trainer.fighter] === m ? MAX_GAP + 30 : 70;
    return Math.min(v.row, rows - 1) === row && Math.abs(v.x - m.x) <= reach;
  }

  // A wild Pokémon caught: into the Box (a heart, a nature), the Pokédex, the day's Research, and
  // the Pokédex's goals paid.
  // The Pokémon of your first agent (as the games' lead): its ability can draw a type over (Static,
  // Magnet Pull, Flash Fire, Storm Drain, Lightning Rod, Harvest: half the walkers of its type) or
  // pass its nature on to one caught (Synchronize, half the time).
  lead() {
    const a = herdAgents().find((x) => x.pane);
    const p = a && savedPicks()[a.pane];
    return p ? { pick: p, ab: abilityOf(p, a.pane) } : null;
  }
  lure() {
    const LURE = { static: "electric", "lightning-rod": "electric", "magnet-pull": "steel", "flash-fire": "fire", "storm-drain": "water", harvest: "grass" };
    const type = LURE[this.lead()?.ab];
    return type && Math.random() < 0.5 ? { boost: [type], share: 1 } : { boost: this.boostNow().types, share: WEATHER_SHARE };
  }

  // A wild one's ability (abilities.js), rolled once: one of its species' two; a raid boss's its
  // hidden one, an Alpha's half the time (as Max Raids gave them). A trainer's Pokémon, each its own.
  wildAbil(v) {
    if (v.pick.abil === 0 || v.pick.abil === 1 || v.pick.abil === 2) return v.pick.abil;
    v.pick.abil = rollAbil(v.pick.dex, Math.random, !!v.raid || (!!v.pick.alpha && Math.random() < 0.5), v.pick.form);
    return v.pick.abil;
  }

  caught(v) {
    const now = Date.now();
    this.wildAbil(v);
    const pick = caughtPick(v.pick, now, Math.random, v.throw?.ball);
    const lead = this.lead();
    if (lead?.ab === "synchronize" && lead.pick.nature && Math.random() < 0.5) pick.nature = lead.pick.nature;
    v.nature = pick.nature;
    setShared(VISITOR_KEY, null); // caught: never back after a reload, even mid-shake
    this.visitorSig = "none";
    savePicks({ [`box-${now}-${pick.dex}`]: pick });
    if (v.raid) { const r = loadRaid(shared(RAID_KEY)); if (r?.id === v.raid) setShared(RAID_KEY, { ...r, caught: Date.now() }); }
    v.recordTag = recordSize(pokedex().sizes, pick); // an XXL/XXS beating its species' record
    const dx = withCaught(pokedex(), pick);
    v.record = withRecord(dx.sizes, pick); // its species' biggest or smallest yet
    saveDex(v.record ? { ...dx, sizes: v.record } : dx);
    research("catch");
    payDexGoals();
    // A Pinap Berry: it brings a second gift.
    if (BAIT[v.throw?.bait]?.double) { v.extra = pickup(); saveBag(addItem(bag(), v.extra)); }
  }

  // A wild one asleep from a fight wakes: its status gone, "It woke up!" over its head.
  wake(v, now, x) {
    v.halt = null;
    v.pick.status = null;
    v.pick.sleep = 0;
    v.woke = { at: now, x };
  }

  // A ball thrown at the visitor (the best one for it in the Bag): it stops, the ball shakes.
  throwAt(v) {
    // Not one already gone (a click on an old element of it): the ball would be spent for nothing.
    if (v !== this.visitor || v.throw || v.fight || !v.start || v.trainer || v.wimped) return; // a trainer's: not to be caught (one run off by Wimp Out: gone)
    const ball = ballFor(bag().items, v.pick, shared(BALL_KEY));
    if (!ball) return;
    // The Berry set in the Bag goes first, while there are some (none for a Master Ball: no need).
    const b0 = bag();
    const bait = baitFor(b0.items, v.pick, ball, shared(BAIT_KEY)); // the one set, or Auto's pick
    saveBag(addItem(bait ? addItem(b0, bait, -1) : b0, ball, -1));
    // A Master Ball thrown: back to Auto, so the next wild one doesn't take another by mistake.
    if (ball === "master-ball" && shared(BALL_KEY) === "master-ball") setShared(BALL_KEY, null);
    v.throws = (v.throws ?? 0) + 1;
    if (bait) research("berry"); // a Berry fed to a wild one counts too
    const now = Date.now();
    const f = clamp((now - v.start) / v.dur, 0, 1);
    // Stopped for its act (asleep: the ball's likelier), where it stopped; the ball ends the act.
    v.throw = { ball, bait, at: now, x: v.halt ? v.halt.x : v.from + (v.to - v.from) * f, ...throwBall(ball, v.pick, Math.random, bait, { throws: (v.throws ?? 1) - 1, night: isNight(), catchMul: perkNow().catchMul }) };
    // (Asleep from a fight: it lies there still, the ball one of its turns, its sleep's odds kept;
    // and asleep, it can't run off.)
    if (v.halt?.kind === "slp") v.throw.fled = false;
    else if (v.halt) { v.halt = null; v.pick.asleep = false; }
    // Yours last in to fight it (abilities.js trapped, fetches): Shadow Tag, Arena Trap hold it there (not
    // one with Run Away); Ball Fetch brings the first ball that fails back to the Bag, once an encounter.
    const own = v.abil?.o, ownMon = v.abil ? this.mons[v.abil.own] : null;
    const trap = v.throw.fled && !v.throw.caught ? trapped(own, v.abil?.w, typesNow(v.abil?.w, typesOf(fighterKey(v.pick.dex, { form: v.pick.form })))) : "";
    if (trap) { v.throw.fled = false; if (ownMon) this.note(ownMon, `${abilityName(trap)}! It can't escape!`, now, 2500); }
    if (!v.throw.caught && fetches(own, v.fetched)) { v.fetched = true; saveBag(addItem(bag(), ball, 1)); if (ownMon) this.note(ownMon, `Ball Fetch! ${ITEMS[ball].name} back`, now, 2500); }
    // Caught: into the Box now, as the ball decides it; the shakes are only for show (the strip
    // could drop the visitor meanwhile: an update reloading it, the window narrowed, Visitors off).
    if (v.throw.caught) { v.throw.saved = true; this.caught(v); }
  }

  // The visitor, drawn as the herd is but with no name: hovering it says what it is.
  // A trainer's figure (trainers.js, sprites.js ensureTrainer) standing or walking at `x`, its
  // feet on `ground`, facing `face` ("R"/"L"); null till its picture is in.
  // How far a trainer stands from its Pokémon's middle: past half its drawn width (a Yveltal is
  // wide), and a little room.
  trainerGap(v, scale) {
    return this.drawnWidth(v.pick, "idle") / 2 + 16 * scale;
  }
  // How big a trainer is drawn: { w, h }, or null till its picture is in.
  trainerSize(v, scale) {
    const art = v.trainer && this.trainerArt?.[v.trainer.cls];
    if (!art) return null;
    // A drawn picture (art/trainers/<class>.png) is scaled to TRAINER_DRAW_H; ours by its pixels.
    const k = art.custom ? (TRAINER_DRAW_H * scale) / art.h : scale * 1.4;
    return { w: art.w * k, h: art.h * k };
  }
  // `throwing`: its ball thrown (sending out its next Pokémon): its throwing picture, if drawn.
  trainerFigure(v, x, ground, face, walking, scale, throwing = false) {
    const art = v.trainer && this.trainerArt?.[v.trainer.cls];
    const size = this.trainerSize(v, scale);
    if (!art || !size) return null;
    const pic = (throwing && art[`throw${face}`]) || art[`${walking ? "walk" : "stand"}${face}`];
    return image(pic).absolute().left(x - size.w / 2).top(ground - size.h).w(size.w).h(size.h);
  }
  // Under a trainer, as the games show it: a ball for each of its Pokémon, grey once down.
  trainerBalls(v, x, ground, scale) {
    const tr = v.trainer, size = this.trainerSize(v, scale);
    if (!tr || !size) return null;
    const n = tr.team.length, d = 7, gap = 3, w = n * d + (n - 1) * gap;
    const down = (i) => i < tr.idx || (i === tr.idx && !!v.fainted);
    // Under its feet, where a name would go (it has none): over its head, in the strip's corner,
    // it touched ☰ and 🔊; by its head, it sat on its Pokémon.
    return h_flex().id(`trainer-balls-${v.id}`).absolute().left(x - w / 2).top(ground + 5).gap(gap)
      .children(tr.team.map((_m, i) => div().size(d).rounded_full().border_1()
        .border_color(down(i) ? "#6b6b6b" : "#ffffff").bg(down(i) ? "#3a3a3a" : "#e5484d").opacity(down(i) ? 0.7 : 1)));
  }

  renderVisitor(root, grounds, scale) {
    const v = this.visitor;
    const stripScale = scale; // (a trainer is drawn at the strip's scale, not its Pokémon's: an Alpha's made it bigger)
    if (v?.pick.alpha) scale *= ALPHA_SIZE; // an Alpha: bigger
    if (v) scale *= drawSize(v.pick.size); // its size (weather.js): an XXL bigger, an XXS smaller
    // (Its form in the battle, or Illusion's: only the one its side is, not a trainer's next one already out.)
    const wLook = v && ((v.abil?.idx ?? -1) === (v.trainer?.idx ?? -1) ? lookShown(v.abil?.w, v.fight?.looks?.wild, Date.now()) : illusionLook(v));
    const meta = v?.start && this.spriteFor(v.pick, "idle", wLook ?? typeShown(v.abil?.w, v.fight?.typeWas?.wild, Date.now())); // (the Legend Plate's Arceus: its Judgment's type, as its tag)
    if (!meta?.walkR) return;
    const t = theme();
    const s = meta[v.dir === "r" ? "walkR" : "walkL"];
    const ground = grounds[Math.min(v.row, grounds.length - 1)];
    // Drawn as the herd is (a box SLOT wide that slides to it, its picture placed inside): a
    // picture inside a box that sized itself by it sometimes never showed (a lone 🎁 crossing).
    const sw = SLOT, mid = sw / 2;
    const imgLeft = mid - (s.box.x + s.box.w / 2) * scale;
    const imgTop = ground - (s.box.y + s.box.h) * scale;
    const shadowW = Math.max(14, Math.round(s.box.w * 0.7)) * scale;
    const headY = ground - s.box.h * scale;
    const hit = { left: mid - (s.box.w / 2) * scale - 2, top: headY - 2, w: s.box.w * scale + 4, h: s.box.h * scale + 4 };
    const now = Date.now();
    const th = v.throw;
    // Its health, once one of yours has hit it: a thin bar over its head (green, amber, red).
    const hp = Number.isFinite(v.pick.hp) ? v.pick.hp : 1;
    const hpBar = (x) => healthBar(x, headY - 6, hp, this.lostOf(`wild-${v.id}`, v.hpLost, now));
    if (v.fight) {
      // Standing where it was hit, flinching; fainted: fading, and a word.
      const x = v.fight.x;
      const fx = v.fight;
      // Facing yours throughout: hit (flinching, knocked back), then its own move back at yours.
      const toward = (fx.ownX ?? x) > x ? "R" : "L";
      const hitAt = fx.hitAt ?? fx.at, backAt = fx.backAt ?? fx.at + 1000;
      const striking = fx.back && now >= backAt && now < backAt + 700;
      const hurting = now >= hitAt && now < hitAt + 600;
      const cur = (striking ? meta.react?.[`SpAttack${toward}`] ?? meta.react?.[`Shoot${toward}`] ?? meta.react?.[`Attack${toward}`] ?? meta.react?.Attack
        : hurting ? meta.react?.[`Hurt${toward}`] ?? meta.react?.Hurt : null) ?? meta[`idle${toward}`] ?? s;
      const cl = mid - (cur.box.x + cur.box.w / 2) * scale, ct = ground - (cur.box.y + cur.box.h) * scale;
      const wildBody = div()
        .child(div().absolute().left(mid - shadowW / 2).top(ground - 2 * scale).w(shadowW).h(6 * scale).rounded_full().bg("#00000030"))
        .when(!!v.pick.alpha, (el) => el.child(alphaGlow(mid, ground, cur.box, scale, !!v.pick.shadow)))
        .child(image(cur.path).absolute().left(cl).top(ct).w(cur.w * scale).h(cur.h * scale))
        .when(true, (el) => {
          if (fx.blow) for (const n of ["HurtL", "HurtR", "Hurt"]) this.wantWhite(meta.react?.[n]?.path);
          const wf = fx.blow && !fx.blow.miss && this.whiteFlash(`w-${v.id}`, cur.path, cl, ct, cur.w * scale, cur.h * scale, fx.blow.at, now);
          return wf ? el.child(wf) : el;
        });
      // Fainted: it sinks and fades, smoke rising from where it was.
      const fainting = !!v.fainted;
      const ff = fainting && this.fxFirst(`faint-${v.id}`);
      if (fainting) {
        root.child(div().absolute().left(0).top(0).children([[-14, 0], [0, -6], [13, -2], [-5, -12]].map(([dx, dy], k) => {
          const d = ff ? 6 : 18;
          return div().id(`faint-${v.id}-${k}`).absolute().left(x + dx - d / 2).top(ground - 10 + dy - (ff ? 0 : 14) - d / 2).w(d).h(d).rounded_full().bg("#9aa0a8")
            .opacity(ff ? 0.7 : 0).transition("left", { duration: 900, easing: "ease-out" }).transition("top", { duration: 900, easing: "ease-out" })
            .transition("width", { duration: 900, easing: "ease-out" }).transition("height", { duration: 900, easing: "ease-out" }).transition("opacity", { duration: 1000 });
        })));
      }
      root.child(div().id(`visitor-fight-${v.id}-${v.leg ?? 0}`).absolute().h(ground + 10).w(sw).left(x - mid)
        .top(fainting && !ff ? 8 : 0).opacity(fainting && !ff ? 0 : 1)
        .transition("top", { duration: 700, easing: "ease-in" }).transition("opacity", { duration: 900, delay: 150 })
        .child(this.withBlows(`wild-${v.id}`, fx.blow ? [fx.blow] : [], wildBody, mid, headY, ground, now,
          fx.back && !fx.back.setup && travelOf(fx.wildMove?.type, fx.wildMove?.dash ?? fx.wildMove?.physical) === "dash" ? lungeOf(dashAt(x, fx.ownX, fx.backLaunch, fx.backHit, now, stopOfMove(fx.wildMove)), fx.wildMove, fx.backLaunch) : null, { auras: fx.auras, frozen: !v.fainted && !!fx.ice && now >= fx.ice.from && now < fx.ice.to })));
      // Its move, flying back at yours (fx.js: its type's look).
      // A setup move (Swords Dance): its words over its head, no move flying.
      const wsn = fx.wildStatus;
      if (wsn && now >= wsn.at && now < wsn.until) root.child(fxWord(`wstat-${v.id}-${wsn.at}`, [wsn.text, wsn.color], x, wordTop(headY, 16), this.fxFirst(`wstat-${v.id}-${wsn.at}`) ? 0 : now < wsn.until - 260 ? 1 : 2));
      const wc = fx.wildCost;
      if (wc && now >= wc.at && now < wc.until) root.child(fxWord(`wcost-${v.id}-${wc.at}`, [wc.text, STATUS_COLOR.brn], x, wordTop(headY, 16), this.fxFirst(`wcost-${v.id}-${wc.at}`) ? 0 : now < wc.until - 260 ? 1 : 2));
      const wp = fx.wildPro;
      if (wp && now >= wp.at && now < wp.until) root.child(fxWord(`wpro-${v.id}-${wp.at}`, [wp.text, ABIL_COLOR], x, wordTop(headY, 16), this.fxFirst(`wpro-${v.id}-${wp.at}`) ? 0 : now < wp.until - 260 ? 1 : 2));
      const wn = fx.wildNote;
      if (wn && now >= wn.at && now < wn.until) root.child(fxWord(`wnote-${v.id}-${wn.at}`, [wn.text, STATUS_COLOR.atk], x, wordTop(headY, 16), this.fxFirst(`wnote-${v.id}-${wn.at}`) ? 0 : now < wn.until - 260 ? 1 : 2));
      if (fx.back && !fx.back.setup && fx.wildMove && now >= fx.backLaunch - CHARGE_MS && now < fx.backHit + 280) {
        const dir = fx.ownX > x ? 1 : -1;
        const lb = this.moveLabel(`mvw-${v.id}-${fx.at}`, fx.wildMove, x, wordTop(headY, 16), fx.backLaunch, now);
        if (lb) root.child(lb);
        root.children(this.fxMove(`wildshot-${v.id}-${fx.at}`, fx.wildMove, x + dir * 14, fx.ownX - dir * 12,
          Math.round((headY + ground) / 2) - 2, fx.backLaunch, fx.backHit, now));
      }
      // Its health bar, while it stands (fainted, it goes with it: it stayed, empty, as it sank).
      if (!v.fainted || now - v.fainted < 600) root.child(hpBar(x));
      if (v.pick.status && !v.fainted) root.child(statusTag(x, headY - 6, v.pick.status)); // (burned, paralysed…: its tag)
      const wty = typeShown(v.abil?.w, fx.typeWas?.wild, now);
      if (wty && !v.fainted) root.child(typeTag(x, headY - 6, wty)); // (Protean: the type it is now, from its move)
      // Its ability as they met (Intimidate…), over its head before the moves.
      const en = fx.entry;
      if (en && now >= en.at && now < en.until) root.child(fxWord(`entry-${v.id}-${en.at}`, [en.text, ABIL_COLOR], x, wordTop(headY, 16), this.fxFirst(`entry-${v.id}-${en.at}`) ? 0 : now < en.until - 260 ? 1 : 2));
      // A trainer's: it stands behind its Pokémon, watching.
      // Beaten: its words in a bubble, its pay rising off the field, then it turns and walks out
      // of the strip (WIN_WALK_AT after, over WIN_WALK_MS); the one of yours that won cheers (care).
      const tr = v.trainer;
      const figX = x - ((fx.ownX ?? x) > x ? 1 : -1) * this.trainerGap(v, scale);
      const won = tr?.beaten ? now - tr.beaten : -1;
      const leaving = won >= WIN_WALK_AT;
      const fig = tr && this.trainerFigure(v, figX, ground, leaving ? "R" : (fx.ownX ?? x) > x ? "R" : "L", leaving, stripScale);
      if (fig) root.child(div().id(`trainer-out-${v.id}`).absolute().top(0).left(leaving ? this.width + 80 - figX : 0)
        .transition("left", { duration: WIN_WALK_MS, easing: "linear" }).child(fig) // (walking: even steps; ease-in sat still, then it was gone)
        .when(!leaving, (el) => { const b = this.trainerBalls(v, figX, ground, stripScale); return b ? el.child(b) : el; }));
      if (tr?.beaten && won < WIN_SAY_MS) {
        // Over its head, kept left of the corner buttons (by its head, it sat on yours, standing
        // there to fight it).
        const size = this.trainerSize(v, stripScale);
        const top = Math.max(2, ground - (size?.h ?? 40) - 30);
        root.child(div().absolute().left(Math.min(this.width - CORNER_W - 160, figX - 80)).top(top).w(160).flex().justify_center()
          .child(div().px(7).h(18).rounded(9).bg("#ffffff").flex().items_center().text_size(10.5).font_semibold().text_color("#202020").child(`“${beatenSay(tr)}”`)));
      }
      if (tr?.beaten && tr.paid?.money && won >= WIN_SAY_MS && won < WIN_PAY_END) {
        // Its pay: ₽ and the gifts' pictures, rising from where its Pokémon fell and fading.
        const id = `win-pay-${v.id}`, first = this.fxFirst(id);
        root.child(div().id(id).absolute().left(Math.min(this.width - CORNER_W - 160, x - 80)).w(160).top(first ? headY + 10 : Math.max(24, headY - 24)).opacity(first ? 1 : 0)
          .transition("top", { duration: 1600, easing: "ease-out" }).transition("opacity", { duration: 600, delay: 1800, easing: "ease-in" })
          .flex().justify_center().gap(4).items_center()
          .child(div().px(6).h(18).rounded(9).bg("#000000b8").flex().items_center().gap(4).text_size(11.5).font_bold().text_color("#ffd23f")
            .child(`+${money(tr.paid.money)}`)
            .children(tr.paid.items.map(([id2]) => this.itemMark(id2, 16)))));
      }
      // What happened, as the games say it: its hit's effect, then the hit back and its effect.
      const wildName = v.trainer ? `${v.trainer.name}'s ${fullName(v.pick.dex, v.pick.form)}` : fullName(v.pick.dex, v.pick.form);
      const tp = v.trainer?.paid;
      const gifts = tp?.items.map(([id, n]) => `${id === tp.fine ? "✨ " : ""}${n > 1 ? `${n} ${ITEMS[id].name}s` : ITEMS[id].name}`).join(", "); // (a fine gift, marked)
      // (Beaten: who you beat while it speaks, then what it paid, as its pay rises.)
      const said = v.trainer?.beaten ? (now - v.trainer.beaten < WIN_SAY_MS || tp.again
        ? `${v.trainer.tower ? `🗼 Win ${v.trainer.tower}! ` : ""}You beat ${v.trainer.title} ${v.trainer.name}!${tp.again ? " (this floor paid already today)" : ""}`
        : `+${money(tp.money)}${gifts ? `, ${gifts}` : ""}`)
        : v.fainted ? `${wildName} fainted…`
        // (Faster, it moved first: that, then yours' blow once it lands.)
        : fx.wildFirst && fx.back && now >= backAt && !(now >= hitAt && fx.text) ? `${wildName} moved first!${fx.back.text ? ` ${fx.back.text}` : ""}${fx.back.fainted && now >= (fx.backHit ?? fx.at + 1500) ? ` ${fx.ownName} fainted!` : ""}`
        : !fx.wildFirst && now >= backAt && fx.back ? `${wildName} hit back!${fx.back.text ? ` ${fx.back.text}` : ""}${fx.back.fainted && now >= (fx.backHit ?? fx.at + 1500) ? ` ${fx.ownName} fainted!` : ""}`
        : now >= hitAt && fx.text ? fx.text.replace("it…", `${wildName}…`) : "";
      if (said) {
        const tagW = 330;
        // A trainer's battle: toward the trainer (between it and its Pokémon, nearer it), whose
        // words these are; a wild one's: under it.
        const tagX = tr ? x + (figX - x) * 0.6 : x;
        root.child(div().absolute().left(Math.max(4, Math.min(this.width - tagW - 10, tagX - tagW / 2))).top(ground + 6).w(tagW).h(LABEL_H)
          .flex().items_center().justify_center().rounded(4).bg(t.chrome).text_size(10.5).text_color(t.foreground).child(said));
      }
      return;
    }
    // Its gift first; then, with a ball in the Bag, a ball over its head: click to throw it.
    const ball = !th && !v.trainer && v.gift && now - v.giftAt > 2500 ? ballFor(bag().items, v.pick, shared(BALL_KEY)) : null;
    const showGift = !th && ((!v.gift && now - v.start > 1000) || (v.gift && now - v.giftAt < 2500));
    if (th) {
      // The ball flies up from the strip's roomier side and down onto it (fx.js THROW_UP,
      // THROW_DOWN); the Pokémon flashes into it, a burst; the ball drops to the ground and
      // wobbles once for each shake (up to three), resting between; then clicks shut ("Gotcha!",
      // gold stars) or bursts open.
      const x = th.x;
      const tt = now - th.at;
      const end = throwEnd(th.shakes);
      const settled = tt >= end;
      const size = Math.round(20 * Math.max(0.8, scale));
      const from = Math.max(size, Math.min(this.width - size, x + (x > this.width / 2 ? -170 : 170)));
      const peak = Math.max(2, headY - 34), hitY = Math.round((headY + ground) / 2 - size / 2);
      const leg = (id, x0, y0, x1, y1, ms, ease) => {
        const first = this.fxFirst(id);
        return div().id(id).absolute().left(first ? x0 - size / 2 : x1 - size / 2).top(first ? y0 : y1)
          .transition("left", { duration: ms, easing: "linear" }).transition("top", { duration: ms, easing: ease })
          .child(this.itemMark(th.ball, size));
      };
      const key = `${v.id}-${th.at}`;
      if (tt < THROW_UP) root.child(leg(`ball-up-${key}`, from, ground - size, (from + x) / 2, peak, THROW_UP, "ease-out"));
      else if (tt < THROW_UP + THROW_DOWN) root.child(leg(`ball-down-${key}`, (from + x) / 2, peak, x, hitY, THROW_DOWN, "ease-in"));
      else if (tt < SHAKE_FROM) root.child(div().absolute().left(x - size / 2).top(hitY).child(this.itemMark(th.ball, size)));
      else {
        root.child(leg(`ball-rest-${key}`, x, hitY, x, ground - size, 150, "ease-in")
          .when(!settled && wobbling(tt, th.shakes), (el) => el.loop("left", { from: x - size / 2 - 3, to: x - size / 2 + 3, period: 110 })));
      }
      // The Pokémon: standing till the ball reaches it, then flashing into it.
      if (tt < THROW_UP + THROW_DOWN) {
        root.child(div().id(`visitor-held-${v.id}`).absolute().left(x - mid).top(0).w(sw).h(ground + 10)
          .child(image(s.path).absolute().left(imgLeft).top(imgTop).w(s.w * scale).h(s.h * scale)));
      } else if (tt < SHAKE_FROM) {
        root.child(div().id(`visitor-flash-${v.id}`).absolute().left(x - mid).top(0).w(sw).h(ground + 10)
          .loop("opacity", { from: 0.15, to: 0.9, period: 120 })
          .child(image(s.path).absolute().left(imgLeft).top(imgTop).w(s.w * scale).h(s.h * scale)));
        root.child(fxBurst(`ball-hit-${key}`, MOVE.normal, 0.5, x, hitY + size / 2, this.fxFirst(`ball-hit-${key}`), th.at % 100000));
      }
      if (settled && tt < end + 520) {
        const caughtFx = th.caught ? GOLD : MOVE.normal;
        root.child(fxBurst(`ball-end-${key}`, caughtFx, th.caught ? 0.9 : 0.6, x, ground - size / 2, this.fxFirst(`ball-end-${key}`), th.at % 99991));
      }
      // Caught: the ball clicks shut (a ring snapping in), glows, and gold stars float up from it.
      if (settled && th.caught && tt < end + 1600) {
        const by = ground - size / 2, f1 = this.fxFirst(`ball-lock-${key}`), f2 = this.fxFirst(`ball-stars-${key}`);
        root.child(fxOnce(`ball-lock-${key}`, f1, { x, y: by, w: size * 3, h: size * 3, o: 0.9 }, { x, y: by, w: size, h: size, o: 0 }, 220,
          (el) => el.rounded_full().border_2().border_color("#fff2c0")));
        root.child(div().id(`ball-glow-${key}`).absolute().left(x - size).top(by - size).size(size * 2).rounded_full().bg("#ffe9a8")
          .opacity(tt < end + 1300 ? 0.45 : 0).transition("opacity", { duration: 300 }).loop("opacity", { from: 0.15, to: 0.5, period: 500 }));
        root.child(div().absolute().left(0).top(0).children([[-16, 46, 900], [-6, 58, 1100], [6, 52, 1000], [16, 42, 850], [0, 66, 1200]].map(([dx, rise, ms], k) =>
          fxOnce(`ball-star-${key}-${k}`, f2, { x: x + dx * 0.3, y: by, w: 5, h: 5, o: 1 }, { x: x + dx, y: by - rise, w: 3, h: 3, o: 0 }, ms,
            (el) => el.rounded_full().bg(k % 2 ? "#ffd75e" : "#ffffff")))));
      }
      if (settled && (th.caught || th.fled)) {
        const tagW = 260;
        root.child(div().absolute().left(Math.max(4, Math.min(this.width - tagW - 10, x - tagW / 2))).top(Math.max(2, ground - size - 22)).w(tagW).h(LABEL_H)
          .flex().items_center().justify_center().rounded(4).bg(t.chrome).text_size(10.5).font_semibold().text_color(t.foreground)
          .child(sparkled(th.fled ? `${fullName(v.pick.dex, v.pick.form)} ran away!` : `✨ Gotcha! ${v.pick.alpha ? (v.pick.shadow ? "Shadow Alpha " : "Alpha ") : ""}${fullName(v.pick.dex, v.pick.form)}${v.pick.gender ? ` ${genderMark(v.pick.gender)}` : ""} → Box${v.recordTag ? ` · ${v.recordTag}, the ${v.recordTag === "XXL" ? "biggest" : "smallest"} yet!` : ""}${v.extra ? ` · +${ITEMS[v.extra].name}` : ""}`)));
      }
      return;
    }
    // It walks as the herd does: drawn first where it sets off, then sent to the far edge under one
    // transition lasting the rest of its walk. A short transition re-aimed every tick drew nothing
    // at all, or only its 🎁 (a lone gift crossing the sky). (A new leg after a ball: new ids.)
    const placed = v.walkFrom !== undefined;
    v.walkFrom ??= now;
    // Stopped for its act (wildacts.js): standing (asleep, for a nap) where it stopped, facing
    // whom it stopped by; an icon over its head (😜 💢 ❗ 💗 ❓ ☀️ zZ). Dashing or running off: 💨 😜.
    const halt = v.halt;
    // First drawn late (its picture came in after it set off: a strip that had to fetch it), it
    // starts where it has got to by now, not at the edge: from the edge it crossed the whole strip
    // in what was left of its walk, flying.
    const left = halt ? halt.x : placed ? v.to : v.from + (v.to - v.from) * clamp((now - v.start) / v.dur, 0, 1);
    const leg = halt ? `${v.leg ?? 0}h` : v.leg ?? 0;
    // A trainer's Pokémon that just won (one of yours down to it): it cheers (Dance or Hop).
    const cheering = !!v.trainer?.gloat && now - v.trainer.gloat < WIN_SAY_MS;
    const pose = (cheering && halt ? meta.react?.Dance ?? meta.react?.Hop : null)
      ?? (halt ? (halt.kind === "nap" || halt.kind === "slp" ? meta.sleep ?? meta.idleD : meta[`idle${halt.face ?? (v.dir === "r" ? "R" : "L")}`]) ?? s : s);
    // (A trainer's ❗: as it spots you, till its first battle; not over every pause between blows.)
    const actIcon = halt ? (halt.kind === "trainer" && v.trainer?.fought ? null : halt.icon ?? ICON[halt.kind]) : v.fleeUntil > now ? ICON.tease : v.act?.kind === "dash" && now - v.start < 2500 ? ICON.dash : null;
    // Woken from its sleep (a fight's): "It woke up!" over its head where it woke, a moment.
    const wk = v.woke;
    if (wk && now >= wk.at && now < wk.at + WOKE_MS) root.child(fxWord(`woke-${v.id}-${wk.at}`, [SKIP_SAY.wake, STATUS_COLOR.slp], wk.x, wordTop(headY, 16), this.fxFirst(`woke-${v.id}-${wk.at}`) ? 0 : now < wk.at + WOKE_MS - 260 ? 1 : 2));
    if (v.blink && now - v.blink.at < 600) {
      // Teleported: a pink flash where it was and where it is.
      for (const [k, x] of [["a", v.blink.from], ["b", v.blink.to]]) root.child(fxBurst(`blink-${v.id}-${v.blink.at}-${k}`, MOVE.psychic, 0.6, x, Math.round((headY + ground) / 2), this.fxFirst(`blink-${v.id}-${v.blink.at}-${k}`), v.blink.at % 9973));
    }
    const baitNow = baitFor(bag().items, v.pick, ball, shared(BAIT_KEY));
    const rate = Math.round(100 * catchChance(ball ?? "poke-ball", v.pick, baitNow, { throws: v.throws ?? 0, night: isNight(), catchMul: perkNow().catchMul }));
    // A trainer's Pokémon in its ball still: not thrown yet (its trainer on its way to its corner),
    // or thrown a moment ago. (It showed a moment as the trainer came, then went to be thrown.)
    const inBall = !!v.trainer && (!v.trainer.waited || (!!v.sentOut && now - v.sentOut.at < SEND_OPEN));
    root.child(div().id(`visitor-${v.id}-${leg}`).absolute().top(0).h(ground + 10).w(sw).left(halt ? Math.round(left - mid) : left - mid) // (stopped: a whole pixel, its balloon crisp)
      .when(!halt, (el) => el.transition("left", { duration: Math.max(1, Math.round(v.dur - (v.walkFrom - v.start))), easing: "linear" }))
      .child(div()
        .when(!inBall, (el) => el.child(div().absolute().left(mid - shadowW / 2).top(ground - 2 * scale).w(shadowW).h(6 * scale).rounded_full().bg("#00000030")))
        .when(!!v.pick.alpha && !inBall, (el) => el.child(alphaGlow(mid, ground, pose.box, scale, !!v.pick.shadow)))
        .child(image(pose.path).absolute().left(mid - (pose.box.x + pose.box.w / 2) * scale).top(ground - (pose.box.y + pose.box.h) * scale).w(pose.w * scale).h(pose.h * scale)
          .opacity(inBall ? 0 : 1))
        .when(!!(v.trainer && v.sentOut && now - v.sentOut.at < SEND_OPEN + 500), (el) => el.child(this.sendOutFx(v, mid, ground, headY, stripScale, now)))
        .when(!!(v.pick.shiny && !v.trainer && v.start && now - v.start < 1300), (el) => el.children(SHINY_IN.filter((d) => now - v.start >= d).map((d, k) => {
          const id = `shiny-in-${v.id}-${k}`;
          return fxBurst(id, SHINY_STYLE, 0.75, mid + (k ? 8 : -6) * scale, Math.round((headY + ground) / 2) - (k ? 8 : 0), this.fxFirst(id), (v.start + k) % 9973);
        })))
        // A trainer walks in behind its Pokémon; stopped, it stands there.
        .when(!!v.trainer, (el) => {
          const tx = mid - (v.dir === "r" ? 1 : -1) * this.trainerGap(v, scale);
          const throwing = !!(v.sentOut && now - v.sentOut.at < SEND_OPEN + 200); // its ball just thrown
          const f = this.trainerFigure(v, tx, ground, halt ? (halt.face ?? (v.dir === "r" ? "R" : "L")) : v.dir === "r" ? "R" : "L", !halt, stripScale, throwing);
          const b = this.trainerBalls(v, tx, ground, stripScale); // its team (walking in too: always there)
          // It won that one: its words, a moment.
          const size = cheering && this.trainerSize(v, stripScale);
          // (Kept left of the corner buttons: this box sits at left - mid on the strip.)
          const said = size && div().absolute().left(Math.min(tx - 80, this.width - CORNER_W - 160 - (left - mid))).top(Math.max(2, ground - size.h - 30)).w(160).flex().justify_center()
            .child(div().px(7).h(18).rounded(9).bg("#ffffff").flex().items_center().text_size(10.5).font_semibold().text_color("#202020").child(`“${wonSay(v.trainer)}”`));
          return f ? el.child(f).when(!!b, (e2) => e2.child(b)).when(!!said, (e2) => e2.child(said)) : el;
        })
        // Its act's icon: a balloon centred over its head (as yours'), an emoji beside it.
        // A balloon over its head; while the corner's line shows ("… appeared!", at the strip's
        // top) kept below it; no room over its head, beside it (pushed down, it sat on its face).
        .when(!!actIcon, (el) => el.child(EMOTE_OF[actIcon]
          ? (() => {
            const pill = !v.leg && !v.trainer?.rival && now - (v.start ?? 0) < APPEAR_MS;
            const over = Math.round(ground - pose.box.h * scale - 24), floor = pill ? 22 : 2;
            // Facing the way it faces (stopped: its face; walking: its way), ahead of its head; no room
            // over it, beside it on that side, its tail pointing back at it.
            const faceR = halt?.face ? halt.face === "R" : v.dir === "r";
            return over >= floor
              ? div().absolute().left(Math.round(mid - EMOTE_PX / 2 + (faceR ? BALLOON_AHEAD : -BALLOON_AHEAD))).top(over).child(balloon(EMOTE_OF[actIcon], faceR))
              : div().absolute().left(Math.round(faceR ? mid + (pose.box.w / 2) * scale - 4 : mid - (pose.box.w / 2) * scale - EMOTE_PX + 4)).top(Math.round(Math.max(floor, ground - pose.box.h * scale - 4))).child(balloon(EMOTE_OF[actIcon], faceR));
          })()
          : div().absolute().left(Math.round(mid + (pose.box.w / 2) * scale - 2)).top(Math.round(Math.max(2, ground - pose.box.h * scale - 14))).text_size(13).font_bold().text_color(t.foreground).child(actIcon)))
        // An Alpha: a name tag under its feet as the herd's have: α and its species.
        .when(!!v.pick.alpha, (el) => el.child(h_flex().absolute().left(0).w(sw).top(ground + 6).justify_center()
          .child(h_flex().h(LABEL_H).px(5).gap(4).rounded(4).items_center().bg(t.chrome)
            .child(alphaTag())
            .child(div().text_size(10.5).text_color(v.pick.shadow ? "#c08aff" : t.muted).child(`${v.pick.shadow ? "Shadow " : ""}${fullName(v.pick.dex, v.pick.form)}`)))))
        // An XXL or XXS that would be its species' biggest or smallest yet: that, under its feet.
        // Any other's size is only in the Box.
        .when(!v.pick.alpha && !!(v.sizeTag ??= recordSize(pokedex().sizes, v.pick) ?? ""), (el) => el.child(h_flex().absolute().left(0).w(sw).top(ground + 6).justify_center()
          .child(div().h(LABEL_H).px(5).rounded(4).flex().items_center().bg("#000000b0").text_size(10.5).font_bold().text_color("#ffd23f").child(`${v.sizeTag} · ${v.sizeTag === "XXL" ? "biggest" : "smallest"} yet`))))
        .when(hp < 1, (el) => el.child(hpBar(mid)))
        .when(!!v.pick.status, (el) => el.child(statusTag(mid, headY - 6, v.pick.status)))) // (its status from a fight, kept as it walks on: easier to catch)
      // Hover: what it is; a click: its gift (once), then a ball, if you have one.
      .child(div().id(`visitor-hit-${v.id}-${leg}`).absolute().left(hit.left).top(hit.top).w(hit.w).h(hit.h).cursor_pointer()
        // Hovered (it walks under the pointer, so hover comes and goes): its tag stays up while
        // the pointer is on it and 2.5 s after, for this visitor only.
        .on_hover((h, cx) => { this.visitorHover = { id: v.id, until: h ? Infinity : Date.now() + 2500 }; cx.notify(); })
        // Right-click: the next ball to throw (Auto, then each kind you have).
        .on_mouse_down("right", (_e, cx) => {
          cx.stop_propagation();
          const items = bag().items;
          const ways = [null, ...BALLS.filter((id) => items[id])];
          const cur = ways.indexOf(BALLS.includes(shared(BALL_KEY)) && items[shared(BALL_KEY)] ? shared(BALL_KEY) : null);
          setShared(BALL_KEY, ways[(cur + 1) % ways.length]);
          this.ballSwitched = Date.now();
          cx.notify();
        })
        .on_click((_e, cx) => {
          if (!v.gift) {
            const g = visitorGift();
            v.gift = g.id;
            v.giftN = g.n * (v.pick.alpha ? 2 : 1); // an Alpha leaves twice as much
            v.giftAt = Date.now();
            saveBag(addItem(bag(), g.id, v.giftN));
            research("gift");
            if (v.purse) v.paid = earn("purse", v.purse);
          } else if (Date.now() - v.giftAt > 800) this.throwAt(v);
          cx.notify();
        }))
      // Every visitor carries a gift: 🎁 over its head, pulsing, until you click it; then what it
      // left; then a ball to throw. A legendary one glows.
      .when(!!v.pick.legend, (el) => el.child(div().absolute().left(mid - 9).top(Math.max(2, headY - 34)).text_size(12)
        .child("✦")))
      // Over its head, side by side and centred: the gift (🎁, then what it left: "×3" for a few)
      // and its purse ("₽25", then "+₽25" once taken). One row, so neither covers the other.
      .when(showGift, (el) => el.child(h_flex().absolute().left(0).w(sw).top(Math.max(2, headY - 18)).h(18).justify_center().items_center().gap(4)
        .child(div().text_size(13)
          
          .child(v.gift ? h_flex().items_center().gap(1).child(this.itemMark(v.gift, 18)).when((v.giftN ?? 1) > 1, (e2) => e2.child(div().text_size(10).font_semibold().text_color("#ffffff").child(`×${v.giftN}`))) : "🎁"))
        .when(!v.gift ? v.purse > 0 : v.paid > 0, (e2) => e2.child(div().h(14).px(3).rounded(3).flex().items_center()
          .bg("#00000055").text_size(10).font_semibold().text_color(v.pick.legend || v.purse >= 60 ? "#f2c94c" : "#ffffff")
          .child(v.gift ? `+${money(v.paid)}` : money(v.purse))))))
      .when(!!ball, (el) => el.child(div().absolute().left(mid - 8).top(Math.max(2, headY - 18))
        
        .child(this.itemMark(ball, 18)))));
    // Where a tag under it goes (`tagW` wide): centred under it, in the strip; a trainer's kept off
    // the trainer's side, so its balls (under its feet) always show: a tag over them hid how many
    // it had left.
    const tagLeft = (tagW) => {
      const centred = Math.max(4, Math.min(this.width - tagW - 6, v.x - tagW / 2));
      if (!v.trainer) return centred;
      const tx = v.x + (v.dir === "r" ? -1 : 1) * this.trainerGap(v, scale), half = (this.trainerSize(v, stripScale)?.w ?? 30) / 2 + 6;
      return tx > v.x ? Math.max(4, Math.min(centred, tx - half - tagW)) : Math.min(this.width - tagW - 6, Math.max(centred, tx + half));
    };
    // The Rival's entrance (once a visit, RIVAL_INTRO_MS): two bars sweep across the strip (its
    // colours, red and black), its challenge in the middle, then its words by it.
    const intro = v.trainer?.rival && v.trainer.introAt ? now - v.trainer.introAt : -1;
    if (intro >= 0 && intro < RIVAL_INTRO_MS) {
      const key = `rival-in-${v.id}`, f = this.fxFirst(key), mid = Math.round(ground / 2);
      for (const [k, color, y, hh] of [[0, "#c8402a", mid - 14, 10], [1, "#1a1a1a", mid - 4, 14], [2, "#c8402a", mid + 10, 6]]) {
        root.child(fxOnce(`${key}-bar${k}`, f, { x: this.width + 60, y, w: 120, h: hh, o: 0.9 }, { x: this.width / 2, y, w: this.width + 40, h: hh, o: intro < 900 ? 0.85 : 0 }, 450 + k * 90, (el) => el.rounded(2).bg(color)));
      }
      if (intro >= 250 && intro < RIVAL_INTRO_MS - 300) {
        const [w, l] = v.trainer.record ?? [0, 0];
        root.child(h_flex().id(`${key}-say`).absolute().left(0).w(this.width).top(Math.max(2, mid - 12)).justify_center()
          .child(div().px(10).h(24).rounded(6).bg("#1a1a1ae6").border_1().border_color("#c8402a").flex().items_center().gap(6)
            .child(div().text_size(12).font_bold().text_color("#ff6a4a").child("RIVAL"))
            .child(div().text_size(12).font_semibold().text_color("#ffffff").child(`${v.trainer.name} wants to battle!`))
            .when(w + l > 0, (el) => el.child(div().text_size(11).text_color("#c8ccd4").child(`you ${w}–${l}`)))));
      }
    }
    // Its words as it arrives, by it, after the challenge (kept left of the corner's buttons).
    if (v.trainer?.rival && v.trainer.greet && intro >= RIVAL_INTRO_MS - 300 && intro < RIVAL_INTRO_MS + 4500 && !v.fight) {
      const tx = (v.x ?? v.from) + this.trainerGap(v, scale), size = this.trainerSize(v, stripScale);
      root.child(div().absolute().left(Math.max(4, Math.min(this.width - CORNER_W - 260, tx - 130))).top(Math.max(2, ground - (size?.h ?? 40) - 26)).w(260).flex().justify_center()
        .child(div().px(7).h(18).rounded(9).bg("#ffffff").flex().items_center().text_size(10.5).font_semibold().text_color("#202020").child(`“${v.trainer.greet}”`)));
    }
    // A trainer's next Pokémon out: "Hiker Ben sent out Golem!" under it a moment.
    if (v.sentOut && now - v.sentOut.at < 2500 && v.trainer) {
      const tagW = 300;
      root.child(div().id(`visitor-tag-${v.id}`).absolute().left(tagLeft(tagW)).top(ground + 6).w(tagW).h(LABEL_H)
        .flex().items_center().justify_center().rounded(4).bg(t.chrome).text_size(10.5).font_semibold().text_color(t.foreground)
        .child(`${v.trainer.title} ${v.trainer.name} sent out ${((x) => fullName(x.dex, x.form ?? undefined))(illusionLook(v) ?? v.pick)}!`)); // (Illusion: as its team's last)
      return;
    }
    const broke = v.broke && now - v.broke < 2500;
    const hovered = this.visitorHover?.id === v.id && now < this.visitorHover.until;
    // Not once it's walked off the strip (its tag stuck at the edge, saying "click it").
    const onStrip = v.x >= 0 && v.x <= this.width;
    if (onStrip && (hovered || broke || now - (this.ballSwitched ?? 0) < 1500)) {
      const tagW = Math.min(420, this.width - 12); // never past a narrow strip's edges
      const what = v.trainer ? `${v.trainer.title} ${v.trainer.name}'s ${((x) => fullName(x.dex, x.form ?? undefined))(((v.abil?.idx ?? -1) === v.trainer.idx ? v.abil?.w?.illusion : illusionLook(v)) ?? v.pick)}` : `${v.pick.legend ? "A legendary" : v.pick.alpha ? (v.pick.shadow ? "A Shadow Alpha" : "An Alpha") : "A wild"} ${v.pick.shiny ? "✨ " : ""}${fullName(v.pick.dex, v.pick.form)}${v.pick.gender ? ` ${genderMark(v.pick.gender)}` : ""}`;
      const rec = v.trainer?.rival ? loadRival(shared(RIVAL_KEY)) : null;
      const tail = rec ? ` · ${v.trainer.idx + 1} of ${v.trainer.team.length} · you ${rec.wins}–${rec.losses} · ${v.trainer.lives} of yours to go down before it wins · a switch costs a free hit · ${v.trainer.potions ?? 0} Potion${v.trainer.potions === 1 ? "" : "s"}`
        : v.trainer ? ` · ${v.trainer.idx + 1} of ${v.trainer.team.length}: drag one of yours onto it to battle · a switch or an item costs a free hit`
        : broke ? " broke free!"
        : !v.gift ? `: click it${v.purse ? ` (${money(v.purse)} and a gift)` : ""}`
        : now - v.giftAt < 2500 ? ` left you ${(v.giftN ?? 1) > 1 ? `${v.giftN} ${ITEMS[v.gift].name}s` : `${/^[AEIOU]/.test(ITEMS[v.gift].name) ? "an" : "a"} ${ITEMS[v.gift].name}`}${v.paid ? ` and ${money(v.paid)}` : ""}`
        : ball ? `: click to throw ${an(ITEMS[ball].name)}${shared(BALL_KEY) === ball ? "" : " (Auto)"}${baitNow ? ` + ${ITEMS[baitNow].name}` : ""}, ${rate}% to catch${v.pick.legend ? ` · ${LEGEND_THROWS - (v.throws ?? 0)} balls before it runs away` : ""}`
        : ": no Poké Balls (the Shop has them)";
      root.child(div().id(`visitor-tag-${v.id}`).absolute().left(tagLeft(tagW)).top(ground + 6).w(tagW).h(LABEL_H)
        .flex().items_center().justify_center().overflow_hidden().rounded(4).bg(t.chrome).text_size(10.5).text_color(t.foreground)
        .child(sparkled(`${what}${hp < 1 ? ` · HP ${Math.round(hp * 100)}%` : ""}${tail}`)));
    }
  }

  // An icon beside its head for a few seconds: a find, a heart, a berry eaten.
  // `item`: an item's id, drawn as its sprite (once downloaded) instead of the emoji.
  note(m, icon, now, ms = 5000, item = null) {
    m.note = { icon, until: now + ms, ...(item ? { item } : {}) };
  }

  // An item's look on the strip: its sprite once it's in, else its emoji (size px).
  // Choose moves (Settings): against a trainer, yours' turn waits on you: its moves as chips over it
  // (moveChooser) for CHOOSE_MS, the exchange then with the one picked (`drop.move`), or the AI's.
  // Not when it can't move anyway: switched in with the one before still up, an item's turn, resting.
  // FIGHTING_KEY, as it stands now (written when it changes).
  syncFighting(list) {
    const v = this.visitor, tr = v?.trainer;
    const addr = tr?.fought && tr.fighter && !v.fainted && !tr.beaten && !tr.leaving && !tr.won ? tr.fighter : null;
    const pane = addr ? list.find((a) => a.address === addr)?.pane ?? null : null;
    const sig = pane ? `${v.id}|${pane}` : "";
    if (sig === this.fightingSig) return;
    this.fightingSig = sig;
    setShared(FIGHTING_KEY, pane ? { id: v.id, pane } : null);
  }
  // A heal on the one fighting not yet paid for with its turn (TRAINER_HEALS_KEY newer than the
  // last paid): the next exchange is that turn, however it comes (Choose moves too).
  healUnpaid(v, now) {
    const h = v?.trainer ? shared(TRAINER_HEALS_KEY) : null;
    return !!h && h.id === v.id && (h.at ?? 0) > (v.trainer.itemPaid ?? 0) && now - h.at < ITEM_TURN_FRESH;
  }
  askMove(drop, ids, now) {
    const v = this.visitor, tr = v?.trainer;
    if (!tr || tr.beaten || tr.leaving || drop.manual || drop.item || this.healUnpaid(v, now) || !this.leader || !settingsNow().chooseMoves) return false;
    if (v.abil?.own === drop.addr && (v.abil.o?.recharge || forcedMove(v.abil.o))) return false; // (resting after Giga Impact, held to Outrage: no move to choose)
    const dm = this.mons[drop.addr], pk = ids[drop.addr];
    if (!dm || !pk || now < (dm.restUntil ?? 0)) return false;
    const before = v.abil && v.abil.own !== drop.addr ? this.mons[v.abil.own] : null;
    if (before && (v.abil.o?.hp ?? 1) > 0.001 && (ownHp(before, now) ?? 0) > 0.001) return false;
    // (Mega Evolved for the fight, as the exchange reckons it: its Mega's moves.)
    const mega = megaShown(pk, "working");
    const key = fighterKey(pk.dex, { form: pk.form, mega: mega ? (megaForm(pk.dex, pk.megaKind)?.kind ?? "") : null }), wildKey = fighterKey(v.pick.dex, { form: v.pick.form });
    const lock = v.abil?.own === drop.addr ? lockOf(v.abil.o) : null, last = v.abil?.own === drop.addr ? v.abil.o?.last : null;
    // (Gigaton Hammer, Blood Moon: not offered the turn after it was used, moves.js NO_REPEAT; all of them if that left none.)
    // (Its form now, Imposter's the other's moves; theirs as it's shown: its form's types, Illusion's.)
    const inNow = v.abil?.own === drop.addr ? v.abil.o : null, wNow = v.abil?.w && (v.abil.idx ?? -1) === (v.trainer?.idx ?? -1) ? v.abil.w : null;
    const seenKey = wNow?.illusion ? wNow.illusion.dex : keyNow(wNow, wildKey);
    // (Its move disabled, Cursed Body's: not offered; nothing left, no choice: it Struggles, as the games.)
    const known = (inNow?.moves ? movesetOf(keyNow(inNow, key), inNow.moves) : movesetOf(key, chosenFor(pk, key))).filter((m) => (!lock || m.name === lock) && m.name !== inNow?.disabled?.move), fresh = known.filter((m) => !(NO_REPEAT.has(m.name) && m.name === last));
    const set = fresh.length ? fresh : known;
    if (!set.length) return false;
    tr.choosing = { addr: drop.addr, at: now, until: now + CHOOSE_MS, drop: { ...drop }, moves: set.map((m) => ({ name: m.name, type: m.type, physical: m.physical, status: !!m.status, eff: m.status ? 1 : v.abil?.w && knownImmune(v.abil.w, m, slotsOf(v.pick.dex, v.pick.form)) ? 0 : effectOn(m.type, seenKey) })) }; // (×0 too for an ability it's shown: Levitate)
    tr.nextAt = null;
    // It's the one fighting from now: it steps off to its battle's spot (fightGap: as the exchange
    // would), and stays there while you choose (it walked off on the first; then it stood on it).
    tr.fighter = drop.addr;
    const spot = wildSpot(dm.x, v.x, EDGE, Math.max(EDGE, this.width - EDGE), fightGap(this.drawnWidth(pk, "working"), this.drawnWidth(v.pick, "idle")));
    if (Math.abs(spot - dm.x) >= 1) { clearWalk(dm); dm.from = dm.x; dm.target = spot; dm.start = now; dm.dur = 300; dm.moving = true; dm.backstep = true; }
    dm.pauseUntil = Math.max(dm.pauseUntil ?? 0, now + CHOOSE_MS + 2000);
    dm.dir = v.x > spot ? "r" : "l";
    return true;
  }
  // The chips over yours while it waits on you (Choose moves): each move in its type's colour, how
  // well it'd do (×2, ×½, ×0), a bar running out; a click picks it.
  // A thin bar along the strip's top (the sky over their heads), over yours: "Your move", its four
  // (type, kind, power, ×2 / ×½ / ×0), its seconds and a line running out. (A panel beside yours
  // covered a big one, Charizard by the trainer; drawn over the trainer's, the chips were under them.)
  moveChooser(v, ch, now, x, ground) {
    const W = 470, H = 24;
    const tag = (e) => (e >= 4 ? "×4" : e >= 2 ? "×2" : e === 0 ? "×0" : e < 1 ? "×½" : "");
    const tagColor = (e) => (e >= 2 ? "#7dffa0" : e === 0 ? "#ff6b6b" : e < 1 ? "#ffb86b" : "#ffffff");
    const left = clamp(x - W / 2, 4, Math.max(4, this.width - W - 60)); // (clear of ☰ and 🔊 at the right)
    const btn = (m, i) => h_flex().id(`choose-move-${i}`).h(20).gap(4).px(5).rounded(5).items_center().flex_none()
      .bg(TYPE_COLOR[m.type] ?? "#888888").cursor_pointer().border_1().border_color(ch.chosen === m.name ? "#ffffff" : "#00000066")
      .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); ch.chosen = m.name; ch.until = Math.min(ch.until, Date.now()); cx.notify(); })
      .child(div().px(2).h(11).rounded(2).flex().items_center().flex_none().bg("#00000055").text_size(7.5).font_bold().text_color("#ffffff").child(m.status ? "UP" : m.physical ? "PHY" : "SPE"))
      .child(div().text_size(10.5).font_semibold().text_color(typeText(m.type)).child(m.name))
      .when(!!tag(m.eff), (el) => el.child(div().px(2).rounded(2).bg("#000000aa").text_size(9).font_bold().text_color(tagColor(m.eff)).child(tag(m.eff))));
    return v_flex().id(`chooser-${ch.at}`).absolute().left(Math.round(left)).top(2).w(W).gap(1)
      .child(h_flex().h(H).gap(4).px(5).rounded(6).items_center().bg("#141414e0")
        .child(div().flex_none().text_size(10).font_semibold().text_color("#ffd23f").child("Your move"))
        .children(ch.moves.map((m, i) => btn(m, i)))
        .child(div().flex_1())
        .child(div().flex_none().text_size(9.5).text_color("#bbbbbb").child(`${Math.max(0, Math.ceil((ch.until - now) / 1000))}s`)))
      // (Its length as time is left, drawn each quarter second: a transition set on its first frame
      // never ran when the bar came back, dropped again on its Pokémon.)
      .child(div().h(2).rounded(1).bg("#ffd23f").w(Math.round(W * clamp((ch.until - now) / CHOOSE_MS, 0, 1))));
  }


  // The sidebar's card asked for one (Pokémon Sidebar: its held item clicked, or its right-click
  // menu; shared CARD_OPEN_KEY { address, kind, at }): its card in the Box, its menu, or the
  // picker. Once, by the counting strip.
  cardAsked() {
    const ask = shared(CARD_OPEN_KEY);
    if (!ask?.at || ask.at <= (this.cardSeen ?? 0)) return;
    this.cardSeen = ask.at;
    if (Date.now() - ask.at > 10000) return; // (an old one, from before a reload)
    const list = herdAgents(), a = list.find((x) => x.address === ask.address);
    if (!a?.pane) return;
    // `kind`: "box" (its card in the Box), "mon" (its menu: items, moves…), "pick" (another Pokémon).
    const pick = assignAll(list).ids[a.address], tag = tagOf(a, tabsById());
    if (ask.kind === "mon" && pick) openMon(a.pane, pick, tag);
    else if (ask.kind === "pick") this.openPicker(a, pick, tag);
    else openBag("box", a.pane);
  }
  // A hover over one (its line, one waiting in the Box…) says what it is, as its card does: a card
  // over the rest (HoverCard: drawn in a layer above, the layout untouched; an inline panel grew the
  // card under the pointer, and scrolling jittered). `slot`: a saved one's (its own ability, its
  // chosen moves); none: its kind's.
  hovers(el, zone, pick, slot = null) {
    return this.lazyHover(el, `hc-${zone}-${slot ?? entryKey(pick)}`, () => this.infoCard(pick, slot, theme()));
  }
  // A hover card's content built for the ONE thing under the pointer, not for all of them. A
  // HoverCard's `content` is an element built in this render (the kit takes no function), so every
  // card on screen was built every render: a swap row, a Box or a move list of a hundred chips
  // built a hundred cards (stats, moves) and the view was "interrupted" mid-render. Each keeps its
  // HoverCard (the tree the same whether hovered or not: it opens as before, after HOVER_OPEN), but
  // with an empty content till the pointer enters it (`on_hover`: remembered, a redraw well before
  // it opens); not forgotten on leaving, as the pointer leaves it to reach the card.
  lazyHover(el, key, build) {
    const tracked = el.on_hover((on, cx) => {
      if (on && this.hoverKey !== key) { this.hoverKey = key; cx.notify(); }
    });
    return HoverCard.new(key).anchor("bottom_left").open_delay(HOVER_OPEN).close_delay(HOVER_CLOSE)
      .trigger(tracked).content(this.hoverKey === key ? build() : div());
  }
  infoCard(p, slot, t) {
    const k = fighterKey(p.dex, p.form ? { form: p.form } : {});
    const st = statsFull(k), phys = st[1] >= st[3];
    const set = movesetOf(k, slot ? chosenFor(p, k) : null);
    const chip = (m) => h_flex().h(17).px(5).gap(3).rounded(4).items_center().flex_none().bg(TYPE_COLOR[m.type])
      .child(div().text_size(7.5).font_bold().px(2).bg("#00000047").rounded(2).text_color("#ffffff").child(m.status ? "UP" : m.physical ? "PHY" : "SPE"))
      .child(div().text_size(10).font_semibold().text_color(typeText(m.type)).child(`${m.name}${m.status ? "" : ` ${powerText(m.name)}`}`));
    return v_flex().w(340).gap(4).p(8).rounded(8).border_1().border_color(t.accent).bg(t.popover)
      .child(h_flex().gap(6).items_center().flex_wrap()
        .child(div().text_size(12).font_semibold().text_color(t.foreground).child(sparkled(`${p.shiny ? "✨ " : ""}${slot ? nameFor(p) : fullName(p.dex, p.form)}`)))
        .children((slot ? heldTypes(p, k, slot) : typesOf(k)).map((ty) => div().flex_none().h(15).px(5).rounded(4).flex().items_center().bg(TYPE_COLOR[ty]).text_size(9.5).font_bold().text_color(typeText(ty)).child(typeLabel(ty))))
        .when(!!slot && (!!plateType(p.held) || p.held === LEGEND_PLATE) && abilityOf(p, slot) === "multitype", (el) => el.child(div().text_size(10.5).text_color(t.dim).child(`(${PLATE_NAMES[p.held] ?? "Legend Plate"})`)))
        .child(div().text_size(10.5).text_color(t.dim).child(`${phys ? "Physical" : "Special"} side: Atk ${st[1]} · Sp. Atk ${st[3]}`)))
      .child(div().text_size(11).text_color(t.muted).child(slot ? abilLine(p, slot) : `Abilities: ${speciesAbils(p.dex, p.form ?? null)}`))
      .child(statsBlock(k, slot ? p : null, t, 170))
      .child(h_flex().gap(3).flex_wrap().children(set.map(chip)))
      .when(!!(slot && p.held), (el) => el.child(h_flex().gap(4).items_center().text_size(10.5).text_color(t.muted).child("Holds").child(this.itemMark(p.held, 14)).child(ITEMS[p.held]?.name ?? "")));
  }
  // A move hovered (its chip, where moves are chosen): its facts, as the games' move info, a card
  // over the rest (as `hovers`).
  hoversMove(el, zone, m, key) {
    return this.lazyHover(el, `hm-${zone}-${m.name}`, () => this.moveCard(m, key, theme()));
  }
  moveCard(m, key, t) {
    return v_flex().w(360).gap(2).p(8).rounded(8).border_1().border_color(t.accent).bg(t.popover)
      .child(h_flex().gap(6).items_center()
        .child(div().flex_none().h(15).px(5).rounded(4).flex().items_center().bg(TYPE_COLOR[m.type]).text_size(9.5).font_bold().text_color(typeText(m.type)).child(typeLabel(m.type)))
        .child(div().text_size(12).font_semibold().text_color(t.foreground).child(m.name)))
      .children(moveFacts(m, key).map((l) => div().text_size(11).text_color(t.muted).child(l)));
  }
  // An ability hovered: what it does (and if it does anything here), a card over the rest.
  hoversAbil(el, id, k) {
    return this.lazyHover(el, `ha-${id}`, () => {
      const t = theme();
      return v_flex().w(320).gap(2).p(8).rounded(8).border_1().border_color(t.accent).bg(t.popover)
        .child(div().text_size(12).font_semibold().text_color(t.foreground).child(abilityName(k)))
        .child(div().text_size(11).text_color(t.muted).child(`${abilityText(k)}${works(k) ? "" : " (No effect here.)"}`));
    });
  }
  itemMark(id, size) {
    const art = ITEMS[id]?.art;
    if (art && !ART_READY.has(art) && !ART_ASKED.has(art)) {
      ART_ASKED.add(art);
      ensureArt(art).then(() => ART_READY.add(art)).catch(() => null);
    }
    return art && ART_READY.has(art) ? image(artPath(art)).size(size).flex_none() : div().child(ITEMS[id]?.icon ?? "");
  }

  // Friendship and Pickup, each tick. Waiting on you: after HUNGRY_MS it's hungry (a heart down);
  // answered within QUICK_MS, a heart up; answered when hungry, it eats a Berry from the Bag if
  // there is one (a heart back). Idle (its agent not working nor waiting): now and then it finds
  // an item (items.js pickup) for the Bag.
  care(a, m, now) {
    // Fed a Berry (the Bag, the Box: HP_KEY kept higher than it has): it heals, 💚.
    const kept = a.pane && shared(HP_KEY)?.[a.pane];
    // Revived (kept newer than its faint, no rest in it): up at once, 💊.
    if (kept && now < (m.restUntil ?? 0) && kept.at > (m.faintAt ?? 0) && !(kept.rest > now)) {
      m.restUntil = 0;
      m.hp = 0; m.hpAt = kept.at - 1;
      this.note(m, "💊", now, 2500);
    }
    if (kept && kept.at > (m.hpAt ?? 0) && now >= (m.restUntil ?? 0)) {
      const before = ownHp(m, now);
      m.hp = kept.hp;
      m.hpAt = kept.at;
      if (ownHp(m, now) > before + 0.01) { m.hpLost = { prev: before, at: now }; this.note(m, "💚", now, 2500); }
    }
    if (!this.leader) { if (m.note && now >= m.note.until) m.note = null; return; } // another strip counts
    // Hunger, Berries and quick-answer hearts are for agents with a pane (a sub-agent's Pokémon
    // is its agent's, younger: it has no friendship of its own to feed).
    if (!a.pane) { m.blockedAt = undefined; m.hungry = false; }
    else if (a.status === "blocked") {
      m.blockedAt ??= now;
      // Leftovers: never hungry, however long its agent waits.
      if (!m.hungry && now - m.blockedAt >= HUNGRY_MS && savedPicks()[a.pane]?.held !== "leftovers") {
        m.hungry = true;
        updatePick(a.pane, (p) => withFriend(p, FRIEND.hungry));
      }
    } else if (m.blockedAt !== undefined) {
      if (m.hungry) {
        if (bag().items.berry) {
          saveBag(addItem(bag(), "berry", -1));
          updatePick(a.pane, (p) => withFriend(p, FRIEND.meal));
          this.note(m, ITEMS.berry.icon, now, 5000, "berry");
          research("berry");
        }
      } else if (now - m.blockedAt < QUICK_MS && now - (petAt[a.pane] ?? 0) > PET_MS / 3) {
        petAt[a.pane] = now;
        if (updatePick(a.pane, (p) => withFriend(p, FRIEND.quick))) this.note(m, "💗", now);
        research("quick");
      }
      m.blockedAt = undefined;
      m.hungry = false;
    }
    // An Amulet Coin: finds come twice as often. Its ability Pickup (or Honey Gather): a third
    // sooner, as the games' Pickup finds things where others don't; Honey Gather's often Honey.
    const ab = a.pane ? abilityOf(savedPicks()[a.pane] ?? {}, a.pane) : "";
    const every = () => (pickupDelay() * perkNow().pickup * (ab === "pickup" || ab === "honey-gather" ? 2 / 3 : 1)) / (a.pane && savedPicks()[a.pane]?.held === "amulet-coin" ? 2 : 1); // (the Rainbow Badge: a fifth sooner)
    m.pickupAt ??= now + every();
    if (now >= m.pickupAt) {
      m.pickupAt = now + every();
      if (a.status !== "working" && a.status !== "blocked" && settingsNow().pickup) {
        const id = ab === "honey-gather" && Math.random() < 0.5 ? "honey" : pickup();
        saveBag(addItem(bag(), id));
        this.note(m, ITEMS[id].icon, now, 8000, id);
      }
    }
    if (m.note && now >= m.note.until) m.note = null;
  }

  // Rows: grows or shrinks this block to hold them (props.block names it, default the mod id).
  fitHeight(g) {
    const want = g.rows * g.rowH;
    if (want === this.asked) return;
    this.asked = want;
    run("layout.resize", { id: props()?.block ?? MOD, px: want });
  }

  tick(cx) {
    const now = Date.now();
    this.devCx = cx; dev?.tick?.(this, devApi, now); // dev.js, on this machine only
    const list = herdAgents();
    const tabs = tabsById();
    // One strip counts (jobs, finds, hunger, Berries, gifts, new agents' Pokémon): the leader.
    this.me ??= `${now}-${Math.random().toString(36).slice(2, 8)}`;
    this.leader = leaderOf(COPIES, this.me, now, 3000, !!this.sized);
    this.lanRoom(now, cx); // a friend's battle asked for in the Box: its room on the relay
    // A new player (no Pokémon saved yet, the first time): their agents as cards in the sidebar.
    if (this.leader && !shared(CARDS_KEY)) {
      setShared(CARDS_KEY, now);
      if (!Object.keys(savedPicks()).length) this.firstCards = now;
    }
    if (this.firstCards) this.defaultCards(now);
    if (this.leader && !this.firstCards && this.sidebarMod && !shared(MOVED_KEY)) this.moveToPokemonSidebar(now);
    if (this.leader && !this.paidBack) { this.paidBack = true; this.backPayOnce(); }
    const { ids: ids0, fresh, family } = assignAll(list, { write: this.leader });
    const ids = dev?.looks ? dev.looks(ids0) : ids0; // dev.js: one shown as another, for a demo
    if (this.leader && Object.keys(fresh).length) {
      // A new agent given a species raised before (the Box): that very Pokémon, moved over.
      const onScreen = new Set(list.map((a) => a.pane).filter(Boolean));
      const saved = savedPicks();
      const forget = [];
      for (const [pane, p] of Object.entries(fresh)) {
        const boxed = fromBox(p, saved, onScreen, pane);
        if (!boxed || forget.includes(boxed.slot)) continue;
        fresh[pane] = boxed.pick;
        ids[list.find((a) => a.pane === pane)?.address] = boxed.pick;
        forget.push(boxed.slot);
      }
      savePicks(fresh); // keeps new agents' Pokémon stable
      forgetPanes(forget);
    }
    if (this.leader) this.publishIcons(list, ids, cx); // agent-icons / agent-cards for the sidebar
    // Every 6 hours: is a newer version out (latestVersion reads GitHub once a day at most)? Then,
    // Settings → Updates → Update by itself, install it (one window does: the counting one).
    if (this.leader && now - (this.latestAt ?? now - 6 * 3600000 + 60000) >= 6 * 3600000) {
      this.latestAt = now;
      cx.spawn(async (cx) => {
        try { this.latest = await latestVersion(); } catch {}
        this.autoUpdate();
        cx.notify();
      });
    }
    // Once a minute: the Pokédex has seen the herd; a new day's Research is drawn (yesterday summed up).
    if (this.leader && now - (this.dexAt ?? 0) > 60000) {
      this.dexAt = now;
      const seen = withSeen(pokedex(), Object.values(ids).map((p) => p.dex));
      if (seen) saveDex(seen);
      // Caught ones that evolved since (with an agent or in the Box): their new species caught too.
      const evolved = withEvolved(pokedex(), Object.values(savedPicks()));
      if (evolved) { saveDex(evolved); payDexGoals(); }
      const day = dailyNow(now);
      if (shared(DAILY_KEY)?.day !== day.day) setShared(DAILY_KEY, day);
    }
    if (this.magick) {
      for (const a of list) {
        const p = ids[a.address];
        this.want(p, cx);
        if (megaShown(p, this.megaStatus(a))) this.want(p, cx, true); // its Mega, fetched when first needed
      }
    }

    const g = this.grid(list.length);
    if (g) this.fitHeight(g);
    if (!this.sized) return; // placing them in a guessed width would pile them at the edge
    let changed = false;
    // Shop boosts on now (items.js), for the whole herd.
    const boosts = loadBoosts(shared(BOOSTS_KEY), now);
    // A Festival Ticket just used: everyone celebrates under the fireworks.
    const fest = shared(FESTIVAL_KEY) ?? 0;
    const festNew = this.festSeen !== undefined && fest > this.festSeen && now - fest < 10000;
    this.festSeen = fest;
    if (now - fest < FESTIVAL_MS) changed = true;
    if (this.resume) { this.resume = false; changed = true; } // after a gap: walk on (renderStrip)
    if (this.autoUpdating) changed = true; // its progress on the pill, while it updates by itself
    const live = new Set();
    // Where the resting others on agent i's row are, or are headed (read live, so one move frees
    // the next). Working ones are left out: they keep walking, so nobody makes room for them.
    const rowAt = (b, j) => (g ? Math.min(this.mons[b.address]?.row ?? j % g.rows, g.rows - 1) : 0);
    const othersOnRow = (i) => list
      .filter((b, j) => j !== i && this.mons[b.address] && this.mons[b.address].mood !== "working" && rowAt(b, j) === rowAt(list[i], i))
      .map((b) => { const o = this.mons[b.address]; return o.moving ? o.target : o.x; });
    const rowCounts = [];
    list.forEach((b, j) => { const r = rowAt(b, j); rowCounts[r] = (rowCounts[r] ?? 0) + 1; });
    const hiFor = (w) => Math.max(EDGE, w - EDGE);
    const walk = (m, target, speed) => {
      // Already there: no walk (a zero-length walk would divide 0 by 0 and lose the Pokémon).
      if (!(Math.abs(target - m.x) >= 1)) return;
      if (this.tired) speed *= 0.6;
      if (boosts["x-speed"]) speed *= 1.6;
      m.from = m.x;
      m.target = target;
      m.dir = target > m.x ? "r" : "l";
      m.start = now;
      m.dur = (Math.abs(target - m.x) / speed) * 1000;
      m.moving = true;
    };
    // The clock: night makes them sleep sooner; with Scenery on, the season gives idle ones
    // something to react to (the season it mostly is now).
    const date = new Date(now);
    const after = sleepAfter(nightness(date.getHours() + date.getMinutes() / 60));
    const s = seasonAt(date);
    const season = props()?.background !== "plain" ? (s.t < 0.5 ? s.a : s.b) : null;
    // The weather: how long each agent waiting on you has waited (care() notes when it started).
    const waits = list.filter((a) => a.status === "blocked").map((a) => now - (this.mons[a.address]?.blockedAt ?? now));
    const weather = season !== null && settingsNow().weather ? weatherOf(waits) : "clear";
    if (weather !== this.weather) {
      // The rain stops (nobody waits on you any more): a rainbow, somewhere in the middle of the sky.
      if ((this.weather === "rain" || this.weather === "storm") && weather === "clear") this.rainbow = { at: now, x: rand(0.25, 0.75) };
      if (weather === "storm") { this.stormAt = now; cx.timer.after(260, (c) => c.notify()); } // its one flash, then gone
      this.weather = weather;
      changed = true;
    }
    if (this.rainbow && now - this.rainbow.at >= RAINBOW_MS) { this.rainbow = null; changed = true; }
    // Rivals: agents working in one folder at once (they may edit each other's files): ⚔️ over them.
    const rivals = rivalsOf(list, foldersNow());
    this.rivals = rivals;
    // Tired: the 5-hour window nearly used up (Usage Limits): slower steps, and working ones sweat.
    const tired = settingsNow().tired && (sessionUsed(shared("usage-limits.state")) ?? 0) >= TIRED_AT;
    if (tired !== !!this.tired) { this.tired = tired; changed = true; }
    // Campfire: at night, nobody working or waiting on you: a fire in the middle of each row and
    // the herd round it, each on its own side as it was, asleep and facing the fire.
    const camp = settingsNow().campfire && season !== null && nightness(date.getHours() + date.getMinutes() / 60) >= 0.5
      && list.length > 0 && list.every((a) => a.status !== "working" && a.status !== "blocked");
    if (camp !== !!this.campfire) {
      this.campfire = camp ? { n: -1 } : null;
      for (const m of Object.values(this.mons)) m.seat = undefined;
      changed = true;
    }
    const unseated = this.campfire && list.some((a) => this.mons[a.address] && this.mons[a.address].seat === undefined);
    if (this.campfire && (unseated || this.campfire.n !== list.length || this.campfire.w !== this.width) && hiFor(this.width) > EDGE) {
      // Seats, per row, given out left to right: again when an agent comes or goes, one turns
      // up without a seat (the strip had just started), or the strip changes width.
      this.campfire.n = list.length;
      this.campfire.w = this.width;
      const rows = g ? g.rows : 1;
      for (let r = 0; r < rows; r++) {
        const members = list.filter((a, j) => rowAt(a, j) === r && this.mons[a.address]).map((a) => this.mons[a.address]).sort((x, y) => x.x - y.x);
        const seats = campSeats(members.length, this.width / 2, CAMP_GAP, EDGE, hiFor(this.width));
        members.forEach((m, k) => { m.seat = seats[k]; });
      }
    }
    // Whose agent you just focused: that Pokémon wakes up and looks at you.
    const focus = focusEdge(this.lastFocus, list);
    this.lastFocus = focus.addr;
    // A raid on: the boss's spot (mid-strip, first row, BOSS_CLEAR each side) kept clear, so its
    // big sprite hides none of yours: none stops there, one standing there steps aside (dropped
    // on it to strike, one still goes in, and is thrown back out).
    const raidPh = settingsNow().raids ? raidPhase(loadRaid(shared(RAID_KEY)), now) : null;
    const bossZone = raidPh && raidPh !== "gone" ? { lo: this.width / 2 - BOSS_CLEAR * scaleOf(), hi: this.width / 2 + BOSS_CLEAR * scaleOf() } : null;
    // A trainer in its corner (waiting or battling, till it's beaten): its side of the strip, from a
    // battle's gap left of its Pokémon to the edge, kept clear on its row too, so the fight reads
    // on its own: only the one fighting it stays (and one you drop there to fight it).
    const tz = this.visitor;
    const fightZone = tz?.trainer?.waited && !tz.trainer.beaten && !tz.trainer.leaving && Number.isFinite(tz.x)
      ? { row: Math.min(tz.row ?? 0, (g ? g.rows : 1) - 1), lo: tz.x - MAX_GAP - 50 * scaleOf(), hi: this.width + OFF, fighter: tz.trainer.fighter } : null;
    // A friend's battle on: the middle of the first row is theirs (lanShow).
    const lanZone = this.lanShown && !["load", "gone"].includes(this.lanShown.step) ? { row: 0, lo: this.width / 2 - LAN_BAND, hi: this.width / 2 + LAN_BAND } : null;
    const zones = [bossZone && { ...bossZone, row: 0 }, fightZone, lanZone].filter(Boolean);
    // Where `x` (on `row`) steps to, out of any zone there: to the nearer side that's in the strip.
    const clearOf = (x, row = 0) => {
      for (const z of zones) {
        if (z.row !== row || x <= z.lo || x >= z.hi) continue;
        const left = z.lo - 6, right = z.hi + 6;
        const goLeft = right > this.width - EDGE || (left >= EDGE && x - z.lo < z.hi - x);
        return goLeft ? left : right;
      }
      return x;
    };
    const inZone = (m, row, addr) => zones.some((z) => z.row === row && m.x > z.lo && m.x < z.hi && z.fighter !== addr);
    // A walk on a row with a zone up keeps to the side of it it starts on (not through a raid
    // boss or a friend's battle to the far side: only the stop was kept clear before).
    const zoned = (row, addr) => zones.some((z) => z.row === row && z.fighter !== addr);
    const ownSide = (x, to, row, addr) => {
      for (const z of zones) {
        if (z.row !== row || z.fighter === addr) continue;
        if (x <= z.lo) to = Math.min(to, z.lo - 6);
        else if (x >= z.hi) to = Math.max(to, z.hi + 6);
      }
      return to;
    };
    // Out of a zone with room for its name: the nearest spot on the zone's outer side at least
    // NAME_GAP from every other on its row (working ones too: they stop as well), as restSpot finds.
    // (A step out just past its edge, 0–50 px apart, bunched them there and cut their names short.)
    const roomOut = (x, row, i, lo, hi) => {
      const out = clearOf(x, row);
      if (out === x) return x;
      const others = list.filter((b, j) => j !== i && this.mons[b.address] && rowAt(b, j) === row).map((b) => { const o = this.mons[b.address]; return o.moving ? o.target : o.x; });
      return out < x ? restSpot(out, others, lo, Math.min(hi, out), NAME_GAP) : restSpot(out, others, Math.max(lo, out), hi, NAME_GAP);
    };
    // One agent throwing must not stop the others.
    forEachSafe(list, (a, i) => {
      live.add(a.address);
      if (this.drag?.moved && this.drag.addr === a.address) return; // the pointer moves this one
      const lo = EDGE;
      const hi = Math.max(lo, this.width - EDGE);
      let m = this.mons[a.address];
      // Never lose one to a bad number: back inside the strip, standing.
      if (m && !Number.isFinite(m.x)) { m.x = m.from = m.target = clamp(Number.isFinite(m.target) ? m.target : (lo + hi) / 2, lo, hi); m.moving = false; m.dur = 150; }
      if (!m) {
        // Spread over its own row: agent i is the k-th of `inRow` on row i % rows.
        const rows = g ? g.rows : 1;
        const k = Math.floor(i / rows);
        const inRow = Math.ceil((list.length - (i % rows)) / rows);
        const x = clamp(((k + 0.5) / inRow) * this.width + rand(-20, 20), lo, hi);
        m = this.mons[a.address] = { x, from: x, target: x, dir: Math.random() < 0.5 ? "l" : "r", moving: false, start: 0, dur: 0, pauseUntil: now + rand(300, 2500), mood: null, status: a.status, react: null, awakeUntil: 0, sparkleUntil: ids[a.address]?.shiny ? now + 2500 : 0 };
        m.run = statusChange({}, undefined, a.status, now).run; // already working: counts from now
        changed = true;
      }
      // Reactions (react.js): to its agent's status changing, and to you focusing it.
      const meta = this.spriteFor(ids[a.address], this.megaStatus(a));
      // Mega Evolution (or back): a flash of sparkles.
      const mega = meta?.megaShown === true;
      // In full as its agent starts working; the short one for a battle (it shouldn't wait on it).
      // (No ✨ flash with it: the effect is its own.)
      if (m.mega !== undefined && mega !== m.mega) {
        const full = mega && (m.battleUntil ?? 0) <= now;
        m.megaFx = { at: now, on: mega, full };
        changed = true;
      }
      m.mega = mega;
      // It just evolved (here, or in the picker): sparkles.
      const evolvedAt = ids[a.address]?.evolvedAt ?? 0;
      if (now - evolvedAt < 3000 && (m.flashUntil ?? 0) < evolvedAt + 3000) { m.flashUntil = evolvedAt + 3000; changed = true; }
      if (now - evolvedAt < EVOLVE_MS && m.evolveFx?.at !== evolvedAt) {
        // What it was (the species it evolved from, in the same regional form if that one has it):
        // drawn till the burst, its white shape switching with the new one's.
        const p = ids[a.address], prevDex = EVOLVES_FROM[p?.dex];
        const from = prevDex ? { ...p, dex: prevDex, form: p.form && hasForm(prevDex, p.form) ? p.form : undefined } : null;
        if (from && !from.form) delete from.form;
        if (from) this.want(from, cx);
        m.evolveFx = { at: evolvedAt, from };
        changed = true;
      }
      if (m.flashUntil && now >= m.flashUntil) { m.flashUntil = 0; changed = true; }
      const rival = !!rivals[a.address];
      if (rival !== !!m.rival) { m.rival = rival; changed = true; }
      const noted = !!m.note;
      this.care(a, m, now);
      if (noted !== !!m.note) changed = true;
      const has = new Set(Object.keys(meta?.react ?? {}));
      const msOf = (name) => meta.react[name].ms;
      // The one of yours that just beat a trainer: it cheers (🎉), once.
      const won = this.visitor?.trainer;
      if (won?.beaten && won.winner === a.address && won.cheered !== won.beaten) { won.cheered = won.beaten; onCelebrate(m, now, has, msOf); m.pauseUntil = m.react.until + 500; changed = true; }
      // A caught Pokémon's nature (trainer.js): a Lazy one naps sooner, a Calm one later.
      const pk = ids[a.address];
      const raw = moodOf(a, tabs, now, after * natureMul(pk, "sleep"));
      if (m.status !== a.status) {
        // When it changed, for the Party list's "3m" (200 agents at most, the oldest forgotten).
        if (this.leader) {
          const since = { ...(shared(SINCE_KEY) ?? {}), [a.address]: now };
          const keys = Object.keys(since);
          for (let k = 0; k < keys.length - 200; k++) delete since[keys[k]];
          setShared(SINCE_KEY, since);
          // One cry, from the counting strip only.
          const st = settingsNow();
          if ((a.status === "blocked" && st.cryBlocked) || (a.status === "done" && st.cryDone)) cry(ids[a.address].dex);
        }
        onStatus(m, m.status, a.status, now, has, msOf); this.count(a, ids[a.address], m, a.status, now); m.status = a.status; changed = true; }
      this.creditWork(a, m, now); // an agent working: its minutes count as they go (the Research, raid eggs)
      if (focus.react === a.address) { onFocus(m, effectiveMood(raw, m, now), now, has, msOf); changed = true; }
      // Poké Flute: those asleep wake now (once per use), and all stay up while it lasts.
      const flute = boosts["poke-flute"];
      if (flute && m.fluted !== flute) {
        m.fluted = flute;
        if (effectiveMood(raw, m, now) === "sleep") { onFocus(m, "sleep", now, has, msOf); changed = true; }
        m.awakeUntil = Math.max(m.awakeUntil ?? 0, flute);
      }
      if (festNew) { onCelebrate(m, now, has, msOf); m.pauseUntil = m.react.until + rand(500, 2000); changed = true; }
      // Asleep, it stirs now and then: up a little while, then back to sleep.
      if (onStir(m, effectiveMood(raw, m, now), now, nightness(date.getHours() + date.getMinutes() / 60) >= 0.5, has, msOf)) changed = true;
      const mood = dev?.moodFor?.(i, now) ?? effectiveMood(raw, m, now); // (dev.js "moods": a demo of the balloons)
      if (mood !== m.mood) { m.mood = mood; changed = true; }
      const reacting = !!m.react && now < m.react.until;
      if (reacting) changed = true; // its sprite goes from the animation to facing you
      else if (m.react) { m.react = null; changed = true; }
      if (m.sparkleUntil && now >= m.sparkleUntil) { m.sparkleUntil = 0; changed = true; }
      // A sub-agent's Pokémon on top of its agent's (it turned up there, or they both stopped):
      // it steps to one side, so both show.
      const leadM = family[a.address] && this.mons[family[a.address]];
      if (leadM && !m.moving && !leadM.moving && !reacting && Math.abs(m.x - leadM.x) < 30 && hi > lo) {
        // Its own side, or the other when the edge leaves no room there.
        const side = m.x <= leadM.x ? -1 : 1;
        const spot = [side, -side].map((d) => clamp(leadM.x + d * 44, lo, hi)).find((x) => Math.abs(x - m.x) >= 8);
        if (spot !== undefined) { walk(m, spot, SPEED.idle); changed = true; }
      }
      // At the campfire: walk to its seat (asleep or not), then stay there facing the fire.
      if (this.campfire && m.seat !== undefined && !m.moving && !m.entering && !reacting) {
        if (Math.abs(m.x - m.seat) >= 8) { walk(m, m.seat, SPEED.idle); m.shuffle = true; m.wrap = false; changed = true; }
        else { m.dir = this.width / 2 > m.x ? "r" : "l"; m.pauseUntil = now + 60000; }
      }
      // Standing where a raid boss is: it steps aside (not while it strikes or is thrown back).
      // (Or near a trainer: out of its side, a little apart from the others stepping out.)
      if (zones.length && !m.moving && inZone(m, rowAt(a, i), a.address) && !reacting && !(m.battleUntil > now) && !m.raidPush) {
        m.shuffle = true; // asleep too: it shuffles aside (a sleeper's walk would stop at once)
        walk(m, clamp(roomOut(m.x, rowAt(a, i), i, lo, hi), lo, hi), SPEED.idle);
        changed = true;
      }
      if (m.moving) {
        const f = clamp((now - m.start) / m.dur, 0, 1);
        if (!m.wrap && (m.target < lo || m.target > hi)) {
          // The strip got narrower mid-walk: stop inside it instead of walking off the edge.
          m.x = m.target = clamp(m.from + (m.target - m.from) * f, lo, hi);
          m.moving = false;
          m.dur = 150;
          m.pauseUntil = now + rand(1000, 3000);
          changed = true;
        } else if (f >= 1 && m.wrap && g) {
          // Off the edge: it turns up just outside the other edge of the next row, and walks in.
          m.row = wrapRow(rowAt(a, i), m.dir, g.rows);
          m.x = m.from = m.target = entryX(m.dir, this.width, OFF);
          m.moving = false;
          m.dur = 1; // a jump, not a slide
          m.wrap = false;
          m.entering = true;
          m.pauseUntil = now;
          changed = true;
        } else if (f >= 1) {
          m.moving = false;
          m.x = m.target;
          if (!m.backstep) m.pauseUntil = m.shuffle ? now + 5000 : family[a.address] ? now + rand(600, 1500) : now + (mood === "working" ? rand(300, 1800) : boosts["x-speed"] ? rand(800, 2500) : rand(4000, 12000));
          m.shuffle = false;
          m.backstep = false;
          changed = true;
        } else if (!m.backstep && ((mood !== "working" && mood !== "idle" && !m.shuffle) || reacting)) {
          m.shuffle = false;
          m.wrap = false;
          // Stop where it is: something needs the person, or it fell asleep.
          m.x = m.target = m.from + (m.target - m.from) * f;
          m.moving = false;
          m.dur = 150;
          changed = true;
        }
      } else if (mood === "idle" && !reacting && now >= m.pauseUntil && season !== null && Math.random() < SEASON_CHANCE
        && onSeason(m, season, now, has, msOf)) {
        // Instead of strolling on, it sniffs the flowers, basks, looks up at the leaves or shivers.
        m.pauseUntil = m.react.until + rand(3000, 8000);
        changed = true;
      } else if (mood === "idle" && !reacting && now >= m.pauseUntil && Math.random() < (boosts["soda-pop"] ? 0.45 : FIDGET_CHANCE * natureMul(pk, "fidget")) && onFidget(m, now, has, msOf, Math.random, !!boosts["soda-pop"])) {
        // Whatever the season: it nods, sits, looks up, twirls… (whatever its sprite can do).
        m.pauseUntil = m.react.until + rand(3000, 8000);
        changed = true;
      } else if (lanZone && lanZone.row === rowAt(a, i) && !inZone(m, lanZone.row, a.address) && !reacting && now >= m.pauseUntil) {
        // A friend's battle on its row: it stays out of the way where it is, turned to watch.
        const face = m.x < this.width / 2 ? "r" : "l";
        if (m.dir !== face) { m.dir = face; changed = true; }
        m.pauseUntil = now + 1000;
      } else if ((mood === "working" || mood === "idle") && !reacting && now >= m.pauseUntil && hi > lo) {
        let target = rand(lo, hi);
        if (!m.entering && Math.abs(target - m.x) < 60) target = m.x + (target >= m.x ? 60 : -60);
        target = clamp(target, lo, hi);
        // Stop somewhere with room for a name, clear of those resting (working ones too, so
        // they don't make a sleeper shuffle aside).
        target = restSpot(target, othersOnRow(i), lo, hi, REST_GAP);
        if (fightZone?.fighter !== a.address) target = clamp(roomOut(target, rowAt(a, i), i, lo, hi), lo, hi); // not where a raid boss or a trainer is
        // A sub-agent's Pokémon keeps close to its agent's: just behind it, whichever side it is on.
        const lead = family[a.address] && this.mons[family[a.address]];
        if (lead) target = clamp(clearOf((lead.moving ? lead.target : lead.x) + (m.x < lead.x ? -1 : 1) * rand(36, 56), rowAt(a, i)), lo, hi);
        target = clamp(ownSide(m.x, target, rowAt(a, i), a.address), lo, hi);
        // With rows, now and then it walks off the edge and carries on along the next row (not off
        // one with a zone up: it would come back in through it).
        const way = Math.random() < 0.5 ? "l" : "r";
        const wrap = !!g && g.rows > 1 && !m.entering && !zoned(rowAt(a, i), a.address) && Math.random() < WRAP_CHANCE
          && wrapOk(rowCounts, wrapRow(rowAt(a, i), way, g.rows), list.length, g.rows) && !lead;
        if (wrap) target = exitX(way, this.width, OFF);
        m.entering = false;
        if (Math.abs(target - m.x) >= 8) {
          walk(m, target, SPEED[mood] * natureMul(pk, "speed")); // a Hasty one walks faster
          m.wrap = wrap;
          changed = true;
        } else {
          m.pauseUntil = now + rand(1000, 3000);
        }
      } else if (!m.moving && mood !== "blocked" && !reacting && now >= m.pauseUntil && hi > lo) {
        // Resting on top of another resting one (asleep, done, or dropped there long ago): shuffle aside.
        const others = othersOnRow(i);
        const spot = restSpot(m.x, others, lo, hi, REST_GAP);
        if (Math.abs(spot - m.x) >= 8 && roomAt(spot, others) >= roomAt(m.x, others) + 8) {
          walk(m, spot, SPEED.idle);
          m.shuffle = true;
          changed = true;
        } else {
          m.pauseUntil = now + 5000; // look again in a while
        }
      }
      if (m.entering && !m.moving && (mood !== "working" && mood !== "idle")) m.entering = false; // walks in below
      // Outside the strip and not walking in (or no room to walk in): step back inside.
      if (!m.moving && (!m.entering || !(hi > lo)) && (m.x < lo || m.x > hi)) {
        m.entering = false;
        m.x = m.target = clamp(m.x, lo, hi);
        m.dur = 150;
        changed = true;
      }
    }, console.log, now, this.errSeen);
    const hasOf = (meta) => new Set(Object.keys(meta?.react ?? {}));
    const msFor = (meta) => (name) => meta.react[name].ms;
    // Where two about to battle stand: too close, they hop apart first (a quick slide, facing each
    // other), room between them for their moves by their sizes (fx.js fightGap). And how long it
    // waits on either Mega Evolving for it (it was fought under it), longer when its Mega sprites
    // aren't in yet (asked for now).
    const squareUp = (m1, m2, p1, p2, st1, st2, t = now) => { // (`t`: when it starts; a friend's battle's, as both screens agreed)
      const spots = battleSpots(m1.x, m2.x, EDGE, hiFor(this.width), fightGap(this.drawnWidth(p1, st1), this.drawnWidth(p2, st2)));
      const BACK = 350;
      const back = Math.abs(spots.ax - m1.x) >= 4 || Math.abs(spots.bx - m2.x) >= 4;
      for (const [m, to] of [[m1, spots.ax], [m2, spots.bx]]) {
        if (Math.abs(to - m.x) < 1) continue;
        clearWalk(m);
        m.from = m.x;
        m.target = to;
        m.start = t;
        m.dur = BACK;
        m.moving = true;
        m.backstep = true;
      }
      let wait = 0;
      for (const [p, m] of [[p1, m1], [p2, m2]]) {
        if (!p || !megaShown(p, "working") || m.mega) continue;
        const ready = !!this.sprites[spriteKey(dressed(p), true)]?.walkR;
        if (!ready) this.want(p, cx, true);
        wait = Math.max(wait, MEGA_SHORT.burst + (ready ? 500 : 1800));
      }
      return { spots, at: back ? { ...spots, back: BACK } : spots, wait };
    };
    // A real battle played on the strip (react.js duel): `result` is spar.js's (sparTurns), side a
    // m1's; p1, p2 the picks drawn, k1, k2 the keys they fight as. A spar between agents and a
    // friend's battle (lanShow) both. Each one's moves, health and the game's words over it; the
    // winner's "won!" (a spar adds the pair's record). `hp0` { a, b }: each one's health as it
    // comes in (a friend's battle: the one that stays carries on from what it had left). → { spots, wm }.
    const duelOn = (m1, m2, p1, p2, k1, k2, result, st1 = "working", st2 = "working", hp0 = { a: 1, b: 1 }, t = now) => {
      const { spots, at, wait } = squareUp(m1, m2, p1, p2, st1, st2, t);
      const side = (p, st) => { const meta = this.spriteFor(p, st); return { has: hasOf(meta), msOf: msFor(meta), icon: TYPE_ICON[typeOf(p?.dex)] ?? "⭐" }; };
      for (const tn of result.turns) if (tn.move) { tn.move.blue = (tn.by === "a" ? k1 : k2) === "6mX"; if (tn.typeTo) tn.move.typeTo = tn.typeTo; if (tn.abil) { const pro = tn.abil.find((x) => PRO_KEY.test(x)); if (pro) tn.move.pro = sayName(pro); tn.move.abil = tn.abil.filter((x) => !PRO_KEY.test(x)).map(sayName).filter(Boolean); } } // (Protean: with its move's name, over it, not with its blow over the other) // Mega Charizard X's blue fire (a turn it lost has no move); the abilities on its hit
      // Their abilities as they meet (Intimidate…): over each one's head first, on their own,
      // the battle held back that long (as with a wild one).
      const fellOn = (k) => (result.entryStages?.[k]?.length ? [stageWords(result.entryStages[k])] : []); // (Intimidate's "Atk↓" over the one it fell on)
      const entryNames = { a: [...result.entry.a.map(sayName).filter(Boolean), ...fellOn("a")], b: [...result.entry.b.map(sayName).filter(Boolean), ...fellOn("b")] };
      const entryMs = entryNames.a.length || entryNames.b.length ? ENTRY_MS : 0;
      duel(m1, m2, side(p1, st1), side(p2, st2), t + wait + entryMs, result, at);
      // The Legend Plate's Arceus: the type each Judgment makes it, from that move's setting off
      // (its sprite in that type, asked for now; its usual one till it's in).
      for (const [m, p] of [[m1, p1], [m2, p2]]) {
        const steps = shotsOf(m).filter((sh) => sh.move?.typeTo).map((sh) => ({ at: sh.at - CHARGE_MS, type: sh.move.typeTo }));
        m.sparType = steps.length ? { until: m.react.until, steps } : null;
        if (p) for (const ty of new Set(steps.map((st) => st.type))) this.want(p, cx, false, ty);
      }
      // Its form as it changes (Stance Change, Disguise, Zen Mode; Imposter's the other from the start:
      // react.js duel `looks`, spar.js `lookStart`), its sprite asked for now, its usual one till it's in.
      for (const [m, p, k] of [[m1, p1, "a"], [m2, p2, "b"]]) {
        const from = result.lookStart?.[k] ?? null, steps = m.react.looks ?? [];
        m.sparLook = from || steps.length ? { until: m.react.until, from, steps } : null;
        if (p) for (const l of [from, ...steps.map((x) => x.look)]) if (l) this.want(p, cx, false, l);
      }
      for (const m of [m1, m2]) m.awakeUntil = Math.max(m.awakeUntil ?? 0, (m.react?.until ?? t) + 5000); // awake through the spar (as with a wild one)
      for (const [m, mine, theirs] of [[m1, p1, p2], [m2, p2, p1]]) {
        const steps = m.react.seq.filter((st) => st.blow && st.move);
        for (const st of steps) {
          const mv = st.move, eff = st.eff ?? 1;
          (m.blows ??= []).push({ at: st.at, dir: m.react.face === "r" ? -1 : 1, p: mv.ultimate || mv.crit ? Math.max(0.85, power(eff)) : power(eff), kb: knockMul(theirs?.size, mine?.size),
            style: moveStyle(mv.type, mv.blue), word: withAbil(blowWord(eff, mv.crit), mv.abil), num: damageText(st.dmg, eff), type: mv.type, name: mv.name, miss: mv.miss, physical: mv.physical });
        }
        // Its health through the battle: full (or what it came in with), then what each blow (or its burn) leaves it.
        m.sparHp = { until: m.react.until, start: m === m1 ? hp0.a : hp0.b, steps: m.react.seq.filter((st) => st.hp !== undefined).map((st) => ({ at: st.at, hp: st.hp })) };
        // The game's words over it: "It's paralyzed!", "It flinched!", "Hurt by its burn!".
        // Its main status through it (SLP, PAR…): as it came in (one still out of a friend's battle, asleep…), then as it changes.
        m.sparStatus = { until: m.react.until, start: result.statusStart?.[m === m1 ? "a" : "b"] ?? null, steps: m.react.sts ?? [] };
        m.sparNotes = m.react.seq.filter((st) => st.note).map((st) => ({ at: st.at, until: st.until, text: NOTE_TEXT[st.note[0]][st.note[1]], color: STATUS_COLOR[st.note[1]] ?? "#ffffff" }));
        const en = entryNames[m === m1 ? "a" : "b"];
        if (en.length) m.sparNotes.push({ at: t + wait + 300, until: t + wait + 300 + ENTRY_MS, text: en.join(" · "), color: ABIL_COLOR });
      }
      const [wm, wp] = result.winner === "a" ? [m1, p1] : [m2, p2];
      const winStep = wm.react.seq.find((st) => st.result === "win");
      wm.sparWin = { at: winStep?.at ?? t, text: `${wp ? nameFor(wp) : "It"} won!` };
      // Both Mega Evolve for it (those that can, Mega not Off), and a few seconds after.
      m1.battleUntil = m2.battleUntil = Math.max(m1.react.until, m2.react.until) + 3000;
      m1.pauseUntil = m1.react.until + rand(2000, 5000);
      m2.pauseUntil = m2.react.until + rand(2000, 5000);
      return { spots, wm };
    };
    // A battle between two agents' Pokémon (react.js battle): what each can do, and its type.
    // `friend`: friendship both gain besides (a spar of their own, one set up by a drop), saved
    // with the result in one write (each write redraws every mod in every window).
    const fight = (a1, m1, a2, m2, friend = 0) => {
      // Each fights as it will look (its Mega, for a battle; its regional form): its special move is
      // its type that does most to the other (fx.js draws it; Mega Charizard X's fire is blue).
      const keyOf = (a) => {
        const p = ids[a.address];
        return p ? fighterKey(p.dex, { form: p.form, mega: megaShown(p, "working") ? (megaForm(p.dex, p.megaKind)?.kind ?? "") : null }) : 0;
      };
      const [k1, k2] = [keyOf(a1), keyOf(a2)];
      // A real battle (spar.js): turns of named moves, health, a winner (react.js duel plays it).
      if (k1 && k2) {
        const sideOf = (a, k) => fightSide(ids[a.address] ?? {}, k, a.pane || a.address);
        const result = sparTurns(sideOf(a1, k1), sideOf(a2, k2), Math.random, (mv) => this.boosted(mv), this.boostNow().id);
        const { spots, wm } = duelOn(m1, m2, ids[a1.address], ids[a2.address], k1, k2, result, a1.status, a2.status);
        // The winner: a little more friendship, the pair's record, its "won!" (with the record).
        const [wa, la] = result.winner === "a" ? [a1, a2] : [a2, a1];
        // Today's record of these two Pokémon (spar.js: a new one with another Pokémon, or tomorrow).
        const day = dayOf(now), wWho = whoOf(wa.pane, ids[wa.address]), lWho = whoOf(la.pane, ids[la.address]);
        const rec = wa.pane && la.pane ? withResult(shared(SPAR_KEY), wWho, lWho, day) : null;
        if (this.leader && rec) {
          setShared(SPAR_KEY, rec);
          const saved = savedPicks(), w = saved[wa.pane], l = saved[la.pane];
          if (w && l) {
            const nw = withFriend({ ...w, sparW: (w.sparW ?? 0) + 1 }, FRIEND.spar + friend), nl = withFriend({ ...l, sparL: (l.sparL ?? 0) + 1 }, friend);
            savePicks({ [wa.pane]: nw, [la.pane]: nl });
            if (Math.max(nw.hearts ?? 0, nl.hearts ?? 0) >= MAX_HEARTS && !bag().marks.fullHearts) saveBag(mark(bag(), { fullHearts: true }));
          }
        }
        const [w, l] = rec ? recordOf(rec, wWho, lWho, day) : [0, 0];
        if (w + l > 1) wm.sparWin.text += ` ${w}–${l}`;
        // Those idle nearby on its row turn to watch.
        const mid = (spots.ax + spots.bx) / 2;
        list.forEach((b, j) => {
          const o = this.mons[b.address];
          if (!o || o === m1 || o === m2 || o.moving || o.mood !== "idle" || rowAt(b, j) !== rowAt(a1, list.indexOf(a1)) || Math.abs(o.x - mid) > 220) return;
          o.dir = mid > o.x ? "r" : "l";
        });
        return;
      }
      const side = (a, k, o) => {
        const meta = this.spriteFor(ids[a.address], a.status);
        const move = k && o ? { ...this.boosted(pickMove(k, o, Math.random, { targetSize: ids[(a === a1 ? a2 : a1).address]?.size, moves: chosenFor(ids[a.address], k), weather: this.boostNow().id, held: ids[a.address]?.held, selfTypes: heldTypes(ids[a.address], k, a.pane) })), blue: k === "6mX" } : null; // its move (moves.js), named
        return { has: hasOf(meta), msOf: msFor(meta), icon: TYPE_ICON[typeOf(ids[a.address]?.dex)] ?? "⭐", ...(move ? { move } : {}) };
      };
      const { at, wait } = squareUp(m1, m2, ids[a1.address], ids[a2.address], a1.status, a2.status);
      battle(m1, m2, side(a1, k1, k2), side(a2, k2, k1), now + wait, Math.random, at);
      // (The old script's blows: a plain strike each, then one special.)
      for (const [m, o] of [[m1, m2], [m2, m1]]) {
        for (const st of m.react.seq) {
          if (!st.blow) continue;
          const mv = o.react.shot?.move;
          const special = st.blow === "special";
          const [mine, theirs] = m === m1 ? [ids[a1.address], ids[a2.address]] : [ids[a2.address], ids[a1.address]];
          (m.blows ??= []).push({ at: st.at, dir: m.react.face === "r" ? -1 : 1, p: special ? power(st.eff ?? 1) : power(1, false), kb: knockMul(theirs?.size, mine?.size),
            style: special && mv ? moveStyle(mv.type, mv.blue) : STRIKE, word: special ? blowWord(st.eff ?? 1, mv?.crit) : null, ...(special && mv ? { type: mv.type, miss: mv.miss, physical: mv.physical } : { physical: true }) });
        }
      }
      // Both Mega Evolve for it (those that can, Mega not Off), and a few seconds after.
      m1.battleUntil = m2.battleUntil = Math.max(m1.react.until, m2.react.until) + 3000;
      m1.pauseUntil = m1.react.until + rand(2000, 5000);
      m2.pauseUntil = m2.react.until + rand(2000, 5000);
    };
    // A combo: an agent and its sub-agent, both working, now and then attack together.
    if (Math.random() < COMBO_CHANCE) {
      for (const [child, parent] of Object.entries(family)) {
        const [a, b] = [list.find((x) => x.address === child), list.find((x) => x.address === parent)];
        const [mc, mp] = [this.mons[child], this.mons[parent]];
        if (!a || !b || !mc || !mp || a.status !== "working" || b.status !== "working") continue;
        if (now - (mp.lastCombo ?? -Infinity) < COMBO_GAP || (mc.react && now < mc.react.until) || (mp.react && now < mp.react.until)) continue;
        const dir = Math.random() < 0.5 ? "l" : "r";
        [[b, mp, "💪"], [a, mc, null]].forEach(([ag, m, icon]) => {
          const meta = this.spriteFor(ids[ag.address], ag.status);
          if (m.moving) {
            // Stop where it is now, mid-walk (not back where the walk began).
            m.x = m.target = m.from + (m.target - m.from) * clamp((now - m.start) / m.dur, 0, 1);
            m.moving = false;
            m.dur = 150;
          }
          onCombo(m, dir, now, new Set(Object.keys(meta?.react ?? {})), (name) => meta.react[name].ms, icon);
          m.pauseUntil = m.react.until + rand(1000, 3000);
        });
        changed = true;
        break;
      }
    }
    // Sparring: now and then two idle ones standing close have a go, and like each other more.
    const attack = !!boosts["x-attack"]; // X Attack: ten times as often, again after 30 s
    const lanHold = lanHolds(); // (none while a friend's battle is about to play or playing)
    // A Brave one on screen (a caught Pokémon's nature) makes sparring more likely.
    const brave = list.some((a) => natureOf(ids[a.address])?.spar);
    if (settingsNow().spar && !lanHold && Math.random() < SPAR_CHANCE * (attack ? 10 : 1) * (brave ? 3 : 1)) {
      const ready = list.filter((a) => {
        const m = this.mons[a.address];
        return m && m.mood === "idle" && !m.moving && !(m.react && now < m.react.until);
      });
      const pair = sparPair(ready.map((a) => ({ a, addr: a.address, x: this.mons[a.address].x, row: rowAt(a, list.indexOf(a)), lastSpar: this.mons[a.address].lastSpar })), now, attack ? BOOST_GAP : undefined);
      if (pair) {
        fight(pair[0].a, this.mons[pair[0].addr], pair[1].a, this.mons[pair[1].addr], FRIEND.spar);
        if (this.leader) { research("spar"); earn("tip", TIP.spar); }
        changed = true;
      }
    }
    // Dropped by you: shaken, it reels (💫); on one asleep, it pokes it awake and they spar; on
    // one awake, they spar now (a heart each, as sparring, when neither sparred in 10 min).
    let drop = this.dropAt;
    this.dropAt = null;
    // A trainer's battle on (an exchange playing, or the next one due): another of yours dropped on
    // its Pokémon switches in (the one fighting steps back, kept from fainting); the battle goes on
    // with it once this exchange is over. The one fighting dragged away: it stops.
    const tv = this.visitor;
    const sm = drop && this.mons[drop.addr];
    if (sm && tv?.trainer && !tv.trainer.beaten && (tv.fight || tv.trainer.nextAt) && Math.abs(sm.x - tv.x) <= 120 && drop.addr !== tv.trainer.fighter) {
      if (now < (sm.restUntil ?? 0)) this.note(sm, "💫", now, 2500);
      else {
        tv.trainer.fighter = drop.addr;
        tv.trainer.nextAt ??= now; // (playing: after it, as the exchange ends)
        this.note(sm, "🔁", now, 2000);
      }
      sm.pauseUntil = now + 20000;
      drop = null; // handled: nothing else happens to it
    }
    if (sm && drop && tv?.trainer?.fighter === drop.addr && Math.abs(sm.x - tv.x) > MAX_GAP + 30) { tv.trainer.fighter = null; tv.trainer.nextAt = null; }
    const dj = drop ? list.findIndex((a) => a.address === drop.addr) : -1;
    const dm = dj >= 0 && this.mons[drop.addr];
    const dMeta = dm && this.spriteFor(ids[drop.addr], list[dj].status);
    const stopHere = (o) => {
      if (!o.moving) return;
      o.x = o.target = o.from + (o.target - o.from) * clamp((now - o.start) / o.dur, 0, 1);
      clearWalk(o);
      o.moving = false;
      o.dur = 150;
    };
    const onBoss = dm && dMeta && this.raidNear(dm, rowAt(list[dj], dj), now); // a quick drag onto the boss isn't a shake
    if (dm && dMeta && drop.dizzy && !onBoss) {
      dm.tease = null;
      onDizzy(dm, now, hasOf(dMeta), msFor(dMeta));
      dm.pauseUntil = dm.react.until + rand(1000, 3000);
      changed = true;
    } else if (onBoss) {
      // Dropped on the raid's boss: it steps off and hits it, once a minute each (one whose agent
      // is working, harder); the boss answers (raidTick). Too soon: how long to wait; resting: 💫.
      const r = loadRaid(shared(RAID_KEY));
      const pane = list[dj].pane;
      const wait = pane ? cooldownLeft(r, pane, now) : 0;
      const resting = now < (dm.restUntil ?? 0);
      if (!pane || resting || wait > 0) {
        // Not now: it says why, and hops back off the boss (no need to drag it away).
        this.note(dm, resting ? `💫 rests ${Math.ceil((dm.restUntil - now) / 60000)}m` : `⏳ ${Math.ceil(wait / 1000)}s`, now, 3000);
        const bx = this.width / 2;
        clearWalk(dm);
        dm.from = dm.x;
        dm.target = clamp(bx + (dm.x < bx ? -1 : 1) * BOSS_PUSH, EDGE, hiFor(this.width));
        dm.start = now;
        dm.dur = 350;
        dm.moving = true;
        dm.backstep = true;
      } else {
        const spot = wildSpot(dm.x, this.width / 2, EDGE, hiFor(this.width), FX_GAP + 30);
        clearWalk(dm);
        dm.from = dm.x;
        dm.target = spot;
        dm.start = now;
        dm.dur = 300;
        dm.moving = true;
        dm.backstep = true;
        // Mega Evolving for it: it does that first, then strikes (the hit is written then: the
        // boss's health doesn't drop before the blow lands).
        const pk = ids[drop.addr];
        const willMega = !!pk && megaShown(pk, "working") && !dm.mega;
        if (!willMega) this.raidStrike(list[dj], pk, now + 320);
        else {
          const ready = !!this.sprites[spriteKey(dressed(pk), true)]?.walkR;
          if (!ready) this.want(pk, cx, true);
          const at = now + 320 + MEGA_SHORT.burst + (ready ? 500 : 1800);
          dm.battleUntil = at + 6000; // it Mega Evolves now (megaStatus)
          dm.pauseUntil = at + 6000;
          (this.pendingStrikes ??= []).push({ a: list[dj], pick: pk, at });
        }
      }
      changed = true;
    } else if (dm && dMeta && this.wildNear(dm, rowAt(list[dj], dj), now) && this.askMove(drop, ids, now)) {
      changed = true; // (Choose moves on: its chips first, the exchange once one's picked or time's up)
    } else if (dm && dMeta && this.wildNear(dm, rowAt(list[dj], dj), now)) {
      // Dropped by a wild one: it attacks it (trainer.js hitWild), facing it, its type flying; the
      // wild one hits back (hitBack). Not while yours rests after fainting. A hit twice its health
      // or more knocks it out, half again in the red (trainer.js OVERKILL_GREEN, OVERKILL).
      const v = this.visitor;
      const pk = ids[drop.addr];
      let hp = Number.isFinite(v.pick.hp) ? v.pick.hp : 1;
      if (v.wimped) {
        this.note(dm, "💨", now, 2500); // (run off by Wimp Out: out of the battle)
      } else if (now < (dm.restUntil ?? 0)) {
        this.note(dm, "💫", now, 2500);
      } else if (v.trainer?.tower && towerNow().run?.out.includes(list[dj].pane)) {
        this.note(dm, "🗼 out of this climb", now, 2500); // fainted once in it: out till it ends
      } else {
        // It Mega Evolves for the fight: a Mega with its own stats and types (base-stats.js
        // FORM_BASE) fights as itself; one without, as its species ×1.2 (trainer.js MEGA_HIT).
        const mega = megaShown(pk, "working");
        // (Its form in the battle over these: Zen Mode's, Imposter's the other's: abilities.js keyNow, reKey below.)
        const ownKey0 = fighterKey(pk.dex, { form: pk.form, mega: mega ? (megaForm(pk.dex, pk.megaKind)?.kind ?? "") : null });
        const wildKey0 = fighterKey(v.pick.dex, { form: v.pick.form, mega: v.pick.mega === "on" ? (megaForm(v.pick.dex, v.pick.megaKind)?.kind ?? "") : null }); // a trainer's Mega fights as one
        let ownKey = ownKey0, wildKey = wildKey0;
        const bonus = mega && !isFormKey(ownKey);
        const wild = { ...v.pick, dex: wildKey };
        // Their abilities (abilities.js), each side's kept while these two face each other (its
        // stages: Intimidate, Moxie…): new when another of yours steps in or a trainer's next one
        // comes out. Intimidate and the like as they meet.
        // The battle's own weather (Rain Dance, Sunny Day: abilities.js UTILITY, `v.wx` { id, left }) over
        // the strip's for its turns, kept on the encounter (whoever's out); its boost as the strip's would be.
        // Its terrain the same (`v.terrain`: Electric Surge's…). Cloud Nine, Air Lock: no weather while it's in;
        // Mega Sol its own sun (abilities.js weatherIn, weatherFor); its move's boost by that (`side` its user's).
        if (v.wx && !(v.wx.left > 0)) v.wx = null;
        if (v.terrain && !(v.terrain.left > 0)) v.terrain = null;
        const strip = this.boostNow().id;
        let weather = v.wx ? v.wx.id : strip, terrain = v.terrain?.id ?? null;
        const boostIn = (m, side) => (airLocked(v.abil?.o, v.abil?.w) ? m : side?.ab === "mega-sol" ? battleBoost(m, "sunny") : v.wx ? battleBoost(m, v.wx.id) : this.boosted(m));
        const slotOf = list[dj].pane || list[dj].address;
        this.wildAbil(v);
        // Each comes in with its own ability (Gyarados' Intimidate), then, Mega Evolved, takes its
        // Mega's (Mold Breaker; abilities.js megaEvolve, below): the games' order.
        const ownAb = abilityOf(pk, slotOf), wildAb = abilityOf(v.pick, v.id);
        const ownMegaAb = megaAbility(ownKey), wildMegaAb = megaAbility(wildKey);
        // What each holds (abilities.js BATTLE_ITEMS; Leftovers): yours its own, a trainer's its team's.
        // Eviolite: one that can still evolve, not Mega Evolved.
        // (`dfs`: its Defense and Sp. Def, for the other's Download.)
        const dfsOf = (k) => { const s2 = statsFull(k); return [s2[2] ?? 70, s2[4] ?? 70]; };
        // (`top`: its highest stat, Protosynthesis and Quark Drive's.)
        // (Its gender: Cute Charm. A trainer's one with none written: one by its place, the same every time.)
        const wildGender = v.pick.gender ?? (v.trainer ? genderFrom(v.pick.dex, (v.trainer.idx ?? 0) * 31 + v.pick.dex) : null);
        const ownGear = { item: pk.held, nfe: !mega && evolutionsOf(pk.dex).length > 0, dfs: dfsOf(ownKey), gender: pk.gender, top: topStat(statsFull(ownKey)), key: ownKey0 }, wildGear = { item: v.pick.held, nfe: v.pick.mega !== "on" && evolutionsOf(v.pick.dex).length > 0, dfs: dfsOf(wildKey), gender: wildGender, top: topStat(statsFull(wildKey)), key: wildKey0 };
        // Intrepid Sword, Dauntless Shield, Supersweet Syrup: once a battle each (abilities.js meet
        // `introUsed`), kept on the encounter by who it is (yours by its spot, the trainer's by its place).
        const introKey = (k) => (k === "o" ? `o:${drop.addr}` : `w:${v.trainer?.idx ?? -1}`);
        const introIn = (side, k) => { if ((v.introUsed ?? []).includes(introKey(k))) side.introUsed = true; return side; };
        const introOut = () => { for (const [k, side] of [["o", v.abil.o], ["w", v.abil.w]]) if (side?.introUsed && !(v.introUsed ?? []).includes(introKey(k))) v.introUsed = [...(v.introUsed ?? []), introKey(k)]; };
        // The abilities that showed: put in the words of the hit they touched (as they meet: the
        // first hit's), each once while these two face each other (Sharpness said every blow
        // was noise over the fight).
        const words = { meetOwn: [], meetWild: [], hit: [], back: [] };
        const meetStages = { own: [], wild: [] }; // (Intimidate's Atk −1, said over the one it fell on: "Atk↓")
        // Each ability tagged by whose it is ("o:" yours, "w:" theirs): said once for each side
        // (both with Intimidate: one list, and the second was never said).
        const O = (ks) => ks.map((k) => `o:${k}`), W = (ks) => ks.map((k) => `w:${k}`);
        // A trainer (the Tower's too; one from the Box there also comes in 10% down):
        // one of yours swapped in while the one before is still up costs a free hit (the games':
        // switching takes your turn): it strikes, yours doesn't.
        // (Down already, as the games': its replacement comes in free. Its health as the last blow
        // left it, v.abil.o: the kept health is written only once the fight's over, and one
        // dropped in while it was still fainting counted as a switch.)
        const before = v.abil && v.abil.own !== drop.addr ? this.mons[v.abil.own] : null;
        const beforeDown = !before || (v.abil.o?.hp ?? 1) <= 0.001 || (v.fight?.own === v.abil.own && ownDown(v.fight)) || (ownHp(before, now) ?? 0) <= 0.001;
        const swapIn = !!v.trainer && !beforeDown; // (the Tower's too, as the games': it was free there)
        // (A heal on it not paid for yet, however this exchange came, Choose moves too: this is that turn.)
        const itemTurn = !!v.trainer && (!!drop.item || this.healUnpaid(v, now)); // (an item used: its turn, as a switch)
        if (itemTurn) v.trainer.itemPaid = Math.max(now, shared(TRAINER_HEALS_KEY)?.at ?? 0);
        if (v.trainer) v.trainer.owedTurn = false; // (paid, or never owed: this exchange is under way)
        const switched = swapIn || itemTurn;
        const idxNow = v.trainer?.idx ?? -1;
        // Switched in: the one before (its key, side, pick), whom the trainer's move was meant for.
        const prevIn = swapIn && v.abil?.okey ? { key: v.abil.okey, side: v.abil.o, pick: ids[v.abil.own] } : null;
        const cameIn = { o: false, w: false }; // (Toxic Debris' poison on its side's ground: the one coming in)
        const newIn = { o: !v.abil, w: !v.abil }; // (in this exchange: its form as it comes in, abilities.js formIn)
        const fieldSet = {}; // (the weather or terrain one brought as it came in: Drizzle, Electric Surge; abilities.js fieldIn)
        const setBy = (m) => { if (m?.weather) fieldSet.weather = m.weather; if (m?.terrain) fieldSet.terrain = m.terrain; };
        // Forewarn, Anticipation: what each senses of the other's moves as it comes in (moves.js foresight).
        // Its moves (a form changed in the battle: its own still, named; Imposter's: the other's, `side.moves`).
        const ownMoves = () => v.abil?.o?.moves ?? (v.abil?.o?.formKey ? chosenFor(pk, ownKey0) ?? movesetOf(ownKey0, null).map((m) => m.name) : chosenFor(pk, ownKey0));
        const wildMoves = () => v.abil?.w?.moves ?? (v.abil?.w?.formKey ? v.pick.moves ?? movesetOf(wildKey0, null).map((m) => m.name) : v.pick.moves);
        const sense = () => ({ sense: { a: foresight(movesetOf(wildKey, v.pick.moves), typesNow(v.abil.o, typesOf(ownKey))), b: foresight(movesetOf(ownKey, chosenFor(pk, ownKey)), typesNow(v.abil.w, typesOf(wildKey))) } });
        if (!v.abil) {
          v.abil = { own: drop.addr, idx: idxNow, o: introIn(newSide(ownAb, 1, ownGear), "o"), w: introIn(newSide(wildAb, 1, wildGear), "w") };
          const m0 = meet(v.abil.o, v.abil.w, null, sense()); setBy(m0);
          words.meetOwn.push(...O(m0.a)); words.meetWild.push(...W(m0.b)); meetStages.own.push(...m0.stages.a); meetStages.wild.push(...m0.stages.b);
        } else if (v.abil.own !== drop.addr) {
          // Another of yours in: theirs keeps its stages (Moxie's, Speed Boost's) and its Intimidate
          // doesn't fire again; only yours' as it comes in (both new if theirs is new too). (Each
          // swap made theirs anew: its boosts gone, its Intimidate again.)
          const fresh = v.abil.idx !== idxNow;
          // The one switched out (still up): Regenerator, a third of its health back; Natural Cure, its status gone.
          const outAddr = v.abil.own, outM = this.mons[outAddr], outAb = v.abil.o?.ab;
          if (outM && !(outM.restUntil > now) && (outAb === "regenerator" || outAb === "natural-cure")) {
            const pane = list.find((a) => a.address === outAddr)?.pane;
            const hp0 = ownHp(outM, now) ?? 1;
            if (outAb === "regenerator" && hp0 > 0.001 && hp0 < 1) {
              outM.hpLost = { prev: hp0, at: now }; outM.hp = Math.min(1, hp0 + 1 / 3); outM.hpAt = now;
              keepHp(pane, { hp: outM.hp, at: now });
              this.note(outM, "Regenerator! +33%", now, 2500);
            }
            if (outAb === "natural-cure" && v.statuses?.[outAddr]) { v.statuses[outAddr] = null; if (v.sleeps) v.sleeps[outAddr] = 0; this.note(outM, "Natural Cure!", now, 2500); }
          }
          // Its form kept as it leaves (`v.formKept`, by its spot): Busted, Noice, Complete stay so this battle;
          // Zero to Hero: switched out, it comes back a Hero.
          const outSide = v.abil.o;
          if (outSide && ["disguise", "ice-face", "power-construct", "zero-to-hero"].includes(outSide.ab)) v.formKept = { ...(v.formKept ?? {}), [`o:${outAddr}`]: { formKey: outSide.formKey ?? null, look: outSide.look ?? null, hero: outSide.ab === "zero-to-hero" } };
          v.abil.own = drop.addr; v.abil.o = introIn(newSide(ownAb, 1, ownGear), "o"); cameIn.o = newIn.o = true;
          const kf = v.formKept?.[`o:${drop.addr}`];
          if (kf && kf.formKey) { v.abil.o.formKey = kf.formKey; v.abil.o.look = kf.look; }
          if (kf?.hero) v.abil.o.hero = true;
          if (fresh) { v.abil.idx = idxNow; v.abil.w = introIn(newSide(wildAb, 1, wildGear), "w"); cameIn.w = newIn.w = true; }
          else v.abil.w.infatuated = false; // (in love with the one that left: no more)
          // (Theirs still in, not new: only yours comes in, its Intimidate and the like not again.)
          const m0 = meet(v.abil.o, v.abil.w, fresh ? null : "a", sense()); setBy(m0);
          words.meetOwn.push(...O(m0.a)); words.meetWild.push(...W(m0.b)); meetStages.own.push(...m0.stages.a); meetStages.wild.push(...m0.stages.b);
        } else if (v.abil.idx !== (v.trainer?.idx ?? -1)) {
          // The trainer's next one out, yours still in: yours keeps its stages (Moxie's); only the
          // newcomer's Intimidate and the like show (yours showed as it came in).
          v.abil.idx = v.trainer?.idx ?? -1;
          v.abil.w = introIn(newSide(wildAb, 1, wildGear), "w"); cameIn.w = newIn.w = true;
          v.abil.o.infatuated = false; // (in love with the one that fell: no more)
          const m0 = meet(v.abil.o, v.abil.w, "b", sense()); setBy(m0);
          words.meetOwn.push(...O(m0.a)); words.meetWild.push(...W(m0.b)); meetStages.own.push(...m0.stages.a); meetStages.wild.push(...m0.stages.b);
        }
        v.abil.okey = ownKey; // (the one in: a switch's move is chosen against it, prevIn)
        introOut();
        // Mega Evolving now (each once while it faces this one): its Mega's ability, an Intimidate
        // of its own again (Mega Manectric), said as they meet.
        for (const [side, other, mab, T1, T2, mine] of [[v.abil.o, v.abil.w, ownMegaAb, O, W, true], [v.abil.w, v.abil.o, wildMegaAb, W, O, false]]) {
          if (!mab || side.mega) continue;
          side.mega = true;
          const m1 = megaEvolve(side, other, mab); setBy(m1);
          (mine ? words.meetOwn : words.meetWild).push(...T1(m1.a));
          (mine ? words.meetWild : words.meetOwn).push(...T2(m1.b));
          (mine ? meetStages.own : meetStages.wild).push(...(m1.stages?.a ?? []));
          (mine ? meetStages.wild : meetStages.own).push(...(m1.stages?.b ?? []));
        }
        const so = v.abil.o, sw = v.abil.w;
        // What a chip not of your choosing takes from a wild one being caught (its burn, its confusion,
        // the weather, Bad Dreams, Perish Body…): never the last of it, a sliver left; a trainer's: all.
        const spared = (loss) => (v.trainer ? loss : Math.min(loss, Math.max(0, sw.hp - 0.01)));
        // The field: what came in brought (said over the one whose ability it is), strong winds gone with
        // Delta Stream; the weather as everything reckons it (Cloud Nine: none).
        const fi = fieldIn({ wx: v.wx, terrain: v.terrain }, fieldSet, so, sw);
        v.wx = fi.wx; v.terrain = fi.terrain;
        weather = weatherIn(v.wx, strip, so, sw); terrain = v.terrain?.id ?? null;
        // Their forms as they come in (abilities.js formIn: Imposter, Tera Shift, Schooling, Forecast, Zero to
        // Hero…), said as they meet; a trainer's Zorua or Zoroark as its team's last (Illusion). How each is drawn
        // as the exchange goes (`lookLog`: { when, look }, timed below: fight.looks).
        so.hp = ownHp(dm, now); sw.hp = hp;
        const lastLook = { own: so.look ?? null, wild: sw.look ?? null }, look0 = { ...lastLook }, lookLog = { own: [], wild: [] };
        const lookCheck = (when) => { for (const [k, side] of [["own", so], ["wild", sw]]) { const l = side.look ?? null; if (JSON.stringify(l) !== JSON.stringify(lastLook[k])) { lastLook[k] = l; lookLog[k].push({ when, look: l }); } } };
        if (newIn.w && v.trainer && sw.ab === "illusion" && v.trainer.idx < v.trainer.team.length - 1) { const last = v.trainer.team.at(-1); illusionIn(sw, { dex: last.dex, form: last.form ?? null }); look0.wild = lastLook.wild = sw.look ?? null; }
        for (const [k, side, other, mine, otherLook] of [["o", so, sw, true, { dex: v.pick.dex, form: v.pick.form ?? null }], ["w", sw, so, false, { dex: pk.dex, form: pk.form ?? null }]]) {
          if (!newIn[k]) continue;
          const fs = formIn(side, other, weather, { otherLook });
          (mine ? words.meetOwn : words.meetWild).push(...(mine ? O : W)(fs));
          if (side.copied && !side.moves) side.moves = mine ? movesetOf(keyNow(sw, wildKey0), wildMoves()).map((m) => m.name) : movesetOf(keyNow(so, ownKey0), ownMoves()).map((m) => m.name); // (Imposter: the other's moves)
        }
        ownKey = keyNow(so, ownKey0); wildKey = keyNow(sw, wildKey0); wild.dex = wildKey;
        lookCheck("entry");
        const fieldMine = (!!fieldSet.weather && SETS_WEATHER[so.ab] === fieldSet.weather) || (!!fieldSet.terrain && SETS_TERRAIN[so.ab] === fieldSet.terrain);
        // Their statuses (burned, paralysed…), kept on each for this whole encounter, whoever's in:
        // yours by its strip spot (v.statuses), its on it (v.pick.status). Written back at the end.
        v.statuses ??= {};
        so.status = v.statuses[drop.addr] ?? null; sw.status = v.pick.status ?? null;
        // Asleep: the turns each has yet to lose (abilities.js statusSkip), kept as its status is.
        v.sleeps ??= {};
        so.sleep = v.sleeps[drop.addr] ?? 0; sw.sleep = v.pick.sleep ?? 0;
        let ownTypesSt = typesOf(ownKey), wildTypesSt = typesOf(wildKey);
        // Toxic Debris' poison on the ground (v.hazard { o, w }: each side's): one coming in on it poisoned,
        // a grounded Poison type takes it up (abilities.js debrisIn).
        const hazSaid = { own: [], wild: [] };
        for (const [k, side, types, sk] of [["o", so, ownTypesSt, "own"], ["w", sw, wildTypesSt, "wild"]]) {
          if (!cameIn[k] || !v.hazard?.[k]) continue;
          const di = debrisIn(side, types);
          if (di === "absorb") { v.hazard[k] = false; hazSaid[sk].push("The poison spikes disappeared!"); } else if (di) { side.status = di; hazSaid[sk].push(STATUS_SAY[di]); }
        }
        // Supreme Overlord's count: yours down in this trainer's battle; the trainer's, those before.
        so.fallen = v.trainer?.fallen ?? 0; sw.fallen = v.trainer?.idx ?? 0;
        // Each ability said once while these two face each other (v.abil.shown). One as they meet
        // (Intimidate…): over its owner's head at once, on its own, ENTRY_MS before any move (as
        // the games' banner), the fight held back that long.
        const shown = (v.abil.shown ??= []);
        const said = (keys) => { const out = [...new Set(keys)].filter((k) => k && !shown.includes(k)); shown.push(...out); return out.map((k) => sayName(k.slice(2))).filter(Boolean); };
        so.hp = ownHp(dm, now); sw.hp = hp;
        // The Rival's Potion: its one in the red, once each (RIVAL_POTIONS a battle): its turn.
        const potion = !!v.trainer?.rival && (v.trainer.potions ?? 0) > 0 && hp < RIVAL_POTION_AT && v.trainer.potionIdx !== v.trainer.idx && !switched;
        if (potion) {
          v.trainer.potions--; v.trainer.potionIdx = v.trainer.idx;
          hp = Math.min(1, hp + RIVAL_POTION); v.pick.hp = hp; wild.hp = hp; sw.hp = hp;
        }
        const fell = (l) => (l.length ? [stageWords(l)] : []);
        const entry = { own: [...(swapIn ? ["Switched in!"] : itemTurn ? ["Item used!"] : []), ...said(words.meetOwn), ...fell(meetStages.own), ...hazSaid.own, ...(fieldMine ? fi.said : [])], wild: [...(potion ? ["Potion! +50%"] : []), ...said(words.meetWild), ...fell(meetStages.wild), ...hazSaid.wild, ...(fieldMine ? [] : fi.said)] };
        const entryMs = entry.own.length || entry.wild.length ? ENTRY_MS : 0;
        // Each one's move (moves.js), the weather's boost on it; one its target's ability makes
        // nothing of (Levitate, Water Absorb…) picked again, as the games' AI would (twice at most).
        const moveAt = (k, t, user, how) => { let m = boostIn(pickMove(k, t, Math.random, how), user); for (let n = 0; n < 2 && how.immune?.(m); n++) m = boostIn(pickMove(k, t, Math.random, how), user); return m; }; // (`user`: its side, Mega Sol's own sun) // (picked again only if it knows: a wild one doesn't)
        // Each picks as the games' trainers do (moves.js pickMove `finishes`, `slower`): a move that
        // knocks the other out now (its health against the move's average damage), a quick one
        // first when slower (Kingambit's Sucker Punch to finish, else its Kowtow Cleave).
        const Pk = perkNow();
        const spOwn = speedOf(ownKey, { nature: pk.nature, effort: effortOf(pk) * Pk.speed }) * speedMul(so, weather, terrain);
        const spWild = speedOf(wildKey, { nature: v.pick.nature, effort: v.trainer ? (v.trainer.effort ?? TEAM_EFFORT) : 1 }) * speedMul(sw, weather, terrain);
        let ownTy = typesOf(ownKey), wildTy = typesOf(wildKey);
        // Its form changed (Stance Change as it moves, Ice Face's Noice as it's hit…): its key and types from then.
        const reKey = () => { ownKey = keyNow(so, ownKey0); wildKey = keyNow(sw, wildKey0); wild.dex = wildKey; ownTypesSt = ownTy = typesOf(ownKey); wildTypesSt = wildTy = typesOf(wildKey); };
        const avg = () => 0.5;
        // Each move's average damage, a share of the other's health (as hitWild and hitBack reckon it).
        // STAB as it'll be: Protean's before its first move on any (it becomes it), then its new type's.
        const stabOn = (side, ty, t) => (side.typeAs ? t === side.typeAs : ty.includes(t) || PROTEAN.includes(side.ab));
        const dmgOnWild = (m) => damage(ownKey, wildKey, avg, { ...(sw.typeAs ? { tt: [sw.typeAs] } : {}), mul: stabOn(so, ownTy, m.type) ? 1.5 : 1, type: m.type, ...moveHow({ ...m, power: m.power ?? powerOf(m.name) }), alphaAttacker: !!pk.alpha, alphaTarget: !!v.pick.alpha, targetHp: hp, ctx: { na: pk.nature, ea: effortOf(pk), ...(v.trainer ? { nb: v.pick.nature, eb: v.trainer.effort ?? TEAM_EFFORT } : {}) } }).dmg; // (targetHp: Super Fang's half, trainer.js fixedDamage)
        const dmgOnOwn = (m) => damage(wildKey, ownKey, avg, { ...(so.typeAs ? { tt: [so.typeAs] } : {}), mul: (stabOn(sw, wildTy, m.type) ? 1.5 : 1) * OWN_TAKE, type: m.type, ...moveHow({ ...m, power: m.power ?? powerOf(m.name) }), alphaAttacker: !!v.pick.alpha, alphaTarget: !!pk.alpha, targetHp: ownHpNow, ctx: { nb: pk.nature, ...(v.trainer ? { na: v.pick.nature, ea: v.trainer.effort ?? TEAM_EFFORT } : {}) } }).dmg;
        // Its moves' power as it can tell now (abilities.js powerNow: Facade burned, Brine on one low;
        // moving first or after by Speed and priority, Avalanche hit first).
        const guessOwn = (m) => { const pr = priorityOf(so, m), later = pr < 0 || (pr === 0 && spWild > spOwn); return { ...m, power: powerNow({ name: m.name, power: powerOf(m.name) }, { selfStatus: so.status ?? null, targetStatus: seenStatus(sw), selfHp: so.hp ?? 1, targetHp: hp, selfItem: heldItem(so), targetItem: heldItem(sw), first: !later, hurt: later, selfSpeed: spOwn, targetSpeed: spWild, selfWeight: weightNow(so, ownKey), targetWeight: weightNow(sw, wildKey) }) }; };
        const guessWild = (m) => { const pr = priorityOf(sw, m), later = pr < 0 || (pr === 0 && spOwn > spWild); return { ...m, power: powerNow({ name: m.name, power: powerOf(m.name) }, { selfStatus: sw.status ?? null, targetStatus: seenStatus(so), selfHp: hp, targetHp: so.hp ?? 1, selfItem: heldItem(sw), targetItem: heldItem(so), first: !later, hurt: later, selfSpeed: spWild, targetSpeed: spOwn, selfWeight: weightNow(sw, wildKey), targetWeight: weightNow(so, ownKey) }) }; };
        // Both sides pick as the games' trainers (moves.js pickMove `ai`), yours on a wild one to
        // weaken it, not knock it out (`catching`: its quick move first when slower and in danger);
        // a wild one any of its moves (the games' wild ones have no AI).
        // (A trainer's: its own four, a setup move among them, trainers.js withSetup.)
        const ownSet = movesetOf(ownKey, ownMoves()), wildSet = movesetOf(wildKey, wildMoves());
        const ownHpNow = so.hp ?? 1;
        // What a move that can fail goes by (abilities.js moveFails): `me` its user's side, `foe` the
        // other's, their keys; `hurt` it's been hurt this exchange (or, guessing, the other will hurt it
        // first: not asleep, frozen or resting). Its first turn facing this one: Fake Out.
        // (`took`: the other's hit on it this exchange, for a counter, left out guessing; its health, ability, the weather: Recover, Rest, Rain Dance.)
        const failCtx = (me, foe, meKey, foeKey, moves, firstTurn, hurt, took) => ({ firstTurn, hurt, ...(took !== undefined ? { took } : {}), selfHp: me.hp ?? 1, selfAb: me.ab, weather, terrain, selfGrounded: grounded(me, typesNow(me, typesOf(meKey))), targetStatus: seenStatus(foe), selfStatus: seenStatus(me), targetItem: heldItem(foe), // (Comatose: asleep to them)
          used: me.movesUsed ?? [], known: moves.map((m) => m.name), selfTypes: typesNow(me, typesOf(meKey)), targetTypes: typesNow(foe, typesOf(foeKey)), damp: me.ab === "damp" || foe.ab === "damp" });
        const willHurt = (foe) => !["slp", "frz"].includes(foe.status) && !foe.recharge;
        // A counter's guess (Counter, Mirror Coat: abilities.js counterShare): the other's best hit of that
        // kind on it, returned, if that hit comes first and leaves it standing; else nothing.
        const counterGuess = (m, foe, foeSet, hitMe, myHp, ratio, foeFaster) => {
          const c = COUNTER[m.name], pr = priorityOf(foe === sw ? so : sw, m);
          if (!willHurt(foe) || !(pr < 0 || foeFaster)) return 0;
          const best = Math.max(0, ...foeSet.filter((f) => !f.status && (!c.kind || (c.kind === "physical") === !!f.physical)).map(hitMe));
          return best >= myHp ? 0 : counterShare(m.name, { dmg: best, physical: c.kind ? c.kind === "physical" : true }, ratio);
        };
        // Setup moves (Swords Dance): each one's stages, health, its first turn facing this one.
        // (Held to a move, abilities.js forcedMove: Outrage's rampage, that one.)
        // (Illusion: yours sees the one it looks like, its types.)
        let om = moveAt(ownKey, wildKey, so, { ...(sw.typeAs ? { targetTypes: [sw.typeAs] } : sw.illusion ? { targetTypes: typesOf(sw.illusion.dex) } : {}), selfTypes: typesNow(so, ownTy), held: so.item, targetSize: v.pick.size, moves: drop.move && !forcedMove(so) && drop.move !== so.disabled?.move ? [drop.move] : ownMoves() /* (the one picked disabled since: the AI's, or Struggle) */, weather: weatherFor(so, weather), lock: lockOf(so), force: forcedMove(so), last: so.last, disabled: so.disabled?.move, immune: (m) => knownImmune(sw, m, slotsOf(v.pick.dex, v.pick.form), so, { terrain, defTypes: typesNow(sw, wildTypesSt) }), prio: (m) => priorityOf(so, m), // (Choose moves: the one you picked)
          ai: true, dmgOf: (m) => (COUNTER[m.name] ? counterGuess(m, sw, wildSet, dmgOnOwn, ownHpNow, hpRatio(ownKey, wildKey), spWild > spOwn) : dmgOnWild(guessOwn(m))), targetHp: hp, slower: spWild > spOwn, threatened: wildSet.some((m) => !m.status && dmgOnOwn(m) >= ownHpNow),
          selfAb: so.ab, protectRun: so.protectRun ?? 0, foeIdle: !willHurt(sw), foeLast: wildSet.find((m) => m.name === sw.last) ?? null,
          stages: so.st, selfHp: ownHpNow, first: !so.turns, targetStatus: sw.status, targetConfused: sw.confused ?? 0, selfStatus: so.status ?? null,
          fails: (m) => moveFails(m, failCtx(so, sw, ownKey, wildKey, ownSet, !so.turns, priorityOf(so, m) < 0 && willHurt(sw))), foeBest: Math.max(0, ...wildSet.filter((m) => !m.status).map(dmgOnOwn)),
          ...(v.trainer ? {} : { catching: true, koAt: (hp > RED ? OVERKILL_GREEN : OVERKILL) * hp }) });
        if (sw.illusion && !om.status && !isFixed(om.name)) om = { ...om, eff: effectOnTypes(om.type, typesNow(sw, wildTypesSt)) }; // (as it lands: on what it is)
        let wm = moveAt(wildKey, ownKey, sw, { ...(so.typeAs ? { targetTypes: [so.typeAs] } : {}), selfTypes: typesNow(sw, wildTy), held: sw.item, targetSize: pk.size, weather: weatherFor(sw, weather), lock: lockOf(sw), force: forcedMove(sw), last: sw.last, disabled: sw.disabled?.move, moves: wildMoves(), immune: (m) => knownImmune(so, m, slotsOf(pk.dex, pk.form), sw, { terrain, defTypes: typesNow(so, ownTypesSt) }), prio: (m) => priorityOf(sw, m),
          ...(v.trainer ? { ai: true, dmgOf: (m) => (COUNTER[m.name] ? counterGuess(m, so, ownSet, dmgOnWild, hp, hpRatio(wildKey, ownKey), spOwn > spWild) : dmgOnOwn(guessWild(m))), targetHp: ownHpNow, selfAb: sw.ab, protectRun: sw.protectRun ?? 0, foeIdle: !willHurt(so), foeLast: ownSet.find((m) => m.name === so.last) ?? null, slower: spOwn > spWild, threatened: ownSet.some((m) => !m.status && dmgOnWild(m) >= hp), stages: sw.st, selfHp: hp, first: !sw.turns, targetStatus: so.status, targetConfused: so.confused ?? 0, selfStatus: sw.status ?? null,
            fails: (m) => moveFails(m, failCtx(sw, so, wildKey, ownKey, wildSet, !sw.turns, priorityOf(sw, m) < 0 && willHurt(so))), foeBest: Math.max(0, ...ownSet.filter((m) => !m.status).map(dmgOnWild)) } : { random: true }) });
        // Switched in, as the games': the trainer chose its move against the one that was in (it
        // couldn't know), and it lands on this one: a Ground move on one that flies, a super-effective
        // one on one that resists it. (Its pick and its use, the newcomer's: power, type, ability.)
        if (prevIn?.pick && v.trainer) {
          const pp = prevIn.pick, pkKey = prevIn.key, pSide = prevIn.side ?? newSide("", 1);
          const dmgOnPrev = (m) => damage(wildKey, pkKey, avg, { mul: (wildTy.includes(m.type) ? 1.5 : 1) * OWN_TAKE, type: m.type, ...moveHow({ ...m, power: powerOf(m.name) }), alphaAttacker: !!v.pick.alpha, alphaTarget: !!pp.alpha, targetHp: pSide.hp ?? 1, ctx: { nb: pp.nature, na: v.pick.nature, ea: v.trainer.effort ?? TEAM_EFFORT } }).dmg;
          const meant = moveAt(wildKey, pkKey, sw, { ...(pSide.typeAs ? { targetTypes: [pSide.typeAs] } : {}), selfTypes: typesNow(sw, wildTy), held: sw.item, targetSize: pp.size, weather: weatherFor(sw, weather), lock: lockOf(sw), force: forcedMove(sw), last: sw.last, disabled: sw.disabled?.move, moves: wildMoves(), immune: (m) => knownImmune(pSide, m, slotsOf(pp.dex, pp.form), sw),
            ai: true, dmgOf: dmgOnPrev, targetHp: pSide.hp ?? 1, slower: speedOf(pkKey, { nature: pp.nature, effort: effortOf(pp) }) > spWild, threatened: false, stages: sw.st, selfHp: hp, first: !sw.turns, targetStatus: pSide.status, foeBest: 0 });
          wm = meant.struggle ? meant : boostIn(pickMove(wildKey, ownKey, Math.random, { ...(so.typeAs ? { targetTypes: [so.typeAs] } : {}), selfTypes: typesNow(sw, wildTy), held: sw.item, targetSize: pk.size, weather: weatherFor(sw, weather), moves: [meant.base ?? meant.name], meant: true, force: forcedMove(sw) }), sw);
          wm.meantFor = pp.dex; // (for its words: it struck the one that came in)
        }
        so.turns = (so.turns ?? 0) + 1; sw.turns = (sw.turns ?? 0) + 1;
        // Its nature, and how it's been raised (effort: +1% a heart; its hearts already soften
        // what it takes, hitBack).
        // Who moves first: the faster (Speed, its nature and how it's raised, as spars do; a tie,
        // yours; its ability and stage: Swift Swim in the rain, Speed Boost). The wild one (or a
        // trainer's) faster: it strikes first, and yours, if it's still up, strikes after; else
        // yours first and it hits back (it always did, slow or not).
        const P = perkNow(); // the badges' perks (Boulder, Volcano: its moves; Thunder: it takes less; Soul: Speed)
        // A quick move (Ice Shard, Sucker Punch: PRIORITY) first whatever the Speed, as the games'
        // (it was only so in spars).
        // (Prankster, Gale Wings, Triage: abilities.js priorityOf; Quick Claw, Quick Draw first, Stall last among theirs: quickOf.)
        const prOwn = priorityOf(so, om), prWild = priorityOf(sw, wm);
        const prioOwn = prOwn + quickOf(so, om), prioWild = prWild + quickOf(sw, wm);
        const wildFirst = !potion && (switched || (prioOwn !== prioWild ? prioWild > prioOwn : speedOf(wildKey, { nature: v.pick.nature, effort: v.trainer ? (v.trainer.effort ?? TEAM_EFFORT) : 1 }) * speedMul(sw, weather, terrain) > speedOf(ownKey, { nature: pk.nature, effort: effortOf(pk) * P.speed }) * speedMul(so, weather, terrain)));
        // The two hits in the order they come: the faster first, the second as the first left
        // things (its health, its stages). (Yours was reckoned first always: theirs, striking first,
        // saw its Blaze, Justified, Stamina as your hit would leave them.)
        // Woken from its nap by it: cross, it hits back harder (wildacts.js GRUMPY_HIT).
        if (v.halt && !v.trainer) { if (v.halt.kind === "nap") v.pick.grumpy = true; v.halt = null; v.pick.asleep = false; }
        let hit = { hp, dmg: 0, strong: false, eff: 1, text: "", fainted: false }, back = null;
        // Its move's stages, as the games': its own (Close Combat's Def and SpD down: abilities.js
        // afterHit) and, by chance, the other's (Crunch's Def, spar.js SIDE_EFFECTS), said with its blow
        // ("Def↓ · Self: Def↓ SpD↓"). Kept while these two face each other, as the abilities' stages.
        const stageSaid = { hit: [], back: [] };
        const moveStages = (m, r, res, a, target, k) => {
          const foe = [];
          // Sheer Force: none of its move's extra effects (its power ×1.3 for that, abilities.js onHit).
          // Shield Dust: none on it (abilities.js sheerDrops, shielded).
          const user = k === "hit" ? so : sw, TT = k === "hit" ? W : O, UT = k === "hit" ? O : W;
          const sheer = sheerDrops(user, m) || shielded(target);
          const [what, chance] = sheer ? [] : SIDE_EFFECTS[m.name] ?? [];
          // (Through abilities.js changeStages: Clear Body keeps it off, Contrary turns it round, Mirror
          // Armor sends it back on its user, Defiant and Competitive answer it.)
          const ch = what ? effectChance(user, m, chance) : 0; // (Serene Grace ×2, Parental Bond rolled twice)
          if (STAGE_STATS.includes(what) && !res.fainted && (res.eff ?? 1) > 0 && Math.random() < ch) {
            const x = stageBy(target, what, -1, foe, { by: "other", foe: user });
            words[k].push(...TT(x.said), ...UT(x.foeSaid));
            if (x.foeOut.length) costSaid[k === "hit" ? "own" : "wild"].push(stageWords(x.foeOut));
          }
          if (foe.length) stageSaid[k].push(stageWords(foe));
          // Cotton Down, Gooey (abilities.js afterHit): the user's Speed down, said over it.
          if (a.stages?.def.length) stageSaid[k].push(stageWords(a.stages.def));
          // A status by chance (Flamethrower's burn, Body Slam's paralysis), as the games'; a flinch,
          // only for the one that moved first (the other loses its move).
          // (Leaf Guard: none in the sun; Corrosion poisons a Steel type; Poison Puppeteer confuses one it poisons.)
          if (["par", "brn", "psn", "frz"].includes(what) && !res.fainted && !r.miss && (res.eff ?? 1) > 0 && Math.random() < ch && canStatus(target, what, k === "hit" ? wildTypesSt : ownTypesSt, null, { weather, by: user, terrain })) {
            target.status = what; stageSaid[k].push(STATUS_SAY[what]);
            if (puppet(user, target, what)) stageSaid[k].push(STATUS_SAY.cnf);
          }
          // Confused by chance (Hurricane 3 in 10, Dynamic Punch always: move-stages.js CONFUSE).
          const cc = sheer ? 0 : CONFUSE[m.name] ?? 0;
          if (cc && !res.fainted && !r.miss && (res.eff ?? 1) > 0 && Math.random() < effectChance(user, m, cc) && canStatus(target, "cnf", k === "hit" ? wildTypesSt : ownTypesSt, null, { terrain })) { target.confused = confuseTurns(); stageSaid[k].push(STATUS_SAY.cnf); }
          if (what === "flinch" && !res.fainted && !r.miss && target.ab !== "inner-focus" /* (never flinches) */ && Math.random() < ch) { if (k === "hit" && !wildFirst) wildFlinched = true; if (k === "back" && wildFirst) ownFlinched = true; }
          // Stench: a flinch 1 in 10 on a move with none of its own (abilities.js stenchChance).
          const sc = sheer ? 0 : stenchChance(user, m, what);
          if (sc && !res.fainted && !r.miss && (res.eff ?? 1) > 0 && target.ab !== "inner-focus" && ((k === "hit" && !wildFirst) || (k === "back" && wildFirst)) && Math.random() < sc) { if (k === "hit") wildFlinched = true; else ownFlinched = true; words[k].push(...UT(["stench"])); }
          // (Steadfast: flinched, its Speed +1; said with the blow that made it flinch.)
          // Its own (Superpower's Atk and Def down): over it, with what else it cost (costSaid), not
          // with its blow over the other.
          if (a.stages?.att.length) costSaid[k === "hit" ? "own" : "wild"].push(stageWords(a.stages.att));
        };
        // A setup move (Swords Dance): no blow, its stages up, said over its head (`setupSaid`).
        const setupSaid = { own: "", wild: "" };
        // Dancer (abilities.js dancer): the other dances it too, its stages said over it (statusSaid).
        const setUp = (m, side, k) => {
          const out = [], foe = k === "own" ? sw : so, wk = k === "own" ? "hit" : "back", MT = k === "own" ? O : W, FT = k === "own" ? W : O;
          for (const [st, n] of m.stages) { const x = stageBy(side, st, n, out, { by: "self", foe }); words[wk].push(...MT(x.said), ...FT(x.foeSaid)); }
          if (locks(side) && !side.locked) side.locked = m.name; // (a Choice item, Gorilla Tactics: locked in this one too: Bulk Up first, Bulk Up on)
          setupSaid[k] = `${m.name}! ${out.length ? stageWords(out) : "Nothing more"}`;
          const dn = (foe.hp ?? 1) > 0 ? dancer(foe, m, side) : null;
          if (dn) { words[wk].push(...FT(dn.said), ...MT(dn.foeSaid)); statusSaid[k === "own" ? "wild" : "own"] = `Dancer! ${dn.out.length ? stageWords(dn.out) : "Nothing more"}`; }
        };
        // Sucker Punch failing (abilities.js suckerFails): no blow, "But it failed!".
        let wmFailed = false;
        // Its turn lost (fully paralysed, frozen, flinched) or spent on a status move (Will-O-Wisp):
        // no blow; what happened said over it (setupSaid) and over the other (statusSaid).
        let ownIdle = false, wildIdle = false, ownFlinched = false, wildFlinched = false;
        const statusSaid = { own: "", wild: "" }; // (said over yours, over its: "It's burned!")
        // (Its accuracy as the abilities make it first: Wonder Skin, Victory Star, Sand Veil: abilities.js accRoll.)
        // Good as Gold: nothing; Magic Bounce: back on its user (abilities.js statusMoveAt). Leaf Guard, none
        // in the sun; Corrosion poisons a Poison or Steel type; Poison Puppeteer confuses one it poisons.
        const inflictOn = (m0, target, types, k) => {
          const user = k === "wild" ? so : sw, userTypes = k === "wild" ? ownTypesSt : wildTypesSt, uk = k === "wild" ? "own" : "wild";
          const wk = k === "wild" ? "hit" : "back", UT = k === "wild" ? O : W, TT = k === "wild" ? W : O;
          const give = (u, t, tTypes, sk) => {
            if (!canStatus(t, m0.inflict, tTypes, m0.name, { weather, by: u, terrain })) { statusSaid[sk] = "It doesn't affect it!"; return; }
            if (m0.inflict === "cnf") t.confused = confuseTurns(); else t.status = m0.inflict;
            if (m0.inflict === "slp") t.sleep = sleepTurns(); // (1 to 3 turns lost)
            statusSaid[sk] = STATUS_SAY[m0.inflict] + (puppet(u, t, m0.inflict) ? ` ${STATUS_SAY.cnf}` : "");
          };
          const at = statusMoveAt(target, m0);
          if (at) { target.revealed = true; words[wk].push(...TT([at === "bounce" ? "magic-bounce" : "good-as-gold"])); }
          if (at === "gold") { statusSaid[k] = "It doesn't affect it!"; return; }
          if (at === "bounce") {
            const br = accRoll(target, user, m0, { weather, missRate: m0.missRate }, Math.random, !!m0.miss);
            if (br.miss) statusSaid[uk] = `${m0.name} missed!`; else give(target, user, userTypes, uk);
            return;
          }
          if (pranksterFails(user, m0, types)) { statusSaid[k] = "It doesn't affect it!"; return; } // (Prankster's on a Dark type: nothing)
          const ar = accRoll(user, target, m0, { weather, missRate: m0.missRate }), m = { ...m0, miss: ar.miss };
          words[wk].push(...UT(ar.att), ...TT(ar.def));
          if (m.miss) { statusSaid[k] = `${m.name} missed!`; return; }
          give(user, target, types, k);
        };
        // Touched, hit (abilities.js onContact): Static, Effect Spore, Cute Charm, Mummy, Wandering Spirit,
        // Perish Body, Cursed Body, Spicy Spray, Toxic Debris on the one that hit (said over it); Poison
        // Touch, Toxic Chain on the one hit (with the blow's words). `k`: "hit" yours struck, "back" its.
        const touch = (att, def, m, r, res, k) => {
          const mine0 = k === "hit", AT = mine0 ? O : W, DT = mine0 ? W : O, ak = mine0 ? "own" : "wild";
          const oc = onContact(att, def, m, { landed: !r.miss && r.mul > 0 && (res.eff ?? 1) > 0, defDown: !!res.fainted, attTypes: mine0 ? ownTypesSt : wildTypesSt, defTypes: mine0 ? wildTypesSt : ownTypesSt, weather, terrain });
          words[k].push(...AT(oc.said.att), ...DT(oc.said.def));
          if (oc.attStatus) costSaid[ak].push(STATUS_SAY[oc.attStatus]);
          if (oc.infatuated) costSaid[ak].push("It fell in love!");
          if (oc.disabled) costSaid[ak].push(`${oc.disabled} was disabled!`);
          if (oc.perish) costSaid[ak].push("Both will faint in three turns!");
          if (oc.debris) { v.hazard = { ...(v.hazard ?? {}), [mine0 ? "o" : "w"]: true }; costSaid[ak].push("Poison spikes were scattered!"); } // (its side's next one in: poisoned)
          if (oc.defStatus) stageSaid[k].push(STATUS_SAY[oc.defStatus]);
          if (oc.defCnf) stageSaid[k].push(STATUS_SAY.cnf);
          if (oc.gulpStages?.length) costSaid[ak].push(stageWords(oc.gulpStages)); // (Gulp Missile: its Defense down)
          return oc;
        };
        // Hit, Sand Spit's sandstorm, Seed Sower's Grassy Terrain (abilities.js afterHit `field`): said over its owner (`k`).
        const fieldHit = (f, k) => {
          const w0 = v.wx, t0 = v.terrain;
          v.wx = setWeather(v.wx, f.weather); v.terrain = setTerrain(v.terrain, f.terrain);
          weather = weatherIn(v.wx, strip, so, sw); terrain = v.terrain?.id ?? null;
          if (v.wx !== w0) costSaid[k].push(WEATHER_SAY[v.wx.id]);
          if (v.terrain !== t0) costSaid[k].push(TERRAIN_SAY[v.terrain.id]);
        };
        const skipped = { own: null, wild: null }; // (a turn lost, or thawed: drawn, statusAura)
        const given = { own: null, wild: null }; // (a status given by a move: drawn as it lands)
        const st0 = { own: so.status ?? null, wild: sw.status ?? null };
        const proSaid = { own: "", wild: "" }; // (Protean: its new type, said as it moves)
        const type0 = { own: so.typeAs ?? null, wild: sw.typeAs ?? null }; // (its type before this exchange: its tag till it moves, typeWas)
        // Confused, it hits itself: a typeless 40, physical, its Attack on its own Defense (its share of its health).
        const selfHitOf = (key, nature, effort) => gameDamage(key, key, CONFUSE_POWER, true, 1, Math.random(), { na: nature, ea: effort, nb: nature, eb: effort });
        const cnf0 = { own: !!so.confused, wild: !!sw.confused }; // (confused before: its dizzy look only when newly so)
        let hurtSelf = { own: false, wild: false };
        // (Mold Breaker: the other's ability set aside while its move goes, abilities.js moldOff.)
        const mine = () => { const undo = moldOff(so, sw, om); try { mine1(); } finally { undo(); } };
        const theirs = () => { const undo = moldOff(sw, so, wm); try { theirs1(); } finally { undo(); } };
        const mine1 = () => {
          // Held to Outrage (a rampage) till it moves: a turn lost ends it (abilities.js lostTurn).
          const kept0 = { rampage: so.rampage ?? null, charging: so.charging ?? null };
          lostTurn(so);
          // Resting after Giga Impact, Blast Burn (RECHARGE): this turn lost.
          if (so.recharge) { so.recharge = false; ownIdle = true; setupSaid.own = "It must recharge!"; return; }
          const sk = statusSkip(so);
          skipped.own = sk;
          if (sk === "wake" && so.ab === "early-bird") words.hit.push("o:early-bird"); // (its sleep counted down twice as fast)
          if (sk === "thaw" || sk === "wake") costSaid.own.push(SKIP_SAY[sk]);
          else if (sk && !(sk === "slp" && om.name === "Snore")) { ownIdle = true; setupSaid.own = SKIP_SAY[sk]; return; } // (Snore: used asleep)
          if (loafs(so)) { ownIdle = true; setupSaid.own = "It's loafing around!"; words.hit.push("o:truant"); return; } // (Truant: every other turn)
          if (ownFlinched) { ownIdle = true; setupSaid.own = "It flinched!"; const fs = []; words.back.push(...O(flinchedUp(so, sw, fs)), ...W(fs)); return; } // (Steadfast)
          const cf = confusedTurn(so);
          if (cf === "end") costSaid.own.push("It snapped out of its confusion!");
          else if (cf === "hurt") {
            ownIdle = true; hurtSelf.own = true; setupSaid.own = "It hurt itself in its confusion!";
            so.hp = Math.max(0, so.hp - selfHitOf(ownKey, pk.nature, effortOf(pk))); ownRecoil = { hp: so.hp, fainted: so.hp <= 0.001 };
            return;
          }
          // Infatuated (Cute Charm): one time in two its move lost (abilities.js loveSkip).
          if (loveSkip(so)) { ownIdle = true; setupSaid.own = "It's immobilized by love!"; return; }
          Object.assign(so, kept0);
          if (so.disabled && !om.struggle && (om.base ?? om.name) === so.disabled.move) om = boostIn(struggle(Math.random() < CRIT), so); // (disabled since it was chosen: Struggle, as the games)
          so.last = om.name; // (it moves: still held; Gigaton Hammer not again next turn)
          { const fm = formMove(so, om); if (fm.length) { words.hit.push(...O(fm)); reKey(); lookCheck("ownMove"); } } // (Stance Change: Blade as it uses a damaging move)
          if (!UTILITY[om.name]?.protect) so.protectRun = 0; // (Protect again in a row: less likely, abilities.js useUtility)
          if (!(so.movesUsed ?? []).includes(om.name)) so.movesUsed = [...(so.movesUsed ?? []), om.name]; // (Last Resort's count)
          // A two-turn move (Solar Beam: abilities.js chargeTurn): this turn charging, its words; the hit next exchange.
          if (!om.status && chargeTurn(so, om, weatherFor(so, weather))) { ownIdle = true; setupSaid.own = CHARGE[om.name].say; return; }
          if (vanished(sw, om)) om = { ...om, miss: true, mul: 0, vanished: true }; // (it's out of reach: Shadow Force charging; Earthquake reaches one underground)
          // One that fails as the games' (abilities.js moveFails: Fake Out past its first turn, Focus Punch
          // hurt first, Dream Eater on one awake, Damp…): no blow, its words.
          const why1 = moveFails(om, failCtx(so, sw, ownKey, wildKey, ownSet, so.turns === 1, wildFirst && !!back && !back.setup && back.dmg > 0, tookOwn));
          if (why1 && om.status) { if (UTILITY[om.name]?.protect) so.protectRun = 0; ownIdle = true; setupSaid.own = `${om.name}! ${FAIL_SAY[why1]}`; return; } // (Recover at full health: no blow to miss)
          if (why1) { omHit = { ...om, miss: true }; hit = { ...hit, text: FAIL_SAY[why1] }; return; }
          // A status move with a rule of its own (abilities.js useUtility): Recover's health back (shown as
          // a drain is), Rest asleep and healed, Protect up this exchange, Rain Dance the battle's weather.
          if (om.utility) {
            const u = useUtility(so, om, { hp: so.hp, weather });
            ownIdle = true; if (locks(so) && !so.locked) so.locked = om.name;
            if (u.heal > 0) { so.hp = Math.min(1, so.hp + u.heal); ownRecoil = { hp: so.hp, fainted: false }; }
            if (u.rest) { so.status = "slp"; so.sleep = 2; }
            if (u.protect) so.protecting = true;
            if (u.weather) { v.wx = setWeather(v.wx, u.weather); weather = weatherIn(v.wx, strip, so, sw); words.hit.push(...O(formWeather(so, weather)), ...W(formWeather(sw, weather))); reKey(); lookCheck("ownMove"); } // (Forecast: at once)
            setupSaid.own = `${om.name}! ${u.say}`;
            return;
          }
          // Queenly Majesty, Dazzling, Armor Tail: its priority move at it fails (abilities.js majestyStops).
          const mj1 = majestyStops(sw, so, om, prOwn);
          if (mj1) { sw.revealed = true; words.hit.push(`w:${mj1}`); if (om.status) { ownIdle = true; setupSaid.own = `${om.name}!`; statusSaid.wild = FAIL_SAY.majesty; } else { omHit = { ...om, miss: true }; hit = { ...hit, text: FAIL_SAY.majesty }; } return; }
          // Psychic Terrain: its priority move at one on the ground fails (abilities.js terrainStops).
          if (terrainStops(sw, typesNow(sw, wildTypesSt), so, om, terrain, prOwn)) { if (om.status) { ownIdle = true; setupSaid.own = `${om.name}!`; statusSaid.wild = FAIL_SAY.psychic; } else { omHit = { ...om, miss: true }; hit = { ...hit, text: FAIL_SAY.psychic }; } return; }
          // Its Protect up (abilities.js blockedBy): a move at it stops; a crash, Steel Beam's half, a self-KO all the same.
          if (blockedBy(sw, om, so)) {
            if (om.status) { ownIdle = true; setupSaid.own = `${om.name}!`; statusSaid.wild = FAIL_SAY.protect; return; }
            omHit = { ...om, miss: true }; hit = { ...hit, text: FAIL_SAY.protect };
            const cb = selfHurt(so, om, { miss: true, mul: 0 }, 0, 1, sw);
            if (cb.hurt > 0) { so.hp = Math.max(0, so.hp - cb.hurt); ownRecoil = { hp: so.hp, fainted: so.hp <= 0.001 }; costSaid.own.push(cb.word); }
            return;
          }
          // A counter: what it took this exchange, returned (abilities.js counterShare; trainer.js damage `returned`).
          if (COUNTER[om.name]) om = { ...om, returned: counterShare(om.name, tookOwn, hpRatio(ownKey, wildKey)) };
          if (om.status && om.inflict) { ownIdle = true; setupSaid.own = `${om.name}!`; if (locks(so) && !so.locked) so.locked = om.name; /* (a Choice item: locked in Spore too, as the games and spars) */ inflictOn(om, sw, wildTypesSt, "wild"); return; }
          if (om.status) { setUp(om, so, "own"); return; }
          if (suckerFails(om, potion ? null : wm, wildFirst)) { omHit = { ...om, miss: true }; hit = { ...hit, text: "But it failed!" }; return; }
          if (ionDeluge && om.type === "normal") om = { ...om, type: "electric" }; // (its Plasma Fists before: a Normal move Electric)
          // Its power as the battle stands (abilities.js powerNow: Hex, Facade burned, Avalanche hit first…).
          const pw1 = powerNow(om, { selfStatus: so.status ?? null, targetStatus: seenStatus(sw), selfHp: so.hp, targetHp: sw.hp, selfItem: heldItem(so), targetItem: heldItem(sw), first: !wildFirst, hurt: wildFirst && !!back && !back.setup && back.dmg > 0, targetHurt: sw.hp < hpStart.wild, selfSpeed: spOwn, targetSpeed: spWild, selfWeight: weightNow(so, ownKey), targetWeight: weightNow(sw, wildKey) });
          if (pw1 !== om.power) om = { ...om, power: pw1 };
          const r1 = onHit(so, sw, om, { weather, terrain, attTypes: typesNow(so, ownTypesSt), defTypes: typesNow(sw, wildTypesSt), missRate: om.missRate ?? missOf(om.name), dodge: sizeMiss(v.pick.size) ?? 0, last: wildFirst }); // (Analytic: moving second)
          omHit = { ...om, miss: r1.miss, crit: r1.crit };
          if (om.name === "Plasma Fists" && !r1.miss) ionDeluge = true; // (as the games' Ion Deluge: the Normal moves after it this turn, Electric)
          if (RECHARGE.includes(om.name) && !om.risen && !r1.miss) so.recharge = true; // (its next turn: resting; one risen to it, none)
          hit = hitWild({ ...wild, hp: sw.hp }, ownKey, Math.random, !!pk.alpha, bonus, !!pk.shadow, r1.mul, r1.type, omHit, { na: pk.nature, ea: effortOf(pk) * (om.physical ? P.physical : P.special), ...(v.trainer ? { nb: v.pick.nature, eb: v.trainer.effort ?? TEAM_EFFORT } : {}), ...ttOf(so, sw, wildKey, r1.type, weather) });
          const held1 = hit.fainted && sturdyHolds(sw, sw.hp); // (Sturdy, Focus Sash)
          if (held1) { hit = { ...hit, hp: 0.01, fainted: false }; words.hit.push(`w:${held1}`); }
          if (hit.fainted && SPARES.has(om.name)) hit = { ...hit, hp: 0.01, fainted: false }; // (False Swipe: never a knock-out)
          if (r1.heal) hit = { ...hit, hp: Math.min(1, sw.hp + r1.heal) };
          // Disguise: an eighth lost, Busted (a wild one being caught: a sliver left); Ice Face's Noice, Illusion
          // broken: drawn so as the blow lands (abilities.js onHit).
          if (r1.chip) { const h = Math.max(!v.trainer ? Math.min(0.01, sw.hp) : 0, sw.hp - r1.chip); hit = { ...hit, hp: h, fainted: h <= 0.001 }; }
          if (r1.form || r1.said.def.includes("illusion")) { reKey(); lookCheck("hitWild"); }
          proSaid.own = r1.said.att.filter((x) => PRO_KEY.test(x)).map(sayName)[0] ?? ""; // (Protean: before its move, not with its blow)
          words.hit.push(...O(r1.said.att.filter((x) => !PRO_KEY.test(x))), ...W(r1.said.def));
          const a1 = afterHit(so, sw, om, { ...r1, fainted: hit.fainted, before: sw.hp, after: hit.hp, defTypes: typesNow(sw, wildTypesSt) }, r1.type);
          words.hit.push(...O(a1.att), ...W(a1.def));
          if (a1.field) fieldHit(a1.field, "wild"); // (Sand Spit, Seed Sower)
          // Wimp Out, Emergency Exit (a wild one): taken to half or less, it runs off after this blow (abilities.js wimps).
          if (!v.trainer && !v.raid && wimps(sw, so, om, sw.hp, hit.hp, hit.fainted)) { v.wimped = true; words.hit.push(`w:${sw.ab}`); }
          moveStages(om, r1, hit, a1, sw, "hit");
          // Knock Off: its item gone; Wake-Up Slap wakes it; Smelling Salts cures it (abilities.js afterLanded).
          const al1 = !r1.miss && r1.mul > 0 && hit.eff > 0 && !hit.fainted ? afterLanded(om, sw, sw) : null;
          if (al1 === "sticky") words.hit.push("w:sticky-hold"); else if (al1) stageSaid.hit.push(LANDED_SAY[al1]); // (Sticky Hold: its item stays, its name said)
          const dealt1 = Math.max(0, sw.hp - hit.hp);
          if (dealt1 > 0) tookWild = { dmg: dealt1, physical: !!om.physical };
          sw.hp = hit.hp;
          if (r1.miss) hit.text = `${fullName(pk.dex, pk.form)}'s attack missed!`;
          // Its recoil or crash (abilities.js selfHurt: Brave Bird, High Jump Kick missed).
          const c1 = selfHurt(so, om, r1, dealt1, hpRatio(wildKey, ownKey), sw, hit.fainted); // (and Life Orb, Rocky Helmet, Shell Bell; its Rough Skin, Aftermath…)
          // Static, Flame Body, Poison Point: touching it, a status on yours three times in ten (and the rest: touch).
          const oc1 = touch(so, sw, om, r1, hit, "hit");
          if (oc1.gulp) { c1.hurt += oc1.gulp; c1.chip += oc1.gulp; } // (Gulp Missile: a quarter of yours' health)
          // Drain Punch, Giga Drain: a share of what it dealt back (shown as its move lands, as recoil is); Liquid Ooze: hurt instead.
          const sg1 = DRAIN[om.name] && dealt1 > 0 && !r1.miss ? drainSign(so, sw) : 0, drain1 = sg1 ? dealt1 * DRAIN[om.name] * hpRatio(wildKey, ownKey) : 0;
          if (sg1 > 0) { c1.hurt -= drain1; c1.said.push("drain"); }
          if (sg1 < 0) { c1.hurt += drain1; c1.said.push("liquid-ooze"); }
          // (Said over it, the one it costs, not with its blow over the other: `costSaid`.)
          costSaid.own.push(...[c1.word, ...c1.said.map(sayName)].filter(Boolean));
          if (c1.hurt !== 0) { so.hp = Math.min(1, Math.max(0, so.hp - c1.hurt)); ownRecoil = { hp: so.hp, fainted: so.hp <= 0.001 }; }
          // Outrage (abilities.js rampageAfter): held to it 2 or 3 turns, then confused by fatigue.
          if (rampageAfter(so, omHit, !r1.miss && r1.mul > 0 && hit.eff > 0)) costSaid.own.push(STATUS_SAY.fatigue);
          if (LOSES_TYPE[om.name] && !r1.miss && r1.mul > 0 && hit.eff > 0) so.lost = LOSES_TYPE[om.name]; // (Burn Up: no longer Fire)
          gulpAfter(so, om); // (Gulp Missile: Surf or Dive, its catch held)
        };
        const theirs1 = () => {
          if (potion) return; // (its turn the Potion)
          const kept0 = { rampage: sw.rampage ?? null, charging: sw.charging ?? null };
          lostTurn(sw);
          if (sw.recharge) { sw.recharge = false; wildIdle = true; setupSaid.wild = "It must recharge!"; back = { hp: so.hp, dmg: 0, strong: false, eff: 1, text: "", fainted: false, setup: true }; return; }
          const sk = statusSkip(sw);
          skipped.wild = sk;
          if (sk === "wake" && sw.ab === "early-bird") words.back.push("w:early-bird");
          if (sk === "thaw" || sk === "wake") costSaid.wild.push(SKIP_SAY[sk]);
          else if ((sk && !(sk === "slp" && wm.name === "Snore")) || wildFlinched) { wildIdle = true; setupSaid.wild = sk && !(sk === "slp" && wm.name === "Snore") ? SKIP_SAY[sk] : "It flinched!"; if (!sk || (sk === "slp" && wm.name === "Snore")) { const fs = []; words.hit.push(...W(flinchedUp(sw, so, fs)), ...O(fs)); } back = { hp: so.hp, dmg: 0, strong: false, eff: 1, text: "", fainted: false, setup: true }; return; }
          if (loafs(sw)) { wildIdle = true; setupSaid.wild = "It's loafing around!"; words.back.push("w:truant"); back = { hp: so.hp, dmg: 0, strong: false, eff: 1, text: "", fainted: false, setup: true }; return; } // (Truant: every other turn)
          { const cf = confusedTurn(sw);
            if (cf === "end") costSaid.wild.push("It snapped out of its confusion!");
            else if (cf === "hurt") {
              wildIdle = true; hurtSelf.wild = true; setupSaid.wild = "It hurt itself in its confusion!";
              sw.hp = Math.max(0, sw.hp - spared(selfHitOf(wildKey, v.pick.nature, v.trainer ? v.trainer.effort ?? TEAM_EFFORT : 1))); wildRecoil = { hp: sw.hp, fainted: sw.hp <= 0.001 };
              back = { hp: so.hp, dmg: 0, strong: false, eff: 1, text: "", fainted: false, setup: true }; return;
            } }
          if (loveSkip(sw)) { wildIdle = true; setupSaid.wild = "It's immobilized by love!"; back = { hp: so.hp, dmg: 0, strong: false, eff: 1, text: "", fainted: false, setup: true }; return; }
          Object.assign(sw, kept0);
          if (sw.disabled && !wm.struggle && (wm.base ?? wm.name) === sw.disabled.move) wm = boostIn(struggle(Math.random() < CRIT), sw); // (disabled since it was chosen: Struggle, as the games)
          sw.last = wm.name;
          { const fm = formMove(sw, wm); if (fm.length) { words.back.push(...W(fm)); reKey(); lookCheck("wildMove"); } }
          if (!UTILITY[wm.name]?.protect) sw.protectRun = 0;
          if (!(sw.movesUsed ?? []).includes(wm.name)) sw.movesUsed = [...(sw.movesUsed ?? []), wm.name];
          if (!wm.status && chargeTurn(sw, wm, weatherFor(sw, weather))) { wildIdle = true; setupSaid.wild = CHARGE[wm.name].say; back = { hp: so.hp, dmg: 0, strong: false, eff: 1, text: "", fainted: false, setup: true }; return; }
          if (vanished(so, wm)) wm = { ...wm, miss: true, mul: 0, vanished: true };
          const why2 = moveFails(wm, failCtx(sw, so, wildKey, ownKey, wildSet, sw.turns === 1, !wildFirst && hit.dmg > 0, tookWild));
          if (why2 && wm.status) { if (UTILITY[wm.name]?.protect) sw.protectRun = 0; wildIdle = true; setupSaid.wild = `${wm.name}! ${FAIL_SAY[why2]}`; back = { hp: so.hp, dmg: 0, strong: false, eff: 1, text: "", fainted: false, setup: true }; return; }
          if (why2) { wmFailed = true; back = { hp: so.hp, dmg: 0, strong: false, eff: 1, text: FAIL_SAY[why2], fainted: false }; return; }
          if (wm.utility) {
            const u = useUtility(sw, wm, { hp: sw.hp, weather });
            wildIdle = true; if (locks(sw) && !sw.locked) sw.locked = wm.name;
            if (u.heal > 0) { sw.hp = Math.min(1, sw.hp + u.heal); wildRecoil = { hp: sw.hp, fainted: false }; }
            if (u.rest) { sw.status = "slp"; sw.sleep = 2; }
            if (u.protect) sw.protecting = true;
            if (u.weather) { v.wx = setWeather(v.wx, u.weather); weather = weatherIn(v.wx, strip, so, sw); words.back.push(...W(formWeather(sw, weather)), ...O(formWeather(so, weather))); reKey(); lookCheck("wildMove"); }
            setupSaid.wild = `${wm.name}! ${u.say}`;
            back = { hp: so.hp, dmg: 0, strong: false, eff: 1, text: "", fainted: false, setup: true };
            return;
          }
          const mj2 = majestyStops(so, sw, wm, prWild);
          if (terrainStops(so, typesNow(so, ownTypesSt), sw, wm, terrain, prWild)) { if (wm.status) { wildIdle = true; setupSaid.wild = `${wm.name}!`; statusSaid.own = FAIL_SAY.psychic; back = { hp: so.hp, dmg: 0, strong: false, eff: 1, text: "", fainted: false, setup: true }; } else { wmFailed = true; back = { hp: so.hp, dmg: 0, strong: false, eff: 1, text: FAIL_SAY.psychic, fainted: false }; } return; }
          if (mj2) { so.revealed = true; words.back.push(`o:${mj2}`); if (wm.status) { wildIdle = true; setupSaid.wild = `${wm.name}!`; statusSaid.own = FAIL_SAY.majesty; back = { hp: so.hp, dmg: 0, strong: false, eff: 1, text: "", fainted: false, setup: true }; } else { wmFailed = true; back = { hp: so.hp, dmg: 0, strong: false, eff: 1, text: FAIL_SAY.majesty, fainted: false }; } return; }
          if (blockedBy(so, wm, sw)) {
            if (wm.status) { wildIdle = true; setupSaid.wild = `${wm.name}!`; statusSaid.own = FAIL_SAY.protect; back = { hp: so.hp, dmg: 0, strong: false, eff: 1, text: "", fainted: false, setup: true }; return; }
            wmFailed = true; back = { hp: so.hp, dmg: 0, strong: false, eff: 1, text: FAIL_SAY.protect, fainted: false };
            const cb = selfHurt(sw, wm, { miss: true, mul: 0 }, 0, 1, so);
            if (cb.hurt > 0) { sw.hp = Math.max(0, sw.hp - cb.hurt); wildRecoil = { hp: sw.hp, fainted: sw.hp <= 0.001 }; costSaid.wild.push(cb.word); }
            return;
          }
          if (COUNTER[wm.name]) wm = { ...wm, returned: counterShare(wm.name, tookWild, hpRatio(wildKey, ownKey)) };
          if (wm.status && wm.inflict) { wildIdle = true; setupSaid.wild = `${wm.name}!`; if (locks(sw) && !sw.locked) sw.locked = wm.name; inflictOn(wm, so, ownTypesSt, "own"); back = { hp: so.hp, dmg: 0, strong: false, eff: 1, text: "", fainted: false, setup: true }; return; }
          if (wm.status) { setUp(wm, sw, "wild"); back = { hp: so.hp, dmg: 0, strong: false, eff: 1, text: "", fainted: false, setup: true }; return; }
          if (suckerFails(wm, switched ? null : om, !wildFirst)) { wmFailed = true; back = { hp: so.hp, dmg: 0, strong: false, eff: 1, text: "But it failed!", fainted: false }; return; }
          const ownBefore = so.hp;
          if (ionDeluge && wm.type === "normal") wm = { ...wm, type: "electric" }; // (yours used Plasma Fists first)
          const pw2 = powerNow(wm, { selfStatus: sw.status ?? null, targetStatus: seenStatus(so), selfHp: sw.hp, targetHp: ownBefore, selfItem: heldItem(sw), targetItem: heldItem(so), first: wildFirst, hurt: !wildFirst && hit.dmg > 0, targetHurt: ownBefore < hpStart.own, selfSpeed: spWild, targetSpeed: spOwn, selfWeight: weightNow(sw, wildKey), targetWeight: weightNow(so, ownKey) });
          if (pw2 !== wm.power) wm = { ...wm, power: pw2 };
          const r2 = onHit(sw, so, wm, { weather, terrain, attTypes: typesNow(sw, wildTypesSt), defTypes: typesNow(so, ownTypesSt), missRate: wm.missRate ?? missOf(wm.name), dodge: sizeMiss(pk.size) ?? 0, last: !wildFirst, newcomer: swapIn }); // (Analytic: moving second; Stakeout: on yours just switched in)
          if (wm.name === "Plasma Fists" && !r2.miss) ionDeluge = true;
          back = hitBack({ dex: ownKey, hp: ownBefore, alpha: !!pk.alpha, shadow: !!pk.shadow, hearts: pk.hearts ?? 0, mega: bonus }, wild, Math.random, r2.mul * (v.pick.grumpy ? GRUMPY_HIT : 1) * P.take, r2.type, { ...wm, miss: r2.miss, crit: r2.crit }, { nb: pk.nature, ...(v.trainer ? { na: v.pick.nature, ea: v.trainer.effort ?? TEAM_EFFORT } : {}), ...ttOf(sw, so, ownKey, r2.type, weather) });
          const held2 = back.fainted && sturdyHolds(so, ownBefore);
          if (held2) { back = { ...back, hp: 0.01, fainted: false }; words.back.push(`o:${held2}`); }
          if (back.fainted && SPARES.has(wm.name)) back = { ...back, hp: 0.01, fainted: false };
          if (r2.heal) back = { ...back, hp: Math.min(1, ownBefore + r2.heal) };
          if (r2.chip) { const h = Math.max(0, ownBefore - r2.chip); back = { ...back, hp: h, fainted: h <= 0.001 }; }
          if (r2.form) { reKey(); lookCheck("hitOwn"); }
          if (r2.miss) back.text = "It missed!";
          proSaid.wild = r2.said.att.filter((x) => PRO_KEY.test(x)).map(sayName)[0] ?? "";
          words.back.push(...W(r2.said.att.filter((x) => !PRO_KEY.test(x))), ...O(r2.said.def));
          const a2 = afterHit(sw, so, wm, { ...r2, fainted: back.fainted, before: ownBefore, after: back.hp, defTypes: typesNow(so, ownTypesSt) }, r2.type);
          words.back.push(...W(a2.att), ...O(a2.def));
          if (a2.field) fieldHit(a2.field, "own");
          moveStages(wm, r2, back, a2, so, "back");
          const al2 = !r2.miss && r2.mul > 0 && back.eff > 0 && !back.fainted ? afterLanded(wm, so, so) : null;
          if (al2 === "sticky") words.back.push("o:sticky-hold"); else if (al2) stageSaid.back.push(LANDED_SAY[al2]);
          const dealt2 = Math.max(0, ownBefore - back.hp);
          if (dealt2 > 0) tookOwn = { dmg: dealt2, physical: !!wm.physical };
          if (RECHARGE.includes(wm.name) && !wm.risen && !r2.miss) sw.recharge = true;
          so.hp = back.hp;
          const c2 = selfHurt(sw, wm, r2, dealt2, hpRatio(ownKey, wildKey), so, back.fainted);
          const oc2 = touch(sw, so, wm, r2, back, "back");
          if (oc2.gulp) { c2.hurt += oc2.gulp; c2.chip += oc2.gulp; } // (a wild one being caught: a sliver left, below)
          const sg2 = DRAIN[wm.name] && dealt2 > 0 && !r2.miss ? drainSign(sw, so) : 0, drain2 = sg2 ? dealt2 * DRAIN[wm.name] * hpRatio(ownKey, wildKey) : 0;
          if (sg2 > 0) { c2.hurt -= drain2; c2.said.push("drain"); }
          if (sg2 < 0) { c2.hurt += drain2; c2.chip += drain2; c2.said.push("liquid-ooze"); }
          costSaid.wild.push(...[c2.word, ...c2.said.map(sayName)].filter(Boolean));
          // (A wild one being caught never faints of yours' Rough Skin, Aftermath, Liquid Ooze…: a sliver left, as a blow leaves it.)
          if (c2.hurt !== 0) { let h = Math.min(1, Math.max(0, sw.hp - c2.hurt)); if (!v.trainer && h <= 0.001 && c2.chip > 0 && sw.hp - (c2.hurt - c2.chip) > 0.001) h = 0.01; sw.hp = h; wildRecoil = { hp: sw.hp, fainted: sw.hp <= 0.001 }; }
          if (rampageAfter(sw, { ...wm, miss: r2.miss }, !r2.miss && r2.mul > 0 && back.eff > 0)) costSaid.wild.push(STATUS_SAY.fatigue);
          if (LOSES_TYPE[wm.name] && !r2.miss && r2.mul > 0 && back.eff > 0) sw.lost = LOSES_TYPE[wm.name];
          gulpAfter(sw, wm);
        };
        let omHit = { ...om };
        let tookOwn = null, tookWild = null; // (the other's hit on each this exchange: { dmg, physical }, for a counter)
        let ionDeluge = false; // (Plasma Fists landed this exchange)
        let ownRecoil = null, wildRecoil = null; // (its recoil: yours, its; { hp, fainted } after it)
        const costSaid = { own: [], wild: [] }; // (Recoil!, Life Orb, Rocky Helmet, Shell Bell: over the one it touched)
        const hpStart = { own: so.hp, wild: sw.hp }; // (hurt already this exchange: Assurance)
        if (wildFirst) { theirs(); if (!switched && !back?.fainted && !wildRecoil?.fainted) mine(); }
        else { if (!switched) mine(); if (!hit.fainted && !ownRecoil?.fainted && !v.wimped) theirs(); } // (run off by Wimp Out: no move of its)
        so.protecting = sw.protecting = false; // (Protect: this exchange only)
        v.wx = fieldTick(v.wx); v.terrain = fieldTick(v.terrain); // (the battle's weather and terrain, an exchange less; over: the strip's again)
        if ((sw.status ?? null) !== st0.wild) given.wild = sw.status;
        if ((so.status ?? null) !== st0.own) given.own = so.status;
        // Speed Boost and the like, with the last hit's words (none: the first's).
        { const eo = [], ew = []; (back ? words.back : words.hit).push(...O(endTurn(so, Math.random, sw, ew)), ...W(endTurn(sw, Math.random, so, eo)), ...O(eo), ...W(ew)); } // (Opportunist copying it)
        // Leftovers: a sixteenth back as the exchange ends (each still up), shown then (fx `left`).
        const leftO = !(back?.fainted || ownRecoil?.fainted) ? leftovers(so) : 0, leftW = !(hit.fainted || wildRecoil?.fainted) ? leftovers(sw) : 0;
        if (leftO) { so.hp += leftO; (back ? words.back : words.hit).push("o:leftovers"); }
        if (leftW) { sw.hp += leftW; (back ? words.back : words.hit).push("w:leftovers"); }
        // Its burn or poison as the exchange ends (abilities.js statusEnd), each still up; then a
        // Flame or Toxic Orb's (its holder burned or poisoned). Health as the exchange ends (fx `left`).
        const ownUp = !(back?.fainted || ownRecoil?.fainted), wildUp = !(hit.fainted || wildRecoil?.fainted);
        let endO = 0, endW = 0, orbO = null, orbW = null;
        // First Shed Skin, Hydration (its status gone), Cursed Body's disable a round less, Perish Body's
        // count (0: it faints; a wild one being caught, a sliver left): abilities.js roundEnd.
        const ends = (side, up, T, k) => {
          if (!up) return 0;
          const re = roundEnd(side, weather, Math.random, side, { terrain, types: typesNow(side, k === "own" ? ownTypesSt : wildTypesSt) });
          (back ? words.back : words.hit).push(...T(re.said));
          if (re.cured) costSaid[k].push("Its status was cured!");
          // Rain Dish, Ice Body, Dry Skin, Solar Power; Grassy Terrain's sixteenth (a wild one being caught: a sliver left).
          let dh = 0;
          if (re.hp) {
            dh = re.hp < 0 && k === "wild" ? -spared(-re.hp) : re.hp;
            side.hp = clamp(side.hp + dh, 0, 1);
            if (re.sand) costSaid[k].push("Buffeted by the sandstorm!");
            if (re.grassy) costSaid[k].push("Grassy Terrain! Healed!");
            if (side.hp <= 0.001) return dh;
          }
          if (!re.perished) return dh;
          const x = k === "wild" ? spared(side.hp) : side.hp;
          side.hp -= x; costSaid[k].push("Its perish count fell to 0!");
          return dh - x;
        };
        endO += ends(so, ownUp, O, "own"); endW += ends(sw, wildUp, W, "wild");
        if (ownUp && so.hp > 0.001) { const e = statusEnd(so); if (e.delta) { endO += e.delta; so.hp = clamp(so.hp + e.delta, 0, 1); costSaid.own.push(e.word); } const o = orbStatus(so, ownTypesSt, weather, terrain); if (o) { so.status = orbO = o; costSaid.own.push(STATUS_SAY[o]); } }
        if (wildUp && sw.hp > 0.001) { const e = statusEnd(sw); if (e.delta < 0) e.delta = -spared(-e.delta); if (e.delta) { endW += e.delta; sw.hp = clamp(sw.hp + e.delta, 0, 1); costSaid.wild.push(e.word); } const o = orbStatus(sw, wildTypesSt, weather, terrain); if (o) { sw.status = orbW = o; costSaid.wild.push(STATUS_SAY[o]); } }
        // Bad Dreams (Darkrai): the other asleep an eighth down as the exchange ends (it can faint of it, as the games).
        if (ownUp && wildUp && so.hp > 0.001 && sw.hp > 0.001) {
          // (A wild one, to be caught: it leaves it a sliver, as a blow does; a trainer's: as the games.)
          const bw0 = badDreams(so, sw), bw = bw0 && spared(bw0);
          if (bw0) { endW -= bw; sw.hp = clamp(sw.hp - bw, 0, 1); costSaid.wild.push("Bad Dreams!"); }
          const bo = badDreams(sw, so); if (bo) { endO -= bo; so.hp = clamp(so.hp - bo, 0, 1); costSaid.own.push("Bad Dreams!"); }
        }
        // Their forms as the exchange ends (abilities.js formEnd: Zen Mode, Schooling, Hunger Switch, Power
        // Construct's Complete, its health's share up…), both still up.
        if (ownUp && wildUp && so.hp > 0.001 && sw.hp > 0.001) {
          for (const [side, T, k] of [[so, O, "own"], [sw, W, "wild"]]) {
            const h0 = side.hp, fe = formEnd(side, weather);
            (back ? words.back : words.hit).push(...T(fe.said));
            if (fe.hp !== undefined) { if (k === "own") endO += fe.hp - h0; else endW += fe.hp - h0; costSaid[k].push("Complete Forme!"); }
          }
          reKey(); lookCheck("end");
        }
        // (Written back: kept for the next exchange, and for a ball's odds, statusCatch.)
        v.statuses[drop.addr] = so.status ?? null; v.pick.status = sw.status ?? null;
        v.sleeps[drop.addr] = so.status === "slp" ? so.sleep ?? 0 : 0; v.pick.sleep = sw.status === "slp" ? sw.sleep ?? 0 : 0;
        // It struck first and yours fainted: yours never got its move off.
        const ownStrikes = !switched && !(wildFirst && (back?.fainted || wildRecoil?.fainted));
        if (!ownStrikes) hit = { hp: wildRecoil ? wildRecoil.hp : Number.isFinite(v.pick.hp) ? v.pick.hp : 1, dmg: 0, strong: false, eff: 1, text: "", fainted: !!wildRecoil?.fainted };
        // Its recoil after yours struck (yours first): down if so; its health drops as its own blow
        // lands (fx `wildRecoil`, below), not with yours.
        if (wildRecoil && !wildFirst) hit = { ...hit, fainted: hit.fainted || wildRecoil.fainted };
        // It steps off to battle from a little way (fx.js fightGap: by their sizes), so the two
        // never stand on each other and their moves have room to fly.
        const spot = wildSpot(dm.x, v.x, EDGE, hiFor(this.width), fightGap(this.drawnWidth(pk, "working"), this.drawnWidth(v.pick, "idle")));
        if (Math.abs(spot - dm.x) >= 1) {
          clearWalk(dm);
          dm.from = dm.x;
          dm.target = spot;
          dm.start = now;
          dm.dur = 300;
          dm.moving = true;
          dm.backstep = true;
        }
        // Then: its move (its type that does most) flies over and lands; the wild one flinches,
        // knocked back; then it lets fly back with its own, and yours takes it.
        // It Mega Evolves for the fight (megaStatus): the fight waits till that's over (its form shown
        // after the cocoon bursts), not played under it.
        // Its Mega set not in yet (the first time): asked for now, and the wait is longer, as its
        // Mega Evolution begins once that's in.
        const willMega = mega && !dm.mega;
        const megaReady = !!this.sprites[spriteKey(dressed(pk), true)]?.walkR;
        if (willMega && !megaReady) this.want(pk, cx, true);
        // Protean: "Protean: Grass" first, then its move (PRO_MS later), one after the other.
        const proFirst = (wildFirst ? proSaid.wild : proSaid.own) ? PRO_MS : 0;
        const at = now + 340 + entryMs + proFirst + (willMega ? MEGA_SHORT.burst + (megaReady ? 500 : 1800) : 0);
        dm.dir = v.x > spot ? "r" : "l";
        const sp = reactionAnim("special", hasOf(dMeta)) ?? reactionAnim("spar", hasOf(dMeta));
        const ms = sp ? Math.max(600, msFor(dMeta)(sp)) : 700;
        const launch = at + CHARGE_MS + 20; // it gathers power, then fires
        const fly = Math.round(Math.min(320, Math.max(200, Math.abs(v.x - spot) * 3)));
        // (Its move first: it gathers and fires from the start, yours after it lands.)
        const backAt0 = wildFirst ? at : null;
        const backLaunch0 = wildFirst ? at + CHARGE_MS + 20 : null, backHit0 = wildFirst ? backLaunch0 + fly : null;
        const ownLaunch = wildFirst ? backHit0 + 650 + CHARGE_MS + (proSaid.own ? PRO_MS : 0) : launch;
        const hitAt = ownStrikes ? ownLaunch + fly : (backHit0 ?? at) + 60000; // (never, in this fight)
        const backAt = wildFirst ? backAt0 : hitAt + 650 + (proSaid.wild ? PRO_MS : 0), backLaunch = wildFirst ? backLaunch0 : backAt + CHARGE_MS, backHit = wildFirst ? backHit0 : backLaunch + fly;
        const ownMove = { ...om, eff: hit.eff, blue: ownKey === "6mX" };
        const wildMove = { ...wm, eff: back?.eff ?? 1 };
        const away = v.x > spot ? 1 : -1; // from yours toward the wild one
        if (v.trainer) { v.trainer.fighter = drop.addr; v.trainer.fought = true; } // it fights on till one of them is down
        dm.awakeUntil = Math.max(dm.awakeUntil ?? 0, now + 20000); // awake through the fight, its agent idle or not (it slept between blows)
        v.fight = {
          at, hitAt, backAt, backLaunch, backHit, wildFirst, until: wildFirst ? (ownStrikes ? hitAt + 1100 : backHit + 900) : back ? backHit + 900 : hitAt + 1100,
          x: v.x, own: drop.addr, ownX: spot, ownName: fullName(pk.dex, pk.form), back, ownMove, wildMove, ...hit, ...(ownRecoil ? { ownRecoil } : {}), ...(wildRecoil && back ? { wildRecoil: { hp: wildRecoil.hp, final: !wildFirst } } : {}), ...(leftO || leftW || endO || endW ? { left: { own: leftO + endO, wild: leftW + endW } } : {}),
          blow: { at: hitAt, dir: away, p: hit.fainted ? 1 : om.ultimate || omHit.crit ? Math.max(0.85, power(hit.eff)) : power(hit.eff), style: moveStyle(ownMove.type, ownMove.blue), word: blowWord(hit.eff, omHit.crit), miss: omHit.miss, physical: om.physical, kb: knockMul(pk.size, v.pick.size), num: damageText(hit.dmg, hit.eff), type: ownMove.type, name: om.name },
        };
        if (!ownStrikes || om.status || ownIdle) v.fight.blow = null; // (fainted first: no move of its own; a setup or status move, its turn lost: no blow)
        // A setup move: its words over the one that used it, as it moves (`wildNote` over theirs).
        if (ownStrikes && (om.status || ownIdle) && setupSaid.own) dm.sparNotes = [...(dm.sparNotes ?? []).filter((n) => n.until > now), { at: ownLaunch, until: ownLaunch + SETUP_NOTE_MS, text: setupSaid.own, color: STATUS_COLOR.atk }];
        // A status given (Will-O-Wisp, Thunder Wave): over the one it fell on, as the move lands.
        if (statusSaid.own) dm.sparNotes = [...(dm.sparNotes ?? []).filter((n) => n.until > now), { at: backHit, until: backHit + SETUP_NOTE_MS, text: statusSaid.own, color: STATUS_COLOR[so.status] ?? "#ffffff" }];
        if (statusSaid.wild) v.fight.wildStatus = { text: statusSaid.wild, at: hitAt, until: hitAt + SETUP_NOTE_MS, color: STATUS_COLOR[sw.status] ?? "#ffffff" };
        if (back?.setup) v.fight.wildNote = { text: setupSaid.wild, at: backLaunch, until: backLaunch + SETUP_NOTE_MS };
        // What its move cost each (Recoil!, Life Orb), over it as it lands.
        const ownCostAt = (ownStrikes ? hitAt : backHit ?? at) + 120, wildCostAt = (back ? backHit : hitAt) + 120; // (its burn, its turn lost: when it would have moved)
        if (costSaid.own.length) dm.sparNotes = [...(dm.sparNotes ?? []).filter((n) => n.until > now), { at: ownCostAt, until: ownCostAt + SETUP_NOTE_MS, text: costSaid.own.join(" · "), color: STATUS_COLOR.brn }];
        // Its status, drawn (fx.js statusAura): given as the move lands, burn and poison hurting
        // and an Orb's as the exchange ends, a turn lost (a jolt, frozen solid) or thawed as it'd move.
        const skipAura = (sk, at) => sk === "thaw" ? { at, kind: "thaw", ms: AURA_THAW, type: "ice" } : sk ? statusAura(sk, at, AURA_SKIP, sk === "par" ? { jolt: true } : {}) : null;
        const wAuras = [given.wild && statusAura(given.wild, hitAt, AURA_GIVEN), endW < 0 && statusAura(sw.status, wildCostAt, AURA_TICK), orbW && statusAura(orbW, wildCostAt, AURA_GIVEN),
          skipAura(skipped.wild, backLaunch ?? wildCostAt)].filter(Boolean);
        const oAuras = [given.own && statusAura(given.own, backHit ?? ownCostAt, AURA_GIVEN), endO < 0 && statusAura(so.status, ownCostAt, AURA_TICK), orbO && statusAura(orbO, ownCostAt, AURA_GIVEN),
          skipAura(skipped.own, ownLaunch)].filter(Boolean);
        if (sw.confused && !cnf0.wild) wAuras.push({ at: hitAt, kind: "dizzy", ms: AURA_GIVEN, type: "psychic" });
        if (hurtSelf.wild) wAuras.push({ at: backLaunch ?? wildCostAt, kind: "dizzy", ms: AURA_SKIP, type: "psychic", jolt: true });
        if (so.confused && !cnf0.own) oAuras.push({ at: backHit ?? ownCostAt, kind: "dizzy", ms: AURA_GIVEN, type: "psychic" });
        if (hurtSelf.own) oAuras.push({ at: ownLaunch, kind: "dizzy", ms: AURA_SKIP, type: "psychic", jolt: true });
        if (oAuras.length) dm.auras = [...(dm.auras ?? []).filter((a) => now < a.at + a.ms), ...oAuras];
        if (wAuras.length) v.fight.auras = wAuras;
        // Frozen: tinted from when it's frozen (before: from the start) till it thaws.
        const iceOf = (was, gave, sk, now0, landAt, moveAt, frozen) => (was === "frz" || gave === "frz")
          ? { from: was === "frz" ? 0 : landAt, to: sk === "thaw" ? moveAt : frozen ? Infinity : landAt } : null;
        v.fight.ice = iceOf(st0.wild, given.wild, skipped.wild, now, hitAt, backLaunch ?? wildCostAt, sw.status === "frz");
        dm.ice = iceOf(st0.own, given.own, skipped.own, now, backHit ?? ownCostAt, ownLaunch, so.status === "frz");
        // Protean: its new type, over it as it sets off (before its first move, once).
        // (PRO_MS before its move's name shows: one, then the other, in the same place.)
        const proAt = (t) => t - CHARGE_MS - PRO_MS;
        if (proSaid.own) { const a = proAt(ownLaunch); dm.sparNotes = [...(dm.sparNotes ?? []).filter((n) => n.until > now), { at: a, until: a + PRO_MS, text: proSaid.own, color: ABIL_COLOR }]; }
        if (proSaid.wild) { const a = proAt(backLaunch); v.fight.wildPro = { text: proSaid.wild, at: a, until: a + PRO_MS }; }
        // Its type tag: the type it was till its own move sets off (its Protean note, or its move's
        // name), then the new one (the Legend Plate's Judgment too); not the new one under a blow before it.
        const typeWas = {};
        if ((so.typeAs ?? null) !== type0.own) typeWas.own = { from: type0.own, at: proSaid.own ? proAt(ownLaunch) : ownLaunch - CHARGE_MS };
        if ((sw.typeAs ?? null) !== type0.wild) typeWas.wild = { from: type0.wild, at: proSaid.wild ? proAt(backLaunch) : backLaunch - CHARGE_MS };
        if (typeWas.own || typeWas.wild) v.fight.typeWas = typeWas;
        // Its form as it changes (Stance Change as it sets off, Disguise as the blow lands, Zen Mode as the
        // exchange ends: lookLog): drawn so from then (fight.looks), its sprite asked for now, its usual one till it's in.
        const whenAt = { entry: now + 300, ownMove: ownLaunch - CHARGE_MS, wildMove: backLaunch - CHARGE_MS, hitWild: hitAt, hitOwn: backHit, end: Math.max(ownCostAt, wildCostAt) };
        const looks = {};
        for (const k of ["own", "wild"]) if (lookLog[k].length) looks[k] = { from: look0[k], steps: lookLog[k].map((x) => ({ at: whenAt[x.when], look: x.look })).sort((a, b) => a.at - b.at) };
        if (looks.own || looks.wild) v.fight.looks = looks;
        for (const x of lookLog.own) if (x.look) this.want(pk, cx, false, x.look);
        for (const x of lookLog.wild) if (x.look) this.want(v.pick, cx, false, x.look);
        if (sw.illusion) this.want(v.pick, cx, false, sw.illusion);
        // (The Legend Plate's Arceus wears that type from then too: its sprite asked for now, the usual one till it's in.)
        if (typeWas.own && so.typeAs) this.want(pk, cx, false, so.typeAs);
        if (typeWas.wild && sw.typeAs) this.want(v.pick, cx, false, sw.typeAs);
        if (costSaid.wild.length) v.fight.wildCost = { text: costSaid.wild.join(" · "), at: wildCostAt, until: wildCostAt + SETUP_NOTE_MS };
        // The other abilities, in the words of the hit they touched ("Super effective! · Levitate").
        const named = { hit: [...said(words.hit), ...stageSaid.hit], back: [...said(words.back), ...stageSaid.back] };
        // As they meet: over each one's head now, before the moves.
        const shownAt = now + 300, shownTo = shownAt + ENTRY_MS;
        if (entry.wild.length) v.fight.entry = { text: entry.wild.join(" · "), at: shownAt, until: shownTo };
        if (entry.own.length) dm.sparNotes = [...(dm.sparNotes ?? []).filter((n) => n.until > now), { at: shownAt, until: shownTo, text: entry.own.join(" · "), color: ABIL_COLOR }];
        if (v.fight.blow) v.fight.blow.word = withAbil(v.fight.blow.word, named.hit);
        else if (named.hit.length) named.back.unshift(...named.hit);
        const ownAt = ownLaunch - CHARGE_MS - 20; // it gathers power (after the wild one's blow, slower)
        const seq = ownStrikes ? [{ at: ownAt, until: ownAt + ms, anim: sp }] : [];
        if (back && !back.setup) seq.push({ at: backHit, until: backHit + 600, anim: reactionAnim("startle", hasOf(dMeta)) });
        const reactEnd = Math.max(back ? backHit + 700 : 0, ownStrikes ? ownAt + ms + 300 : 0);
        dm.react = { seq, until: reactEnd, face: dm.dir, ...(ownStrikes && !om.status && !ownIdle ? { shot: { at: ownLaunch, until: hitAt, from: spot, to: v.x, move: ownMove } } : {}) };
        if (back && !back.setup) (dm.blows ??= []).push({ at: backHit, dir: -away, p: back.fainted ? 1 : wm.ultimate || wm.crit ? Math.max(0.85, power(back.eff)) : power(back.eff), style: moveStyle(wildMove.type), word: withAbil(blowWord(back.eff, wm.crit), named.back), miss: wm.miss || wmFailed, physical: wm.physical, kb: knockMul(v.pick.size, pk.size), num: damageText(back.dmg, back.eff, true), type: wildMove.type, name: wm.name });
        dm.pauseUntil = v.fight.until + 1500;
        dm.battleUntil = v.fight.until + 3000; // it Mega Evolves for the fight (megaStatus)
      }
      changed = true;
    } else if (dm && dMeta) {
      const row = rowAt(list[dj], dj);
      const hit = dropTarget(list.flatMap((b, j) => (b.address === drop.addr || !this.mons[b.address] ? [] : [{ addr: b.address, b, x: this.mons[b.address].x, row: rowAt(b, j) }])), dm.x, row);
      const s = hit && this.mons[hit.addr];
      const sMeta = s && this.spriteFor(ids[hit.addr], hit.b.status);
      if (s && sMeta) {
        stopHere(s);
        // Right on top: it steps beside the other first.
        if (Math.abs(dm.x - s.x) < 30) { dm.x = dm.from = dm.target = teaseSpot(dm.x, s.x, EDGE, hiFor(this.width)); dm.dur = 1; }
        for (const o of list) if (this.mons[o.address]?.tease?.victim === hit.addr) this.mons[o.address].tease = null;
        if (s.mood === "sleep") {
          const sparAt = onPoke(dm, s, now, hasOf(dMeta), hasOf(sMeta), msFor(dMeta), msFor(sMeta));
          dm.tease = { victim: hit.addr, phase: "poke", sparAt };
          dm.pauseUntil = s.pauseUntil = sparAt + 3000;
        } else {
          const hearts = now - (dm.lastSpar ?? -Infinity) >= SPAR_GAP && now - (s.lastSpar ?? -Infinity) >= SPAR_GAP;
          dm.tease = null;
          fight(list[dj], dm, hit.b, s, hearts ? FRIEND.spar : 0);
          if (hearts && this.leader) { research("spar"); earn("tip", TIP.drop); }
        }
        changed = true;
      }
    }
    // Teasing: now and then an idle one walks over to one asleep on its row, pokes it awake and
    // they spar (react.js teasePair, onPoke). One at a time; off with Sparring, and at the campfire.
    if (settingsNow().spar && !lanHold && !this.campfire && Math.random() < TEASE_CHANCE * (attack ? 10 : 1) && !list.some((a) => this.mons[a.address]?.tease)) {
      const cands = list.flatMap((a, j) => {
        const m = this.mons[a.address];
        if (!m || m.moving || family[a.address] || (m.react && now < m.react.until)) return [];
        return [{ addr: a.address, x: m.x, row: rowAt(a, j), mood: m.mood, lastSpar: m.lastSpar }];
      });
      // X Attack: any two (attackPair), the other held where it is till the attacker gets there.
      const pair = attack ? attackPair(cands, now, BOOST_GAP) : teasePair(cands, now);
      if (pair) {
        const m = this.mons[pair[0].addr];
        m.tease = { victim: pair[1].addr, phase: "walk", any: attack };
        m.lastSpar = now;
        if (attack) this.mons[pair[1].addr].pauseUntil = now + 8000;
        walk(m, teaseSpot(m.x, pair[1].x, EDGE, hiFor(this.width)), SPEED.idle * 1.5);
        changed = true;
      }
    }
    for (const a of list) {
      const m = this.mons[a.address];
      const t = m?.tease;
      if (!t) continue;
      const b = list.find((x) => x.address === t.victim);
      const s = b && this.mons[b.address];
      const meta = this.spriteFor(ids[a.address], a.status);
      const sMeta = b && this.spriteFor(ids[b.address], b.status);
      if (!s || !meta || !sMeta) { m.tease = null; continue; }
      if (t.phase === "walk") {
        if (m.moving) continue;
        // Got there: still idle, and the other still asleep where it was? Otherwise it lets it be.
        // (X Attack: anyone not needing you, asleep or awake.)
        const ok = t.any ? m.mood !== "blocked" && s.mood !== "blocked" : m.mood === "idle" && s.mood === "sleep";
        if (!ok || s.moving || Math.abs(m.x - s.x) > TEASE_GAP + 20) { m.tease = null; continue; }
        if (s.mood !== "sleep") { m.tease = null; fight(a, m, b, s); changed = true; continue; }
        t.sparAt = onPoke(m, s, now, hasOf(meta), hasOf(sMeta), msFor(meta), msFor(sMeta));
        t.phase = "poke";
        m.pauseUntil = s.pauseUntil = t.sparAt + 3000;
        changed = true;
      } else if (now >= t.sparAt) {
        m.tease = null;
        if (m.moving || s.moving) continue;
        fight(a, m, b, s);
        changed = true;
      }
    }
    if (this.lanShow(now, cx, duelOn, live)) changed = true;
    if (this.visit(list, ids, g, now, cx)) changed = true;
    if (this.leader) this.syncFighting(list);
    this.pendingRaid(now); // strikes held for a Mega Evolution
    if (this.raidTick(list, ids, now, cx)) changed = true;
    if (this.leader && now - (this.giftsAt ?? 0) > 30000) { this.giftsAt = now; this.giveBadgeGifts(); }
    for (const k of Object.keys(this.mons)) if (!live.has(k)) { delete this.mons[k]; changed = true; }
    this.fxSchedule(cx, now);
    // Snow, leaves and a rainbow's fade: a redraw once a second (AMBIENT_MS), no more.
    // (Its own clock: `drawnAt` is when a frame was really drawn, which a hidden strip doesn't do;
    // set here, a strip back from another tab seemed drawn a moment ago, so a wild one wasn't put
    // where it is now and dashed across to catch up.)
    if (changed || ((this.snowing || this.rainbow) && now - (this.ambientAt ?? 0) >= AMBIENT_MS)) { this.ambientAt = now; cx.notify(); }
  }

  // ---- the menu (right-click on the strip; a popup with props { menu }) ----

  // Moves the strip to `place` with `rows` rows, by rewriting the shown layout.
  // `place` null: only the rows change, wherever it is (e.g. where Herdr docked it on install).
  applyLayout(place, rows, close = true) {
    const tree = layout();
    const px = rows * rowHeight(scaleIn(blockProps(tree, MOD)));
    const next = place ? placeBlock(tree, MOD, place, rows, px) : setRows(tree, MOD, rows, px);
    // The right panel stays the Files/Changes buttons' to open and close (they remember it per
    // space): the strip shows there whenever that panel is open.
    if (next) run("layout.set", { layout: next });
    if (close) closeOverlay(props()?.overlay);
  }

  // Settings → Strip → Size: the Pokémon's scale, and the block's height to match.
  applySize(scale) {
    const tree = layout();
    const withScale = setBlockProps(tree, MOD, { scale });
    const next = withScale && setRows(withScale, MOD, rowsOf(tree, MOD), rowsOf(tree, MOD) * rowHeight(scale));
    if (next) run("layout.set", { layout: next });
  }

  // Update by itself: the newer version, once (a failed one waits for Update now, by hand).
  autoUpdate() {
    if (!this.leader || this.autoUpdating) return;
    if (!shouldAutoUpdate(settingsNow().autoUpdate, this.latest, VERSION, shared(AUTO_KEY))) return;
    this.autoUpdating = true;
    const to = this.latest;
    // Noted before: the copy reloads as soon as the new files land, maybe before this goes on.
    // The new one shows "Updated to" only if it is that version (so it did update).
    setShared(AUTO_KEY, { tried: to, at: Date.now() });
    setShared(UPDATED_KEY, { from: VERSION, to, at: Date.now() });
    // Failed (a write refused halfway?): tried again in a few hours (update.js RETRY_MS).
    updateNow().catch((e) => setShared(AUTO_KEY, { tried: to, at: Date.now(), failed: true, why: String(e?.message ?? e).slice(0, WHY_MAX) })).finally(() => { this.autoUpdating = false; });
  }

  // The update waiting on GitHub (its version), or null.
  update() {
    return isNewer(this.latest, VERSION) ? this.latest : null;
  }

  openMenu() {
    const update = this.update();
    const m = menuParts();
    // Rows of 30, the chip sections 46 each, a divider, the update note.
    // (A row of chips wraps past CHIPS_ROW of them: 26 more for the second line; all 7 balls ran
    // off the popup's edge.)
    const chipsH = (n) => (n ? 46 + (n + 1 > CHIPS_ROW ? 26 : 0) : 0);
    const height = 16 + 30 * (5 + m.calls.length) + chipsH(m.balls.length) + chipsH(m.baits.length) + 10 + (m.balls.length || m.baits.length ? 10 : 0) + (update ? 56 : 0);
    openOverlay({ mod: MOD, kind: "popup", width: 380, height, props: { menu: true, update } }); // room for every ball and Berry, with icons
  }

  // The right-click menu: the Box (with the Bag, Shop, Today and Pokédex) and Settings, each a
  // dialog of its own; the ball and the Berry to throw, switched there and then; Honey and the
  // Azure Flute at hand; and a newer release when there is one.
  renderMenu() {
    const t = theme();
    const b = bag();
    const n = Object.values(b.items).reduce((x, y) => x + y, 0);
    const got = badges(summary(stats(), 0), b.marks, liveForBadges()).filter((x) => x.earned).length;
    const daily = dailyNow();
    const done = daily.tasks.filter((x) => x.n >= x.goal).length;
    const m = menuParts(b);
    const row = (id, txt, note, on, close = true) => h_flex()
      .id(id).h(28).px(8).rounded(6).items_center().justify_between()
      .text_size(12.5).text_color(t.foreground).cursor_pointer().hover((st) => st.bg(t.hover))
      .on_click((_e, cx) => { if (close) closeOverlay(props()?.overlay); on(); cx.notify(); })
      .child(txt)
      .child(div().text_size(11.5).text_color(t.muted).child(note));
    // A row of chips under a label: one on (the ball or the Berry in use); a click switches to it.
    const chips = (id, label, opts, cur, pick) => v_flex().h(opts.length > CHIPS_ROW ? 70 : 44).px(8).gap(3).justify_center()
      .child(div().text_size(11).text_color(t.muted).child(label))
      .child(h_flex().gap(3).flex_wrap().items_center().children(opts.map(([v, txt]) => div().id(`${id}-${v ?? "none"}`)
        .h(22).px(6).rounded(5).flex().items_center().flex_none().text_size(11.5).border_1()
        .border_color(v === cur ? t.accent : t.border).bg(v === cur ? t.selected : "#00000000")
        .text_color(v === cur ? t.foreground : t.muted).cursor_pointer().hover((st) => st.bg(t.hover))
        .on_click((_e, cx) => { pick(v); cx.notify(); })
        .when(!!ITEMS[v], (e2) => e2.gap(3).pl(4).child(this.itemMark(v, 16)))
        .child(txt))));
    // The chips show each one's picture and count; the label says which is set.
    const named = (v, auto) => (v && ITEMS[v] ? ITEMS[v].name : v === null && !auto ? "None" : "Auto");
    return v_flex()
      .id("pokemon-menu").size_full().p(8).gap(2).bg(t.popover)
      .child(row("open-bag", "Box", `${boxCount()} Pokémon · ${n} item${n === 1 ? "" : "s"} · ${got}/8`, () => openBag("box")))
      .child(row("open-today", "Today", `Research ${done}/${daily.tasks.length} · ${money(b.money)}`, () => openBag("today")))
      // The Battle Tower: start a climb (its first trainer comes as soon as nothing else is here),
      // or give one up.
      .child((() => {
        const tw = towerNow();
        return tw.run
          ? row("menu-tower", "🗼 Battle Tower: give up", `${tw.run.wins} win${tw.run.wins === 1 ? "" : "s"} · ${Math.max(0, towerLives(tw.run) - tw.run.faints)} lives left`, () => { saveTower({ ...tw, best: Math.max(tw.best, tw.run.wins), run: null }); unfreezeHp(tw.run.at, Date.now()); })
          : row("menu-tower", "🗼 Battle Tower", `${tw.best ? `Best ${tw.best} · ` : ""}${towerLives()} li${towerLives() === 1 ? "fe" : "ves"}`, () => saveTower({ ...tw, run: { at: Date.now(), wins: 0, faints: 0, out: [], nextAt: 0, lives: towerLives() } }));
      })())
      // Choosing moves against a trainer, on or off at once (Settings → Choose moves).
      .child(row("menu-choose", `🎯 Choose moves: ${settingsNow().chooseMoves ? "On" : "Off"}`, settingsNow().chooseMoves ? "you pick each move vs trainers" : "they fight by themselves", () => setSetting("chooseMoves", !settingsNow().chooseMoves)))
      .when(m.balls.length > 0 || m.baits.length > 0, (el) => el.child(div().h(1).mx(8).my(4).bg(t.border)))
      .when(m.balls.length > 0, (el) => el.child(chips("menu-ball", `Ball to throw · ${named(m.ball, true)}`, [[null, "Auto"], ...m.balls.map((id) => [id, String(b.items[id])])], m.ball,
        (v) => setShared(BALL_KEY, v))))
      .when(m.baits.length > 0, (el) => el.child(chips("menu-bait", `Berry before each ball · ${named(m.bait)}`, [[AUTO_BAIT, "Auto"], [null, "None"], ...m.baits.map((id) => [id, String(b.items[id])])], m.bait,
        (v) => setShared(BAIT_KEY, v))))
      .children(m.calls.map((id) => row(`menu-${id}`, id === "honey" ? "Call a wild Pokémon" : "Call a legendary", `${ITEMS[id].name} · ${b.items[id]} left`, () => {
        if (!hasItem(id)) return;
        saveBag(addItem(bag(), id, -1));
        setShared(id === "honey" ? HONEY_KEY : LEGEND_KEY, Date.now());
      })))
      .child(div().h(1).mx(8).my(4).bg(t.border))
      .child(row("open-settings", "Settings", "", () => openSettings(props()?.update)))
      // A newer release: an installed copy never updates by itself.
      .when(!!props()?.update, (el) => el
        .child(div().h(4))
        .child(div().px(8).text_size(11).text_color(t.dim).child(`Update: ${props().update} (you have ${VERSION})`))
        .child(div().px(8).text_size(11.5).text_color(t.muted)
          .child("Settings → Updates → Update now. Your Pokémon are kept.")));
  }

  initSettings(cx) {
    // The Update pill opens Updates; the very first time, the Guide (how to play), then the Strip.
    const firstTime = !shared(GUIDE_KEY);
    if (firstTime) setShared(GUIDE_KEY, Date.now());
    this.settingsTab = props()?.tab ?? (props()?.update ? "updates" : firstTime ? "guide" : "strip");
    this.unlocking = false; // Trainer → Unlock all, asked once: "Sure?"
    this.updating = null; // null | "running" | "done" | an error message
    // Update by hand: the two lines in fields, to select and copy (no clipboard for mods).
    const hand = manualUpdate();
    this.handAgent = InputState.new({ placeholder: "" });
    this.handAgent.set_value(hand.agent);
    this.handShell = InputState.new({ placeholder: "" });
    this.handShell.set_value(hand.shell);
    this.sidebar = null; // Better Sidebar: "missing" | "patched" | "outdated" | "unpatched" (null: checking)
    this.patching = null; // null | "running" | an error message
    cx.spawn(async (cx) => {
      this.sidebarMod = await sidebarModHere();
      this.sidebar = await sidebarState().catch(() => "missing");
      cx.notify();
    });
    // Opening Settings checks GitHub for a newer release once, now (the strip only does daily).
    this.checking = true;
    cx.spawn(async (cx) => {
      try { this.latestNow = await latestVersion(Date.now(), true); } catch {}
      this.checking = false;
      cx.notify();
    });
  }

  // Agent cards: Off, Sidebar or Right panel. Undoes whatever there was, then: in the sidebar,
  // Pokémon Sidebar when it is installed, else the Agents list drawn as cards when the layout has one, else Better Sidebar's rows (patched
  // if need be), else a Party panel there; or a Party panel in the right panel.
  setCards(v, tree, betterHere) {
    let next = placeParty(unswapAgents(fromPokemonSidebar(tree)), MOD, null);
    let better = false;
    if (v === "sidebar") {
      if (this.sidebarMod && toPokemonSidebar(next)) next = toPokemonSidebar(next); // Pokémon Sidebar, when installed
      else if (hasAgentsList(next)) next = swapAgents(next, MOD);
      else if (betterHere) better = true;
      else next = placeParty(next, MOD, "sidebar") ?? next;
    } else if (v === "panel") next = placeParty(next, MOD, "panel") ?? next;
    if (settingsNow().sidebar !== better) setSetting("sidebar", better);
    if (better && (this.sidebar === "unpatched" || this.sidebar === "outdated")) {
      this.patching = "running";
      patchSidebar(this.sidebar === "outdated").then(async () => { this.patching = null; this.sidebar = await sidebarState(); }).catch((e) => { this.patching = String(e?.message ?? e); });
    }
    if (JSON.stringify(next) !== JSON.stringify(tree)) run("layout.set", { layout: next });
  }

  // Once, after an update brings Pokémon Sidebar: a player whose agents are cards in the sidebar
  // (the Agents list drawn as cards, a Party list there, or Better Sidebar's patched rows) gets
  // Pokémon Sidebar in its place, as a new player does. Anyone else (cards off, in the right
  // panel, a built-in layout) is left as they are: Settings → Agent cards → Sidebar does it.
  moveToPokemonSidebar(now) {
    const tree = layout();
    if (!tree) return;
    setShared(MOVED_KEY, now);
    if (SHIPPED.includes(shared("layout")) || usesPokemonSidebar(tree) || !toPokemonSidebar(tree)) return;
    const betterHere = usesMod(tree, "better-sidebar");
    const inSidebar = agentsSwapped(tree) || partyPlace(tree) === "sidebar" || (settingsNow().sidebar && betterHere);
    if (inSidebar) this.setCards("sidebar", tree, betterHere);
  }

  // A new player's first run: Agent cards in the sidebar, and Pokémon in notifications. On a built-in layout, a copy of it is
  // made first (as Settings' "Make it mine"), which Herdr shows at once; ticks wait for it (30 s at
  // most). Better Sidebar's rows are left alone (cards there need its patch: an opt-in).
  defaultCards(now) {
    if (now - this.firstCards > 30000) { this.firstCards = null; return; }
    if (this.sidebarMod === undefined) return; // still looking for Pokémon Sidebar
    const name = shared("layout");
    if (SHIPPED.includes(name)) {
      if (!this.cloning) { this.cloning = true; run("layout.clone", { name }); }
      return;
    }
    this.firstCards = null;
    let tree = layout();
    if (!tree) return;
    // Notifications too: each agent's leads with its Pokémon (unless another mod draws them).
    if (!toastMod(tree)) { tree = setToast(tree, MOD); run("layout.set", { layout: tree }); }
    if (partyPlace(tree) || agentsSwapped(tree) || usesPokemonSidebar(tree)) return;
    if (this.sidebarMod && toPokemonSidebar(tree)) { run("layout.set", { layout: toPokemonSidebar(tree) }); return; }
    if (hasAgentsList(tree) || (placesIn(tree).includes("sidebar") && !usesMod(tree, "better-sidebar"))) this.setCards("sidebar", tree, false);
  }

  // The Settings dialog, in tabs: Strip (where and how it's drawn, the cards), Herd (the games'
  // mechanics), Trainer (catching, legendaries), Sound and Updates. Every change applies at once;
  // it stays open (Esc closes it).
  renderSettings() {
    const t = theme();
    const st = settingsNow();
    const tab = this.settingsTab ?? "strip";
    const kit = this.settingsKit(t, st);
    const TABS = [["guide", "Guide"], ["strip", "Strip"], ["herd", "Herd"], ["trainer", "Trainer"], ["sound", "Sound"], ["updates", "Updates"], ["about", "About"]];
    const body = tab === "guide" ? this.settingsGuide(kit, t)
      : tab === "herd" ? this.settingsHerd(kit, st)
      : tab === "trainer" ? this.settingsTrainer(kit, st, t)
      : tab === "sound" ? this.settingsSound(kit)
      : tab === "updates" ? this.settingsUpdates(kit)
      : tab === "about" ? this.settingsAbout(kit, t)
      : this.settingsStrip(kit, st);
    const upd = this.newerVersion();
    // The title and the tabs stay; the tab's page scrolls (a short window shows it all, a step at a time).
    return v_flex().id("pokemon-settings").size_full().min_h(0).pt(18).bg(t.popover)
      .child(h_flex().px(18).pb(10).justify_between().items_center().flex_none()
        .child(div().text_size(15).font_semibold().text_color(t.foreground).child("Settings"))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .child(h_flex().px(14).pb(10).gap(4).flex_none().children(TABS.map(([k, txt]) => {
        const on = tab === k;
        return h_flex().id(`set-tab-${k}`).h(28).px(10).gap(4).rounded(6).items_center().cursor_pointer()
          .bg(on ? t.selected : "#00000000").hover((s2) => s2.bg(on ? t.selected : t.hover))
          .when(k === "trainer", (el) => el.border_1().border_color(on ? t.accent : "#f2c94c80"))
          .on_click((_e, cx) => { this.settingsTab = k; this.unlocking = false; cx.notify(); })
          .when(k === "trainer", (el) => el.child(div().text_size(12).text_color(SHINY_GOLD).child("✨")))
          .child(div().text_size(12.5).text_color(on ? t.foreground : t.muted).when(on, (e2) => e2.font_semibold()).child(txt))
          .when(k === "updates" && !!upd, (el) => el.child(div().size(6).rounded_full().bg(t.accent)));
      })))
      .child(v_flex().id(`settings-${tab}`).flex_1().min_h(0).overflow_y_scrollbar().px(18).pb(18).gap(8).children(body));
  }

  // Guide: how to play at a glance: a tile a topic, an icon, a title and a line.
  settingsGuide({ heading }, t) {
    const TIPS = [
      ["☰", "The menu", "☰ in the strip's corner, or right-click the ground: Box, Today, Shop, Settings."],
      ["👆", "Your herd", "Click one: go to its agent. Right-click: its menu (items, bring one out of the Box, another kind)."],
      ["🎁", "Wild Pokémon", "Click one walking by for its gift and ₽, again to throw a ball."],
      ["⚔️", "Weaken it", "Drop one of yours on it (a Mega Evolves, and hits harder). Stop at red."],
      ["🍒", "Berries", "Razz before a ball: easier catch. Oran, Sitrus: hearts."],
      ["✨", "Rare ones", "Shiny 1 in 64 · Alpha α 1 in 40 · Legendary 1 in 150."],
      ["📋", "Today", "3 tasks a day. All three: 5 Ultra Balls and an Azure Flute, to call a legendary when you're ready."],
      ["₽", "Pokédollars", "Jobs pay by the minute. Shop: ☰ → Box → Shop."],
      ["🥚", "Raids", "Work lays an egg (twice a day at most). Drag yours onto its boss, once a minute each."],
      ["🌈", "Weather", "Rain, night or the season boosts some types: their moves hit harder, more walk by (Today)."],
      ["🔒", "Box", "Lock the ones you keep; Select… to release the rest for ₽."],
      ["💗", "Hearts & evolution", "Pats, quick answers, spars, Berries. Most evolve after 15 jobs, then 30."],
    ];
    return [h_flex().flex_wrap().gap(8).children(TIPS.map(([icon, title, line]) => h_flex()
      .w(234).min_h(62).p(10).gap(10).items_start().rounded(10).bg(t.raised)
      .child(div().w(22).flex_none().text_size(18).text_center().child(sparkled(icon)))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(div().text_size(12.5).font_semibold().text_color(t.foreground).child(title))
        .child(div().text_size(11.5).text_color(t.muted).child(line))))),
      div().id("guide-readme").pt(4).text_size(11.5).text_color(t.dim).cursor_pointer().hover((st) => st.text_color(t.foreground))
        .on_click((_e, cx) => cx.open_url(`https://github.com/${REPO}#readme`)).child("More in the README on GitHub →")];
  }

  // A newer release: what Settings just read from GitHub, else what the strip knew.
  newerVersion() {
    return this.latestNow !== undefined && this.latestNow !== null ? (isNewer(this.latestNow, VERSION) ? this.latestNow : null) : props()?.update;
  }

  // The pieces every Settings tab is built of.
  settingsKit(t, st) {
    const heading = (txt) => div().pt(6).text_size(11.5).text_color(t.muted).child(txt);
    // A row of choices, one of them on.
    const choices = (id, opts, cur, enabled, pick) => h_flex().gap(4).flex_none().children(opts.map(([v, txt]) => div()
      .id(`${id}-${v}`).h(26).px(10).rounded(6).flex().items_center().text_size(12).border_1()
      .border_color(v === cur ? t.accent : t.border)
      .bg(v === cur ? t.selected : "#00000000")
      .text_color(enabled(v) ? t.foreground : t.dim)
      .when(enabled(v), (el) => el.cursor_pointer().hover((s2) => s2.bg(v === cur ? t.selected : t.hover)).on_click((_e, cx) => { pick(v); cx.notify(); }))
      .child(txt)));
    const line = (title, note, control) => h_flex().min_h(38).py(5).gap(16).items_center().justify_between()
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().text_size(12.5).text_color(t.foreground).child(title))
        .when(!!note, (el) => el.child(div().text_size(11.5).text_color(t.muted).child(note))))
      .child(control);
    // An on/off switch: a setting's (`key`), or any (`on`, `flip`, `enabled`).
    const swtch = (id, on, flip, enabled = true) => div().id(id).w(34).h(20).rounded_full().flex_none().relative()
      .bg(on ? t.accent : t.border).opacity(enabled ? 1 : 0.4)
      .when(enabled, (el) => el.cursor_pointer().on_click((_e, cx) => { flip(); cx.notify(); }))
      .child(div().absolute().top(2).left(on ? 16 : 2).size(16).rounded_full().bg(on ? t.accent_foreground : t.foreground));
    const toggle = (key) => swtch(`set-${key}`, st[key], () => setSetting(key, !st[key]));
    // A pill; ink on paper when it can be pressed, dim when not.
    const button = (id, txt, enabled, onPress) => div().id(id).h(26).px(12).rounded_full().flex().items_center().flex_none()
      .text_size(12).font_semibold()
      .bg(enabled ? t.solid : t.border).text_color(enabled ? t.solid_foreground : t.dim)
      .when(enabled, (el) => el.cursor_pointer().on_click((_e, cx) => { onPress(cx); cx.notify(); }))
      .child(txt);
    const panel = (...kids) => v_flex().px(14).py(4).rounded(10).bg(t.raised).children(kids);
    // Switches two to a row: a title, a short note, the switch.
    const tiles = (rows) => h_flex().flex_wrap().gap(8).children(rows.map(([key, title, note]) => v_flex()
      .w(234).min_h(66).p(10).gap(3).rounded(10).bg(t.raised)
      .child(h_flex().justify_between().items_center().gap(8)
        .child(div().text_size(12.5).text_color(t.foreground).child(title))
        .child(toggle(key)))
      .child(div().text_size(11).text_color(t.muted).child(note))));
    return { heading, choices, line, swtch, toggle, button, panel, tiles };
  }

  // Strip: where it sits, its size, rows and background; the agent cards.
  settingsStrip({ heading, choices, line, button, panel }, st) {
    const tree = layout();
    const name = shared("layout");
    const shipped = SHIPPED.includes(name);
    const have = placesIn(tree);
    const place = placeOf(tree, MOD);
    const rows = rowsOf(tree, MOD);
    const inLayout = !!setRows(tree, MOD, rows, 0);
    const movable = inLayout && !shipped;
    const background = blockProps(tree, MOD).background === "plain" ? "plain" : "scenery";
    const NAMES = { sidebar: "Sidebar", bottom: "Bottom", panel: "Right panel" };
    // Agent cards: where they are now. In the sidebar: Pokémon Sidebar, the Agents list drawn as
    // cards, the Party panel there, or Better Sidebar's own rows (patched); or the Party panel in the right panel.
    const betterHere = usesMod(tree, "better-sidebar");
    const party = partyPlace(tree);
    const cardsNow = usesPokemonSidebar(tree) || agentsSwapped(tree) || party === "sidebar" || (st.sidebar && betterHere) ? "sidebar" : party === "panel" ? "panel" : "off";
    const cardsNote = usesPokemonSidebar(tree) ? "Pokémon Sidebar: each space with its agents as cards; collapsed, their Pokémon."
      : cardsNow === "sidebar" && agentsSwapped(tree) ? "The sidebar's Agents list, as cards."
      : cardsNow === "sidebar" && betterHere ? (this.sidebar === "patched" || this.sidebar === "outdated" ? "Better Sidebar's rows, as cards." : "Better Sidebar's rows: needs its patch (Updates).")
      : cardsNow === "sidebar" ? "A Party list in the sidebar."
      : cardsNow === "panel" ? "A Party list in the right panel."
      : "The agent's name large, its status as the card's edge, its Pokémon and hearts.";
    return [
      // A built-in layout can't be changed: one click makes a copy of it, shown at once.
      ...(shipped ? [panel(line("Make this layout yours", `"${name}" is built in. A copy you own can hold the cards and move the strip.`,
        button("clone-layout", "Make it mine", true, () => run("layout.clone", { name }))))] : []),
      heading("Where and how"),
      panel(
        line("Place", null, choices("place", ["sidebar", "bottom", "panel"].map((p) => [p, NAMES[p]]), place, (p) => have.includes(p) && !shipped, (p) => this.applyLayout(p, rows, false))),
        line("Size", null, choices("size", SIZES, scaleIn(blockProps(tree, MOD)), () => movable, (v) => this.applySize(v))),
        line("Rows", null, choices("rows", [[1, "1"], [2, "2"], [3, "3"]], rows, () => movable, (n) => this.applyLayout(place, n, false))),
      ),
      heading("Background"),
      panel(
        line("Background", null, choices("bg", [["plain", "Plain"], ["scenery", "Scenery"]], background, () => movable, (v) => {
          const next = setBlockProps(layout(), MOD, { background: v });
          if (next) run("layout.set", { layout: next });
        })),
        line("Sky", "Muted sits quietly in a dark app; Bright is a real day, a sunset, and the sun.",
          choices("sky", [["muted", "Muted"], ["bright", "Bright"]], blockProps(tree, MOD).sky === "bright" ? "bright" : "muted",
            () => movable && background === "scenery", (v) => {
              const next = setBlockProps(layout(), MOD, { sky: v });
              if (next) run("layout.set", { layout: next });
            })),
      ),
      heading("Agent cards"),
      panel(line("Each agent as its Pokémon's card", cardsNote,
        choices("cards", [["off", "Off"], ["sidebar", "Sidebar"], ["panel", "Right panel"]], cardsNow,
          (v) => !shipped && (v === "off" || (v === "sidebar" ? (this.sidebarMod && !!toPokemonSidebar(tree)) || hasAgentsList(tree) || betterHere || have.includes("sidebar") : have.includes("panel"))),
          (v) => this.setCards(v, tree, betterHere)))),
    ];
  }

  // Herd: what the Pokémon do, each a switch; then visitors and who new agents get.
  settingsHerd({ heading, choices, line, panel, tiles }, st) {
    return [
      heading("What they do"),
      tiles([
        ["evolve", "Evolution", "They evolve as their agents work. Off: jobs still count."],
        ["pickup", "Pickup", "Idle ones find Berries, stones, balls and Rare Candy."],
        ["spar", "Sparring", "Two idle ones spar now and then, and like each other more."],
        ["chooseMoves", "Choose moves", "Against a trainer, pick each move from the chips over yours (6 s, then it picks). Also in the strip's right-click menu."],
        ["family", "Sub-agents", "A sub-agent is its agent's Pokémon, younger, following it."],
        ["weather", "Weather", "Rain while agents wait on you; a storm when they wait long."],
        ["campfire", "Campfire", "At night, all resting: they sleep round a fire."],
        ["tired", "Tired near the limit", "Usage Limits at 90%: they sweat and walk slower."],
      ]),
      heading("Who comes"),
      panel(
        line("Visitors", "A wild Pokémon walks across with a gift, to catch. Rare: every 10–25 min; Often: 3–8; Lots: 1–3.",
          choices("visitors", [["off", "Off"], ["rare", "Rare"], ["often", "Often"], ["lots", "Lots"]], st.visitors, () => true, (v) => setSetting("visitors", v))),
        line("New agents' Pokémon", st.trainer ? "Trainer mode is on: the ones you caught (Trainer tab)."
          : st.newFrom === "favorites" && !favs().length ? "No favourites yet: in the picker, right-click one you like and ☆ Favorite it." : "Any species, or one of your favourites (★ in the picker).",
          choices("new-from", [["any", "Any"], ["favorites", "Favorites"]], st.newFrom, () => !st.trainer, (v) => setSetting("newFrom", v))),
      ),
    ];
  }

  // Trainer: Trainer mode (off by default, and it shows: it twinkles), the legendaries, the Pokédex.
  settingsTrainer({ heading, line, swtch, button, panel }, st, t) {
    const d = pokedex();
    const legends = d.caught.filter(isLegendary).length;
    const stars = [[14, 10, 1100], [430, 16, 1500], [60, 92, 1300], [400, 86, 900], [236, 6, 1700]];
    const hero = div().relative().p(16).rounded(12).bg(t.raised).border_1().border_color(st.trainer ? t.accent : "#f2c94c")
      // Little stars around the card (still: a page you read).
      .children(stars.map(([x, y], i) => div().absolute().left(x).top(y).text_size(i % 2 ? 10 : 12).text_color("#f2c94c")
        .opacity(0.4 + 0.15 * i).child(i % 2 ? "✦" : "✨")))
      .child(v_flex().gap(8)
        .child(h_flex().justify_between().items_center().gap(12)
          .child(v_flex().gap(2)
            .child(div().text_size(15).font_semibold().text_color(t.foreground).child("Trainer mode"))
            .child(div().text_size(11.5).text_color(t.muted).child(st.trainer ? "On: you're a trainer now." : "Off. Turn it on for a real journey.")))
          .child(swtch("set-trainer", st.trainer, () => setSetting("trainer", !st.trainer))))
        .child(div().text_size(12).text_color(t.foreground)
          .child("Only the Pokémon you catch can be chosen in the picker or come to new agents, with the three Kanto starters to begin. Catch wild ones as they walk by: each joins your Box with a heart and a nature of its own."))
        .child(div().text_size(11.5).text_color(t.muted).child(`You caught ${d.caught.length} species so far${d.caught.length ? "" : ": buy Poké Balls in the Shop (Bag)"}.`)));
    const sure = this.unlocking;
    return [
      hero,
      heading("Legendary Pokémon"),
      panel(
        line(st.legendsOpen ? "Open to everyone" : "Locked until caught",
          st.legendsOpen ? "Every legendary can be chosen, and come to new agents, without catching one."
            : `Mewtwo, Rayquaza and the others: catch one (the day's Research calls one over) to use it. ${legends} caught.`,
          st.legendsOpen ? button("legends-lock", "Lock again", true, () => { setSetting("legendsOpen", false); this.unlocking = false; })
            : div().id("legends-open").h(26).px(12).rounded_full().flex().items_center().flex_none().text_size(12).font_semibold().cursor_pointer()
              .border_1().border_color(sure ? t.blocked : t.border).text_color(sure ? t.blocked : t.foreground).hover((s2) => s2.bg(t.hover))
              .on_click((_e, cx) => {
                if (!sure) { this.unlocking = true; cx.notify(); return; }
                setSetting("legendsOpen", true);
                this.unlocking = false;
                cx.notify();
              })
              .child(sure ? "Sure? Unlock them all" : "Unlock all")),
      ),
      heading("Events"),
      panel(
        line("Raids", "Every 2½ hours of your agents' work in a day, all together (2 at most), an egg; 5 minutes on, a boss: drag your Pokémon onto it, each once a minute (harder while its agent works). Beat it to catch it.",
          swtch("set-raids", st.raids, () => setSetting("raids", !st.raids))),
        line("Mass Outbreaks", "Once a day, one species walks by again and again for 20 minutes, shinies likelier.",
          swtch("set-outbreaks", st.outbreaks, () => setSetting("outbreaks", !st.outbreaks))),
      ),
      heading("Pokédex"),
      panel(line(`${d.caught.length} caught · ${d.seen.length} seen · ${d.shiny.length} shiny`, "A shiny caught can be chosen shiny in the picker. Goals pay balls and Master Balls.",
        button("open-dex", "Open Pokédex", true, () => openBag("dex")))),
    ];
  }

  // Sound: Pokémon in notifications, and the cries.
  settingsSound({ line, swtch, toggle, panel, heading }) {
    const tree = layout();
    const shipped = SHIPPED.includes(shared("layout"));
    const herd = agents();
    const focused = herd.find((a) => a.focused) ?? herd[0];
    const sample = focused ? assignAll(herd).ids[focused.address] : { dex: 25 };
    const t = theme();
    const on = toastMod(tree) === MOD;
    return [
      heading("Notifications"),
      panel(line("Pokémon in notifications", shipped ? "Needs a layout of your own (Strip → Make it mine)." : "An agent's notification leads with its Pokémon.",
        swtch("set-toast", on, () => run("layout.set", { layout: setToast(layout(), on ? null : MOD) }), !shipped))),
      heading("Cries"),
      panel(
        line("When an agent needs you", null, toggle("cryBlocked")),
        line("When an agent finishes", "Herdr's own sound plays too; it can be turned off in Herdr's settings.", toggle("cryDone")),
        line("When a rare one walks by", "A shiny, an Alpha or a legendary: its cry, and a note in the strip's corner.", toggle("cryRare")),
        line("Battle sounds", "Moves gathering and flying, blows landing, a ball's shakes. The 🔇 in the strip's corner too.", toggle("battleSounds")),
        line("Hear one", `${fullName(sample.dex)}'s cry`, div().id("cry-test").h(26).px(12).rounded_full().flex().items_center().flex_none()
          .bg(t.solid).text_color(t.solid_foreground).text_size(12).font_semibold().cursor_pointer()
          .on_click(() => { lastCry = 0; cry(sample.dex); })
          .child("Play")),
      ),
    ];
  }

  // Updates: this mod (and Pokémon Sidebar with it), and Better Sidebar's patch when it's installed.
  settingsUpdates({ line, button, panel, swtch }) {
    const upd = this.newerVersion();
    return [
      panel(
        line("Pokerdr", this.updating === "running" ? (() => { const g = updateProgress(); return g ? `${PHASE_TEXT[g.phase] ?? "Updating"}… ${Math.round(100 * g.f)}%` : "Updating…"; })()
          : this.updating === "done" ? `Updated ${(this.updated ?? []).map((u) => `mods/${u.dir.split("/").pop()} to ${u.version}`).join(", ")}. It reloads by itself; if this still says ${VERSION}, restart Herdr.`
          : this.updating ? `Couldn't update: ${this.updating}`
          : upd ? `${upd} is out; you have ${VERSION}. Your Pokémon, Bag and badges stay.`
          : this.checking ? "Checking for a newer version…"
          : `${VERSION}, the latest (checked once a day).`,
          button("update-now", "Update now", !!upd && this.updating !== "running" && this.updating !== "done", (cx) => {
            this.updating = "running";
            // The bar moves: a frame every 150 ms till it's done.
            cx.spawn(async (cx) => { while (this.updating === "running") { await cx.sleep(150); cx.notify(); } });
            cx.spawn(async (cx) => {
              try {
                const done = await updateNow();
                this.updated = done; // shown: which folder, to which version
                this.updating = "done";
              } catch (e) { this.updating = String(e?.message ?? e); }
              cx.notify();
            });
          })),
        // Updating: a bar (update.js progressAt: the download by time, the files as they're written).
        ...(this.updating === "running" ? [div().mx(4).mb(6).h(6).rounded_full().bg(theme().border).overflow_hidden()
          .child(div().h(6).rounded_full().bg(theme().accent).w(`${Math.round(100 * (updateProgress()?.f ?? 0))}%`))] : []),
        // It failed (here, or by itself): why, and how to update by hand.
        ...((() => {
          const auto = shared(AUTO_KEY);
          const why = this.updating && !["running", "done"].includes(this.updating) ? this.updating : upd && auto?.failed && auto.tried === upd ? auto.why ?? "it couldn't" : null;
          if (!why) return [];
          const t = theme();
          const field = (id, state) => Input.new(state).id(id).h(28).px(8).rounded(6).border_1().border_color(t.border).bg(t.background).text_size(11.5).text_color(t.foreground);
          return [line("Update by hand", `It couldn't update by itself (${why}). Ask an agent, or run the command; select a line and copy it. Your Pokémon are kept either way.`, div()),
            div().px(4).child(field("hand-agent", this.handAgent)), div().px(4).child(field("hand-shell", this.handShell))];
        })()),
        line("Update by itself", "A newer version, checked every few hours, installs itself (Herdr reloads the mod). Off: the Update pill, and Update now.",
          swtch("set-autoUpdate", settingsNow().autoUpdate, () => setSetting("autoUpdate", !settingsNow().autoUpdate))),
        ...(this.sidebar === "missing" ? [] : [line("Cards in Better Sidebar", this.sidebar === null ? "Checking…"
          : this.sidebar === "patched" ? "Patched: each agent shows as its Pokémon's card, and as its Pokémon on the collapsed rail."
          : this.sidebar === "outdated" && !this.patching ? "Patched for the cards; Patch again for Pokémon on the collapsed rail."
          : this.patching && this.patching !== "running" ? `Couldn't patch: ${this.patching}`
          : "Not patched (a reinstall of Better Sidebar undoes it).",
          button("patch-sidebar", "Patch", (this.sidebar === "unpatched" || this.sidebar === "outdated") && this.patching !== "running", (cx) => {
            this.patching = "running";
            cx.spawn(async (cx) => {
              try { await patchSidebar(this.sidebar === "outdated"); this.patching = null; this.sidebar = await sidebarState(); } catch (e) { this.patching = String(e?.message ?? e); }
              cx.notify();
            });
          }))]),
      ),
    ];
  }

  // About: what this is, where it lives, and a word for those who like it (a star, an idea).
  settingsAbout({ line, button, panel }, t) {
    const url = `https://github.com/${REPO}`;
    const star = () => div().flex_none().text_color(SHINY_GOLD).child("★"); // in gold: the font draws ⭐ in one colour
    return [
      panel(
        line(`Pokerdr ${VERSION}`, "Your coding agents as Pokémon: a free, open-source Herdr mod (MIT).",
          button("about-github", "Open on GitHub", true, (cx) => cx.open_url(url))),
        line(h_flex().gap(5).items_center().child(star()).child("Like it? Star it on GitHub"), "A star helps others find it, and keeps it going. Thank you!",
          button("about-star", h_flex().gap(4).items_center().child(star()).child("Star"), true, (cx) => cx.open_url(url))),
        line("Ideas, bugs, a Pokémon you want", "Open an issue, or send a pull request: they're very welcome.",
          button("about-issues", "Open an issue", true, (cx) => cx.open_url(`${url}/issues`))),
      ),
      div().pt(4).text_size(11.5).text_color(t.dim)
        .child("Built on mathieucroset's original Pokémon mod for Herdr. Sprites: PMD SpriteCollab (CC BY-NC 4.0); data: PokeAPI. An unofficial fan project, not affiliated with Nintendo, Game Freak or The Pokémon Company."),
    ];
  }

  openPicker(a, pick, tag) {
    openPick(slotOf(a), pick, tag); // room for the type filter too
  }

  // Its menu: the icons on disk and the items' art, then drawn.
  initMon(cx) {
    this.icons = {};
    cx.spawn(async (cx) => {
      for (const key of await cachedIcons()) this.icons[key] = "ready";
      // Its Mega's portrait (Mega Evolved now), if not in yet.
      const p = props() ?? {}, pick = p.current;
      const mf = p.megaNow != null && pick?.dex ? megaForm(pick.dex, p.megaNow || undefined) : null;
      if (mf && !this.icons[entryKey({ dex: pick.dex, form: mf.form })]) {
        await ensureIcon(pick.dex, mf.form).then(() => { this.icons[entryKey({ dex: pick.dex, form: mf.form })] = "ready"; }, () => {});
      }
      await readyArt();
      cx.notify();
    });
  }

  renderMon() {
    const t = theme();
    const p = props() ?? {};
    const slot = p.slot;
    const pick = savedPicks()[slot] ?? p.current;
    const close = () => closeOverlay(p.overlay);
    if (!pick?.dex) return v_flex().id("pokemon-mon").size_full().p(12).bg(t.popover).text_size(12).text_color(t.muted).child("It isn't here any more.");
    const b = bag();
    const hp = hpOf(slot);
    // Mega Evolved on the strip as it was right-clicked: its Mega's card (name, types, moves, face).
    const megaNow = p.megaNow != null && megaForm(pick.dex) ? p.megaNow : null;
    const mf = megaNow != null ? megaForm(pick.dex, megaNow || undefined) : null;
    const megaLook = mf ? { dex: pick.dex, form: mf.form } : null;
    const usable = monUsable(pick, slot, b);
    const items = usable.filter((id) => !HELD_IDS.includes(id)), holds = usable.filter((id) => HELD_IDS.includes(id));
    const waiting = waitingNow().filter((x) => x.slot !== slot);
    const fav = favs();
    const icon = (e, size) => this.icons[entryKey(e)] === "ready" ? image(iconPath(e.dex, e.form)).size(size).flex_none() : div().size(size).flex_none();
    const label = (txt) => div().text_size(11).text_color(t.muted).child(txt);
    const chip = (id, art, txt, click) => div().id(id).h(26).px(8).gap(5).rounded(6).flex().items_center().flex_none().text_size(11.5).border_1()
      .border_color(t.border).text_color(t.foreground).cursor_pointer().hover((st) => st.bg(t.hover))
      .on_click((_e, cx) => { click(); cx.notify(); })
      .child(art).child(sparkled(txt));
    const row = (id, txt, note, click) => h_flex().id(id).h(30).px(8).rounded(6).items_center().justify_between()
      .text_size(12.5).text_color(t.foreground).cursor_pointer().hover((st) => st.bg(t.hover))
      .on_click(() => { close(); click(); })
      .child(txt).child(div().text_size(11).text_color(t.dim).child(note));
    const state = hp === null ? "Fainted: resting" : hp < 1 ? `HP ${Math.round(hp * 100)}%` : "";
    const menu = v_flex().id("pokemon-mon").size_full().p(10).gap(8).bg(t.popover)
      // Who it is.
      .child(h_flex().h(56).gap(10).items_center()
        .child(megaLook && this.icons[entryKey(megaLook)] === "ready" ? icon(megaLook, 48) : icon(pick, 48))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(div().text_size(13.5).font_semibold().text_color(t.foreground).truncate().child(sparkled(`${pick.shiny ? "✨ " : ""}${megaNow != null ? `Mega ${pick.nick ?? nameOf(pick.dex)}${megaNow ? ` ${megaNow}` : ""}` : nameFor(pick)}${p.tag ? ` · ${p.tag}` : ""}`)))
          .child(typeBadges(megaNow != null ? { ...pick, megaNow } : pick, 14, 9))
          // (Its ability too: the whole of it on hover.)
          // (Mega Evolved now: its Mega's own.)
          .child(div().id("mon-info").text_size(11).text_color(hp === null ? t.blocked : t.muted).truncate().tooltip(megaNow != null && megaAbility(fighterKey(pick.dex, { mega: megaNow })) ? ((ab) => `Ability (Mega): ${abilityName(ab)}: ${abilityText(ab)}${works(ab) ? "" : " (No effect here.)"}`)(megaAbility(fighterKey(pick.dex, { mega: megaNow }))) : abilLine(pick, p.slot))
            .child([`♥ ${heartsText(friendOf(pick))}`, `${allJobs(pick)} jobs`, state, abilityName((megaNow != null && megaAbility(fighterKey(pick.dex, { mega: megaNow }))) || abilityOf(pick, p.slot)), pick.held ? `holds ${ITEMS[pick.held].name}` : ""].filter(Boolean).join(" · "))))
        // Its four moves (as it is), two by two, in their types' colours.
        .child((() => {
          const ms = movesFor(pick, megaNow != null ? fighterKey(pick.dex, { mega: megaNow }) : fighterKey(pick.dex, pick.form ? { form: pick.form } : {})); // (Mega now: its Mega's four)
          const chip = (m) => div().h(17).px(5).rounded(4).flex().items_center().flex_none().bg(TYPE_COLOR[m.type])
            .when(!!m.exclusive, (el) => el.border_1().border_color("#ffffff"))
            .text_size(10).font_semibold().text_color(typeText(m.type)).child(m.name);
          return v_flex().gap(3).items_end().flex_none()
            .children([ms.slice(0, 2), ms.slice(2, 4)].filter((r) => r.length).map((r) => h_flex().gap(3).children(r.map(chip))));
        })()))
      // From the Bag: what does something to it now (a Berry, a Revive, a stone that evolves it).
      .when(items.length > 0, (el) => el.child(v_flex().gap(4)
        .child(label(slot === fighterPane() ? "🎒 Use from the Bag · fighting: each takes your turn (it strikes)" : "🎒 Use from the Bag"))
        // A climb: the floor's one heal for ones not fighting (healBlocked), left or used.
        .when(!!towerNow().run && slot !== fighterPane(), (el) => el.child(div().text_size(11).text_color(t.dim)
          .child(((n) => n > 0 ? `🗼 Not fighting: ${n} heal or Revive left this floor (💊 on the strip)` : "🗼 Not fighting: this floor's heal is used; the next floor brings one")(Math.max(0, TOWER_BENCH_HEALS - (towerNow().run.benchHeals ?? 0))))))
        .child(h_flex().flex_wrap().gap(4)
          .children(items.map((id) => chip(`mon-use-${id}`, this.itemMark(id, 16), `${ITEMS[id].name} ×${b.items[id]}`, () => useOn(slot, id)))))))
      // What it holds (take it back), and what it could hold instead.
      .when(holds.length > 0 || !!pick.held, (el) => el.child(v_flex().gap(4)
        .child(label(pick.held ? `🧷 Holds ${ITEMS[pick.held].name}: take it, or give another` : "🧷 Give it something to hold"))
        // The best for it first (items.js holdOrder), HOLD_SHOWN of them; the rest on asking (More).
        .child(h_flex().flex_wrap().gap(4)
          .when(!!pick.held, (e2) => e2.child(chip("mon-take", this.itemMark(pick.held, 16), `Take ${ITEMS[pick.held].name}`, () => takeFrom(slot))))
          .children((this.allHold ? holdOrder(pick, holds) : holdOrder(pick, holds).slice(0, HOLD_SHOWN)).map((id) => chip(`mon-hold-${id}`, this.itemMark(id, 16), `${ITEMS[id].name} ×${b.items[id]}`, () => useOn(slot, id))))
          .when(holds.length > HOLD_SHOWN, (e2) => e2.child(chip("mon-hold-more", div(), this.allHold ? "Fewer" : `More (${holds.length - HOLD_SHOWN})`, () => { this.allHold = !this.allHold; openMon(slot, props()?.current, props()?.tag, props()?.megaNow ?? null, this.allHold); }))))))
      // Swap with another agent's (both on screen): each goes to the other's agent, all it is with it.
      .when(swapMates(slot).length > 0, (el) => el.child(v_flex().gap(4)
        .child(label(`🔁 Swap with another agent's (${swapMates(slot).length})`))
        // All of them (it showed five of eight: the rest out of reach), SWAP_ROW a line.
        .child(h_flex().flex_wrap().flex_none().gap(4).items_center()
          .children(swapMates(slot).map(({ pane, pick: o, tag: otag }) => v_flex().id(`mon-swap-${pane}`).w(58).h(66).flex_none().items_center().justify_center().gap(1)
            .rounded(8).border_1().border_color(t.border).cursor_pointer().hover((st) => st.bg(t.hover).border_color(t.accent))
            .on_click(() => { if (swapPanes(slot, pane)) close(); })
            .child(icon(o, 34))
            .child(div().w_full().px(2).text_center().truncate().text_size(10).text_color(t.foreground).child(sparkled(`${o.shiny ? "✨" : ""}${nameFor(o)}`)))
            .child(div().w_full().px(2).text_center().truncate().text_size(9).text_color(t.muted).child(otag ?? ""))
            .map((el2) => this.hovers(el2, "swap", o, pane)))))))
      // One waiting in the Box, in its place (this one goes to the Box).
      .when(waiting.length > 0, (el) => el.child(v_flex().gap(4)
        .child(label(`📤 Bring out from the Box (${waiting.length}), ★ first: this one goes in`))
        .child(h_flex().h(66).flex_none().gap(4).items_center().overflow_hidden()
          .children(waiting.slice(0, 5).map(({ slot: from, pick: w }) => v_flex().id(`mon-bring-${from}`).w(58).h(66).flex_none().items_center().justify_center().gap(1)
            .relative().rounded(8).border_1().border_color(t.border).cursor_pointer().hover((st) => st.bg(t.hover).border_color(t.accent))
            .on_click(() => { if (bringOut(from, slot)) close(); })
            .child(icon(w, 34))
            .child(div().w_full().px(2).text_center().truncate().text_size(10).text_color(t.foreground).child(sparkled(`${w.shiny ? "✨" : ""}${nameFor(w)}`)))
            .child(div().text_size(9).text_color(t.muted).child(`♥ ${heartsText(friendOf(w))}`))
            .when(!!w.alpha, (e2) => e2.child(div().absolute().top(2).left(3).text_size(9).font_bold().text_color(ALPHA_RED).child("α")))
            .when(isFavorite(fav, w.form ? { dex: w.dex, form: w.form } : { dex: w.dex }), (e2) => e2.child(div().absolute().top(2).right(4).text_size(10).text_color(SHINY_GOLD).child("★")))
            .map((el2) => this.hovers(el2, "monwait", w, from)))) // (last: the card wraps the whole cell)
          .when(waiting.length > 5, (e2) => e2.child(div().id("mon-bring-more").h(66).px(8).flex().items_center().flex_none().rounded(8).border_1().border_color(t.border)
            .text_size(11).text_color(t.muted).cursor_pointer().hover((st) => st.bg(t.hover))
            .on_click(() => { close(); openPick(slot, pick, p.tag); })
            .child(`+${waiting.length - 5} →`))))))
      .child(div().h(1).bg(t.border))
      .child(row("mon-pick", "🔄 Choose another Pokémon…", "every kind", () => openPick(slot, pick, p.tag)))
      .child(row("mon-box", "📦 Its card in the Box", "rename, moves, lock", () => openBag("box", slot)));
    return menu;
  }

  render(cx) {
    return readOnce(() => this.timedRender(cx));
  }

  timedRender(cx) {
    if (!dev?.slow) return this.renderView(cx);
    const t0 = Date.now();
    let out;
    try { out = this.renderView(cx); } catch (e) { dev.mark?.(`render threw after ${Date.now() - t0}ms: ${e?.name} ${e?.message} ${String(e?.stack ?? "").split("\n").slice(0, 6).join(" | ")}`); throw e; }
    dev.slow(this.picker ? "picker" : this.bagView ? "bag" : this.monView ? "mon" : this.menu ? "menu" : this.settingsView ? "settings" : "strip", Date.now() - t0);
    return out;
  }

  renderView(cx) {
    if (this.toastView) return this.renderToast();
    if (this.menu) return this.renderMenu();
    if (this.monView) return this.renderMon();
    if (this.bagView) return this.renderBagDialog();
    if (this.settingsView) return this.renderSettings();
    if (this.partyView) return this.renderParty();
    return this.picker ? this.renderPicker(cx) : this.renderStrip(cx);
  }

  renderStrip(cx) {
    const t = theme();
    const scale = scaleOf();
    const now = Date.now();
    const herd = herdAgents();
    // A friend's battle on: its six drawn with the agents (lanShow), their picks their looks.
    const lanAg = this.lanAgents();
    // Yours picked from the strip itself: drawn in the battle, not twice (back after it).
    const away = lanAg.length ? new Set(shared(LAN_KEY)?.slots ?? []) : null;
    const list = lanAg.length ? [...herd.filter((a) => !away.has(a.pane)), ...lanAg] : herd;
    const tabs = tabsById();
    const { ids: ids0 } = assignAll(herd);
    const ids1 = dev?.looks ? dev.looks(ids0) : ids0;
    const ids = lanAg.length ? { ...ids1, ...this.lanShown.picks } : ids1;
    const g = this.grid(herd.length);
    // with rows: per row, from the row's top; below it the name tags, on as many lines as they need
    const ground = (g ? g.rowH : this.height) - FEET - (TAG_LINES - 1) * LABEL_H;
    const grounds = g ? Array.from({ length: g.rows }, (_, r) => r * g.rowH + ground) : [ground];
    const sceneryOn = props()?.background !== "plain";
    this.snowing = false; // scenery() turns it on while it snows
    // Back after a while undrawn (the window was hidden or covered: no frames, while they kept
    // walking): this frame puts each one straight where it is now, with no slide from where it was
    // last drawn; the next tick redraws and those walking go on from there (`resume`).
    const lastDrawn = this.drawnAt;
    const gap = lastDrawn !== undefined && now - lastDrawn > 3000;
    this.drawnAt = now;
    if (gap) this.resume = true;
    // The visitor too: its slide (one transition over its whole walk) stood still while undrawn,
    // so its picture lagged behind where it is (its tag and the spot to click). It sets off again
    // from where it is now, as a new leg.
    const wv = this.visitor;
    // (A walking visitor asks for a frame every WALK_REDRAW, so LOST_FRAMES without one means the
    // window was hidden. It was "a second": but it doesn't redraw every tick any more, so any
    // other redraw set it off on a new leg, its walking picture started over every second or two,
    // and it seemed to glide.)
    if (lastDrawn !== undefined && now - lastDrawn > LOST_FRAMES && wv?.start && !wv.throw && !wv.fight) {
      const f = clamp((now - wv.start) / wv.dur, 0, 1);
      wv.from = wv.from + (wv.to - wv.from) * f;
      wv.start = now;
      wv.dur = Math.max(1, (Math.abs(wv.to - wv.from) / paceOf(wv)) * 1000);
      wv.walkFrom = undefined;
      wv.leg = (wv.leg ?? 0) + 1;
    }

    const root = div()
      .id("pokemon-strip")
      .relative()
      .size_full()
      .overflow_hidden()
      .bg(t.chrome)
      .on_size_change((size, cx) => {
        // The size comes in zoomed px, but everything here is drawn in unzoomed units.
        const width = size.width / zoom();
        const height = size.height / zoom();
        if (!this.sized || Math.abs(width - this.width) > 1 || Math.abs(height - this.height) > 1) {
          this.width = width;
          this.height = height;
          this.sized = true;
          cx.notify();
        }
      })
      // Dragging a Pokémon: it follows the pointer (and changes row), then stays put a while.
      .on_mouse_move((e, cx) => this.dragTo(e, g, cx))
      .on_mouse_up("left", (_e, cx) => this.dragEnd(cx))
      // Right-click on the ground (not on a Pokémon): rows and where the strip sits.
      .on_mouse_down("right", () => this.openMenu())
      .on_hover((h, cx) => { if (!h) this.dragEnd(cx); })
      // Scenery (the default): sky, hills and grass above each ground line. Plain: a faint line.
      .children(sceneryOn
        ? grounds.map((y, r) => this.scenery(y - ground, ground, r))
        : grounds.map((y) => div().absolute().left(0).right(0).top(y + 4).h(1).bg(t.border)));

    // The campfire, in the middle of each row's ground: crossed logs, a flickering flame, a glow.
    if (this.campfire && sceneryOn) {
      const fx = this.width / 2;
      for (const y of grounds) {
        const k = scale;
        const art = SCENE?.fire && SCENE?.embers;
        // Its pictures: the logs and embers, the flame over them flickering (the embers showing
        // through as it dims).
        if (art) {
          root.child(div().absolute().left(fx - 40 * k).top(y - 46 * k).size(80 * k).rounded_full().bg("#ff9a3c").loop("opacity", { from: 0.08, to: 0.16, period: 1300 }))
            .child(image(SCENE.embers.day).absolute().left(fx - 9 * k).top(y - 7 * k).w(18 * k).h(12 * k))
            .child(image(SCENE.fire.day).absolute().left(fx - 10 * k).top(y - 21 * k).w(20 * k).h(23 * k).loop("opacity", { from: 0.7, to: 1, period: 420 }));
          continue;
        }
        root.child(div().absolute().left(fx - 40 * k).top(y - 46 * k).size(80 * k).rounded_full().bg("#ff9a3c").loop("opacity", { from: 0.08, to: 0.16, period: 1300 }))
          .child(div().absolute().left(fx - 9 * k).top(y - 3 * k).w(18 * k).h(4 * k).rounded(2).bg("#6b4528"))
          .child(div().absolute().left(fx - 6 * k).top(y - 5 * k).w(12 * k).h(3 * k).rounded(2).bg("#8a5a33"))
          .child(div().absolute().left(fx - 6 * k).top(y - 16 * k).w(12 * k).h(12 * k).rounded_full().bg("#f2702a").loop("opacity", { from: 0.7, to: 1, period: 420 }))
          .child(div().absolute().left(fx - 4 * k).top(y - 21 * k).w(8 * k).h(12 * k).rounded_full().bg("#ffb23c").loop("opacity", { from: 0.5, to: 1, period: 310 }))
          .child(div().absolute().left(fx - 2 * k).top(y - 17 * k).w(4 * k).h(7 * k).rounded_full().bg("#fff1a8").loop("opacity", { from: 0.6, to: 1, period: 230 }));
      }
    }
    if (list.length === 0) {
      return root.child(
        div().absolute().inset_0().flex().items_center().justify_center()
          .text_size(12).text_color(t.dim)
          .child("No agents yet. Each agent you start shows up here as a Pokémon."),
      );
    }
    if (this.magick === false) {
      root.child(
        div().absolute().top(8).right(12).text_size(11).text_color(t.muted)
          .child(`Install ImageMagick to see the Pokémon: ${magickHint()}`),
      );
    }

    // Left to right; the hovered one last, so its full name is drawn over the others.
    const order = [...list].sort((a, b) => (a.address === this.hover) - (b.address === this.hover)
      || (this.mons[a.address]?.x ?? 0) - (this.mons[b.address]?.x ?? 0));
    // Name tags are never hidden: per row, crowded ones shrink and use the second line (tags.js).
    // The ones that matter most (needs you, focused) keep their full width first. Hovering
    // doesn't re-lay them: the hovered one's full name floats over the others.
    const rank = (a) => (a.status === "blocked" ? 1 : a.status === "done" ? 2 : a.focused ? 3 : 4);
    // A dragged Pokémon keeps the row it was dropped on; the others take turns.
    const rowOf = (a) => (g ? Math.min(this.mons[a.address]?.row ?? list.indexOf(a) % g.rows, g.rows - 1) : 0);
    const label = (a, full) => {
      if (a.lanTag) return a.lanTag; // one of a friend's battle: its name (theirs with their trainer's)
      const pick = ids[a.address];
      // Hovered: this one's own jobs ("Pikachu · api · ♥2 · 7 jobs"), not its species' totals
      // (a new Rayquaza showed every Rayquaza's "13 done", as if it had kept them).
      const line = full ? `${pick.jobs ?? 0} job${pick.jobs === 1 ? "" : "s"}` : "";
      const hearts = full && pick.hearts ? ` · ♥${pick.hearts}` : ""; // its nature, size…: in the Box
      const holds = full && pick.held ? ` · ${ITEMS[pick.held].icon}` : ""; // just the icon: the label stays short
      const rivalTags = full && this.rivals?.[a.address] ? ` · ⚔ same folder as ${this.rivals[a.address].map((x) => { const b = list.find((y) => y.address === x); return b ? tagOf(b, tabs) : x; }).join(", ")}` : "";
      // What it says it's doing stays on the cards: here it ran across the whole strip.
      const text = full ? `${nameFor(pick)}${pick.gender ? ` ${genderMark(pick.gender)}` : ""} · ${tagOf(a, tabs)}${hearts}${holds}${rivalTags}${line ? ` · ${line}` : ""}` : tagOf(a, tabs);
      return this.showsShiny(pick) ? `✨ ${text}` : text;
    };
    // Tags are laid out where each Pokémon is headed: they move with it.
    const headedTo = (a) => { const m = this.mons[a.address]; return m ? (m.moving ? m.target : m.x) : this.width / 2; };
    const isAt = (a) => {
      const m = this.mons[a.address];
      if (!m?.moving) return headedTo(a);
      return m.from + (m.target - m.from) * clamp((now - m.start) / m.dur, 0, 1);
    };
    const tags = new Map();
    const byRow = [];
    // Settled: standing still since the last frame (tags.js lets these keep their lines).
    const was = this.standing ?? new Set();
    this.standing = new Set(list.filter((a) => !this.mons[a.address]?.moving).map((a) => a.address));
    // Since when each has stood still: settled tags keep their lines in that order.
    this.since ??= {};
    for (const a of list) {
      if (this.standing.has(a.address)) this.since[a.address] ??= now;
      else delete this.since[a.address];
    }
    for (const a of list) {
      (byRow[rowOf(a)] ??= []).push({ id: a.address, cx: headedTo(a), from: isAt(a), text: label(a), extra: ids[a.address]?.alpha ? 16 : 0, rank: rank(a), settled: was.has(a.address) && this.standing.has(a.address), since: this.since[a.address] });
    }
    for (const row of byRow) if (row) for (const [id, spot] of layoutTags(row, this.width, { maxLines: TAG_LINES })) tags.set(id, spot);
    // A raid's battle on: over each of yours, how long till it can hit again, or its rest.
    const raidNow = settingsNow().raids ? loadRaid(shared(RAID_KEY)) : null;
    const raidBattle = raidPhase(raidNow, now) === "battle";
    const raidBadge = (pane, m) => {
      if (!raidBattle || !pane) return null;
      if (now < (m.restUntil ?? 0)) return `💫 ${Math.ceil((m.restUntil - now) / 60000)}m`;
      const w = cooldownLeft(raidNow, pane, now);
      return w > 0 ? `⏳ ${Math.ceil(w / 1000)}s` : null;
    };
    const heads = []; // per row, where each head and its bubble is: clouds and the moon fade there
    const outer = scale;
    for (const a of order) {
      const pick = ids[a.address];
      const scale = (pick.young ? outer * 0.75 : pick.alpha ? outer * ALPHA_SIZE : outer) * drawSize(pick.size); // a sub-agent's Pokémon is smaller, an Alpha bigger; an XXL a little bigger
      const id = pick.dex;
      const m = this.mons[a.address] ?? { x: this.width / 2, target: this.width / 2, dir: "r", moving: false, dur: 0 };
      const mood = m.mood ?? moodOf(a, tabs, now);
      // Mega Evolving: its own form till the cocoon bursts, then its Mega form (it showed the Mega
      // form from the start, under the beams).
      // (And before its Mega Evolution has even begun: dropped on a wild one, it hopped off in its
      // Mega form for a tick before the effect started.)
      // (The Legend Plate's Arceus: the type its Judgment made it, as its type tag, in a spar or a friend's battle, or against a wild one.)
      // (Its form in a battle, abilities.js formIn…: Zen Mode, Stance Change, Imposter's the other: sparLookAt, lookShown.)
      const sl = sparLookAt(m, now);
      const typeNow = sl !== undefined ? sl ?? sparTypeAt(m, now) : sparTypeAt(m, now) ?? (this.visitor?.abil?.own === a.address ? lookShown(this.visitor.abil.o, this.visitor.fight?.own === a.address ? this.visitor.fight.looks?.own : null, now) ?? typeShown(this.visitor.abil.o, this.visitor.fight?.own === a.address ? this.visitor.fight.typeWas?.own : null, now) : null);
      const want = this.spriteFor(pick, this.megaStatus(a), typeNow);
      const base = this.sprites[spriteKey(dressed(pick))];
      const preMega = (m.megaFx?.on && now - m.megaFx.at < megaTiming(m.megaFx.full).burst) || (want?.megaShown && m.mega === false);
      // Evolving: its old form till the burst (it showed the new one from the start).
      const evoT = m.evolveFx ? now - m.evolveFx.at : Infinity;
      const oldMeta = evoT < EVOLVE_BURST && m.evolveFx.from ? this.sprites[spriteKey(dressed(m.evolveFx.from))] : null;
      const meta = oldMeta?.walkR ? oldMeta : preMega && base?.walkR ? base : want;
      const tag = tagOf(a, tabs);
      const x = m.moving ? m.target : m.x;
      const spot = tags.get(a.address);
      const hovered = this.hover === a.address;
      const sw = SLOT;
      const SLOT_MID = sw / 2;

      let body;
      let headY = ground - 40 * scale;
      let hit; // the area that takes the mouse: just its visible body (boxes overlap a lot)
      if (meta && meta.walkR) {
        const p = pose(m, mood, now, hovered, x < this.width / 2 ? "r" : "l");
        const s = (p.sprite === "react" ? (p.face && meta.react?.[`${p.anim}${p.face.toUpperCase()}`]) || meta.react?.[p.anim] : meta[p.sprite]) ?? meta.idleR;
        // Stand the sprite's visible feet on the ground line, centered on its visible body.
        const left = SLOT_MID - (s.box.x + s.box.w / 2) * scale;
        const top = ground - (s.box.y + s.box.h) * scale;
        headY = ground - s.box.h * scale;
        hit = { left: SLOT_MID - (s.box.w / 2) * scale - 2, top: headY - 2, w: s.box.w * scale + 4, h: s.box.h * scale + 4 };
        const shadowW = Math.max(14, Math.round(s.box.w * 0.7)) * scale;
        body = div()
          .child(div().absolute().left(SLOT_MID - shadowW / 2).top(ground - 2 * scale).w(shadowW).h(6 * scale).rounded_full().bg("#00000030"))
          .when(!!pick.alpha, (el) => el.child(alphaGlow(SLOT_MID, ground, s.box, scale, !!pick.shadow))) // over its shadow, not darkened by it; breathing, motes rising (the user's choice: an Alpha shows it)
          .child(image(s.path).absolute().left(left).top(top).w(s.w * scale).h(s.h * scale)
            // Fainted just now: it greys out a moment (💫 over it), then rests as before.
            .opacity(m.faintAt && now - m.faintAt < OWN_FAINT_MS ? 0.35 : 1).transition("opacity", { duration: 260 }))
          // A blow landing: it flashes white (and the hurt pose's silhouette is made ahead).
          .when(true, (el) => {
            const lb = (m.blows ?? []).filter((b) => !b.miss && now >= b.at - 1500 && now < b.at + 200).at(-1);
            if (lb) for (const n of ["HurtL", "HurtR", "Hurt"]) this.wantWhite(meta.react?.[n]?.path);
            const wf = lb && this.whiteFlash(`m-${a.address}`, s.path, left, top, s.w * scale, s.h * scale, lb.at, now);
            return wf ? el.child(wf) : el;
          })
          // Evolving: its white silhouette pulses over it, as in the games, till the burst.
          .when(!!m.evolveFx && evoT < EVOLVE_BURST, (el) => {
            // The same pose of the new form (its own box: feet and middle where the old one's were).
            const pose = Object.keys(meta).find((k) => meta[k] === s) ?? "idleR";
            const n = (oldMeta?.walkR ? want : null)?.[pose] ?? (oldMeta?.walkR ? want?.idleR : null);
            this.wantWhite(s.path);
            if (n) this.wantWhite(n.path);
            const key = `evow-${a.address}-${m.evolveFx.at}`;
            const shape = evoT < EVOLVE_WHITE || !n ? "old" : evolveShape(evoT);
            const c = shape === "new" ? n : s;
            if (this.whites?.[c.path] !== "ready") return el;
            const cl = SLOT_MID - (c.box.x + c.box.w / 2) * scale, ct = ground - (c.box.y + c.box.h) * scale;
            // First its old form whitening; then each shape at full white as it comes.
            const id = evoT < EVOLVE_WHITE ? `${key}-in` : `${key}-${shape}`, first = evoT < EVOLVE_WHITE && this.fxFirst(id);
            return el.child(image(whitePath(c.path)).id(id).absolute().left(cl).top(ct).w(c.w * scale).h(c.h * scale)
              .opacity(first ? 0 : 0.97).transition("opacity", { duration: EVOLVE_WHITE - 50, easing: "ease-in" }));
          })
          // Mega Evolving: white light in its cocoon, till the cocoon bursts and it fades off its new form.
          .when(!!m.megaFx?.on && now - m.megaFx.at < megaTiming(m.megaFx.full).burst, (el) => {
            const T = megaTiming(m.megaFx.full), t = now - m.megaFx.at, key = `megaw-${a.address}-${m.megaFx.at}`;
            // Every pose it may take meanwhile (it turns, sleeps, walks), made ahead: a pose without
            // its white let its colours show through mid-cocoon.
            for (const c of [s, meta.idleR, meta.idleL, meta.idleD, meta.walkR, meta.walkL, meta.sleep]) if (c?.path) this.wantWhite(c.path);
            if (this.whites?.[s.path] !== "ready" || t < T.cocoon) return el;
            const id = `${key}-1`, first = this.fxFirst(id);
            return el.child(image(whitePath(s.path)).id(id).absolute().left(left).top(top).w(s.w * scale).h(s.h * scale)
              .opacity(first ? 0 : 0.95).transition("opacity", { duration: 280, easing: "ease-out" }));
          })
          // Hurt by a wild one: its health, till it's back (resting after fainting: 💫 too).
          .when(ownHp(m, now) < 1 && !(m.sparHp && now < m.sparHp.until), (el) => el.child(healthBar(SLOT_MID, headY - 6, ownHp(m, now), this.lostOf(`own-${a.address}`, m.hpLost, now))))
          // Its status in this encounter (burned, paralysed…: its tag by its bar).
          .when(!!this.visitor?.statuses?.[a.address] && !(now < (m.restUntil ?? 0)), (el) => el.child(statusTag(SLOT_MID, headY - 6, this.visitor.statuses[a.address])))
          .when(this.visitor?.abil?.own === a.address && !!typeShown(this.visitor.abil.o, this.visitor.fight?.own === a.address ? this.visitor.fight.typeWas?.own : null, now) && !(now < (m.restUntil ?? 0)),
            (el) => el.child(typeTag(SLOT_MID, headY - 6, typeShown(this.visitor.abil.o, this.visitor.fight?.own === a.address ? this.visitor.fight.typeWas?.own : null, now))))
          // Sparring: its status in the battle (SLP from "It fell asleep!" till it wakes), by its bar.
          .when(!!sparStatusAt(m, now), (el) => el.child(statusTag(SLOT_MID, headY - 6, sparStatusAt(m, now))))
          // Sparring: its health in the battle (full, then what each blow leaves it), drained white.
          .when(!!m.sparHp && now < m.sparHp.until, (el) => {
            const done = m.sparHp.steps.filter((st) => now >= st.at);
            const cur = done.at(-1), prev = done.at(-2)?.hp ?? m.sparHp.start ?? 1;
            return el.child(healthBar(SLOT_MID, headY - 6, cur?.hp ?? m.sparHp.start ?? 1, cur ? this.lostOf(`spar-${a.address}`, { prev, at: cur.at }, now) : null));
          });
      } else {
        // Loading (or no ImageMagick): a little Poké Ball waits in its place.
        const r = 9 * scale;
        headY = ground - 2 * r;
        hit = { left: SLOT_MID - r, top: headY, w: 2 * r, h: 2 * r };
        body = div()
          .absolute().left(SLOT_MID - r).top(ground - 2 * r).size(2 * r)
          .rounded_full().overflow_hidden().border_1().border_color(t.foreground)
          .when(meta === "loading" || meta === undefined, (el) => el.loop("opacity", { from: 0.35, to: 1, period: 1200 }))
          .child(div().absolute().left(0).top(0).w(2 * r).h(r).bg("#e3350d"))
          .child(div().absolute().left(0).top(r).w(2 * r).h(r).bg("#f4f4f4"))
          .child(div().absolute().left(r - 3 * scale).top(r - 3 * scale).size(6 * scale).rounded_full().bg("#f4f4f4").border_1().border_color(t.foreground));
      }

      // An act's balloon (?, ♥, 💢: reactIcon) takes the place over its head while it shows.
      // (Facing the way it faces: its reaction's face, else its walk's way; `balloon`.)
      const faceR = m.react && now < m.react.until && m.react.face ? m.react.face === "r" : m.dir !== "l";
      const actBalloon = EMOTE_OF[reactIcon(m, now)] ? balloon(EMOTE_OF[reactIcon(m, now)], faceR) : null;
      const bubble = actBalloon ? actBalloon
        : mood === "blocked" ? balloon("bang", faceR).loop("opacity", { from: 0.7, to: 1, period: 900 }) // the games' "!" balloon
        : mood === "done" ? balloon("check", faceR)
        // Asleep: a dimmed balloon (smaller than ! and ✓); never while it fights (a spar, a wild
        // one, a raid: it showed over one throwing Earthquake).
        : mood === "sleep" && !(m.react && now < m.react.until) && !(m.battleUntil > now) && !shotAt(m, now) ? balloon("zz", faceR).opacity(0.45)
        : null;
      const x0 = isAt(a) - sw / 2 + hit.left;
      (heads[g ? rowOf(a) : 0] ??= []).push({ x0, x1: x0 + hit.w, top: bubble ? headY - 24 : headY - 4 });

      // Its tag, in this box's coordinates. Walking, it stays centred under its feet (its laid-out
      // spot is where it will stop, which the edge may have pushed in, or past the edge when it
      // walks onto the next row); standing, it may be pushed in from the strip's edge.
      const tagLeft = (left, w) => (m.moving ? sw / 2 - w / 2 : left - x + sw / 2);
      // Hover, click (focus its agent), drag, right-click (picker): on its body and its name only.
      const interact = (el, id) => a.lanTag ? el.id(id) : el // (a friend's battle's: nothing to click, drag or open)
        .id(id)
        .cursor_pointer()
        .on_hover((h, cx) => {
          const next = h ? a.address : this.hover === a.address ? null : this.hover;
          if (next !== this.hover) { this.hover = next; cx.notify(); }
        })
        .on_mouse_down("left", (e) => {
          this.drag = { addr: a.address, start: e.position, moved: false };
          this.dropped = null;
        })
        .on_click(() => {
          if (this.dropped === a.address) { this.dropped = null; return; } // that press was a drag
          // A pat: a heart, now and then.
          const now2 = Date.now();
          if (a.pane && now2 - (petAt[a.pane] ?? 0) > PET_MS && updatePick(a.pane, (p) => (friendOf(p) < FRIEND_MAX ? withFriend(p, FRIEND.pat) : null))) {
            petAt[a.pane] = now2;
            const mm = this.mons[a.address];
            research("pet");
            const tip = earn("tip", TIP.pat); // a little, while the day's tips last
            if (mm) this.note(mm, tip ? `💗+${money(tip)}` : "💗", now2, 3000);
          }
          a.pane ? run("pane.focus", { pane: a.pane }) : run("agent.focus", { terminal: a.address });
        })
        .on_mouse_down("right", (_e, cx) => {
          cx.stop_propagation();
          openMon(slotOf(a), pick, tag, this.mons[a.address]?.mega ? (megaForm(pick.dex, pick.megaKind)?.kind ?? "") : null); // (Mega Evolved now: its Mega's card)
        });

      root.child(
        div()
          .id(`mon-${a.address}`)
          .absolute()
          .top(g ? rowOf(a) * g.rowH : 0)
          .h(g ? g.rowH : this.height)
          .w(sw)
          .left(Math.round(gap && m.moving ? m.from + (m.target - m.from) * clamp((now - m.start) / m.dur, 0, 1) : x) - Math.round(sw / 2)) // (a whole pixel: its balloon crisp)
          // Walking: over what is left of its walk (from where it is drawn now); standing: its own
          // short move (a step aside, a jump), or none at all after a gap.
          .transition("left", { duration: gap ? 1 : Math.max(1, Math.round(m.moving ? m.start + m.dur - now : m.dur || 150)), easing: "linear" })
          .child(this.withBlows(`mon-${a.address}`, m.blows,
            m.evolveFx && now - m.evolveFx.at >= EVOLVE_WHITE && now - m.evolveFx.at < EVOLVE_BURST && m.evolveFx.from ? body.opacity(0) : body, SLOT_MID, headY, ground, now,
            ((sh) => sh && travelOf(sh.move?.type, sh.move?.dash ?? sh.move?.physical) === "dash" ? lungeOf(dashAt(sh.from, sh.to, sh.at, sh.until, now, stopOfMove(sh.move)), sh.move, sh.at) : null)(shotsOf(m).find((x) => now >= x.at && now < x.until + 260 + HITSTOP)),
            { auras: m.auras, frozen: !!m.ice && !(now < (m.restUntil ?? 0)) && now >= m.ice.from && now < m.ice.to && !!this.visitor?.statuses && a.address in this.visitor.statuses }))
          .child(interact(div().absolute().left(hit.left).top(hit.top).w(hit.w).h(hit.h), `hit-${a.address}`))
          .when(!!bubble, (el) =>
            el.child(h_flex().absolute().left(faceR ? BALLOON_AHEAD : -BALLOON_AHEAD).w(sw).top(Math.round(Math.max(2, headY - 24))).justify_center().text_size(12.5).child(bubble)))
          // Reacting to the season: its icon (🌸 ☀️ 🍂 ❄️) beside its head.
          .when(!!reactIcon(m, now) && !EMOTE_OF[reactIcon(m, now)], (el) =>
            el.child(div().absolute().left(Math.round(sw / 2 + 8)).top(Math.round(Math.max(2, headY - (EMOTE_OF[reactIcon(m, now)] ? 18 : 12))))
              .child(iconOrEmote(reactIcon(m, now), 12)))) // still: GPUI drew a looping emoji without its colours
          // A battle's special move: its type's icon flies across to the other (one transition,
          // set once: from where it starts on the first frame, to the other on the next ones).
          // (fx.js: its type's colours and look, a glow, a tail), landing as the other is hit.
          .when(!!shotAt(m, now), (el) => {
            const sh = shotAt(m, now);
            const dir = sh.to >= sh.from ? 1 : -1;
            return el.children(this.fxMove(`shot-${a.address}-${sh.at}`, sh.move, sw / 2 + dir * 14, sw / 2 + (sh.to - sh.from) - dir * 12,
              Math.round((headY + ground) / 2) - 2, sh.at, sh.until, now));
          })
          // A note in a spar ("It's burned!"), over it while it lasts.
          .children((m.sparNotes ?? []).filter((n) => now >= n.at && now < n.until).map((n) => fxWord(`note-${a.address}-${n.at}`, [n.text, n.color], SLOT_MID,
            Math.max(0, wordTop(headY, 16) - (n.dy ?? 0)), this.fxFirst(`note-${a.address}-${n.at}`) ? 0 : now < n.until - 300 ? 1 : 2)))
          // It won a spar: "Charizard won! 3–1" (the pair's record) over it while it celebrates.
          .when(!!m.sparWin && now >= m.sparWin.at && now < m.sparWin.at + 1500, (el) => el.child(fxWord(`win-${a.address}-${m.sparWin.at}`,
            [m.sparWin.text, "#ffd23f"], SLOT_MID, Math.max(2, headY - 30), this.fxFirst(`win-${a.address}-${m.sparWin.at}`) ? 0 : now < m.sparWin.at + 1200 ? 1 : 2)))
          // Its move's name over its head as it gathers and lets fly ("Flamethrower!").
          .when(!!shotAt(m, now, 700)?.move?.name, (el) => {
            const sh = shotAt(m, now, 700);
            const lb = this.moveLabel(`mv-${a.address}-${sh.at}`, sh.move, SLOT_MID, wordTop(headY, 16), sh.at, now);
            return lb ? el.child(lb) : el;
          })
          // A raid on: whether it can hit the boss yet (⏳ 35s) or rests after fainting (💫 1m).
          .when(!!raidBadge(a.pane, m), (el) => el.child(h_flex().absolute().left(0).w(sw).top(Math.max(2, headY - 30)).justify_center()
            .child(div().px(5).h(15).rounded(5).bg("#000000a8").flex().items_center().text_size(10).font_semibold().text_color("#ffd23f").child(raidBadge(a.pane, m)))))
          // A find, a heart, a berry; or hungry, waiting on you too long.
          .when(!!m.note || !!m.hungry, (el) =>
            el.child(div().absolute().left(Math.round(sw / 2 - 30)).top(Math.round(Math.max(2, headY - 14))).text_size(13)
              
              // (Left of its head: a balloon's tail back right, down to it: the mirrored art, as `balloon` facing left.)
              .child(m.note?.item ? this.itemMark(m.note.item, 18) : EMOTE_OF[m.note?.icon ?? "🥺"] ? balloon(EMOTE_OF[m.note.icon], false) : iconOrEmote(m.note?.icon ?? "🥺", 13))))
          // Tired (the 5-hour limit is near): working ones sweat.
          .when(!!this.tired && mood === "working", (el) =>
            el.child(div().absolute().left(sw / 2 + 12).top(Math.max(2, headY - 4)).text_size(11)
              .child("💦")))
          // Working in the same folder as another agent: crossed swords, pulsing, over its head.
          .when(!!m.rival, (el) =>
            el.child(div().absolute().left(sw / 2 - 8).top(Math.max(2, headY - 30)).text_size(13)
              .child("⚔️")))
          // Evolving: a column of light, motes, rings; then a burst and "Evolved!" (fx.js EVOLVE_MS).
          .when(!!m.evolveFx && now - m.evolveFx.at < EVOLVE_MS, (el) => {
            const t = now - m.evolveFx.at, key = `evo-${a.address}-${m.evolveFx.at}`;
            return el.child(fxEvolve(key, SLOT_MID, headY, ground, t, this.fxFirst(`${key}-r`)))
              .when(t >= EVOLVE_BURST && t < EVOLVE_BURST + 470, (e2) => e2.child(fxBurst(`${key}-b`, GOLD_STYLE, 1, SLOT_MID, (headY + ground) / 2, this.fxFirst(`${key}-b`), 31)))
              // A flare of white the new form comes out of (the switch from one shape to the other hidden).
              .when(t >= EVOLVE_BURST - 60 && t < EVOLVE_BURST + 420, (e2) => {
                const fid = `${key}-flare${t >= EVOLVE_BURST ? 2 : 1}`, f = this.fxFirst(fid), after = t >= EVOLVE_BURST;
                const w = Math.max(30, (ground - headY) * 1.1), h = Math.max(34, (ground - headY) * 1.25), mid = (headY + ground) / 2;
                const d = after && !f ? 1.5 : 1;
                return e2.child(div().id(fid).absolute().left(SLOT_MID - (w * d) / 2).top(mid - (h * d) / 2).w(w * d).h(h * d).rounded_full().bg("#ffffff")
                  .opacity(after ? (f ? 1 : 0) : 1).transition("opacity", { duration: 380, easing: "ease-in" })
                  .transition("width", { duration: 380 }).transition("height", { duration: 380 }).transition("left", { duration: 380 }).transition("top", { duration: 380 }));
              })
              .when(t >= EVOLVE_BURST, (e2) => e2.child(fxWord(`${key}-w`, ["✨ Evolved!", "#ffd23f"], SLOT_MID, Math.max(2, headY - 30),
                this.fxFirst(`${key}-w`) ? 0 : t < EVOLVE_MS - 300 ? 1 : 2)));
          })
          // Mega Evolving: a sphere, the Key Stone's colours orbiting; then a burst.
          .when(!!m.megaFx && now - m.megaFx.at < (m.megaFx.on ? megaTiming(m.megaFx.full).total : 600), (el) => {
            const t = now - m.megaFx.at, key = `mega-${a.address}-${m.megaFx.at}`;
            const mid = (headY + ground) / 2;
            // Out of its Mega: a small flash, no more.
            if (!m.megaFx.on) return el.when(t < 470, (e2) => e2.child(fxBurst(`${key}-b`, MEGA_STYLE, 0.5, SLOT_MID, mid, this.fxFirst(`${key}-b`), 17)));
            const T = megaTiming(m.megaFx.full);
            const r = Math.max(22, (ground - headY) * 0.62);
            const parts = megaParts(m.megaFx.full, SLOT_MID, mid, r).map((p, k) => [p, k]).filter(([p]) => t >= p.at && t < p.at + p.ms + 60);
            const name = `Mega ${nameOf(pick.dex)}${megaForm(pick.dex, pick.megaKind)?.kind ? ` ${megaForm(pick.dex, pick.megaKind).kind}` : ""}`;
            return el.children(parts.map(([p, k]) => fxSig(`${key}-p${k}`, p, this.fxFirst(`${key}-p${k}`))))
              // The Mega symbol, shining over it, then gone as it bursts.
              .when(T.symbol !== null && t >= T.symbol && t < T.burst + 300 && MEGA_MARK.ready, (e2) => {
                const sid = `${key}-sym${t >= T.burst ? 2 : 1}`, f = this.fxFirst(sid), after = t >= T.burst;
                return e2.child(image(MEGA_MARK_REL).id(sid).absolute().left(SLOT_MID - 14).top(Math.max(0, headY - 34)).size(28)
                  .opacity(after ? (f ? 1 : 0) : (f ? 0 : 1)).transition("opacity", { duration: after ? 280 : 220 }));
              })
              .when(t >= T.burst && t < T.burst + 470, (e2) => e2.child(fxBurst(`${key}-b`, MEGA_STYLE, 1, SLOT_MID, mid, this.fxFirst(`${key}-b`), 17)))
              // Its Mega form's name over it, as the games announce it.
              .when(m.megaFx.full && t >= T.burst, (e2) => e2.child(fxWord(`${key}-name`, [`${name}!`, "#ffd23f"], SLOT_MID, Math.max(2, headY - 30),
                this.fxFirst(`${key}-name`) ? 0 : t < T.total - 300 ? 1 : 2)));
          })
          // A shiny shows off when it first turns up.
          .when((m.sparkleUntil > now && this.showsShiny(pick)) || m.flashUntil > now, (el) =>
            el.child(div().absolute().left(sw / 2 + 10).top(Math.max(2, headY - 10)).text_size(13)
              .loop("opacity", { from: 0.2, to: 1, period: 500 }).child("✨")))
          // Its name, right under it (tags.js keeps tags apart by stacking lines); it moves with it.
          .when(!!spot && !hovered, (el) => el.child(
            interact(h_flex(), `tag-${a.address}`)
              .absolute().left(tagLeft(spot.left, spot.w)).w(spot.w).top(ground + 6 + spot.line * LABEL_H).h(LABEL_H)
              // A background, so a tag passing over another covers it instead of mixing letters.
              .overflow_hidden().justify_center().items_center().gap(4).rounded(4).bg(t.chrome)
              .child(div().flex_none().size(6).rounded_full().bg(t[a.status] ?? t.idle))
              .when(!!pick.alpha, (e2) => e2.child(alphaTag()))
              .child(
                div().min_w(0).truncate().text_size(10.5)
                  .text_color(hovered || a.focused ? t.foreground : t.muted)
                  .child(sparkled(label(a))),
              ),
          ))
          // Hovered: its full name ("Pikachu · api") floats over its neighbours' tags.
          .when(!!spot && hovered, (el) => {
            const full = label(a, true);
            const w = Math.min(this.width, full.length * 6.2 + 26 + (pick.alpha ? 16 : 0));
            const left = m.moving ? x - w / 2 : clamp(x - w / 2, 0, Math.max(0, this.width - w));
            return el.child(
              interact(h_flex(), `tag-${a.address}`)
                .absolute().left(left - x + sw / 2).w(w).top(ground + 6 + spot.line * LABEL_H).h(LABEL_H)
                .overflow_hidden().justify_center().items_center().gap(4).px(4)
                .rounded(5).bg(t.popover).border_1().border_color(t.border)
                .child(div().flex_none().size(6).rounded_full().bg(t[a.status] ?? t.idle))
                .when(!!pick.alpha, (e2) => e2.child(alphaTag()))
                .child(div().min_w(0).truncate().text_size(10.5).text_color(t.foreground).child(sparkled(full))),
            );
          })
      );
    }
    this.heads = heads;
    // Just updated by itself: "✓ Updated to 2.5.6" in the corner for two minutes.
    const done = shared(UPDATED_KEY);
    if (done?.to === VERSION && now - done.at < 120000) {
      root.child(div().id("pokemon-updated").absolute().right(50).top(4).h(16).px(6).rounded(8)
        .flex().items_center().text_size(10).bg("#00000059").text_color("#ffffff").child(`✓ Updated to ${VERSION}`));
    }
    // An egg just hatched at the Day Care: "🥚 Charmander hatched · in the Box", two minutes.
    const born = loadCare(shared(CARE_KEY)).last;
    if (born && now - born.at < 120000) {
      // A click: the Box, with it picked.
      root.child(div().id("pokemon-hatched").absolute().right(50).top(done?.to === VERSION && now - done.at < 120000 ? 22 : 4).h(16).px(6).rounded(8)
        .cursor_pointer().hover((st) => st.bg("#000000a0")).on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); openBag("box", born.slot ?? null); })
        .flex().items_center().gap(4).text_size(10).bg("#00000059").text_color(born.shiny ? SHINY_GOLD : "#ffffff")
        .child(eggArt(12, 1)).child(`${born.shiny ? "✨ " : ""}${nameOf(born.dex)} hatched · in the Box`));
    }
    // A friend's battle: its line, top middle (waiting with the code, joining, what went wrong, the
    // result). Cancel closes the room; OK forgets what went wrong.
    const lanSays = lanLine(shared(LAN_KEY), { raid: !!this.lanRaidHeld, now: Date.now() });
    if (lanSays) {
      const act = lanSays.act;
      root.child(h_flex().absolute().top(4).left(0).w(this.width).justify_center()
        .child(h_flex().id("pokemon-lan").h(16).px(6).gap(4).rounded(8).items_center().text_size(10).bg("#00000080").text_color("#ffffff")
          .child(lanSays.text)
          .when(!!act, (el) => el.child("·").child(div().id(act === "OK" ? "lan-ok" : "lan-cancel").font_bold().cursor_pointer().hover((st) => st.text_color(t.accent))
            .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); this.lanDrop(); cx.notify(); }) // (as the strip's other buttons: the ground under it takes the press otherwise)
            .child(act)))));
    }
    // Battle sounds, on or off at a click (Settings → Sound too).
    const loud = !!settingsNow().battleSounds;
    root.child(div().id("pokemon-sfx").absolute().right(6).top(4).size(18).rounded(5).bg("#00000066")
      .flex().items_center().justify_center().text_size(10.5).opacity(loud ? 0.95 : 0.55).cursor_pointer()
      .hover((st) => st.opacity(1))
      .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); setSetting("battleSounds", !loud); cx.notify(); })
      .child(loud ? "🔊" : "🔇"));
    // The menu (the Box, Today, Settings…), as a right-click on the ground opens it: a button for
    // it, so it can be found.
    root.child(div().id("pokemon-menu-button").absolute().right(28).top(4).size(18).rounded(5).bg("#00000066")
      .flex().items_center().justify_center().text_size(11).text_color("#ffffff").opacity(0.7).cursor_pointer()
      .hover((st) => st.opacity(1))
      .on_mouse_down("left", (_e, cx) => { cx.stop_propagation(); this.openMenu(); cx.notify(); })
      .child("☰"));
    // A newer release on GitHub: a small pill in the corner; it opens Settings → Updates.
    const update = this.update();
    const going = this.autoUpdating && updateProgress(now);
    if (going) {
      // Updating by itself: how far, a bar filling under the words.
      root.child(div().id("pokemon-updating").absolute().right(50).top(4).h(16).w(96).rounded(8).overflow_hidden().bg("#00000080")
        .child(div().absolute().left(0).top(0).h(16).w(Math.round(96 * going.f)).bg(t.accent).opacity(0.85))
        .child(div().absolute().left(0).top(0).w(96).h(16).flex().items_center().justify_center().text_size(10).text_color("#ffffff")
          .child(`Updating ${Math.round(100 * going.f)}%`)));
    } else if (update) {
      root.child(div().id("pokemon-update").absolute().right(50).top(4).h(16).px(6).rounded(8)
        .flex().items_center().text_size(10).bg(t.accent).text_color(t.accent_foreground)
        .cursor_pointer().on_click(() => openSettings(update))
        .child(`Update ${update}`));
    }
    // Shop boosts on now: a small pill each in the top-left corner, with the minutes left.
    const on = Object.entries(loadBoosts(shared(BOOSTS_KEY), now));
    if (on.length) {
      // Under the raid's and the outbreak's notes, when they're up (it was drawn over them).
      root.child(h_flex().absolute().left(6).top(4 + 18 * (this.leftNotes(now) - 1)).gap(4).children(on.map(([id, until]) =>
        div().id(`boost-${id}`).h(16).px(6).rounded(8).flex().items_center().gap(3).text_size(10)
          .bg("#00000059").text_color("#ffffff").tooltip(`${ITEMS[id].name}: ${Math.ceil((until - now) / 60000)} min left`)
          .child(`${ITEMS[id].icon} ${Math.ceil((until - now) / 60000)}m`))));
    }
    // A Festival Ticket: bursts of fireworks over the strip, one after another (where and when
    // from the moment it was used, so every strip and frame agrees).
    const fest = shared(FESTIVAL_KEY) ?? 0;
    if (now - fest < FESTIVAL_MS) {
      const top = g ? g.rows * g.rowH : this.height;
      for (let k = 0; k < 9; k++) {
        const seed = Math.sin(fest / 1000 + k * 12.9898) * 43758.5453;
        const r = seed - Math.floor(seed);
        const at = fest + k * 550;
        if (now < at || now > at + 1400) continue;
        const left = 20 + r * Math.max(40, this.width - 60);
        const y = 6 + ((r * 7) % 1) * Math.max(10, top * 0.45);
        root.child(div().id(`firework-${fest}-${k}`).absolute().left(left).top(y).text_size(k % 3 === 0 ? 22 : 16)
          .loop("opacity", { from: 0.2, to: 1, period: 400 })
          .child(["🎆", "🎇", "✨"][k % 3]));
      }
    }
    // One just come in: "A wild Pikachu appeared!" on the side it walks in from, for APPEAR_MS (a
    // rare one has its own note on the right, below).
    const av = this.visitor;
    if (av?.start && !av.leg && now - av.start < APPEAR_MS && !av.trainer?.rival && !(rareOf(av.pick) && settingsNow().cryRare && av.dir === "l")) { // (the Rival: its own banner)
      const who = av.pick.legend ? "A legendary" : av.pick.alpha ? (av.pick.shadow ? "A Shadow Alpha" : "An Alpha") : "A wild";
      const text = av.trainer ? `${av.trainer.tower ? `🗼 Battle Tower, trainer ${av.trainer.tower}: ` : ""}${av.trainer.title} ${av.trainer.name} wants to battle!` : `${who} ${av.pick.shiny ? "✨ " : ""}${fullName(av.pick.dex, av.pick.form)} appeared!`;
      const note = div().id(`appear-${av.id}`).absolute().top(av.dir === "r" ? this.leftNotes(now) * 18 + 4 : 4).h(16).px(6).rounded(8)
        .flex().items_center().text_size(10).font_semibold().bg("#000000a0").text_color(rareOf(av.pick)?.color ?? "#ffffff").child(sparkled(text));
      root.child(av.dir === "r" ? note.left(6) : note.right(update ? 134 : 50));
    }
    // The Battle Tower: how far up, the lives left (♥, ♡ lost) and the best; then, for a while,
    // how the climb ended.
    const climb = towerNow();
    const over = this.towerOver && now - this.towerOver.at < 10000 ? this.towerOver : null;
    if (climb.run || over) {
      // (No trainer of its own here yet: what it waits for.)
      const tv = this.visitor;
      const waitFor = climb.run && !tv?.trainer?.tower
        ? (["egg", "battle"].includes(raidPhase(loadRaid(shared(RAID_KEY)), now)) ? " · next trainer after the raid"
          : tv && !tv.trainer ? " · a wild one is leaving first" : " · trainer coming…") : "";
      const text = climb.run ? `🗼 Battle Tower${waitFor} · ${climb.run.wins} win${climb.run.wins === 1 ? "" : "s"} · lives ${"♥".repeat(Math.max(0, towerLives(climb.run) - climb.run.faints))}${"♡".repeat(Math.min(climb.run.faints, towerLives(climb.run)))} · 💊${Math.max(0, TOWER_BENCH_HEALS - (climb.run.benchHeals ?? 0))}${climb.best ? ` · best ${climb.best}` : ""}`
        : `🗼 Climb over (${over.why}): ${over.wins} win${over.wins === 1 ? "" : "s"}${over.best ? ", a new best!" : ""}`;
      // On the left, under the raid's and the outbreak's notes: the trainer stands in the right corner.
      root.child(div().id("pokemon-tower").absolute().left(6).top(this.leftNotes(now) * 18 + 4).h(16).px(6).rounded(8)
        .flex().items_center().text_size(10).font_semibold().bg("#000000a0").text_color("#ffd23f").child(text));
    }
    // A rare one walking by (shiny, Alpha, legendary): a note in the corner while it's here.
    const rv = this.visitor;
    if (rv?.start && !rv.trainer && !rv.fainted && !(rv.throw && (rv.throw.caught || rv.throw.fled)) && rareOf(rv.pick) && settingsNow().cryRare && !this.coming) {
      root.child(div().id("pokemon-rare").absolute().right(update ? 134 : 50).top(4).h(16).px(6).rounded(8)
        .flex().items_center().text_size(10).font_semibold().bg("#000000a0").text_color(rareOf(rv.pick).color)
        .child(`${rareOf(rv.pick).mark} ${rareOf(rv.pick).what} ${fullName(rv.pick.dex, rv.pick.form)} is walking by!`));
    }
    // A Mass Outbreak on: its species and how long it lasts (under the raid's note, if one is on).
    const ob = settingsNow().outbreaks && VISIT_EVERY[settingsNow().visitors] ? outbreakAt(now, shared(OUTBREAK_KEY)) : null;
    if (ob) {
      const under = settingsNow().raids && raidPhase(loadRaid(shared(RAID_KEY)), now);
      root.child(div().id("pokemon-outbreak").absolute().left(6).top(under ? 22 : 4).h(16).px(6).rounded(8).max_w(Math.max(120, this.width - 70)).overflow_hidden()
        .flex().items_center().text_size(10).font_semibold().bg("#000000a0").text_color("#8fd3ff")
        .child(`🌊 Outbreak: ${fullName(ob.dex)} · ${Math.max(1, Math.ceil((ob.until - now) / 60000))}m left`)); // shinies 1 in 16: Today
    }
    // Called with Honey or the Azure Flute: on its way (the first time a species comes, its
    // sprite is fetched, which can take half a minute).
    if (this.coming) {
      // (A raid on, or a Battle Tower climb: it comes after; it said "on its way" for half an hour.)
      const after = ["egg", "battle"].includes(raidPhase(loadRaid(shared(RAID_KEY)), now)) ? " after the raid" : towerNow().run ? " after the climb" : "";
      const devTrainer = !!dev && !!shared(`${MOD}-dev-wild`)?.trainer; // (dev.js "trainer": Honey, asking for a trainer)
      const txt = this.coming === "legend" ? `✦ A legendary Pokémon comes${after || " now…"}` : `${devTrainer ? "❗ A trainer" : "🍯 A wild Pokémon"} comes${after || " now…"}`;
      root.child(div().id("pokemon-coming").absolute().right(update ? 112 : 28).top(4).h(16).px(6).rounded(8)
        .flex().items_center().text_size(10).bg("#00000059").text_color(this.coming === "legend" ? "#f2c94c" : "#ffffff")
        .loop("opacity", { from: 0.5, to: 1, period: 900 })
        .child(this.visitor?.start && this.coming === "legend" ? "✦ A legendary Pokémon comes after this one…" : txt));
    }
    this.renderRaid(root, grounds, scale, now, t);
    this.renderVisitor(root, grounds, scale);
    // Choose moves: yours' turn, its moves in a panel drawn last (over the trainer and its Pokémon,
    // which covered the chips), on the side of yours away from them.
    const chv = this.visitor, ch = chv?.trainer?.choosing, chm = ch && this.mons[ch.addr];
    if (chm && this.leader) root.child(this.moveChooser(chv, ch, now, chm.x, grounds[Math.min(chv.row ?? 0, grounds.length - 1)]));
    // An effect drawn for the first time (where it starts): a frame right after sets it moving.
    if (this.fxKick) {
      this.fxKick = false;
      try { cx.timer.after(35, (c) => c.notify()); } catch (e) { logOnce(e, console.log, now, this.errSeen); }
    }
    return root;
  }

  // ---- notifications (Settings → "Pokémon in notifications": the layout root's toast) ----
  // Herdr's own (an agent needs you, finished) and every notify(): about an agent, its Pokémon's
  // portrait and name lead; anything else looks as Herdr's own toast does. Click: its action.

  initToast(cx) {
    this.portraitReady = false;
    const a = agentOfToast(props(), agents());
    const pick = a && assignAll(agents()).ids[a.address];
    if (!pick) return;
    cx.spawn(async (cx) => {
      try { await ensureIcon(pick.dex, pick.form); this.portraitReady = true; } catch {}
      cx.notify();
    });
  }

  renderToast() {
    const t = theme();
    const p = props() ?? {};
    const list = agents();
    const a = agentOfToast(p, list);
    const pick = a && assignAll(list).ids[a.address];
    const DOT = { error: "blocked", warning: "working", success: "done", info: "accent" };
    const lead = pick && this.portraitReady
      ? div().size(40).flex_none().rounded(8).overflow_hidden().child(image(iconPath(pick.dex, pick.form)).size(40))
      : p.icon ? image(p.icon).w(18).h(18).flex_none() : div().size(8).rounded(4).flex_none().bg(t[DOT[p.level] ?? "accent"]);
    return h_flex().id("toast").size_full().px(14).gap(12).items_center().bg(t.popover).cursor_pointer()
      .hover((st) => st.bg(t.hover))
      .on_click(() => {
        if (p.action?.name) run(p.action.name, p.action.args ?? {});
        closeOverlay(p.overlay);
      })
      .child(lead)
      .child(v_flex().flex_1().min_w(0).gap(1)
        .child(div().truncate().font_semibold().text_size(13).text_color(t.foreground).child(p.title ?? ""))
        .when(!!pick || !!p.body, (el) => el.child(div().truncate().text_size(12).text_color(t.muted)
          .child(sparkled(pick ? `${pick.shiny ? "✨ " : ""}${fullName(pick.dex, pick.form)}${p.body ? ` · ${p.body}` : ""}` : p.body)))));
  }

  // ---- the Party panel (a block with props { view: "party" }; Settings → Party panel) ----
  // Every agent as its Pokémon's card, for any layout (Better Sidebar's patched cards are the
  // same idea inside its own list). Read at a glance: the agent's name, large; the card's edge in
  // its status colour (pulsing while it needs you); its portrait; its Pokémon, hearts and how
  // close it is to evolving. Click: focus the agent.

  initParty(cx) {
    this.portraits = {};
    this.partyHover = null;
    cx.timer.every(1000, (cx) => {
      for (const p of Object.values(assignAll(agents()).ids)) {
        const key = entryKey(p);
        if (this.portraits[key]) continue;
        this.portraits[key] = "loading";
        cx.spawn(async (cx) => {
          try { await ensureIcon(p.dex, p.form); this.portraits[key] = "ready"; } catch { this.portraits[key] = "failed"; }
          cx.notify();
        });
      }
      cx.notify();
    });
  }

  // Its status, small, at the end of its name's line.
  partyStatus(t, status) {
    if (status === "blocked") return div().size(16).flex_none().rounded(4).bg(t.blocked + "26").text_size(10.5).font_bold()
      .text_color(t.blocked).flex().items_center().justify_center().child("!");
    if (status === "done") return div().flex_none().text_size(12).font_bold().text_color(t.done).child("✓");
    if (status === "working") return div().size(8).flex_none().rounded_full().bg(t.working).loop("opacity", { from: 0.35, to: 1, period: 900 });
    return div().size(6).flex_none().rounded_full().bg(t.border);
  }

  renderParty() {
    const t = theme();
    // In place of the sidebar's Agents list (props.was: what it was), it is that list: titled
    // "Agents", in its sections (Needs you, Done, Working, Idle; the latest change first), each
    // with when it last changed, and it sets the order agent.next / agent.prev walk.
    const asAgents = !!props()?.was;
    const RANK = { blocked: 4, done: 3, working: 2, idle: 1 };
    const SECTION = { blocked: "Needs you", done: "Done", working: "Working", idle: "Idle" };
    // When each last changed status, as the strip noted it (terminals()' status_ms runs stale).
    const changedAt = shared(SINCE_KEY) ?? {};
    const list = agents().filter((a) => a.pane)
      .sort((x, y) => (RANK[y.status] ?? 0) - (RANK[x.status] ?? 0) || (changedAt[y.address] ?? 0) - (changedAt[x.address] ?? 0));
    const order = list.map((a) => a.address).join(" ");
    if (asAgents && order !== this.lastOrder) { this.lastOrder = order; setAgentOrder(list.map((a) => a.address)); }
    const tabs = tabsById();
    const { ids } = assignAll(list);
    const now = Date.now();
    const rivals = rivalsOf(list, foldersNow());
    const sayings = sayingsNow();
    const warnOf = (a) => (rivals[a.address] ?? []).map((x) => list.find((b) => b.address === x)).filter(Boolean).map((b) => tagOf(b, tabs));
    // Narrow (a collapsed sidebar): just each portrait, framed in its status colour.
    const narrow = (this.partyWidth ?? 300) < 120;
    const mini = (a) => {
      const pick = ids[a.address];
      const ready = this.portraits[entryKey(pick)] === "ready";
      const ring = a.status === "idle" ? (a.focused ? t.accent : t.border) : t[a.status] ?? t.border;
      return div().py(3).flex_none().flex().justify_center().child(div()
        .id(`party-${a.address}`).relative().size(36).rounded(9).border_2().border_color(ring).overflow_hidden()
        .bg(a.focused ? t.selected : t.raised).cursor_pointer()
        .when(a.status === "blocked", (el) => el.loop("opacity", { from: 0.45, to: 1, period: 900 }))
        .on_click(() => run("pane.focus", { pane: a.pane }))
        .when(ready, (el) => el.child(image(iconPath(pick.dex, pick.form)).size(32))));
    };
    const card = (a) => {
      const pick = ids[a.address];
      const c = cardOf(pick);
      const ring = a.status === "idle" ? null : t[a.status] ?? null;
      const hovered = this.partyHover === a.address;
      const ready = this.portraits[entryKey(pick)] === "ready";
      const bar = c.progress !== null;
      return div().py(2).flex_none().child(h_flex()
        .id(`party-${a.address}`).relative().px(8).py(7).gap(10).items_center().rounded(10)
        .border_2().border_color(a.status === "blocked" ? t.blocked + "55" : ring ?? "#00000000")
        .when(a.status === "blocked", (el) => el.child(
          div().absolute().top(-2).left(-2).right(-2).bottom(-2).rounded(10).border_2().border_color(t.blocked)
            .loop("opacity", { from: 0.15, to: 1, period: 900 })))
        .bg(a.focused ? t.selected : hovered ? t.hover : t.raised)
        .cursor_pointer()
        .on_hover((h, cx) => { this.partyHover = h ? a.address : this.partyHover === a.address ? null : this.partyHover; cx.notify(); })
        .on_click(() => run("pane.focus", { pane: a.pane }))
        .child(div().size(40).flex_none().rounded(8).overflow_hidden().bg(t.border)
          .when(ready, (el) => el.child(image(iconPath(pick.dex, pick.form)).size(40))))
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(h_flex().gap(6).items_center()
            .child(div().flex_1().min_w(0).truncate().text_size(14.5).font_semibold().text_color(t.foreground).child(tagOf(a, tabs)))
            .child(this.partyStatus(t, a.status)))
          .child(h_flex().gap(6).items_center().text_size(11)
            .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(sparkled(`${pick.shiny ? "✨ " : ""}${nameFor(pick)}${pick.held ? ` ${ITEMS[pick.held].icon}` : ""}`)))
            .child(h_flex().flex_none().gap(2).items_center()
              .child(div().text_color(c.hearts ? HEART : t.border).child("♥"))
              .child(div().text_color(t.muted).child(String(c.hearts))))
            .when(!!changedAt[a.address], (el) => el.child(div().flex_none().text_color(t.dim).child(ago(now - changedAt[a.address])))))
          .when(bar, (el) => el.child(h_flex().gap(6).items_center()
            .child(div().flex_1().h(3).rounded_full().bg(t.border).overflow_hidden()
              .child(div().h_full().w(`${Math.round(c.progress * 100)}%`).bg(t.accent)))
            .child(div().flex_none().text_size(11).text_color(t.dim).child(c.note))))
          .when(!bar && !!c.note, (el) => el.child(div().truncate().text_size(11).text_color(t.dim).child(c.note)))
          // What it says it's doing, while it works.
          .when(a.status === "working" && !!sayings[a.address], (el) => el.child(div().truncate().text_size(11).text_color(t.muted).child(`“${sayings[a.address]}”`)))
          // Working in the same folder as another agent: they may edit each other's files.
          .when(warnOf(a).length > 0, (el) => el.child(div().truncate().text_size(11).text_color(t.working).child(`⚔ same folder as ${warnOf(a).join(", ")}`)))));
    };
    return v_flex().id("pokemon-party").size_full().min_h(0).bg(t.chrome)
      .on_size_change((size, cx) => {
        const w = size.width / zoom();
        if (Math.abs(w - (this.partyWidth ?? 0)) > 1) { this.partyWidth = w; cx.notify(); }
      })
      .when(narrow, (el) => el.child(v_flex().id("party-list").flex_1().min_h(0).overflow_y_scrollbar().py(4).children(list.map(mini))))
      .when(!narrow, (el) => el.child(h_flex().h(30).px(14).flex_none().items_center().justify_between()
        .child(div().text_size(11.5).text_color(t.muted).child(asAgents ? "Agents" : "Party"))
        .child(div().text_size(11).text_color(t.dim).child(list.length ? String(list.length) : "")))
      .child(v_flex().id("party-list").flex_1().min_h(0).overflow_y_scrollbar().px(8).pb(8)
        .when(!list.length, (el) => el.child(div().px(6).py(8).text_size(12).text_color(t.dim).child("No agents yet: each one that starts gets a Pokémon here.")))
        .children(list.flatMap((a, i) => {
          // A section's heading before its first agent: "Working 2", in its colour.
          const first = i === 0 || list[i - 1].status !== a.status;
          const n = list.filter((b) => b.status === a.status).length;
          return first ? [h_flex().px(6).pt(i ? 8 : 2).pb(2).gap(6).items_center()
            .child(div().text_size(11).text_color(a.status === "idle" ? t.muted : t[a.status] ?? t.muted).child(SECTION[a.status] ?? a.status))
            .child(div().text_size(11).text_color(t.dim).child(String(n))), card(a)] : [card(a)];
        }))));
  }

  // ---- the Bag (a dialog with props { bag }) ----
  // Its question: what do I have, and who can use it now? Items on the left (all twelve, zeros
  // too, a dot on those someone on screen can use now); the chosen one on the right with who can
  // take it and what they'd become; the badge case along the bottom. Flat: the panels are one
  // lightness step up (raised), no borders; the one primary control is ink on paper (solid).

  initBag(cx) {
    this.bagTab = ["box", "shop", "today", "dex", "care"].includes(props()?.tab) ? props().tab : "items";
    const sel = props()?.sel && savedPicks()[props().sel];
    if (sel) { this.boxSel = props().sel; this.sprites ??= {}; this.want(boxLook(sel), cx); }
    // Renaming one in the Box: its slot, and the field (Enter saves; empty clears the name).
    this.renaming = null;
    this.nickInput = InputState.new({ placeholder: "Nickname (16 letters)" });
    // The Box's search: by name, nickname or the agent it's with.
    this.boxInput = InputState.new({ placeholder: "Search the Box…" });
    this.boxInput.on("change", (_e, cx) => { this.boxQuery = this.boxInput.value(); cx.notify(); });
    this.careInput = InputState.new({ placeholder: "Search by name…" }); // the Day Care tab's candidates
    this.careInput.on("change", (_e, cx) => { this.careQuery = this.careInput.value(); cx.notify(); });
    // Battle a friend: the three picked (Box slots, in the order they fight), which of them go as
    // their Mega, your trainer name (asked for once) and the friend's room code.
    this.lanPicks = null; // null: the Box as it is; [] and on: picking
    this.lanMega = new Set();
    this.lanError = null;
    this.lanNameInput = InputState.new({ placeholder: "Your trainer name" });
    this.lanNameInput.on("change", (_e, cx) => cx.notify());
    this.lanCodeInput = InputState.new({ placeholder: "Friend's code" });
    this.lanCodeInput.on("change", (_e, cx) => { this.lanError = null; cx.notify(); });
    this.nickInput.on("submit", (_e, cx) => {
      const slot = this.renaming;
      const nick = cleanNick(this.nickInput.value());
      if (slot) updatePick(slot, (p) => { const { nick: _n, ...rest } = p; return nick ? { ...rest, nick } : rest; });
      this.renaming = null;
      cx.notify();
    });
    this.sel = null; // the chosen item, or null: the first one usable now (else the first owned)
    this.badgeHover = null;
    this.art = {}; // art key -> "ready" | "failed"
    const keys = [...Object.values(ITEMS).map((x) => x.art), ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `badges/${n}`), CHARM_ART];
    // Known at once when cached (every one looked up together, not one after another); one redraw.
    for (const k of keys) if (ART_READY.has(k)) this.art[k] = "ready";
    cx.spawn(async (cx) => {
      await Promise.all(keys.map((k) => ensureArt(k).then(() => { this.art[k] = "ready"; ART_READY.add(k); }, () => { this.art[k] = "failed"; })));
      cx.notify();
    });
    this.icons = {}; // the herd's portraits: entry key -> "loading" | "ready" | "failed"
    // The herd changes under it (agents finish, Pokémon evolve): redraw, and fetch new portraits.
    cx.timer.every(1000, (cx) => {
      // The herd's portraits, and those of Pokémon holding an item whose agents are gone ("Held by").
      const holders = boxList(savedPicks(), new Set(agents().map((a) => a.pane).filter(Boolean))).map((x) => x.pick)
        .concat(Object.values(savedPicks()).filter((p) => p.held));
      for (const pick of [...this.herd().map((h) => h.pick), ...holders]) {
        const key = entryKey(pick);
        if (this.icons[key]) continue;
        this.icons[key] = "loading";
        cx.spawn(async (cx) => {
          try { await ensureIcon(pick.dex, pick.form); this.icons[key] = "ready"; } catch { this.icons[key] = "failed"; }
          cx.notify();
        });
      }
      cx.notify();
    });
  }

  // The Bag's Today tab: the day's Research (three tasks, each paying when done; all three call a
  // legendary Pokémon over) and yesterday in one line.
  renderToday(daily, h, t, art) {
    const rival = loadRival(shared(RIVAL_KEY));
    const bar = (frac, w) => div().w(w).h(6).rounded_full().bg(t.border).overflow_hidden()
      .child(div().h_full().w(Math.round(w * Math.min(1, frac))).bg(t.accent));
    const reward = (p) => h_flex().gap(6).items_center().flex_none()
      .when(!!p.item, (el) => el.child(art(ITEMS[p.item]?.art, 20)))
      .child(div().text_size(12).text_color(t.foreground).child(p.money ? money(p.money) : `${p.count > 1 ? `${p.count} × ` : ""}${ITEMS[p.item]?.name ?? p.item}`));
    const all = daily.tasks.every((x) => x.n >= x.goal);
    const shown = (x) => (x.id === "work" ? `${Math.floor(x.n / 60)}h${String(Math.floor(x.n % 60)).padStart(2, "0")} of ${x.goal / 60}h` : `${Math.floor(x.n)} of ${x.goal}`);
    const doneN = daily.tasks.filter((x) => x.n >= x.goal).length;
    // Two parts, each a heading and one card of rows split by thin lines: the Research (its three
    // tasks and what all three give), then what's on today (weather, the raid egg, the outbreak).
    const heading = (title, right, extra = null) => h_flex().gap(8).items_center().px(2)
      .child(div().text_size(13).font_semibold().text_color(t.foreground).child(title))
      .when(!!extra, (el) => el.child(extra))
      .child(div().flex_1())
      .child(div().text_size(11).text_color(t.muted).child(right));
    const card = (rows) => v_flex().rounded(10).bg(t.raised).overflow_hidden()
      .children(rows.flatMap((r, i) => (i ? [div().h(1).mx(14).bg(t.border), r] : [r])));
    const dot = (content, on, live = false) => div().size(24).rounded_full().flex().items_center().justify_center().flex_none()
      .bg(on ? t.accent : t.border).text_color(on ? t.accent_foreground : t.muted).text_size(12.5)
      .when(live, (el) => el.loop("opacity", { from: 0.5, to: 1, period: 1100 })).child(content);
    const tasks = daily.tasks.map((x, i) => {
      const done = x.n >= x.goal;
      return h_flex().id(`task-${i}`).h(50).px(14).gap(12).items_center()
        .child(dot(done ? "✓" : String(i + 1), done))
        .child(v_flex().flex_1().min_w(0).gap(4)
          .child(div().text_size(12.5).text_color(done ? t.muted : t.foreground).truncate().child(taskText(x)))
          .child(h_flex().gap(8).items_center()
            .child(bar(x.n / x.goal, 140))
            .child(div().text_size(11).text_color(t.muted).child(done ? "Done, paid" : shown(x)))))
        .child(reward(taskPay(x)));
    });
    const bonus = h_flex().h(52).px(14).gap(12).items_center().bg(all ? t.selected : "#00000000")
      .child(dot("✦", all))
      .child(v_flex().flex_1().min_w(0).gap(3)
        .child(div().text_size(12.5).text_color(t.foreground).child(all ? "All three done: an Azure Flute is in your Bag" : "All three: an Azure Flute, to call a legendary"))
        .child(div().text_size(11).text_color(t.muted).truncate().child(settingsNow().visitors === "off" ? "Visitors are off (Settings): it can't come." : "Use it from the menu when you're watching; have a Master Ball or Ultra Balls ready.")))
      .child(reward(BONUS))
      .child(div().text_size(12).text_color(t.muted).child("+"))
      .child(art(ITEMS["azure-flute"]?.art, 20));
    const events = this.todayEvents(daily).map(([icon, title, sub, frac, live], k) => h_flex().id(`event-${k}`).h(46).px(14).gap(12).items_center()
      .child(div().size(24).flex().items_center().justify_center().flex_none().text_size(14)
        .when(!!live, (el) => el.loop("opacity", { from: 0.5, to: 1, period: 1100 })).child(icon))
      .child(v_flex().flex_1().min_w(0).gap(4)
        .child(div().text_size(12.5).text_color(t.foreground).truncate().child(title))
        .child(h_flex().gap(8).items_center()
          .when(frac !== null, (el) => el.child(bar(frac, 120)))
          .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted).child(sub)))));
    return v_flex().flex_none().h(h).gap(8)
      .child(heading("Research", "New tasks at midnight · each pays when done",
        div().h(18).px(7).rounded_full().flex().items_center().text_size(11).bg(doneN === 3 ? t.accent : t.border).text_color(doneN === 3 ? t.accent_foreground : t.foreground).child(`${doneN}/3`)))
      .child(card([...tasks, bonus]))
      .when(!!daily.yesterday, (el) => el.child(div().px(2).text_size(11).text_color(t.muted).truncate().child(recapText(daily.yesterday))))
      // The Rival: your record, and when it comes by next (once it has come).
      .when(rival.meets > 0, (el) => el.child(div().px(2).text_size(11).text_color(t.muted).truncate()
        .child(`Rival ${rival.name}: you ${rival.wins}–${rival.losses}${rival.nextAt > Date.now() ? ` · back in ${((ms) => (ms >= 86400000 ? `${Math.round(ms / 86400000)} day${Math.round(ms / 86400000) === 1 ? "" : "s"}` : duration(ms)))(rival.nextAt - Date.now())}` : " · on its way"}`)))
      .child(div().h(6))
      .child(heading("On today", "Weather, the raid egg, the outbreak"))
      .child(card(events));
  }

  // Today's events, each [icon, title, what's next, progress 0..1 or null, on now?].
  todayEvents(daily) {
    const now = Date.now();
    const st = settingsNow();
    const hm = (min) => `${Math.floor(min / 60)}h${String(Math.floor(min % 60)).padStart(2, "0")}`;
    const left = (ms) => `${Math.max(1, Math.ceil(ms / 60000))}m`;
    const out = [];
    // The weather (weather.js): which types it boosts.
    const w = this.boostNow();
    out.push([w.icon, weatherText(w).replace(/^\S+ /, ""), "Their moves hit ×1.2, and more of them walk by", null, false]);
    // Raids: the egg's hatching, the boss's health, or the work (all agents') to the next egg.
    const r = loadRaid(shared(RAID_KEY));
    const ph = raidPhase(r, now);
    const boss = r ? `${r.boss.alpha ? "Alpha " : ""}${fullName(r.boss.dex)}` : "";
    const per = daily.count.work ?? 0; // all agents' work today, together
    const laid = Math.min(MAX_EGGS, eggsOn(r, dayOf(now))); // the eggs laid today (kept with the raid)
    if (!st.raids) out.push(["⚔", "Raids are off", "Settings → Trainer → Events", null, false]);
    else if (ph === "egg") out.push(["🥚", `A raid egg: it hatches in ${left(r.hatch - now)}`, "Then drag your Pokémon onto its boss", 1 - (r.hatch - now) / EGG_MS, true]);
    else if (ph === "battle") out.push(["⚔", `Raid on: ${boss} · ${left(r.until - now)} left`, `${Math.round(100 * r.hp)}% of its health left · drag yours onto it`, 1 - r.hp, true]);
    else if (laid >= MAX_EGGS) out.push(["🥚", `Raids: both of today's eggs laid`, "More tomorrow", 1, false]);
    else out.push(["🥚", `Next raid egg: egg ${laid + 1} of ${MAX_EGGS} today`, `${hm(per % RAID_WORK)} of ${hm(RAID_WORK)} of your agents' work`, (per % RAID_WORK) / RAID_WORK, false]);
    // The outbreak: called or on now, coming at a time today, or over.
    const on = st.outbreaks ? outbreakAt(now, shared(OUTBREAK_KEY)) : null;
    const d = new Date(now);
    const midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const o = outbreakOfDay(dayOf(now));
    const at = new Date(midnight + o.from);
    const clock = `${at.getHours()}:${String(at.getMinutes()).padStart(2, "0")}`;
    if (!st.outbreaks || !VISIT_EVERY[st.visitors]) out.push(["🌊", "Outbreaks are off", st.outbreaks ? "Visitors are off (Settings)" : "Settings → Trainer → Events", null, false]);
    else if (on) out.push(["🌊", `Outbreak now: ${fullName(on.dex)}`, `${left(on.until - now)} left · shinies 1 in 16`, (now - on.from) / (on.until - on.from), true]);
    else if (now < midnight + o.from) out.push(["🌊", `Today's outbreak: ${fullName(o.dex)} at ${clock}`, `In ${hm((midnight + o.from - now) / 60000)} · 20 minutes, shinies 1 in 16`, null, false]);
    else out.push(["🌊", `Today's outbreak (${fullName(o.dex)}) is over`, "Another tomorrow", 1, false]);
    // The Battle Tower: the climb on now, or the best one yet.
    const tw = towerNow();
    out.push(tw.run ? ["🗼", `Battle Tower: ${tw.run.wins} win${tw.run.wins === 1 ? "" : "s"} so far`, `${Math.max(0, towerLives(tw.run) - tw.run.faints)} lives left${tw.best ? ` · best ${tw.best}` : ""}`, null, true]
      : ["🗼", tw.best ? `Battle Tower: best ${tw.best} in a row` : "Battle Tower: not climbed yet", "☰ menu → Battle Tower: trainers in a row, 3 lives", null, false]);
    return out;
  }

  // The Bag's Pokédex tab: species seen and caught, by region; what the next goal gives.
  renderDex(h, t, art) {
    const d = pokedex();
    const regions = dexByRegion(d);
    const next = nextGoal(d);
    const legends = d.caught.filter(isLegendary).length;
    const bars = (r, w) => div().relative().w(w).h(8).rounded_full().bg(t.border).overflow_hidden()
      .child(div().absolute().left(0).top(0).h_full().w(Math.round(w * r.seen / r.total)).bg(t.dim))
      .child(div().absolute().left(0).top(0).h_full().w(Math.round(w * r.caught / r.total)).bg(t.accent));
    return v_flex().flex_none().h(h).gap(10)
      .child(h_flex().gap(12).items_stretch()
        .children([["Seen", d.seen.length], ["Caught", d.caught.length], ["Legendary", legends], ["Shiny", d.shiny.length], ["Alpha", (d.alpha ?? []).length], ["♂ and ♀", (d.male ?? []).filter((x) => (d.female ?? []).includes(x)).length]].map(([k, n]) => v_flex().flex_1().p(10).gap(2).rounded(10).bg(t.raised)
          .child(div().text_size(18).font_semibold().text_color(t.foreground).child(String(n)))
          .child(div().text_size(11.5).text_color(t.muted).child(k === "Caught" ? `Caught of ${DEX_TOTAL}` : sparkled(k))))))
      // The goals: reached ones ticked; the next with how many to go.
      .child(v_flex().p(12).gap(8).rounded(10).bg(t.raised)
        .child(div().text_size(12).text_color(t.foreground).child(next ? `Next: ${next.n} caught → ${goalText(next)} (${next.n - d.caught.length} to go)` : "Every Pokédex goal reached"))
        .child(h_flex().gap(6).flex_wrap().children(DEX_GOALS.map((g) => {
          const got = d.caught.length >= g.n;
          return h_flex().h(24).px(8).gap(5).rounded(6).items_center().border_1().border_color(got ? t.accent : t.border)
            .text_size(11.5).text_color(got ? t.foreground : t.muted)
            .when(!!g.item, (el) => el.child(div().opacity(got ? 1 : 0.4).child(art(ITEMS[g.item].art, 18))))
            .child(`${g.n}: ${goalText(g)}${got ? " ✓" : ""}`);
        }))))
      .child(v_flex().id("dex-regions").flex_1().min_h(0).p(12).gap(7).rounded(10).bg(t.raised).overflow_y_scrollbar()
        .child(h_flex().gap(10).items_center()
          .child(div().w(70).text_size(11).text_color(t.muted).child("Region"))
          .child(h_flex().flex_1().gap(10).items_center().text_size(11).text_color(t.muted)
            .child(h_flex().gap(4).items_center().child(div().size(8).rounded_full().bg(t.accent)).child("caught"))
            .child(h_flex().gap(4).items_center().child(div().size(8).rounded_full().bg(t.dim)).child("seen"))))
        .children(regions.map((r) => h_flex().h(22).gap(10).items_center()
          .child(div().w(70).text_size(12).text_color(t.foreground).child(r.region))
          .child(bars(r, 260))
          .child(div().text_size(11.5).text_color(t.muted).child(`${r.caught} / ${r.total}`)))))
      .child(div().text_size(11.5).text_color(t.muted)
        .child("Catch: click a wild Pokémon for its gift, then again to throw a ball. It goes to your Box with a heart and a nature. A shiny caught can be chosen shiny in the picker; a legendary caught can be chosen at all."));
  }

  // The Bag's Shop tab: every item and its price; the chosen one, what it does, and Buy.
  // Pokédollars come from finished jobs (by how long each took).
  renderShop(b, LIST_H, t, art) {
    // Its kinds as chips over the list (All, Balls, Berries, Medicine…): a click shows that kind only.
    const every = grouped(Object.keys(PRICE));
    const cat = GROUPS.some(([g]) => g === this.shopCat) ? this.shopCat : null;
    const ids = cat ? every.filter((id) => groupOf(id) === cat) : every;
    const sel = ids.includes(this.shopSel) ? this.shopSel : ids[0] ?? "poke-ball";
    const price = PRICE[sel];
    const have = b.items[sel] ?? 0;
    const most = maxBuy(b, sel);
    // How many: the stepper's count, kept within what can be bought (at least 1 to show).
    const qty = Math.max(1, Math.min(this.shopQty ?? 1, Math.max(1, most)));
    const can = most >= qty;
    const setQty = (q) => { this.shopQty = q; };
    const step = (id, label, q, enabled) => div().id(id).h(26).min_w(30).px(8).rounded(6).flex().items_center().justify_center().flex_none()
      .text_size(12).border_1().border_color(q === qty && label.startsWith("×") ? t.accent : t.border)
      .bg(q === qty && label.startsWith("×") ? t.selected : "#00000000")
      .text_color(enabled ? t.foreground : t.dim)
      .when(enabled, (el) => el.cursor_pointer().hover((st) => st.bg(t.hover)).on_click((_e, cx) => { setQty(q); cx.notify(); }))
      .child(label);
    let last = null;
    const chip = (id, label, on, click) => div().id(id).h(22).px(8).rounded_full().flex().items_center().flex_none().text_size(11.5).border_1()
      .border_color(on ? t.accent : t.border).bg(on ? t.selected : "#00000000").text_color(on ? t.foreground : t.muted)
      .cursor_pointer().hover((st) => st.bg(t.hover)).on_click((_e, cx) => { click(); cx.notify(); }).child(label);
    const kinds = GROUPS.map(([g]) => g).filter((g) => every.some((id) => groupOf(id) === g));
    return v_flex().flex_none().h(LIST_H).gap(8)
      .child(h_flex().gap(5).flex_wrap().flex_none()
        .child(chip("shop-cat-all", "All", !cat, () => { this.shopCat = null; }))
        .children(kinds.map((g) => chip(`shop-cat-${g}`, g, cat === g, () => { this.shopCat = g; this.shopSel = every.find((id) => groupOf(id) === g); this.shopQty = 1; }))))
      .child(h_flex().flex_1().min_h(0).gap(12).items_stretch()
      .child(v_flex().id("shop-items").w(230).flex_none().min_h(0).overflow_y_scrollbar().p(4).gap(0).rounded(10).bg(t.raised)
        .children(ids.flatMap((id) => {
          const on = id === sel;
          const afford = (b.money ?? 0) >= PRICE[id];
          const g = groupOf(id);
          const head = g !== last ? [div().px(8).pt(last ? 8 : 2).pb(2).text_size(10.5).text_color(t.dim).child(g)] : [];
          last = g;
          return [...head, h_flex().id(`shop-${id}`).h(26).px(8).gap(8).rounded(7).items_center()
            .bg(on ? t.selected : "#00000000").cursor_pointer().hover((st) => st.bg(on ? t.selected : t.hover))
            .on_click((_e, cx) => { this.shopSel = id; this.shopQty = 1; cx.notify(); })
            .child(art(ITEMS[id].art, 22))
            .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.foreground).child(ITEMS[id].name))
            .when(!!b.items[id], (el) => el.child(div().text_size(10.5).text_color(t.dim).child(`×${b.items[id]}`)))
            .child(div().text_size(12).text_color(afford ? t.foreground : t.dim).child(money(PRICE[id])))];
        })))
      .child(v_flex().flex_1().min_w(0).p(14).gap(10).rounded(10).bg(t.raised).overflow_hidden()
        .child(h_flex().gap(12).items_center()
          .child(art(ITEMS[sel].art, 56))
          .child(v_flex().min_w(0).gap(2)
            .child(div().text_size(14).font_semibold().text_color(t.foreground).child(ITEMS[sel].name))
            .child(div().text_size(12).text_color(t.muted).child(`${money(price)} each · ${have} in the Bag`))))
        .child(div().text_size(12).text_color(t.foreground).child(itemAbout(sel)))
        .child(div().h(2))
        // How many: − n +, then ×1 ×5 ×10 and Max (what the money and the Bag allow).
        .child(h_flex().flex_wrap().gap(4).items_center()
          .child(step("shop-less", "−", Math.max(1, qty - 1), qty > 1))
          .child(div().w(36).text_center().text_size(13).font_semibold().text_color(t.foreground).child(String(qty)))
          .child(step("shop-more", "+", qty + 1, qty < most))
          .child(div().w(6))
          .children([1, 5, 10].map((q) => step(`shop-x${q}`, `×${q}`, q, most >= q)))
          .child(step("shop-max", most > 0 ? `Max ${most}` : "Max", Math.max(1, most), most > 1)))
        .child(h_flex().gap(10).items_center()
          .child(div().id("shop-buy").h(28).px(16).rounded_full().flex().items_center().flex_none()
            .text_size(12.5).font_semibold().bg(can ? t.solid : t.border).text_color(can ? t.solid_foreground : t.dim)
            .when(can, (e2) => e2.cursor_pointer().on_click((_e, cx) => {
              const next = buy(bag(), sel, qty);
              if (next) { saveBag(next); this.bought = { id: sel, n: qty, at: Date.now() }; }
              cx.notify();
            }))
            .child(`Buy ${qty} for ${money(price * qty)}`))
          .child(div().flex_1().min_w(0).text_size(11.5).text_color(this.bought?.id === sel && Date.now() - this.bought.at < 3000 ? t.accent : t.dim)
            .child(this.bought?.id === sel && Date.now() - this.bought.at < 3000 ? `Bought ${this.bought.n}.`
              : have >= MAX_ITEM ? `The Bag holds ${MAX_ITEM} at most.`
              : can ? `You have ${money(b.money)}.` : `${money(price * qty - (b.money ?? 0))} more to go.`)))
        .child(div().flex_1())
        .child(div().text_size(11.5).text_color(t.muted)
          .child("Pokédollars come from jobs (₽1 and ₽5 a minute each took, ₽300 at most; twice with an Amulet Coin), the day's Research, visitors' purses and pats. Anything sells back for half."))));
  }


  // The herd as the Bag sees it: agents with a pane, their saved Pokémon and tags.
  herd(saved = savedPicks()) {
    const tabs = tabsById();
    return agents().filter((a) => a.pane && saved[a.pane]).map((a) => ({ slot: a.pane, tag: tagOf(a, tabs), pick: saved[a.pane] }));
  }

  renderBagDialog() {
    const t = theme();
    const b = bag();
    const s = summary(stats(), 3);
    const saved = savedPicks(); // read once per frame
    const herd = this.herd(saved);
    const tab = this.bagTab ?? "items";
    const daily = dailyNow();
    const boxed = boxList(saved, new Set(agents().map((a) => a.pane).filter(Boolean)));
    const how = { night: isNight(), day: dayOf(Date.now()), hpOf }; // Berries: three a day each (and they heal one hurt)
    const ids = Object.keys(ITEMS);
    const takers = Object.fromEntries(ids.map((id) => [id, b.items[id] ? takersOf(id, herd, how).filter((h) => !healBlocked(h.slot, id)) : []]));
    // Usable now: an evolution first (that's news), then hearts.
    const herdBySlot = Object.fromEntries(herd.map((h) => [h.slot, h]));
    const heldAll = Object.fromEntries(ids.filter((id) => ITEMS[id].kind === "held").map((id) => [id, holdersOf(id, saved)]));
    const usable = ids.filter((id) => takers[id].length).sort((x, y) => (takers[y][0].use === "evolve") - (takers[x][0].use === "evolve"));
    const sel = this.sel ?? usable[0] ?? ids.find((id) => b.items[id]) ?? ids[0];
    const held = heldAll[sel] ?? [];
    // The items list (it scrolls); the panel beside it is held to the same height (the Bag 108
    // taller; 8 kept spare). Undo showing (42 more at the top): that much shorter, or it pushed the
    // badges out of the Bag for its 10 s.
    const undoOn = !!this.undo && Date.now() - this.undo.at < UNDO_MS;
    const LIST_H = 18 * 26 + 8 + 100 - (undoOn ? 42 : 0);
    const SHOW = held.length ? 4 : 7; // takers listed (fewer when "Held by" comes first); the rest as "and n more" (the Bag taller: 7, it was 4)
    // Badges, each with how far along it is (from the Pokémon on screen now, where it depends on them).
    const all = badgeProgress(s, b.marks, liveForBadges(saved));
    const next = nextBadge(all);
    const got = all.filter((x) => x.earned).length;
    const art = (key, size) => this.art[key] === "ready" ? image(artPath(key)).size(size).flex_none() : div().size(size).flex_none();
    const icon = (p, size) => this.icons[entryKey(p)] === "ready" ? image(iconPath(p.dex, p.form)).size(size).flex_none() : div().size(size).flex_none();
    // The finding: something worth doing now, in one line, on the Bag's tab only: one to bring back,
    // an evolution, one hurt, a Rare Candy (a Berry's heart, or something to hold, nearly always
    // possible, said nothing new: it showed on every tab, all the time).
    const WORTH = ["revive", "evolve", "heal", "jobs"];
    const found = WORTH.flatMap((u) => usable.flatMap((id) => takers[id].filter((h) => h.use === u).map((h) => [id, h])))[0];
    const [foundId, first] = found ?? [null, null];
    const finding = !first ? "Nothing to use right now"
      : first.use === "evolve" ? `${ITEMS[foundId].name} can evolve ${fullName(first.pick.dex, first.pick.form)} (${first.tag}) now`
      : first.use === "jobs" ? `${ITEMS[foundId].name} brings ${fullName(first.pick.dex, first.pick.form)} (${first.tag}) ${CANDY_JOBS} jobs closer to evolving`
      : first.use === "hold" ? `${ITEMS[foundId].name} can be held by ${fullName(first.pick.dex, first.pick.form)} (${first.tag})`
      : first.use === "revive" ? `${ITEMS[foundId].name} can bring ${fullName(first.pick.dex, first.pick.form)} (${first.tag}) back up now`
      : first.use === "heal" ? `${ITEMS[foundId].name} can heal ${fullName(first.pick.dex, first.pick.form)} (${first.tag})`
      : `${ITEMS[foundId].name} can give ${fullName(first.pick.dex, first.pick.form)} (${first.tag}) ${foundId === "sitrus-berry" ? "half a heart" : "a quarter of a heart"}`;
    const use = (id, h) => useOn(h.slot, id);
    const shown = all.find((x) => x.id === this.badgeHover);
    const charm = s.jobs >= CHARM_JOBS;

    return v_flex().id("pokemon-bag").size_full().min_h(0).p(18).gap(14).bg(t.popover)
      // Title row: the name, the finding under it; the trainer's totals at the right.
      .child(h_flex().items_start().justify_between().gap(12).flex_none()
        .child(v_flex().min_w(0).gap(3)
          // Items | Box: what's in the Bag, or the Pokémon raised whose agents are gone.
          .child(h_flex().gap(14).items_center().children([["items", "Bag"], ["box", `Box ${boxed.length}`], ["shop", "Shop"], ["today", `Today ${daily.tasks.filter((x) => x.n >= x.goal).length}/${daily.tasks.length}`], ["dex", "Pokédex"], ["care", "Day Care"]].map(([k, txt]) => div()
            .id(`bag-tab-${k}`).text_size(15).cursor_pointer()
            .when(tab === k, (el) => el.font_semibold().text_color(t.foreground))
            .when(tab !== k, (el) => el.text_color(t.dim).hover((st) => st.text_color(t.muted)))
            .on_click((_e, cx) => { this.bagTab = k; this.releasing = null; cx.notify(); })
            .flex().items_center().gap(4).child(txt)
            .when(k === "care" && !!loadCare(shared(CARE_KEY)).egg, (el) => el.child(eggArt(15))))))
          .when(tab === "items" && !!first, (el) => el.child(div().text_size(12).text_color(t.foreground).truncate().child(finding))))
        .child(v_flex().gap(3).items_end().flex_none()
          .child(h_flex().gap(12).items_center()
            .child(div().text_size(12.5).font_semibold().text_color(t.foreground).child(money(b.money)))
            .child(div().text_size(11).text_color(t.dim).child("Esc")))
          // The work done, and who did the most (the two species with the most jobs). (Its own line:
          // beside the money, it ran into the tabs once Day Care made them longer.)
          // (Held to 230 px: wider, it squeezed the tabs' column and cut the finding short.)
          .child(div().max_w(230).truncate().text_size(11.5).text_color(t.muted)
            .child(`${s.jobs} jobs · ${duration(s.ms)} worked${s.top.length ? ` · most: ${s.top.slice(0, 2).map((x) => `${nameOf(x.dex)} ${x.jobs}`).join(", ")}` : ""}`))))
      // Just released or sold: Undo, for 10 s (not once the money's been spent).
      .when(!!this.undo && Date.now() - this.undo.at < UNDO_MS, (el) => {
        const u = this.undo, can = (b.money ?? 0) >= u.money;
        return el.child(h_flex().h(28).px(10).gap(10).items_center().rounded(8).bg(t.raised).flex_none()
          .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(sparkled(u.text)))
          .child(div().text_size(11).text_color(t.dim).child(`${Math.ceil((UNDO_MS - (Date.now() - u.at)) / 1000)}s`))
          .child(div().id("undo").h(22).px(10).rounded_full().flex().items_center().text_size(12).font_semibold()
            .bg(can ? t.solid : t.border).text_color(can ? t.solid_foreground : t.dim)
            .when(can, (e2) => e2.cursor_pointer().on_click((_e, cx) => { undoLast(this); cx.notify(); }))
            .child(can ? "Undo" : "Spent: can't undo")));
      })
      .when(tab === "box", (el) => el.child(this.renderBox(boxed, LIST_H, t, icon, herd)))
      .when(tab === "shop", (el) => el.child(this.renderShop(b, LIST_H, t, art)))
      .when(tab === "today", (el) => el.child(this.renderToday(daily, LIST_H, t, art)))
      .when(tab === "dex", (el) => el.child(this.renderDex(LIST_H, t, art)))
      .when(tab === "care", (el) => el.child(this.renderCare(boxed, LIST_H, t, icon)))
      // The Bag's kinds, as the Shop's: All, or one (Balls, Berries, For battle…), those it has any of.
      .when(tab === "items", (el) => el.child(h_flex().gap(5).flex_wrap().flex_none()
        .children([null, ...GROUPS.map(([g]) => g).filter((g) => ids.some((id) => groupOf(id) === g && (b.items[id] ?? 0) > 0))].map((g) => div().id(`bag-cat-${g ?? "all"}`).h(22).px(8).rounded_full().flex().items_center().flex_none().text_size(11.5).border_1()
          .border_color((this.bagCat ?? null) === g ? t.accent : t.border).bg((this.bagCat ?? null) === g ? t.selected : "#00000000").text_color((this.bagCat ?? null) === g ? t.foreground : t.muted)
          .cursor_pointer().hover((st) => st.bg(t.hover)).on_click((_e, cx) => { this.bagCat = g; const first = g && grouped(ids).find((id) => groupOf(id) === g && (b.items[id] ?? 0) > 0); if (first) this.sel = first; cx.notify(); })
          .child(g ?? "All")))))
      .when(tab === "items", (el) => el.child(h_flex().flex_none().h(LIST_H - 30).gap(12).items_stretch()
        // Items: every one, in the Bag's order.
        .child(v_flex().id("bag-items").w(218).flex_none().min_h(0).overflow_y_scrollbar().p(4).gap(0).rounded(10).bg(t.raised)
          .children(grouped(this.bagCat ? ids.filter((id) => groupOf(id) === this.bagCat) : ids).flatMap((id, i, all) => {
            const n = b.items[id] ?? 0;
            const on = id === sel;
            // A quiet heading where each group starts (Balls, Berries, Evolution…).
            const head = !i || groupOf(all[i - 1]) !== groupOf(id) ? [div().px(8).pt(i ? 8 : 2).pb(2).text_size(10.5).text_color(t.dim).child(groupOf(id))] : [];
            return [...head, h_flex().id(`item-${id}`).h(26).px(8).gap(8).rounded(7).items_center()
              .bg(on ? t.selected : "#00000000").cursor_pointer().hover((st) => st.bg(on ? t.selected : t.hover))
              .on_click((_e, cx) => { this.sel = id; cx.notify(); })
              .child(div().opacity(n ? 1 : 0.35).child(art(ITEMS[id].art, 22)))
              .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(n ? t.foreground : t.dim).child(ITEMS[id].name))
              .when(takers[id].length > 0, (el) => el.child(div().size(6).rounded_full().bg(t.accent)))
              .when((heldAll[id]?.length ?? 0) > 0, (el) => el.child(div().text_size(11).text_color(t.muted).child(`${heldAll[id].length} held`)))
              .child(div().w(28).text_right().text_size(12.5).text_color(n ? t.foreground : t.dim).child(String(n)))]; // up to 999
          })))
        // The chosen item: what it does, and who on screen can take it now.
        .child(v_flex().flex_1().min_w(0).p(14).gap(10).rounded(10).bg(t.raised).overflow_hidden()
          .child(h_flex().gap(12).items_center()
            .child(art(ITEMS[sel].art, 56))
            .child(v_flex().min_w(0).gap(2)
              .child(div().text_size(14).font_semibold().text_color(t.foreground).child(ITEMS[sel].name))
              .child(div().text_size(12).text_color(t.muted).child(`${b.items[sel] ?? 0} in the Bag`))))
          .child(div().text_size(12).text_color(t.foreground).child(itemAbout(sel)))
          // Sell: one, or all of them (twice: "Sure?"), for half the Shop's price.
          // Buy more: the Shop, on this item.
          .when(sellPrice(sel) > 0, (el) => {
            const n = b.items[sel] ?? 0;
            const sure = this.sellingAll === sel;
            const pill = (id, label, click, danger = false) => div().id(id).h(24).px(10).rounded_full().flex().items_center().flex_none().text_size(11.5).border_1()
              .border_color(danger ? t.blocked : t.border).text_color(danger ? t.blocked : t.muted).cursor_pointer().hover((st) => st.bg(t.hover))
              .on_click((_e, cx) => { click(); cx.notify(); }).child(label);
            return el.child(h_flex().flex_wrap().gap(6).items_center()
              .child(pill("buy-more", `Buy more · ${money(PRICE[sel])}`, () => { this.bagTab = "shop"; this.shopSel = sel; this.shopQty = 1; }))
              .when(n > 0, (e2) => e2.child(pill("sell-one", `Sell 1 · ${money(sellPrice(sel))}`, () => { sellSome(this, sel, 1); this.sellingAll = null; })))
              .when(n > 10, (e2) => e2.child(pill("sell-ten", `Sell 10 · ${money(10 * sellPrice(sel))}`, () => { sellSome(this, sel, 10); this.sellingAll = null; })))
              .when(n > 1, (e2) => e2.child(pill("sell-all", sure ? `Sure? ${n} for ${money(n * sellPrice(sel))}` : `Sell all ${n}`, () => {
                if (!sure) { this.sellingAll = sel; this.armedAt = Date.now(); return; }
                if (Date.now() - (this.armedAt ?? 0) < ARM_MS) return;
                sellSome(this, sel, bag().items[sel] ?? 0); // all there are now
                this.sellingAll = null;
              }, sure))));
          })
          // An item to hold: first who holds one now (their agent open or not), each with a way to
          // take it back into the Bag; then who on screen could be given one.
          .when(held.length > 0, (el) => el
            .child(div().h(2))
            .child(div().text_size(11.5).text_color(t.muted).child("Held by"))
            .child(v_flex().gap(4).children(held.slice(0, 3).map((h) => {
              const a = herdBySlot[h.slot];
              return h_flex().id(`holder-${h.slot}`).h(38).gap(10).items_center()
                .child(icon(h.pick, 32))
                .child(div().flex_1().min_w(0).truncate().text_size(12.5).text_color(t.foreground)
                  .child(`${fullName(h.pick.dex, h.pick.form)} · ${a ? a.tag : "not on screen"}`))
                .child(div().id(`take-${h.slot}`).h(26).px(14).rounded_full().flex().items_center().flex_none()
                  .border_1().border_color(t.border).text_color(t.foreground).text_size(12).cursor_pointer()
                  .hover((st) => st.bg(t.hover))
                  .on_click((_e, cx) => {
                    const saved1 = savedPicks()[h.slot]; // as saved now, or nothing to take
                    const r = saved1 && takeHeld(saved1);
                    if (!r) return;
                    savePicks({ [h.slot]: r.pick });
                    saveBag(addItem(bag(), r.back));
                    cx.notify();
                  })
                  .child("Take"));
            }))))
          // A boost (X Speed, Poké Flute…): one button, for the whole herd.
          .when(ITEMS[sel].kind === "boost", (el) => {
            const until = loadBoosts(shared(BOOSTS_KEY), Date.now())[sel];
            const has = !!b.items[sel];
            return el.child(div().h(2)).child(h_flex().gap(10).items_center()
              .child(div().id("use-boost").h(26).px(14).rounded_full().flex().items_center().flex_none()
                .text_size(12).font_semibold().bg(has ? t.solid : t.border).text_color(has ? t.solid_foreground : t.dim)
                .when(has, (e2) => e2.cursor_pointer().on_click((_e, cx) => {
                  const now = Date.now();
                  if (!hasItem(sel)) return cx.notify();
                  saveBag(addItem(bag(), sel, -1));
                  setShared(BOOSTS_KEY, withBoost(loadBoosts(shared(BOOSTS_KEY), now), sel, now));
                  cx.notify();
                }))
                .child(until ? "Use another (+10 min)" : "Use it"))
              .child(div().flex_1().min_w(0).text_size(11.5).text_color(t.dim)
                .child(until ? `On: ${Math.ceil((until - Date.now()) / 60000)} min left.` : has ? `For ${BOOST_MS / 60000} minutes, the whole herd.` : "None in the Bag: the Shop has them.")));
          })
          // A Poké Ball: thrown from the strip, at a wild Pokémon walking by; this one, or Auto.
          .when(ITEMS[sel].kind === "ball", (el) => {
            const on = shared(BALL_KEY) === sel;
            const has = !!b.items[sel];
            return el.child(div().h(2)).child(h_flex().gap(10).items_center()
              .child(div().id("use-ball").h(26).px(14).rounded_full().flex().items_center().flex_none()
                .text_size(12).font_semibold().bg(on || has ? t.solid : t.border).text_color(on || has ? t.solid_foreground : t.dim)
                .when(on || has, (e2) => e2.cursor_pointer().on_click((_e, cx) => { setShared(BALL_KEY, on ? null : sel); cx.notify(); }))
                .child(on ? "Back to Auto" : "Throw this one"))
              .child(div().flex_1().min_w(0).text_size(11.5).text_color(t.dim).child(on ? "Thrown at every wild Pokémon, till you run out (then Auto)." : "Auto: the cheapest; a Great Ball for an Alpha, an Ultra Ball for a shiny or a legendary; never the Master Ball (choose it yourself). Right-click a wild one to switch.")));
          })
          .when(ITEMS[sel].kind === "ball", (el) => el
            .child(div().text_size(12).text_color(t.muted).child(`Odds a throw: ${Math.round(100 * catchChance(sel, { dex: 1 }))}% for a first stage (Bulbasaur), ${Math.round(100 * catchChance(sel, { dex: 3 }))}% for a final one (Venusaur), ${Math.round(100 * catchChance(sel, { dex: 150 }))}% for a legendary. A miss: it may run, the likelier the more balls it has dodged (2% more each, 10% at most).`))
            .child(div().text_size(11.5).text_color(t.dim).child(b.items[sel] ? "Click a wild Pokémon on the strip once you have its gift: a ball over its head means one is ready." : "None in the Bag: the Shop has them, and the day's Research gives some.")))
          // A Berry for catching: set it to be fed before each ball (one each time, while there are some).
          .when(ITEMS[sel].kind === "bait", (el) => {
            const on = shared(BAIT_KEY) === sel;
            const has = !!b.items[sel];
            return el.child(div().h(2)).child(h_flex().gap(10).items_center()
              .child(div().id("use-bait").h(26).px(14).rounded_full().flex().items_center().flex_none()
                .text_size(12).font_semibold().bg(on || has ? t.solid : t.border).text_color(on || has ? t.solid_foreground : t.dim)
                .when(on || has, (e2) => e2.cursor_pointer().on_click((_e, cx) => { setShared(BAIT_KEY, on ? AUTO_BAIT : sel); cx.notify(); }))
                .child(on ? "Stop feeding" : "Feed before each ball"))
              .child(div().flex_1().min_w(0).text_size(11.5).text_color(t.dim)
                .child(on ? (has ? "On: one goes before each ball you throw." : "On, but none left.") : has ? "One goes before each ball, till you stop or run out. (Auto, the default: a Golden Razz for a rare one, a Razz when the ball alone would likely miss.)" : "None in the Bag: the Shop has them.")));
          })
          // A Festival Ticket: fireworks now.
          .when(sel === "festival-ticket", (el) => {
            const has = !!b.items[sel];
            return el.child(div().h(2)).child(h_flex().gap(10).items_center()
              .child(div().id("use-festival").h(26).px(14).rounded_full().flex().items_center().flex_none()
                .text_size(12).font_semibold().bg(has ? t.solid : t.border).text_color(has ? t.solid_foreground : t.dim)
                .when(has, (e2) => e2.cursor_pointer().on_click((_e, cx) => {
                  if (!hasItem(sel)) return cx.notify();
                  saveBag(addItem(bag(), sel, -1));
                  setShared(FESTIVAL_KEY, Date.now());
                  cx.notify();
                }))
                .child("Start the festival"))
              .child(div().flex_1().min_w(0).text_size(11.5).text_color(t.dim).child(has ? "Look at the strip." : "None in the Bag: the Shop has them.")));
          })
          // An item to use (Honey): one button, no Pokémon to choose.
          .when(sel === "honey" || sel === "azure-flute", (el) => {
            const off = settingsNow().visitors === "off";
            return el.child(div().h(2)).child(h_flex().gap(10).items_center()
              .child((() => {
                const on = !!b.items[sel] && !off;
                return div().id("use-honey").h(26).px(14).rounded_full().flex().items_center().flex_none()
                  .text_size(12).font_semibold().bg(on ? t.solid : t.border).text_color(on ? t.solid_foreground : t.dim)
                  .when(on, (e2) => e2.cursor_pointer().on_click((_e, cx) => {
                    if (!hasItem(sel)) return cx.notify();
                    saveBag(addItem(bag(), sel, -1));
                    setShared(sel === "honey" ? HONEY_KEY : LEGEND_KEY, Date.now());
                    cx.notify();
                  }))
                  .child(sel === "honey" ? "Call one now" : "Call a legendary");
              })())
              .child(div().flex_1().min_w(0).text_size(11.5).text_color(t.dim)
                .child(off ? "Visitors are off (Settings)." : !b.items[sel] ? "None in the Bag yet." : "It walks across within a few seconds.")));
          })
          .when(!["use", "boost", "ball", "bait"].includes(ITEMS[sel].kind), (el) => el.child(div().h(2))
          .child(div().text_size(11.5).text_color(t.muted).child("On screen")))
          .when(!["use", "boost", "ball", "bait"].includes(ITEMS[sel].kind) && !(b.items[sel] ?? 0) && !held.length, (el) => el.child(div().text_size(12).text_color(t.dim)
            .child(sel === "rare-candy" ? "None yet. A job over 30 minutes earns one; idle Pokémon sometimes find one; the Shop sells them."
              : "None yet. Idle Pokémon find these now and then, and the Shop sells them.")))
          .when(!["use", "boost", "ball", "bait"].includes(ITEMS[sel].kind) && !!b.items[sel] && !takers[sel].length, (el) => el.child(div().text_size(12).text_color(t.dim)
            .child(herd.length ? "No one here can use it now." : "No agents on screen.")))
          .child(v_flex().gap(4).children((b.items[sel] ? takers[sel] : []).slice(0, SHOW).map((h) => h_flex().id(`taker-${h.slot}`).h(38).gap(10).items_center()
            .child(icon(h.pick, 32))
            .child(v_flex().flex_1().min_w(0).gap(1)
              .child(div().text_size(12.5).text_color(t.foreground).truncate().child(`${nameFor(h.pick)} · ${h.tag}`))
              .child(div().text_size(11.5).text_color(t.muted).truncate().child(h.use === "evolve" || h.use === "form"
                ? `becomes ${fullName(h.after.dex, h.after.form)}`
                : h.use === "hold" ? (h.pick.held ? `holds it; its ${ITEMS[h.pick.held].name} comes back` : "holds it")
                : h.use === "jobs" ? `${h.pick.jobs ?? 0} → ${h.after.jobs}/${evolveJobs(h.pick.dex)} jobs`
                : h.use === "revive" ? `fainted → up now, ${Math.round(100 * (REVIVE[sel] ?? 0.5))}% health`
                : h.use === "heal" ? `health ${Math.round(100 * (hpOf(h.slot) ?? 1))}% → ${Math.round(100 * Math.min(1, (hpOf(h.slot) ?? 1) + HEAL[sel]))}%`
                : h.use === "ability" ? `${abilityName(abilityOf(h.pick, h.slot))} → ${abilityName(abilityOf(h.after, h.slot))}${h.after.abil === 2 ? " (hidden)" : ""}` // a Capsule or a Patch
                : `♥ ${heartsText(friendOf(h.pick))} → ${heartsText(friendOf(h.after))}${(hpOf(h.slot) ?? 1) < 1 ? ` · heals ${Math.round(100 * HEAL[sel])}%` : ""}`)))
            .child(div().id(`use-${h.slot}`).h(26).px(14).rounded_full().flex().items_center().flex_none()
              .bg(t.solid).text_color(t.solid_foreground).text_size(12).font_semibold()
              .cursor_pointer()
              .on_click((_e, cx) => { use(sel, h); cx.notify(); })
              .child(h.use === "hold" ? "Give" : "Use")))))
          .when((b.items[sel] ? takers[sel].length : 0) > SHOW, (el) => el.child(div().text_size(11.5).text_color(t.muted)
            .child(`and ${takers[sel].length - SHOW} more`))))))
      // The badge case, and the Shiny Charm.
      .child(v_flex().flex_none().gap(6)
        .child(h_flex().justify_between().items_center()
          .child(div().text_size(11.5).text_color(t.muted).child(`Badges ${got} of 8`))
          .child(div().text_size(11.5).text_color(t.muted).truncate()
            // Hovered: what it takes and what's left; else the badge nearest to earning.
            // (Its perk: what it gives, earned; what it would.)
            .child(shown ? `${shown.name}: ${shown.how}${shown.earned ? ` · earned: ${shown.perk}` : ` · ${shown.left} · then ${shown.perk}`}`
              : next ? `Next: ${next.name} · ${next.left}` : "All eight earned")))
        .child(h_flex().h(64).px(12).gap(4).items_center().rounded(10).bg(t.raised)
          .children(all.map((x, i) => v_flex().id(`badge-${x.id}`).w(40).flex_none().items_center().gap(4)
            .on_hover((h, cx) => { this.badgeHover = h ? x.id : this.badgeHover === x.id ? null : this.badgeHover; cx.notify(); })
            .child(div().opacity(x.earned ? 1 : 0.18).child(art(`badges/${i + 1}`, 34)))
            // Not yet earned: how far along, as a thin bar under it (earned: the same height, empty).
            .child(div().w(28).h(3)
              .when(!x.earned, (el) => el.rounded_full().bg(t.border).overflow_hidden()
                .child(div().h_full().w(Math.round(28 * x.fraction)).bg(t.accent))))))
          .child(div().flex_1())
          .child(h_flex().gap(8).items_center().flex_none()
            .child(div().opacity(charm ? 1 : 0.3).child(art(CHARM_ART, 40)))
            .child(v_flex().gap(1)
              .child(div().text_size(12).text_color(charm ? t.foreground : t.muted).child("Shiny Charm"))
              .child(div().text_size(11).text_color(t.muted).child(charm ? "Shinies 1 in 32" : `At ${CHARM_JOBS} jobs · ${s.jobs} so far`))))));
  }

  // The Bag's Box tab: every Pokémon you have, as a grid (those with agents and those waiting),
  // narrowed by the chips and the search. Click one: what it is, and what can be done with it
  // (Rename, Take what it holds, Bring out for an agent, Release: twice, "Sure?").
  // The Day Care's line in the Box: who's there, whether they can have an egg, and the egg's
  // progress (in minutes of your agents' work).
  careLine(care, boxed, t) {
    const there = care.pair.map((k) => boxed.find((x) => x.slot === k)).filter(Boolean);
    const who = there.map((x) => `${nameFor(x.pick)}${x.pick.gender ? ` ${genderMark(x.pick.gender)}` : ""}`).join(" & ");
    const how = there.length === 2 ? canBreed(there[0].pick, there[1].pick) : null;
    const egg = care.egg;
    const state = egg ? `an egg: ${Math.floor(egg.done)} of ${egg.need} min of work to hatch`
      : there.length < 2 ? (there.length ? "leave one more to have an egg" : "")
      : how ? `${how === "same" ? "they get along very well" : "they get along"}: a chance at an egg every ${LAY_MIN} min of work`
      : `no eggs: ${whyNot(there[0].pick, there[1].pick)}`;
    return h_flex().id("box-care-line").gap(8).items_center().flex_none().px(8).h(28).rounded(6).bg(t.raised)
      .cursor_pointer().hover((st) => st.bg(t.hover)).on_click((_e, cx) => { this.bagTab = "care"; cx.notify(); }) // the Day Care tab
      .child(eggArt(16, care.egg ? care.egg.done / care.egg.need : 0))
      .when(!!egg, (el) => el.child(div().w(70).h(6).flex_none().rounded_full().bg(t.border).overflow_hidden()
        .child(div().h_full().w(70 * Math.min(1, egg.done / egg.need)).bg(t.accent))))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.muted)
        .child([who ? `Day Care: ${who}` : "Day Care", state].filter(Boolean).join(" · ")));
  }

  // The Bag's Day Care tab: the two left there (from the Box), whether they can have an egg, the
  // egg's way to hatching (in minutes of your agents' work), those in the Box that would do (a click
  // leaves one there), and the last few hatched (a click: its card in the Box).
  renderCare(boxed, h, t, icon) {
    const care = loadCare(shared(CARE_KEY));
    const there = care.pair.map((k) => boxed.find((x) => x.slot === k)).filter(Boolean);
    const set = (pair) => { const c = loadCare(shared(CARE_KEY)); setShared(CARE_KEY, { ...c, pair, left: 0 }); };
    const how = there.length === 2 ? canBreed(there[0].pick, there[1].pick) : null;
    const all = savedPicks();
    const warm = herdAgents().some((a) => a.pane && all[a.pane] && ["flame-body", "magma-armor", "steam-engine"].includes(abilityOf(all[a.pane], a.pane)));
    const label = (p) => `${p.shiny ? "✨ " : ""}${nameFor(p)}${p.gender ? ` ${genderMark(p.gender)}` : ""}`;
    const pill = (id, text, click) => div().id(id).h(24).px(10).rounded_full().flex().items_center().flex_none().text_size(11.5).border_1()
      .border_color(t.border).text_color(t.foreground).cursor_pointer().hover((st) => st.bg(t.hover)).on_click((_e, cx) => { click(); cx.notify(); }).child(text);
    // One of the two: who, its ability; Take back.
    // (Each line flex_none: in a box too short they were squeezed to nothing, names and all.)
    const parent = (x, i) => v_flex().flex_1().min_w(0).h(144).p(10).gap(3).rounded(10).bg(t.raised).items_center().justify_center()
      .when(!x, (el) => el.child(div().text_size(12).text_color(t.dim).child(i === 0 ? "Empty: pick one below" : "Empty: pick its partner below")))
      .when(!!x, (el) => el.child(icon(x.pick, 48))
        .child(div().flex_none().max_w_full().text_size(12.5).font_semibold().text_color(t.foreground).truncate().child(sparkled(label(x.pick))))
        .child(div().flex_none().max_w_full().text_size(10.5).text_color(t.muted).truncate().child(abilityName(abilityOf(x.pick, x.slot))))
        .child(div().flex_none().mt(2).child(pill(`care-out-${x.slot}`, "Take back", () => set(care.pair.filter((k) => k !== x.slot))))));
    const egg = care.egg;
    const left = egg ? Math.max(0, Math.ceil((egg.need - egg.done) / (warm ? 2 : 1))) : 0;
    const state = egg ? `An egg! ${Math.floor(egg.done)} of ${egg.need} min of your agents' work: about ${left} more${warm ? " (Flame Body on the strip: twice as fast)" : ""}.`
      : there.length < 2 ? "Leave two here: a ♂ and a ♀ of the same egg group, or any one with a Ditto."
      : how ? `${how === "same" ? "They get along very well" : "They get along"}: every ${LAY_MIN} min of your agents' work, a ${Math.round(LAY[how] * 100)}% chance of an egg.`
      : `No eggs: ${whyNot(there[0].pick, there[1].pick)}.`;
    // Those in the Box that would do: with one there, its partners (the same species first); with
    // none, any that can have eggs (Ditto first). A click leaves it there.
    const one = there.length === 1 ? there[0] : null;
    const DITTO = { dex: 132 };
    // The search (accents folded, as the Box's): its name, nickname, species or ability.
    const q = fold((this.careQuery ?? "").trim());
    const matches = (x) => !q || [nameFor(x.pick), nameOf(x.pick.dex), abilityName(abilityOf(x.pick, x.slot))].some((n) => fold(n ?? "").includes(q));
    const fitAll = there.length >= 2 ? [] : boxed.filter((x) => !care.pair.includes(x.slot) && (one ? canBreed(one.pick, x.pick) : x.pick.dex === 132 || canBreed(x.pick, DITTO)) && matches(x))
      .sort((a, b) => (one ? (b.pick.dex === one.pick.dex) - (a.pick.dex === one.pick.dex) : (b.pick.dex === 132) - (a.pick.dex === 132)) || (b.pick.caught ?? 0) - (a.pick.caught ?? 0));
    const CARE_SHOWN = 24;
    const fit = fitAll.slice(0, CARE_SHOWN), more = fitAll.length - fit.length;
    const cand = (x) => div().id(`care-in-${x.slot}`).w(84).h(80).flex_none().rounded(8).flex().flex_col().items_center().justify_center().gap(2)
      .cursor_pointer().hover((st) => st.bg(t.hover)).on_click((_e, cx) => { set([...care.pair.filter((k) => all[k]), x.slot].slice(-2)); cx.notify(); })
      .child(icon(x.pick, 40))
      .child(div().w_full().px(3).text_center().truncate().text_size(10.5).text_color(t.foreground).child(sparkled(label(x.pick))))
      .map((el) => this.hovers(el, "care", x.pick, x.slot));
    const born = [...care.born].reverse().filter((b) => all[b.slot]);
    return v_flex().id("bag-care").flex_none().h(h).gap(10)
      .child(h_flex().gap(10).flex_none().child(parent(there[0], 0)).child(div().text_size(20).child("❤")).child(parent(there[1], 1)))
      .child(h_flex().gap(10).items_center().flex_none().px(10).py(8).rounded(8).bg(t.raised)
        // (Each at its own size, 1:1: crisp.)
        .child(egg ? eggArt(24, egg.done / egg.need) : image(`mods/${MOD}/art/daycare.png`).w(38).h(34).flex_none()) // (the Day Care, drawn)
        .child(v_flex().flex_1().min_w(0).gap(4)
          .child(div().text_size(12).text_color(t.foreground).child(state))
          .when(!!egg, (el) => el.child(div().w_full().h(6).rounded_full().bg(t.border).overflow_hidden()
            .child(div().h_full().w(`${Math.round(Math.min(1, egg.done / egg.need) * 100)}%`).bg(t.accent)))))) // (a share of the track: a fixed 460 never looked full)
      .when(there.length < 2, (el) => el.child(h_flex().gap(8).items_center().flex_none()
        .child(Input.new(this.careInput).w(170).h(26).px(8).rounded(6).border_1().border_color(t.border).bg(t.background).text_size(12).text_color(t.foreground))
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.muted)
          .child(fit.length ? `${one ? `Partners for ${nameFor(one.pick)}` : "Ones that can have eggs"}: ${fitAll.length}${more ? ` (the first ${fit.length} shown: search for the rest)` : ""}`
            : q ? "None of those match." : one ? `None in the Box can have an egg with ${nameFor(one.pick)}.` : "None in the Box can have eggs yet."))))
      .when(fit.length > 0, (el) => el.child(div().id("care-fit").flex_1().min_h(0).overflow_y_scrollbar().child(h_flex().flex_wrap().gap(4).children(fit.map(cand)))))
      .when(born.length > 0, (el) => el.child(v_flex().gap(4).flex_none()
        .child(div().text_size(11.5).text_color(t.muted).child(`Hatched here: ${care.hatched}`))
        .child(h_flex().gap(6).flex_wrap().children(born.map((b) => div().id(`care-born-${b.slot}`).h(26).px(8).gap(6).rounded(6).flex().items_center().border_1().border_color(t.border)
          .cursor_pointer().hover((st) => st.bg(t.hover)).on_click((_e, cx) => { this.bagTab = "box"; this.boxSel = b.slot; cx.notify(); })
          .child(icon(all[b.slot], 20)).child(div().text_size(11.5).text_color(t.foreground).child(sparkled(`${b.shiny ? "✨ " : ""}${nameFor(all[b.slot])}`))))))));
  }

  renderBox(boxed, h, t, icon, herd = []) {
    const active = herd.filter((x) => raised(x.pick)).map((x) => ({ slot: x.slot, pick: x.pick, tag: x.tag }));
    const everyone = [...active, ...boxed];
    const q = fold((this.boxQuery ?? "").trim()); // accents folded: "flabebe" finds Flabébé
    // Where they are (one of: All, Waiting, With agents), and what they are (any of these at once:
    // a shiny Alpha, a locked Mega…; each with how many there are where it looks).
    const WHERE = [
      ["all", "All", () => true],
      ["waiting", "Waiting", (x) => !x.tag],
      ["agents", "With agents", (x) => !!x.tag],
    ];
    const favKeys = favs();
    const ONLY = [
      ["caught", "Caught", (x) => !!x.pick.caught],
      ["shiny", "✨ Shiny", (x) => !!x.pick.shiny],
      ["alpha", "Alpha", (x) => !!x.pick.alpha],
      ["shadow", "Shadow", (x) => !!x.pick.shadow],
      ["legend", "Legendary", (x) => isLegendary(x.pick.dex)],
      ["locked", "🔒 Locked", (x) => !!x.pick.locked],
      ["mega", "◆ Mega", (x) => !x.pick.form && megaForms(x.pick.dex).length > 0],
      ["held", "🎒 Holds", (x) => !!x.pick.held],
      ["hidden", "Hidden ability", (x) => isHidden(x.pick, x.slot)],
      ["fav", "★ Favorite", (x) => isFavorite(favKeys, x.pick.form ? { dex: x.pick.dex, form: x.pick.form } : { dex: x.pick.dex })],
    ];
    const where = WHERE.find((f) => f[0] === this.boxFilter) ?? WHERE[0];
    const only = (this.boxOnly ?? []).map((k) => ONLY.find((o) => o[0] === k)).filter(Boolean);
    const filter = [where[0], where[1], (x) => where[2](x) && only.every((o) => o[2](x))];
    // The Day Care (breed.js): the two left there (still in the Box), and its egg.
    const care = loadCare(shared(CARE_KEY));
    const inCare = new Set(care.pair.filter((k) => boxed.some((x) => x.slot === k)));
    const toCare = (slot) => {
      const c = loadCare(shared(CARE_KEY)), all = savedPicks();
      const pair = c.pair.includes(slot) ? c.pair.filter((k) => k !== slot) : [...c.pair.filter((k) => all[k]), slot].slice(-2);
      setShared(CARE_KEY, { ...c, pair, left: 0 });
    };
    const shown = sortBox(everyone.filter(filter[2]).filter((x) => !q || fold(nameFor(x.pick)).includes(q) || fold(x.tag ?? "").includes(q) || fold(natureOf(x.pick)?.name ?? "").includes(q)), this.boxSort ?? "new");
    // Releasing (one, or a batch picked in Select): what it holds back to the Bag, and a little
    // money each (box.js releasePay). Never one with an agent or locked (box.js releasable).
    const releaseSlots = (slots) => {
      const all = savedPicks();
      let b = bag();
      const gone = [], picks = {};
      let pay = 0;
      for (const s of slots) {
        const p = all[s];
        const x = everyone.find((e) => e.slot === s);
        if (!p || !x || !releasable({ ...x, pick: p })) continue;
        if (p.held) b = addItem(b, p.held);
        b = addMoney(b, releasePay(p));
        pay += releasePay(p);
        gone.push(s);
        picks[s] = p;
      }
      if (!gone.length) return;
      saveBag(b);
      forgetPanes(gone);
      // Undo, for 10 s: they come back (their held items with them).
      const one = gone.length === 1 ? nameFor(picks[gone[0]]) : `${gone.length} Pokémon`;
      this.undo = { at: Date.now(), text: `Released ${one} (+${money(pay)})`, picks, money: pay, items: {} };
    };
    const picking = this.boxPicking ?? null; // Select: the slots picked for a batch release
    const dupes = picking ? duplicates(everyone) : [];
    // Battle a friend: the three picked, in order (one released meanwhile is dropped).
    const lanOn = !!this.lanPicks;
    const lanOrder = (this.lanPicks ?? []).filter((s) => everyone.some((x) => x.slot === s));
    const listing = !!picking || lanOn; // the grid and a panel under it, no card
    const sel = listing ? null : everyone.find((x) => x.slot === this.boxSel) ?? null;
    const chip = (id, label, on, click) => div().id(id).h(24).px(8).rounded(6).flex().items_center().flex_none().text_size(11.5).border_1()
      .border_color(on ? t.accent : t.border).bg(on ? t.selected : "#00000000")
      .text_color(on ? t.foreground : t.muted).cursor_pointer().hover((st) => st.bg(t.hover))
      .on_click((_e, cx) => { click(); cx.notify(); }).child(sparkled(label));
    // `main`: the one thing most often wanted (Bring out), filled in so it's found first.
    const pill = (id, label, click, danger = false, main = false) => div().id(id).h(26).px(12).rounded_full().flex().items_center().flex_none().text_size(12).border_1()
      .border_color(danger ? t.blocked : main ? t.solid : t.border).bg(main ? t.solid : "#00000000")
      .text_color(danger ? t.blocked : main ? t.solid_foreground : t.foreground).cursor_pointer().hover((st) => (main ? st.opacity(0.9) : st.bg(t.hover)))
      .on_click((_e, cx) => { click(); cx.notify(); }).child(sparkled(label));
    const CELL = 84;
    const cell = (x) => {
      const picked = !!picking?.has(x.slot);
      const nth = lanOn ? lanOrder.indexOf(x.slot) + 1 : 0; // its place in a friend's battle, 1–3
      const on = picking ? picked : lanOn ? nth > 0 : x.slot === this.boxSel;
      const can = releasable(x);
      // (No id, hover or click of its own: the virtual list draws rows in a pass of its own; a click
      // comes through on_item_click, the pointer's x saying which cell: clickCell.)
      return v_flex().relative().w(CELL).h(104).flex_none().items_center().justify_center().gap(1)
        .rounded(8).border_1().border_color(on ? t.accent : "#00000000").bg(on ? t.selected : "#00000000")
        .when(!!picking && !can, (el) => el.opacity(0.4))
        .when(picked, (el) => el.child(div().absolute().bottom(4).right(4).size(16).rounded_full().bg(t.accent).flex().items_center().justify_center()
          .text_size(10).font_bold().text_color("#ffffff").child("✓")))
        .when(nth > 0, (el) => el.child(div().absolute().bottom(4).right(4).size(16).rounded_full().bg(t.accent).flex().items_center().justify_center()
          .text_size(10).font_bold().text_color("#ffffff").child(String(nth))))
        .when(!!x.pick.locked, (el) => el.child(div().absolute().top(22).left(5).text_size(10).child("🔒")))
        .when(inCare.has(x.slot), (el) => el.child(div().absolute().bottom(4).left(5).child(eggArt(12))))
        .child(icon(x.pick, 48))
        .child(div().mt(2).child(typeBadges(x.pick, 11, 7.5)))
        .child(div().w_full().px(3).text_center().truncate().text_size(11).text_color(t.foreground).child(x.pick.nick ?? nameOf(x.pick.dex)))
        .child(div().w_full().px(3).text_center().truncate().text_size(10).text_color(x.tag ? t.accent : t.muted)
          .child(x.tag ? x.tag : `♥ ${heartsText(friendOf(x.pick))}`))
        .when(!!x.pick.shiny, (el) => el.child(div().absolute().top(3).left(5).text_size(11).text_color(SHINY_GOLD).child("✨")))
        .when(!!x.pick.alpha, (el) => el.child(alphaMark(x.pick.shiny ? 20 : 5, 4)))
        .when(!!x.pick.shadow, (el) => el.child(div().absolute().top(38).left(5).size(8).rounded_full().bg("#9a5aff")))
        .when(!!x.pick.gender, (el) => el.child(div().absolute().top(40).left(x.pick.shadow ? 16 : 5).text_size(11).font_bold().text_color(GENDER_COLOR[x.pick.gender]).child(genderMark(x.pick.gender))))
        .when(!!sizeClass(x.pick.size), (el) => el.child(div().absolute().top(40).right(4).px(3).rounded(3).bg("#000000a0").text_size(8.5).font_bold().text_color("#ffd23f").child(sizeClass(x.pick.size))))
        .when(!!x.pick.caught, (el) => el.child(div().absolute().top(3).right(4).child(this.itemArt(x.pick.ball ?? "poke-ball", 14))))
        .when(!!x.pick.held, (el) => el.child(div().absolute().top(22).right(4).child(this.itemArt(x.pick.held, 16))));
    };
    const clickCell = (x, cx) => {
      const picked = !!picking?.has(x.slot), on = x.slot === this.boxSel;
      if (lanOn) {
        // Three at most, in the order clicked; one picked, clicked again: dropped.
        this.lanPicks = lanOrder.includes(x.slot) ? lanOrder.filter((s) => s !== x.slot) : lanOrder.length < 3 ? [...lanOrder, x.slot] : lanOrder;
        if (!this.lanPicks.includes(x.slot)) this.lanMega.delete(x.slot);
      } else if (picking) {
        if (releasable(x)) picked ? picking.delete(x.slot) : picking.add(x.slot);
        this.releasingAll = false;
      } else {
        this.boxSel = on ? null : x.slot; this.releasing = null; this.bringing = null; this.renaming = null;
        if (!on) { this.sprites ??= {}; this.want(boxLook(x.pick), cx); } // its animations, for the card
      }
      cx.notify();
    };
    // The chosen one: who it is, and its actions.
    const detail = () => {
      if (!sel) return div().text_size(12).text_color(t.dim).child(everyone.length
        ? "Click a Pokémon to see it and what you can do with it."
        : "None yet. Close an agent whose Pokémon you raised, or catch a wild one as it walks by (click it for its gift, then again with a Poké Ball).");
      const { slot, pick, tag } = sel;
      const c = cardOf(pick);
      const sure = this.releasing === slot;
      const nat = natureOf(pick);
      const facts = [pick.alpha ? (pick.shadow ? `Shadow Alpha: hits and takes ×1.2; purify at ♥${PURIFY_HEARTS}` : "Alpha") : "", `♥ ${heartsText(friendOf(pick))}`, `${pick.jobs ?? 0} job${pick.jobs === 1 ? "" : "s"}`, Number.isFinite(pick.size) ? sizeText(pick.size, pokedex().sizes?.[pick.dex]) : "", (pick.sparW || pick.sparL) ? `sparring ${pick.sparW ?? 0}–${pick.sparL ?? 0}` : "", nat ? natureText(pick.nature) : "", c.note, pick.stay && c.note !== "Everstone" ? "Everstone" : "",
        pick.caught ? (pick.hatched ? `hatched at the Day Care, ${new Date(pick.caught).toLocaleDateString()}` : `caught in ${an(ITEMS[pick.ball ?? "poke-ball"].name)}, ${new Date(pick.caught).toLocaleDateString()}`) : ""].filter(Boolean).join(" · ");
      return v_flex().gap(8)
        .child(h_flex().gap(12).items_center()
          // It walking, as the picker's preview shows it (its icon till that's in).
          .child((() => {
            const meta = this.sprites?.[spriteKey(dressed(boxLook(pick)))];
            return meta?.walkR ? this.spriteStage(meta, "walkR", null, t, 96, 76, 66) : icon(pick, 48);
          })())
          .child(v_flex().flex_1().min_w(0).gap(2)
            .child(this.renaming === slot
              ? Input.new(this.nickInput).h(26).px(8).rounded(6).border_1().border_color(t.accent).bg(t.background).text_size(12.5).text_color(t.foreground)
              : div().text_size(13.5).font_semibold().text_color(t.foreground).truncate().child(sparkled(`${pick.shiny ? "✨ " : ""}${nameFor(pick)}${pick.gender ? ` ${genderMark(pick.gender)}` : ""}${tag ? ` · with ${tag}` : ""}`)))
            .child(typeBadges(pick, 15, 9.5))
            .child(div().text_size(11.5).text_color(t.muted).child(facts))
            // Its ability (abilities.js): its name, hidden or not, what it does in the games; one
            // the mod has nothing for (status, switching…) says so.
            .child(((ab) => div().id(`box-abil-${slot}`).text_size(11.5).text_color(t.muted)
              .child(`Ability: ${abilityName(ab)}${isHidden(pick, slot) ? " (hidden)" : ""}: ${abilityText(ab)}${works(ab) ? "" : " (No effect here.)"}`))(abilityOf(pick, slot)))
            // Its Megas' own (Mega Charizard X: Tough Claws), which it has while Mega Evolved.
            .children(megaAbils(pick).map(({ label, ab }) => div().text_size(11.5).text_color(t.muted)
              .child(`${label}: ${abilityName(ab)}: ${abilityText(ab)}${works(ab) ? "" : " (No effect here.)"}`))))
) // all of it, wrapped: the Box is where the details are
        // Its actions, in two rows (first, under its name: they sat under its moves, out of sight): what you do with it (bring it out, feed it, bring it back up,
        // take what it holds, purify it), then keeping the Box (lock, rename, release).
        .child(h_flex().gap(6).flex_wrap().items_center()
          .when(!tag && herd.length > 0, (el) => el.child(pill(`box-bring-${slot}`, this.bringing === slot ? "✕ Cancel" : "📤 Bring out to an agent…", () => { this.bringing = this.bringing === slot ? null : slot; this.releasing = null; }, false, true)))
          // The Day Care: two at a time (a third takes the place of the first left there).
          .when(!tag, (el) => el.child(pill(`box-care-${slot}`, inCare.has(slot) ? "🥚 Take it from the Day Care" : inCare.size >= 2 ? "🥚 Day Care (in place of the first)" : "🥚 Leave at the Day Care", () => toCare(slot))))
          // Fainted, resting: a Revive or Max Revive brings it back now.
          .children(["revive", "max-revive"].filter((id) => bag().items[id] && !healBlocked(slot, id) && itemUse(pick, slot, id, { hpOf }) === "revive").map((id) =>
            pill(`box-revive-${id}-${slot}`, `💊 ${ITEMS[id].name} ×${bag().items[id]}`, () => useOn(slot, id))))
          // An Ability Capsule (its other ability) or Patch (its hidden one).
          .children(["ability-capsule", "ability-patch", ...FORM_ITEM_IDS].filter((id) => bag().items[id] && ["ability", "form"].includes(itemUse(pick, slot, id))).map((id) =>
            pill(`box-use-${id}-${slot}`, `${ITEMS[id].icon} ${ITEMS[id].name} ×${bag().items[id]}`, () => useOn(slot, id))))
          // Feed it a Berry (a heart, half or whole), with it or waiting in the Box.
          .children(["berry", "sitrus-berry"].filter((id) => bag().items[id] && !healBlocked(slot, id) && ["hearts", "heal"].includes(itemUse(pick, slot, id, { day: dayOf(Date.now()), hpOf }))).map((id) =>
            pill(`box-feed-${id}-${slot}`, `🍒 Feed ${ITEMS[id].name.replace(" Berry", "")} ×${bag().items[id]}`, () => useOn(slot, id))))
          .when(!!pick.held, (el) => el.child(pill(`box-take-${slot}`, `🎒 Take its ${ITEMS[pick.held].name}`, () => takeFrom(slot))))
          // Shadow: purified once it has PURIFY_HEARTS hearts (still an Alpha, a heart more, ₽100).
          .when(!!pick.shadow && canPurify(pick), (el) => el.child(pill(`box-purify-${slot}`, `✨ Purify (+${money(PURIFY_PAY)})`, () => {
            const live = savedPicks()[slot];
            if (!live || !canPurify(live)) return;
            savePicks({ [slot]: purified(live) });
            saveBag(addMoney(bag(), PURIFY_PAY));
            this.purifiedAt = { slot, at: Date.now() };
          })))
          .when(this.purifiedAt?.slot === slot && Date.now() - this.purifiedAt.at < 4000, (el) => el.child(div().text_size(12).font_semibold().text_color("#ffd23f").child("✨ Purified! It trusts you now."))))
        .child(h_flex().gap(6).flex_wrap().items_center()
          // Locked: never released, alone or in a batch.
          .child(pill(`box-lock-${slot}`, pick.locked ? "🔓 Unlock" : "🔒 Lock", () => {
            const live = savedPicks()[slot];
            if (live) savePicks({ [slot]: { ...live, locked: !live.locked } });
            this.releasing = null;
          }))
          .child(pill(`box-rename-${slot}`, this.renaming === slot ? "✕ Cancel" : "✏️ Rename", () => {
            if (this.renaming === slot) { this.renaming = null; return; }
            this.renaming = slot;
            this.nickInput.set_value(pick.nick ?? "");
            this.nickInput.focus();
          }))
          .when(!tag && !pick.locked, (el) => el.child(pill(`box-release-${slot}`, sure ? `Sure? Release it (+${money(releasePay(pick))})` : "👋 Release", () => {
            if (!sure) { this.releasing = slot; this.armedAt = Date.now(); return; }
            if (Date.now() - (this.armedAt ?? 0) < ARM_MS) return; // a double click: not a yes
            releaseSlots([slot]);
            this.releasing = null;
            this.boxSel = null;
          }, sure)))
          .when(!!tag, (el) => el.child(div().text_size(11).text_color(t.dim).child(`With ${tag}: right-click it in the strip for its menu`))))
        // Bring out: which agent gets it (the agents on screen, with what they have now).
        .when(this.bringing === slot, (el) => el.child(h_flex().flex_wrap().gap(6).items_center()
          .child(div().text_size(11).text_color(t.muted).child("Give it to:"))
          .children(herd.map((x) => div().id(`box-to-${slot}-${x.slot}`)
            .h(26).px(8).gap(6).rounded(6).flex().items_center().flex_none().max_w(240).border_1().border_color(t.border) // (a long agent name: cut, not off the card)
            .text_size(11.5).text_color(t.foreground).cursor_pointer().hover((st) => st.bg(t.hover))
            .on_click((_e, cx) => { bringOut(slot, x.slot); this.bringing = null; this.boxSel = null; cx.notify(); })
            .child(icon(x.pick, 20))
            .child(div().min_w(0).truncate().child(sparkled(`${x.tag}: ${x.pick.shiny ? "✨ " : ""}${nameFor(x.pick)}`)))))))
        // Its stats, then its moves, after what you do with it.
        .child(div().h(1).bg(t.border))
        .child(statsBlock(fighterKey(pick.dex, pick.form ? { form: pick.form } : {}), pick, t, 200))
        .child(div().h(1).bg(t.border))
        .child(this.movesPanel(pick, t, slot, false, false));
    };
    // Battle a friend: the three in order (a Mega if you say), your name, then a room opened or
    // joined. It only asks (LAN_KEY): the strip opens or joins it on the relay and plays it.
    const lanPanel = () => {
      const room = shared(LAN_KEY);
      const busy = !!room && LAN_BUSY.includes(room.phase);
      const saved = trainerName(shared(LAN_NAME_KEY));
      const naming = !saved || !!this.lanNaming;
      const name = naming ? trainerName(this.lanNameInput.value()) : saved;
      const ready = !busy && lanOrder.length === 3 && !!name;
      const btn = (id, label, can, click) => div().id(id).h(26).px(12).rounded_full().flex().items_center().flex_none().text_size(12).font_semibold()
        .bg(can ? t.solid : t.border).text_color(can ? t.solid_foreground : t.dim)
        .when(can, (el) => el.cursor_pointer().hover((st) => st.opacity(0.9)).on_click((_e, cx) => { click(cx); cx.notify(); }))
        .child(label);
      const ask = (role, code) => {
        const live = shared(LAN_KEY), all = savedPicks();
        if ((live && LAN_BUSY.includes(live.phase)) || !name) return; // one room at a time
        const ps = lanOrder.map((s) => [s, all[s]]);
        if (ps.length !== 3 || ps.some(([, p]) => !p?.dex)) return;
        const team = ps.map(([s, p]) => {
          const mega = !p.form && this.lanMega.has(s) && megaForm(p.dex, p.megaKind);
          const k = fighterKey(p.dex, { form: p.form, mega: mega ? (mega.kind ?? "") : null });
          // Clamped as the friend's screen clamps it (decodeMsg): both play the same three, and
          // what's sent is what the game allows (a nickname 12 at most).
          return clampFighter(fighterOf(p, k, fightSide(p, k, s)));
        });
        if (team.includes(null)) return;
        setShared(LAN_NAME_KEY, name);
        setShared(LAN_KEY, { role, code, name, team, slots: ps.map(([s]) => s) /* (this machine's only: never sent) */, at: Date.now(), ...(role === "host" ? { seed: Math.floor(Math.random() * 4294967296) } : {}), phase: role === "host" ? "open" : "joining" });
        this.lanNaming = false;
        this.lanError = null;
      };
      const say = !busy ? null
        : room.phase === "open" ? (room.posted ? "Room open: send your friend its code. Waiting for them…" : "Opening room…")
        : room.phase === "joining" ? `Joining ${room.code}…`
        : `Battling ${room.opp?.name ?? "your friend"}…`;
      return v_flex().gap(8)
        .child(div().text_size(12).text_color(t.dim).child("Three of yours against a friend's three, in the order you pick them. Each meeting's winner stays, with the health it has left, till one side has nobody left. Open a room and send its code, or join theirs."))
        .child(h_flex().gap(6).flex_wrap().items_center()
          .when(!lanOrder.length, (el) => el.child(div().text_size(12).text_color(t.muted).child("Click three in the Box above.")))
          .children(lanOrder.map((s, i) => {
            const p = everyone.find((x) => x.slot === s).pick;
            const canMega = !p.form && !!megaForm(p.dex, p.megaKind);
            const mega = canMega && this.lanMega.has(s);
            return h_flex().gap(4).items_center().flex_none()
              .child(div().id(`lan-pick-${s}`).h(26).px(8).gap(6).rounded(6).flex().items_center().max_w(200).border_1().border_color(t.border)
                .text_size(11.5).text_color(t.foreground).cursor_pointer().hover((st) => st.bg(t.hover))
                .on_click((_e, cx) => { this.lanPicks = lanOrder.filter((x) => x !== s); this.lanMega.delete(s); cx.notify(); })
                .child(div().font_bold().text_color(t.accent).child(String(i + 1)))
                .child(icon(p, 20))
                .child(div().min_w(0).truncate().child(sparkled(`${p.shiny ? "✨ " : ""}${nameFor(p)}`))))
              .when(canMega, (el) => el.child(chip(`lan-mega-${s}`, mega ? "◆ Mega" : "Mega?", mega, () => { mega ? this.lanMega.delete(s) : this.lanMega.add(s); })));
          })))
        .when(busy, (el) => el.child(h_flex().gap(8).items_center().flex_wrap()
          .child(div().text_size(12.5).text_color(t.foreground).child(say))
          // The code only once the room is up: a friend typing it sooner finds no room.
          .when(room.role === "host" && !!room.posted, (e2) => e2
            .child(div().text_size(16).font_bold().text_color(t.foreground).child(room.code))
            .child(div().id("lan-copy").h(24).px(10).rounded_full().flex().items_center().text_size(11.5).border_1().border_color(t.border).text_color(t.foreground)
              .cursor_pointer().hover((st) => st.bg(t.hover))
              .on_click((_e, cx) => { cx.write_to_clipboard(room.code); this.lanCopied = room.code; cx.notify(); })
              .child(this.lanCopied === room.code ? "Copied" : "Copy code")))
          // Cancel here too (with no strip showing, nothing else could): while it's opening or
          // joining, not once a guest message may be on its way (the friend may be playing it).
          .when(room.phase === "open" || (room.phase === "joining" && !room.posting), (e2) => e2.child(chip("lan-box-cancel", "Cancel", false, () => {
            const live = shared(LAN_KEY); // (as it is now: not once its guest message is on its way)
            if (live?.code === room.code && (live.phase === "open" || (live.phase === "joining" && !live.posting))) this.lanDrop();
          })))))
        // What went wrong (the strip says it too), and OK to clear it.
        .when(room?.phase === "error", (el) => el.child(h_flex().gap(8).items_center().flex_wrap()
          .child(div().text_size(12.5).text_color(t.blocked).child(String(room.error ?? "")))
          .child(chip("lan-box-ok", "OK", false, () => this.lanDrop()))))
        .when(!busy, (el) => el
          .child(h_flex().gap(6).items_center()
            .when(naming, (e2) => e2.child(Input.new(this.lanNameInput).w(180).h(26).px(8).rounded(6).border_1().border_color(name ? t.border : t.accent).bg(t.background).text_size(12).text_color(t.foreground)))
            .when(!naming, (e2) => e2
              .child(div().text_size(12).text_color(t.muted).child(sparkled(`Trainer ${saved}`)))
              .child(chip("lan-rename", "Change", false, () => { this.lanNaming = true; this.lanNameInput.set_value(saved); }))))
          .child(h_flex().gap(6).items_center().flex_wrap()
            .child(btn("lan-open", "Open room", ready, () => ask("host", newCode())))
            .child(div().text_size(11).text_color(t.dim).child("or"))
            .child(Input.new(this.lanCodeInput).w(110).h(26).px(8).rounded(6).border_1().border_color(this.lanError ? t.blocked : t.border).bg(t.background).text_size(12).text_color(t.foreground))
            .child(btn("lan-join", "Join", ready, () => {
              const code = parseCode(this.lanCodeInput.value());
              if (!code) { this.lanError = "That code isn't right"; return; }
              ask("guest", code);
            }))
            .when(!!this.lanError, (e2) => e2.child(div().text_size(12).text_color(t.blocked).child(this.lanError)))));
    };
    return v_flex().id("bag-box").flex_none().h(h).gap(8)
      .child(h_flex().flex_wrap().gap(6).items_center().flex_none()
        .child(Input.new(this.boxInput).w(150).h(26).px(8).rounded(6).border_1().border_color(t.border).bg(t.background).text_size(12).text_color(t.foreground))
        .children(WHERE.map(([k, label, f]) => chip(`box-f-${k}`, `${label} ${everyone.filter(f).length}`, where[0] === k, () => { this.boxFilter = k; }))))
      .child(h_flex().flex_wrap().gap(6).items_center().flex_none()
        .children(ONLY.map(([k, label, f]) => {
          const on = (this.boxOnly ?? []).includes(k);
          return chip(`box-o-${k}`, `${label} ${everyone.filter((x) => where[2](x) && f(x)).length}`, on, () => { this.boxOnly = on ? (this.boxOnly ?? []).filter((x) => x !== k) : [...(this.boxOnly ?? []), k]; });
        }))
        .when(only.length > 0, (el) => el.child(chip("box-o-clear", "Clear", false, () => { this.boxOnly = []; }))))
      // Its order, and Select: pick many to release at once.
      .child(h_flex().gap(6).items_center().flex_none()
        .child(div().text_size(11).text_color(t.muted).child("Sort"))
        .children(SORTS.map(([k, label]) => chip(`box-s-${k}`, label, (this.boxSort ?? "new") === k, () => { this.boxSort = k; })))
        .child(div().flex_1())
        // A card open: ✕ shuts it, back to the list (always in sight: the card scrolls under it).
        .when(!!sel && !picking, (el) => el.child(chip("box-close", "✕ Close card", false, () => { this.boxSel = null; this.editingMoves = null; })))
        .child(chip("box-lan", lanOn ? "✕ Battle a friend" : "Battle a friend", lanOn, () => {
          this.lanPicks = lanOn ? null : [];
          this.lanError = null;
          this.boxPicking = null;
          this.boxSel = null;
          this.releasing = null;
        }))
        .child(chip("box-select", picking ? "Done" : "Select…", !!picking, () => {
          this.boxPicking = picking ? null : new Set();
          this.lanPicks = null;
          this.releasingAll = false;
          this.boxSel = null;
          this.releasing = null;
        })))
      .when(inCare.size > 0 || !!care.egg, (el) => el.child(this.careLine(care, boxed, t)))
      .when(!!picking, (el) => {
        const sel = [...picking].map((s) => everyone.find((x) => x.slot === s)).filter((x) => x && releasable(x));
        const pay = sel.reduce((n, x) => n + releasePay(x.pick), 0);
        const sure = !!this.releasingAll;
        return el.child(h_flex().flex_wrap().gap(6).items_center().flex_none()
          .child(div().text_size(12).font_semibold().text_color(t.foreground).child(`${sel.length} picked`))
          .child(chip("box-pick-shown", "All shown", false, () => { for (const x of shown) if (releasable(x)) picking.add(x.slot); this.releasingAll = false; }))
          .child(chip("box-pick-dupes", `Duplicates ${dupes.length}`, false, () => { for (const s of dupes) picking.add(s); this.releasingAll = false; }))
          .child(chip("box-pick-none", "Clear", false, () => { picking.clear(); this.releasingAll = false; }))
          .child(div().flex_1())
          .when(sel.length > 0, (e2) => e2.child(pill("box-release-all", sure ? `Sure? Release ${sel.length}${rareIn(sel)} (+${money(pay)})` : `Release ${sel.length}`, () => {
            if (!sure) { this.releasingAll = true; this.armedAt = Date.now(); return; }
            if (Date.now() - (this.armedAt ?? 0) < ARM_MS) return;
            releaseSlots(sel.map((x) => x.slot));
            picking.clear();
            this.releasingAll = false;
          }, true))));
      })
      // A virtual list of rows of BOX_COLS: only those in view are drawn (all 200-odd at once took
      // ~2,400 elements, and Herdr gave up re-rendering: "interrupted").
      // (One chosen: the grid one row, the card the rest, scrolling. With max_h the card didn't
      // scroll: its moves open, it ran over the badges.)
      .child(div().p(6).rounded(10).bg(t.raised).when(!!sel && !picking, (el) => el.flex_none().h(BOX_ROW + 12)).when(!sel || !!picking, (el) => el.flex_1().min_h(0))
        .when(!shown.length && everyone.length > 0, (el) => el.child(div().p(8).text_size(12).text_color(t.dim).child("None matches.")))
        .when(shown.length > 0, (el) => el.child(div().size_full().relative()
          .on_mouse_move((e) => { this.boxX = e.local_position.x / zoom(); })
          .child(v_virtual_list("box", Math.ceil(shown.length / BOX_COLS), BOX_ROW, (i) => `r${i}`, (range) => {
            const rows = [];
            for (let r = range.start; r < range.end; r++) rows.push(h_flex().h(BOX_ROW).gap(6).children(shown.slice(r * BOX_COLS, (r + 1) * BOX_COLS).map(cell)));
            return rows;
          }).size_full().cursor_pointer()
            .on_item_click((key, cx) => {
              const col = Math.floor((this.boxX ?? 0) / (CELL + 6));
              const x = shown[Number(key.slice(1)) * BOX_COLS + col];
              if (col >= 0 && col < BOX_COLS && x) clickCell(x, cx);
            }))
          .child(Scrollbar.vertical("box").absolute().inset_0()))))
      // The chosen one's card: scrolling on its own past 60% of the tab (its moves open, the list
      // it can learn: it ran over the badges, the grid squeezed to nothing).
      // (Scrolling only with one chosen: a scrolling box takes all the room there is, and the empty
      // card squeezed the grid to one row.)
      .child(div().id(`box-detail-${sel?.slot ?? "none"}`).when(!!sel && !picking, (el) => el.flex_1().min_h(0).overflow_y_scrollbar()).when(!sel || !!picking, (el) => el.flex_none().min_h(96)).p(12).rounded(10).bg(t.raised).child(lanOn ? lanPanel() : picking
        ? div().text_size(12).text_color(t.dim).child("Click Pokémon to pick them, then Release (twice). Ones with agents and 🔒 locked ones stay. Duplicates picks every one but the best of each species, never a shiny, an Alpha or a legendary. Each pays ₽10; a shiny or an Alpha ₽50, a legendary ₽100.")
        : detail()));
  }

  // An item's sprite in the Bag (its emoji till it's in).
  itemArt(id, size) {
    const art = ITEMS[id]?.art;
    return art && this.art?.[art] === "ready" ? image(artPath(art)).size(size).flex_none() : div().text_size(size * 0.7).child(ITEMS[id]?.icon ?? "");
  }

  // ---- the picker (opened as a dialog with props { picker, slot, current, tag }) ----

  initPicker(cx) {
    dev?.pickerInit?.(this, props() ?? {}, cx); // dev.js: "choose-try" chooses one by itself
    // The icons on disk already: ready from the first frame (no blank cell while each is checked).
    cx.spawn(async (cx) => {
      for (const key of await cachedIcons()) this.icons[key] ??= "ready";
      this.fetchIcons(cx);
      cx.notify();
    });
    cx.spawn(async (cx) => { await readyArt(); cx.notify(); }); // items' art, for the Box rows in a preview
    this.filter = "";
    this.only = {}; // the filter chips: { region?, mega? }
    this.megaMode = props()?.current?.mega ?? "auto";
    this.megaKind = props()?.current?.megaKind ?? null; // "X" | "Y", for a species with both
    this.icons = {}; // dex -> "loading" | "ready" | "failed"
    this.iconQueue = [];
    this.iconActive = 0;
    this.input = InputState.new({ placeholder: "Search by name or number…" });
    this.input.on("change", (_e, cx) => {
      this.filter = this.input.value();
      this.fetchIcons(cx);
      cx.notify();
    });
    // Enter with one match: its preview (Replace there chooses it).
    this.input.on("submit", (_e, cx) => {
      const { entries, total } = searchEntries(this.input.value(), 2, this.searchOnly());
      if (total === 1) this.showPreview(entries[0], cx);
    });
    this.input.focus();
    cx.timer.after(300, () => this.input.focus());
    this.visible = searchEntries("", PICK_COLS * 6).entries; // what the list shows; updated as it scrolls
    this.pickX = 0; // the pointer's x over the list: which column a click was in
    this.sprites ??= {}; // the preview's animations (want / spriteFor)
    this.preview = null; // right-clicked in the list: { dex, form?, shiny }, shown in the card's place
    // The list's renderer can't start downloads; this picks up what scrolled into view.
    cx.timer.every(300, (cx) => {
      this.fetchIcons(cx);
      if (this.iconsDirty) { this.iconsDirty = false; cx.notify(); }
    });
  }

  // The filter chips as searchEntries takes them: the ★ chip is the favourites' keys, read live.
  // Trainer mode (Settings): only what you caught, and the starters.
  // The Legendary chip: legendary and mythical species only (caught or not).
  searchOnly() {
    const { fav, legend, box, ...rest } = this.only;
    const mine = settingsNow().trainer ? trainerKeys(pokedex()) : null;
    let keys = fav ? new Set(favs().filter((k) => !mine || mine.has(k))) : mine;
    // 📦 Box: the kinds you have waiting in the Box (a click: its preview, those of it there to bring out).
    if (box) keys = new Set(boxKinds().filter((k) => !keys || keys.has(k)));
    // (A legendary's forms are legendaries too: Black and White Kyurem, Origin Giratina…)
    if (legend) keys = new Set([...LEGENDARY].flatMap((d) => [String(d), ...formsOf(d).map((f) => `${d}-${f.form}`)]).filter((k) => !keys || keys.has(k)));
    // A type picked: its types as it fights (its regional form's, Rotom's appliance's…).
    const typed = rest.types?.length ? { ...rest, typesOf: entryTypes } : rest;
    return keys ? { ...typed, keys } : typed;
  }

  // A legendary not caught yet (and not opened in Settings): shown, but can't be chosen.
  // Trainer mode (Settings): any species not caught yet (nor a starter) too, wherever it's reached
  // from (the grid shows only those, but its line in the card and the preview reach the others:
  // Replace took an evolution not caught yet). "legend" | "trainer" | false.
  locked(e) {
    // (Its forms too: Black and White Kyurem, Origin Giratina, Therian Landorus… with their species.)
    if (isLocked(e.dex, pokedex(), settingsNow().legendsOpen)) return "legend";
    if (settingsNow().trainer && !trainerKeys(pokedex()).has(String(e.dex))) return "trainer";
    return false;
  }

  // Icons for what the picker shows, downloaded on demand, a few at a time.
  // What's shown first (its line, the preview's, the rows in view), then every other one still
  // missing, in the background: scrolling then meets icons already there.
  fetchIcons(cx) {
    this.iconQueue = [...this.chainEntries().flat(), ...(this.preview ? this.lineOf(this.preview).flat() : []), ...waitingNow().slice(0, WAIT_ROW).map((x) => x.pick), ...this.visible]
      .filter((e) => !this.icons[entryKey(e)]);
    while (this.iconActive < ICON_JOBS && this.iconQueue.length) {
      const e = this.iconQueue.shift();
      const key = entryKey(e);
      this.icons[key] = "loading";
      this.iconActive++;
      cx.spawn(async (cx) => {
        try {
          await ensureIcon(e.dex, e.form);
          this.icons[key] = "ready";
        } catch {
          this.icons[key] = "failed";
        }
        this.iconActive--;
        this.fetchIcons(cx);
        // A redraw blanks the grid for a frame (Herdr's virtual list): only for an icon in view
        // (or its line, or the preview's), and a few at once by the timer. Those fetched in the
        // background show when scrolled to, with no redraw of their own.
        // A redraw blanks the grid for a frame (Herdr's virtual list): only for an icon in view
        // (or its line, or the preview's), and a few at once by the timer.
        const inView = (x) => x.some((f) => entryKey(f) === key);
        if (inView(this.visible) || inView(this.chainEntries().flat()) || (this.preview && inView(this.lineOf(this.preview).flat()))) this.iconsDirty = true;
      });
    }
  }

  // The pick as saved now (it may have evolved since the picker opened), else as it was then.
  livePick() {
    const p = props() ?? {};
    return savedPicks()[p.slot] ?? p.current ?? null;
  }

  // Its evolution line as picker entries, stage by stage; a regional form's line stays in its region.
  chainEntries() {
    return this.lineOf(this.livePick());
  }

  lineOf(cur) {
    if (!cur?.dex) return [];
    const label = cur.form && formsOf(cur.dex).find((f) => f.form === cur.form)?.label;
    return chainOf(cur.dex).map((stage) => stage.map((dex) => {
      const form = label ? formsOf(dex).find((f) => f.label === label)?.form : undefined;
      return form ? { dex, form } : { dex };
    }));
  }

  // `entry`: { dex, form? }, a species or one of its regional forms. `how.fresh` (Box it): the
  // one it is goes to the Box whatever it is, and this is a new one, not one from the Box (the
  // same species too: a plain one after a shiny, or another try for a shiny). `how.slot` (Bring
  // out): that boxed one, the one it is going to the Box if raised (the same species too).
  choose(entry, how = {}) {
    const p = props();
    const cur = this.livePick() ?? p.current;
    // The one it is already: keep it as it is (choosing it again would start its hearts and jobs over).
    if (how.slot) {
      const onScreen = new Set(agents().map((a) => a.pane).filter(Boolean));
      if (!onScreen.has(how.slot) && bringOut(how.slot, p.slot, this.megaMode)) closeOverlay(p.overlay);
      return;
    }
    const same = cur && cur.dex === entry.dex && (cur.form ?? null) === (entry.form ?? null);
    if (same && !how.fresh) return closeOverlay(p.overlay);
    // A new one: what it holds and its Everstone stay with the pane, its Mega setting carries
    // over (X or Y if it stays the same species), and it rolls for a shiny of its own.
    // Shiny on purpose: a species you caught shiny can be chosen shiny (the preview's ✨).
    if (this.locked(entry)) return;
    let next = switchedPick(cur, entry, this.megaMode, this.megaKind, (how.shiny && shinyUnlocked(pokedex(), entry.dex)) || rollShiny(entry, charmOdds()));
    // Always a new one: one of its kind waiting in the Box comes out only by Bring out (it used to
    // come out by itself, 4 jobs and all, when you meant a new one).
    // The one it was, if raised (any, with Box it), waits in the Box (not overwritten).
    const away = boxOnSwitch(cur, entry, Date.now(), { same: !!how.fresh, all: !!how.fresh });
    savePicks({ ...(away ? { [away.key]: away.pick } : {}), [p.slot]: next });
    towerSwap(p.slot); // (a climb on: not a fresh one)
    closeOverlay(p.overlay);
  }

  // 🎲: a random one, previewed (Replace there chooses it; 🎲 again for another).
  chooseRandom(entries, cx) {
    const p = props();
    const taken = new Set(Object.entries(savedPicks()).filter(([slot]) => slot !== p.slot).map(([, x]) => x.dex));
    const e = randomEntry(entries.filter((x) => !this.locked(x) && !(this.preview && x.dex === this.preview.dex && (x.form ?? null) === (this.preview.form ?? null))), p.current, taken);
    if (e) this.showPreview(e, cx);
  }

  // Saves the picker's Mega mode and X/Y on the current pick, together (one never drops the other).
  saveMega(p) {
    savePicks({ [p.slot]: { ...this.livePick(), mega: this.megaMode, ...(this.megaKind ? { megaKind: this.megaKind } : {}) } });
  }

  // The card on top of the picker: who it is now, what its species has done, its evolution line
  // (click one to switch) and how close it is to evolving, with the Everstone to stop that.
  // The card in one line (the filters open): who it is, its hearts, how close to evolving.
  renderCurrentLine(cur, t) {
    const need = needsText(cur);
    const progress = cur.stay ? "Everstone: won't evolve" : need ? `Evolves ${need}` : this.chainEntries().length > 1 ? "Fully evolved" : "Doesn't evolve";
    return h_flex().h(44).px(10).gap(10).items_center().rounded(8).border_1().border_color(t.border).flex_none()
      .child(this.icons[entryKey(cur)] === "ready" ? image(iconPath(cur.dex, cur.form)).size(32).flex_none() : div().size(32).flex_none())
      .child(div().text_size(13).font_semibold().text_color(t.foreground).flex_none().child(sparkled(`${cur.shiny ? "✨ " : ""}${nameFor(cur)}`)))
      .child(typeBadges(cur, 15, 9.5))
      .child(h_flex().gap(1).flex_none().children(Array.from({ length: MAX_HEARTS }, (_, i) => div().text_size(11.5).text_color(i < (cur.hearts ?? 0) ? HEART : t.border).child("♥"))))
      .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.muted).child(progress));
  }

  renderCurrent(cur, t) {
    const chain = this.chainEntries();
    const isCur = (e) => e.dex === cur.dex && (e.form ?? null) === (cur.form ?? null);
    const need = needsText(cur);
    const progress = cur.stay ? "Holds an Everstone: won't evolve"
      : need ? `Evolves ${need}`
      : chain.length > 1 ? "Fully evolved" : "Doesn't evolve";
    // The job count shows as a bar when jobs are one of its ways.
    const byJobs = !cur.stay && evolveNeeds(cur).some((n) => n.ways.some((w) => w === "jobs" || w === "day" || w === "night"));
    const hearts = cur.hearts ?? 0;
    const line = statLine(stats().species[cur.dex]);
    const icon = (e, size) => this.icons[entryKey(e)] === "ready" ? image(iconPath(e.dex, e.form)).size(size).flex_none() : div().size(size).flex_none();
    const branchy = chain.some((st) => st.length > 2);
    return v_flex().gap(8).p(10).rounded(8).border_1().border_color(t.border).flex_none()
      .child(
        h_flex().gap(12).items_center()
          .child(icon(cur, 56))
          .child(
            v_flex().flex_1().min_w(0).gap(2)
              // Its name whole first; its number and region give way (cut) when the buttons beside
              // take the room (dual-typed, with Everstone: it was "Gall…").
              .child(h_flex().gap(6).items_center().min_w(0)
                .child(div().flex_none().text_size(14).font_semibold().text_color(t.foreground).child(sparkled(`${cur.shiny ? "✨ " : ""}${nameFor(cur)}`)))
                .children(entryTypes(cur).map((ty) => div().flex_none().h(15).px(5).rounded(4).flex().items_center().bg(TYPE_COLOR[ty]).text_size(9.5).font_bold().text_color(typeText(ty)).child(typeLabel(ty))))
                .child(div().min_w(0).truncate().text_size(11).text_color(t.dim).child(`${dexNo(cur.dex)} · ${regionOf(cur) ?? ""}`)))
              // Hearts: red ones it has, grey ones to go (the emoji hearts draw all alike here).
              .child(h_flex().min_w(0).gap(1).items_center()
                .children(Array.from({ length: MAX_HEARTS }, (_, i) => div().flex_none().text_size(12.5).text_color(i < hearts ? HEART : t.border).child("♥")))
                .child(div().ml(8).min_w(0).truncate().text_size(11.5).text_color(t.muted).child(line ? `All ${nameOf(cur.dex)} so far: ${line}` : `No ${nameOf(cur.dex)} has finished a job yet`)))
              // Its ability (the whole line on hover).
              .when(!!props()?.slot && !!abilityOf(cur, props().slot), (el) => el.child(div().id("pick-abil").min_w(0).truncate().text_size(11).text_color(t.muted).tooltip(abilLine(cur, props().slot)).child(abilLine(cur, props().slot))))
              .child(h_flex().gap(8).items_center()
                .child(div().min_w(0).text_size(11.5).text_color(t.foreground).child(progress))
                .when(byJobs, (el) => el.child(
                  div().w(80).h(5).rounded_full().bg(t.border).overflow_hidden()
                    .child(div().h_full().w(80 * Math.min(1, (cur.jobs ?? 0) / evolveJobs(cur.dex))).bg(t.accent))))),
          )
          // A favourite (★): the picker's ★ chip lists them; new agents can be given one.
          .child((() => {
            const on = isFavorite(favs(), cur);
            return div().id("favorite").h(26).px(10).rounded(6).flex().items_center().flex_none().text_size(12).border_1()
              .border_color(on ? "#f2c94c" : t.border).bg(on ? t.selected : "#00000000")
              .text_color(t.foreground).cursor_pointer().hover((st) => st.bg(t.hover))
              .on_click((_e, cx) => { setFavs(toggleFavorite(favs(), cur.form ? { dex: cur.dex, form: cur.form } : { dex: cur.dex })); cx.notify(); })
              .child(on ? "★ Favorite" : "☆ Favorite");
          })())
          // Box it: this one goes to the Box (as it is, raised or not); the next pick is a new one.
          .child(div().id("box-it").h(26).px(10).rounded(6).flex().items_center().flex_none().text_size(12).border_1()
            .border_color(this.boxing ? t.accent : t.border).bg(this.boxing ? t.selected : "#00000000")
            .text_color(t.foreground).cursor_pointer().hover((st) => st.bg(t.hover))
            .on_click((_e, cx) => { this.boxing = !this.boxing; cx.notify(); })
            .child(this.boxing ? "Cancel" : "📦 Box it"))
          // The Everstone: its Pokémon stays as it is.
          .when(chain.length > 1, (el) => el.child(div()
            .id("everstone").h(26).px(10).rounded(6).flex().items_center().flex_none().text_size(12).border_1()
            .border_color(cur.stay ? t.accent : t.border).bg(cur.stay ? t.selected : "#00000000")
            .text_color(t.foreground).cursor_pointer().hover((st) => st.bg(t.hover))
            .on_click((_e, cx) => {
              const { stay, ...rest } = this.livePick();
              savePicks({ [props().slot]: cur.stay ? rest : { ...rest, stay: true } });
              cx.notify();
            })
            .child(cur.stay ? "🪨 Everstone: on" : "🪨 Everstone"))),
      )
      // The evolution line: click one to become it.
      .when(chain.length > 1, (el) => el.child(
        h_flex().gap(4).items_center().overflow_hidden()
          .children(chain.flatMap((st, i) => [
            ...(i ? [div().text_size(12).text_color(t.dim).px(2).child("›")] : []),
            ...st.map((e) => v_flex()
              .id(`evo-${entryKey(e)}`).items_center().flex_none().rounded(6).px(branchy ? 0 : 4).py(2)
              .border_1().border_color(isCur(e) ? t.accent : "#00000000").bg(isCur(e) ? t.selected : "#00000000")
              .cursor_pointer().hover((s2) => s2.bg(t.hover))
              .on_click((_e, cx) => { if (!isCur(e)) this.showPreview(e, cx); })
              .child(icon(e, branchy ? 30 : 36))
              .when(!branchy, (el2) => el2.child(div().text_size(10.5).text_color(t.muted).child(fullName(e.dex, e.form))))
              .map((el2) => this.hovers(el2, "cur", e))),
          ])),
      ))
      .child(statsBlock(fighterKey(cur.dex, cur.form ? { form: cur.form } : {}), props()?.slot ? cur : null, t, 200))
      .child(this.movesPanel(cur, t, props()?.slot, true, false)) // (its table on Change: the Items below it took a long scroll)
      .child(div().h(1).bg(t.border))
      .child(div().text_size(12).font_semibold().text_color(t.foreground).child("Items"))
      .child(this.renderBagRow(cur, t));
  }

  // Shows `e` ({ dex, form? }) in the preview, loading its animations.
  // Its animations are asked for once it has been shown a moment (PREVIEW_WAIT): clicking quickly
  // through a line no longer starts a set of sprites for each one passed.
  showPreview(e, cx, shiny = false) {
    const pv = this.preview = { dex: e.dex, ...(e.form ? { form: e.form } : {}), shiny: shiny && hasShiny(e.dex, e.form) };
    cx.spawn(async (cx) => {
      await cx.sleep(PREVIEW_WAIT);
      if (this.preview !== pv) return; // another one by now
      this.want({ ...pv, mega: "off" }, cx);
      cx.notify();
    });
    this.fetchIcons(cx);
    cx.notify();
  }

  // Its four moves as chips in their types' colours, each with its power, and the signature moves
  // it may turn them into now and then. For one of yours (`slot`), "Change": every move it can
  // really learn (moves.js learnableOf: weak ones and signature moves too), click to take or drop
  // one, four at most; "Default" goes back to its own four. Saved on its pick (`moves`).
  // Its moves with room (the picker's This one tab): a tab for each form (it, its Megas), its four
  // as cards two by two (type, kind, power, accuracy; ✕ drops one), and every move it can learn as a
  // table (✓ those it knows; filters by kind and type; its four first, then the best fits, then by
  // power), a click taking or dropping one. Each hovered: its facts (moveCard).
  // `abil`: its ability said here (the Box card says it above); `always`: the table always (the
  // picker's tab), else on Change (the Box card, with less room).
  movesPanel(e, t, slot, abil = true, always = true) {
    const base = fighterKey(e.dex, e.form ? { form: e.form } : {});
    const megas = e.form ? [] : megaForms(e.dex).map(({ kind }) => kind).filter((kind) => fighterKey(e.dex, { mega: kind }) !== base);
    const mega = megas.includes(this.moveForm) ? this.moveForm : null;
    const k = mega === null ? base : fighterKey(e.dex, { mega });
    const set = movesFor(e, k);
    const own = mega === null ? e.moves : e.megaMoves?.[megaSlot(mega)];
    const chosen = !!chosenOf(k, own);
    const editId = `${slot}|${mega === null ? "base" : `mega${mega}`}`;
    const table = always || this.editingMoves === editId;
    const save = (moves) => {
      const live = savedPicks()[slot];
      if (!live) return;
      if (mega === null) { const { moves: _m, ...rest } = live; savePicks({ [slot]: moves?.length ? { ...rest, moves } : rest }); return; }
      const { [megaSlot(mega)]: _o, ...others } = live.megaMoves ?? {};
      const next = moves?.length ? { ...others, [megaSlot(mega)]: moves } : others;
      const { megaMoves: _mm, ...rest } = live;
      savePicks({ [slot]: Object.keys(next).length ? { ...rest, megaMoves: next } : rest });
    };
    const names = set.map((m) => m.name);
    const current = () => { const live = savedPicks()[slot]; return live ? movesFor(live, k).map((x) => x.name) : names; };
    const toggle = (name) => { const cur = current(); const on = cur.includes(name); save(on ? (cur.length > 1 ? cur.filter((n) => n !== name) : cur) : cur.length < MAX_MOVES ? [...cur, name] : cur); };
    const st = statsFull(k), phys = st[1] >= st[3], ownTypes = typesOf(k);
    const isGood = (m) => !m.status && !m.fixed && m.physical === phys && ownTypes.includes(m.type); // (fixed damage, Super Fang: its type and side count for nothing)
    const accOf = (m) => (m.status ? "—" : missOf(m.name) <= 0 ? "100%" : `${Math.round((1 - missOf(m.name)) * 100)}%`);
    const kindBadge = (m) => div().px(3).h(13).rounded(3).flex().items_center().flex_none().bg("#00000047").text_size(8.5).font_bold().text_color("#ffffff").child(m.status ? "UP" : m.physical ? "PHY" : "SPE");
    const typeBadge = (ty) => div().flex_none().h(15).px(5).rounded(4).flex().items_center().bg(TYPE_COLOR[ty]).text_size(9.5).font_bold().text_color(typeText(ty)).child(typeLabel(ty));
    const btn = (id, label, on, click) => div().id(id).h(24).px(10).rounded(6).flex().items_center().flex_none().text_size(11.5).border_1()
      .border_color(on ? t.accent : t.border).bg(on ? t.selected : "#00000000").text_color(t.foreground).cursor_pointer().hover((st2) => st2.bg(t.hover))
      .on_click((_e, cx) => { click(); cx.notify(); }).child(label);
    // A card for one of its four.
    const card = (m, i) => h_flex().id(`mslot-${editId}-${i}`).h(46).flex_1().min_w(0).gap(8).px(8).rounded(8).items_center().bg(t.raised)
      .border_1().border_color(isGood(m) ? "#7dffa0" : m.exclusive ? "#ffffff" : t.border)
      .child(div().w(4).h(30).rounded(2).flex_none().bg(TYPE_COLOR[m.type]))
      .child(v_flex().flex_1().min_w(0).gap(2)
        .child(h_flex().gap(5).items_center().min_w(0).child(kindBadge(m)).child(this.hoversMove(div().id(`mslot-n-${editId}-${i}`).min_w(0).truncate().text_size(12.5).font_semibold().text_color(t.foreground).child(m.name), editId, m, k)))
        .child(h_flex().gap(6).items_center().child(typeBadge(m.type))
          .child(div().text_size(10.5).text_color(t.muted).child(m.status ? m.stages.map(([s2, n]) => `${s2}${n > 0 ? "+" : ""}${n}`).join(" ") : `${powerText(m.name)} · ${accOf(m)}${ownTypes.includes(m.type) ? " · ×1.5" : ""}`))))
      .when(!!slot && set.length > 1, (el) => el.child(div().id(`mslot-x-${editId}-${i}`).size(20).rounded(4).flex().items_center().justify_center().flex_none()
        .text_size(11).text_color(t.muted).cursor_pointer().hover((st2) => st2.bg(t.hover).text_color(t.foreground))
        .on_click((_e, cx) => { save(current().filter((n) => n !== m.name)); cx.notify(); }).child("✕")))
      ; // (its facts on its name: a hover card around the whole card was the row's item, sized to its text)
    const empty = (i) => div().h(46).flex_1().rounded(8).border_1().border_color(t.border).flex().items_center().justify_center().text_size(11).text_color(t.dim).child(`empty · pick one below`);
    const slots = Array.from({ length: MAX_MOVES }, (_, i) => (set[i] ? card(set[i], i) : empty(i)));
    // Every move it can learn, filtered (this.moveFilter, as the Box's).
    const all = learnableOf(k);
    const mf = this.moveFilter?.id === editId ? this.moveFilter : { id: editId, kind: "all", type: null };
    const setF = (more) => { this.moveFilter = { ...mf, ...more }; };
    const typeCount = {};
    for (const m of all) typeCount[m.type] = (typeCount[m.type] ?? 0) + 1;
    const shown = all.map((m, i) => [m, i])
      .filter(([m]) => (mf.kind === "all" || (mf.kind === "up" ? !!m.status : !m.status && (mf.kind === "phy") === !!m.physical)) && (!mf.type || m.type === mf.type))
      .sort(([a], [b]) => (names.includes(b.name) - names.includes(a.name)) || (isGood(b) - isGood(a)) || (powerOf(b.name) - powerOf(a.name)));
    const fchip = (id, label, on, click, bg = null) => div().id(id).h(20).px(7).rounded(4).flex().items_center().flex_none().text_size(10.5).font_semibold().cursor_pointer()
      .border_1().border_color(on ? t.foreground : "#00000000").bg(bg ?? (on ? t.selected : t.raised)).text_color(bg ? typeText(Object.keys(TYPE_COLOR).find((x) => TYPE_COLOR[x] === bg) ?? "normal") : t.foreground).opacity(on || !bg ? 1 : 0.7)
      .on_click((_e, cx) => { click(); cx.notify(); }).child(label);
    const sigs = [...new Set(set.filter((m) => !m.status && !m.exclusive && !m.fixed && !m.odd).map((m) => TOP_MOVE[m.type]).filter((n) => n && !names.includes(n)))];
    const row = (m, i) => {
      const on = names.includes(m.name);
      return h_flex().id(`lrn-${editId}-${i}`).h(26).gap(8).px(8).rounded(6).items_center().cursor_pointer()
        .bg(on ? t.selected : "#00000000").hover((st2) => st2.bg(t.hover))
        .on_click((_e, cx) => { toggle(m.name); cx.notify(); })
        .child(div().w(14).flex_none().text_size(12).text_color(on ? t.accent : t.dim).child(on ? "✓" : ""))
        .child(h_flex().w(62).flex_none().child(typeBadge(m.type)))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).font_weight(isGood(m) ? 600 : 400).child(`${m.name}${isGood(m) ? " ★" : ""}`))
        .child(h_flex().w(34).flex_none().child(kindBadge(m)))
        .child(div().w(34).flex_none().text_size(11.5).text_color(t.muted).text_right().child(m.status ? "—" : powerText(m.name)))
        .child(div().w(42).flex_none().text_size(11.5).text_color(t.muted).text_right().child(accOf(m)))
        .map((el) => this.hoversMove(el, editId, m, k));
    };
    return v_flex().w_full().gap(8)
      .child(h_flex().gap(6).items_center()
        .child(div().text_size(12).font_semibold().text_color(t.foreground).mr(4).child("Moves"))
        .when(megas.length > 0, (el) => el.children([null, ...megas].map((f) => btn(`mform-${f ?? "base"}`, f === null ? nameOf(e.dex) : `Mega${f ? ` ${f}` : ""}`, f === mega, () => { this.moveForm = f; }))))
        .child(div().flex_1())
        .when(chosen && !!slot, (el) => el.child(btn(`moves-default-${editId}`, "Reset: its own four", false, () => save(null))))
        .when(!always && !!slot, (el) => el.child(btn(`moves-change-${editId}`, table ? "Done" : "Change", table, () => { this.editingMoves = table ? null : editId; }))))
      .child(div().text_size(11).text_color(t.dim).child(`${phys ? "Physical" : "Special"} side: ${phys ? `Atk ${st[1]} · Sp. Atk ${st[3]}` : `Sp. Atk ${st[3]} · Atk ${st[1]}`}${sigs.length ? ` · 1 in 8 rises to ${sigs.join(", ")}` : ""}`))
      .child(h_flex().w_full().gap(6).child(slots[0]).child(slots[1]))
      .child(h_flex().w_full().gap(6).child(slots[2]).child(slots[3]))
      .when(!!slot && table, (el) => el
        .when(abil, (e2) => e2.child(div().text_size(11).text_color(t.muted).child(abilLine(savedPicks()[slot] ?? e, slot))))
        .child(h_flex().gap(4).items_center().flex_wrap()
          .child(div().text_size(11.5).font_semibold().text_color(t.foreground).mr(4).child(`Can learn ${all.length}`))
          .children([["all", "All"], ["phy", "PHY"], ["spe", "SPE"], ...(all.some((m) => m.status) ? [["up", "UP"]] : [])].map(([kd, label]) => fchip(`mf2-kind-${editId}-${kd}`, label, mf.kind === kd, () => setF({ kind: kd }))))
          .child(div().w(6))
          .children(Object.keys(typeCount).sort((x, y) => typeCount[y] - typeCount[x]).map((ty) => fchip(`mf2-type-${editId}-${ty}`, `${typeLabel(ty)} ${typeCount[ty]}`, mf.type === ty, () => setF({ type: mf.type === ty ? null : ty }), TYPE_COLOR[ty]))))
        .child(h_flex().gap(8).px(8).text_size(10).text_color(t.dim)
          .child(div().w(14)).child(div().w(62).child("Type")).child(div().flex_1().child(`Move (★ its kind and its own type; ${MAX_MOVES} at most, click to take or drop)`))
          .child(div().w(34).child("Kind")).child(div().w(34).text_right().child("Power")).child(div().w(42).text_right().child("Acc.")))
        .child(v_flex().gap(1).children(shown.map(([m, i]) => row(m, i)))));
  }

  moveRow(e, t, slot = null, abil = true) { // (`abil`: its ability said while changing moves; the Box card says it above)
    const key = fighterKey(e.dex, e.form ? { form: e.form } : {});
    // Each move's kind, as the games show it: PHY (physical: its Attack against their Defense) or
    // SPE (special: its Sp. Atk against their Sp. Def). (`good`: on its stronger side and of its own
    // type, STAB ×1.5: the best to choose, outlined.)
    const kind = (m) => div().px(2).h(11).rounded(2).flex().items_center().bg("#00000047").text_size(7.5).font_bold().text_color("#ffffff").child(m.status ? "UP" : m.physical ? "PHY" : "SPE"); // (UP: a setup move, Swords Dance)
    const chip = (m, on = true, good = false) => h_flex().h(18).px(6).gap(4).rounded(4).items_center().flex_none().bg(TYPE_COLOR[m.type]).opacity(on ? 1 : 0.4)
      .when(!!m.sig || !!m.exclusive, (el) => el.border_1().border_color(m.exclusive ? "#ffffff" : "#ffd23f"))
      .when(good && !m.sig && !m.exclusive, (el) => el.border_1().border_color("#7dffa0"))
      .child(kind(m))
      .child(div().text_size(10.5).font_semibold().text_color(typeText(m.type)).child(m.name))
      .child(div().text_size(9).text_color(typeText(m.type)).opacity(0.75).child(powerText(m.name)));
    const pill = (id, label, click) => div().id(id).h(18).px(7).rounded(4).flex().items_center().flex_none().text_size(10.5).border_1()
      .border_color(t.border).text_color(t.foreground).cursor_pointer().hover((st) => st.bg(t.hover)).on_click((_e, cx) => { click(); cx.notify(); }).child(label);
    // One form's row: its four (chosen or its own), Change → every move it can learn.
    // `mega`: null (it as it is: `moves`), or its Mega's kind ("X", "Y", "": `megaMoves`).
    const formRow = (mega) => {
      const k = mega === null ? key : fighterKey(e.dex, { mega });
      const set = movesFor(e, k);
      const own = mega === null ? e.moves : e.megaMoves?.[megaSlot(mega)];
      const chosen = !!chosenOf(k, own);
      const sigs = [...new Set(set.filter((m) => !m.sig && !m.fixed && !m.odd).map((m) => TOP_MOVE[m.type]).filter((n) => n && !set.some((m) => m.name === n)))]; // (what they rise to, 1 in 8)
      const editId = `${slot}|${mega === null ? "base" : `mega${mega}`}`; // (Gallade's one Mega is kind "": never the same as it as it is)
      const editing = !!slot && this.editingMoves === editId;
      const save = (moves) => {
        const live = savedPicks()[slot];
        if (!live) return;
        if (mega === null) {
          const { moves: _m, ...rest } = live;
          savePicks({ [slot]: moves?.length ? { ...rest, moves } : rest });
          return;
        }
        const { [megaSlot(mega)]: _o, ...others } = live.megaMoves ?? {};
        const next = moves?.length ? { ...others, [megaSlot(mega)]: moves } : others;
        const { megaMoves: _mm, ...rest } = live;
        savePicks({ [slot]: Object.keys(next).length ? { ...rest, megaMoves: next } : rest });
      };
      const label = mega === null ? (chosen ? "Moves (chosen)" : "Moves") : `As Mega${mega ? ` ${mega}` : ""}${chosen ? " (chosen)" : ""}`;
      // Its stronger side: Attack or Sp. Atk (its species' base stats, this form's), as fights reckon it.
      const st = statsFull(k), physicalSide = st[1] >= st[3];
      const sideText = `${physicalSide ? "Physical" : "Special"} side: ${physicalSide ? `Atk ${st[1]} · Sp. Atk ${st[3]}` : `Sp. Atk ${st[3]} · Atk ${st[1]}`}`;
      const ownTypes = new Set(typesOf(k));
      const isGood = (m) => !m.fixed && m.physical === physicalSide && ownTypes.has(m.type);
      const row = h_flex().gap(4).flex_wrap().items_center()
        .child(div().text_size(11).text_color(t.muted).mr(2).child(label))
        .children(set.map((m, i) => div().id(`mvi-${editId}-${i}`).child(chip(m)).map((el) => this.hoversMove(el, editId, m, k))))
        .child(div().ml(4).text_size(10.5).text_color(t.dim).child(sideText))
        .when(sigs.length > 0 && !editing && mega === null, (el) => el.child(div().ml(4).text_size(10.5).text_color(t.dim).child(`now and then ${sigs.join(" or ")}`)))
        .when(mega !== null && !chosen && !editing, (el) => el.child(div().ml(4).text_size(10.5).text_color(t.dim).child("its own four")))
        .when(!!slot, (el) => el.child(pill(`moves-edit-${slot}-${mega ?? "base"}`, editing ? "Done" : "Change", () => { this.editingMoves = editing ? null : editId; })));
      if (!editing) return row;
      const names = set.map((m) => m.name);
      const all = learnableOf(k);
      // Filters, as the games' TM machine: its kind (PHY, SPE) and a type (those it learns, each
      // with how many); its four first, then the strongest picks (green), then by power. (Dozens
      // to learn now: Charizard 75.) Kept for this row (`moveFilter.id`).
      const mf = this.moveFilter?.id === editId ? this.moveFilter : { id: editId, kind: "all", type: null };
      const setF = (more) => { this.moveFilter = { ...mf, ...more }; };
      const typeCount = {};
      for (const m of all) typeCount[m.type] = (typeCount[m.type] ?? 0) + 1;
      const shown = all.map((m, i) => [m, i])
        .filter(([m]) => (mf.kind === "all" || (mf.kind === "up" ? !!m.status : !m.status && (mf.kind === "phy") === !!m.physical)) && (!mf.type || m.type === mf.type))
        .sort(([a], [b]) => (names.includes(b.name) - names.includes(a.name)) || (isGood(b) - isGood(a)) || (powerOf(b.name) - powerOf(a.name)));
      const fchip = (id, label, on, click, bg = null) => div().id(id).h(18).px(6).rounded(4).flex().items_center().flex_none().text_size(10).font_semibold().cursor_pointer()
        .border_1().border_color(on ? t.foreground : "#00000000").bg(bg ?? (on ? t.selected : t.raised)).text_color(bg ? "#ffffff" : t.foreground).opacity(on || !bg ? 1 : 0.65)
        .on_click((_e, cx) => { click(); cx.notify(); }).child(label);
      return v_flex().gap(6)
        .child(row)
        // Its ability, as moves go with it (Technician, Sharpness, Iron Fist…).
        .when(!!slot && abil, (el) => el.child(div().text_size(10.5).text_color(t.muted).child(abilLine(savedPicks()[slot] ?? e, slot))))
        .child(div().text_size(10.5).text_color(t.dim).child(`Can learn ${all.length}, ${MAX_MOVES} at most (click to take or drop). Its ${physicalSide ? "PHY" : "SPE"} moves hit harder; green: that kind and its own type, the strongest. Gold: a signature move. UP: a setup move (Swords Dance: no blow, its stats up while it stays in; it uses one on its first turn against a trainer).`))
        .child(h_flex().gap(4).flex_wrap().items_center()
          .children([["all", "All"], ["phy", "PHY"], ["spe", "SPE"], ...(all.some((m) => m.status) ? [["up", "UP"]] : [])].map(([kd, label]) => fchip(`mf-kind-${editId}-${kd}`, label, mf.kind === kd, () => setF({ kind: kd }))))
          .child(div().w(6))
          .children(Object.keys(typeCount).sort((x, y) => typeCount[y] - typeCount[x]).map((ty) => fchip(`mf-type-${editId}-${ty}`, `${typeLabel(ty)} ${typeCount[ty]}`, mf.type === ty, () => setF({ type: mf.type === ty ? null : ty }), TYPE_COLOR[ty]))))
        .child(h_flex().gap(4).flex_wrap()
          .children(shown.map(([m, i]) => {
            const on = names.includes(m.name);
            return div().id(`learn-${slot}-${mega ?? "base"}-${i}`).cursor_pointer().on_click((_e, cx) => {
              const live = savedPicks()[slot];
              const cur = live ? movesFor(live, k).map((x) => x.name) : names;
              const next = on ? (cur.length > 1 ? cur.filter((n) => n !== m.name) : cur) : cur.length < MAX_MOVES ? [...cur, m.name] : cur;
              save(next);
              cx.notify();
            }).child(chip(m, on, isGood(m))).map((el) => this.hoversMove(el, editId, m, k));
          })))
        .when(chosen, (el) => el.child(h_flex().child(pill(`moves-default-${slot}-${mega ?? "base"}`, "Default: its own four", () => save(null)))));
    };
    // Its Megas (Charizard: X and Y), each a row of its own: their moves are their own to choose.
    const megas = e.form ? [] : megaForms(e.dex).map(({ kind }) => kind).filter((kind) => fighterKey(e.dex, { mega: kind }) !== key);
    return megas.length ? v_flex().gap(4).child(formRow(null)).children(megas.map((kind) => formRow(kind))) : formRow(null);
  }

  // One of its animations (sprites.js meta: idleD, walkR, sleep) on a bit of ground, 150 × 104,
  // a label under it; "Loading…" till it's in (the picker's preview, the Box).
  spriteStage(meta, key, label, t, STAGE_W = 150, STAGE_H = 104, GROUND = 88) {
    const s = meta?.[key];
    let art = null;
    if (s) {
      const sc = Math.min(meta.scale >= 2 ? 1.5 : 1, (GROUND - 8) / Math.max(1, s.box.h), (STAGE_W - 10) / Math.max(1, s.box.w));
      art = image(s.path).absolute()
        .left(STAGE_W / 2 - (s.box.x + s.box.w / 2) * sc).top(GROUND - (s.box.y + s.box.h) * sc)
        .w(s.w * sc).h(s.h * sc);
    }
    return v_flex().items_center().gap(3).flex_none()
      .child(div().relative().w(STAGE_W).h(STAGE_H).rounded(6).overflow_hidden().bg(t.background)
        .child(div().absolute().left(0).top(GROUND).w(STAGE_W).h(STAGE_H - GROUND).bg("#3f8f3a40"))
        .when(!!art, (el) => el.child(art))
        .when(!art, (el) => el.child(div().absolute().left(0).top(GROUND / 2 - 8).w(STAGE_W).text_center().text_size(11).text_color(t.muted)
          .child(meta?.error ? "Can't be had" : "Loading…").when(!meta?.error, (e2) => e2.loop("opacity", { from: 0.4, to: 1, period: 1000 })))))
      .when(!!label, (el) => el.child(div().text_size(10.5).text_color(t.muted).child(label)));
  }

  // The preview card: its idle, walk and sleep animations on a bit of ground, its line (click one
  // to preview it), the shiny look, and Choose (as a left click in the list) or ✕ (back to the card).
  renderPreview(t, cx) {
    const pv = this.preview;
    // Its Mega shown (Mega, Mega X, Mega Y: `pv.megaView`, its kind): that one's animations.
    const megas = pv.form ? [] : megaForms(pv.dex);
    const mv = pv.megaView != null && megas.some((f) => f.kind === pv.megaView) ? pv.megaView : null;
    const meta = mv != null ? this.sprites[spriteKey(dressed({ ...pv, megaKind: mv }), true)] : this.sprites[spriteKey(dressed(pv))];
    const icon = (e, size) => this.icons[entryKey(e)] === "ready" ? image(iconPath(e.dex, e.form)).size(size).flex_none() : div().size(size).flex_none();
    const isPv = (e) => e.dex === pv.dex && (e.form ?? null) === (pv.form ?? null);
    const line = this.lineOf(pv);
    // Its kind waiting in the Box (raised, agent gone), latest first: Bring out takes one.
    const onScreen = new Set(agents().map((a) => a.pane).filter(Boolean));
    const inBox = Object.entries(savedPicks()).filter(([slot, b]) => slot !== props()?.slot && !onScreen.has(slot)
      && b.dex === pv.dex && (b.form ?? null) === (pv.form ?? null) && raised(b)).reverse();
    const stage = (key, label) => this.spriteStage(meta, key, label, t);
    const button = (id, label, on, click) => div()
      .id(id).h(26).px(10).rounded(6).flex().items_center().flex_none().text_size(12).border_1()
      .border_color(on ? t.accent : t.border).bg(on ? t.selected : "#00000000")
      .text_color(t.foreground).cursor_pointer().hover((st) => st.bg(t.hover))
      .on_click(click).child(label);
    return v_flex().gap(8).p(10).rounded(8).border_1().border_color(t.accent).flex_none()
      .child(h_flex().gap(10).items_center()
        .child(v_flex().flex_1().min_w(0).gap(2)
          .child(h_flex().gap(6).items_center()
            .child(div().text_size(14).font_semibold().text_color(t.foreground).truncate().child(sparkled(`${pv.shiny ? "✨ " : ""}${fullName(pv.dex, pv.form)}`)))
            .child(div().text_size(11).text_color(t.dim).child(`${dexNo(pv.dex)} · ${regionOf(pv) ?? ""}`)))
          .child(div().text_size(11.5).text_color(t.muted).child(this.locked(pv) === "trainer" ? "Trainer mode: catch one as it walks by, or raise yours till it evolves."
            : this.locked(pv) ? "Legendary: catch one as it walks by (the day's Research gives an Azure Flute to call one), or open them all in Settings."
            : hasShiny(pv.dex, pv.form) && !pv.form && shinyUnlocked(pokedex(), pv.dex) ? "You caught a shiny one: ✨ Shiny, then Choose, and it's shiny."
            : "Preview: click another to see it, or Replace to take this one"))
          // The abilities it may have (which one, by its save slot: an Ability Capsule or Patch changes it).
          // Each one hovered: what it does (abilPanel, under the preview's head).
          .child(h_flex().gap(4).flex_wrap().items_center().text_size(11).text_color(t.dim)
            .child(div().child("Abilities:"))
            .children(speciesAbilList(pv.dex, pv.form ?? null).map((x, i) => div().id(`pv-abil-${i}`).cursor_pointer().hover((st) => st.text_color(t.foreground))
              .child(`${x.label}${i < speciesAbilList(pv.dex, pv.form ?? null).length - 1 ? " ·" : ""}`)
              .map((el2) => this.hoversAbil(el2, `pv-${i}`, x.k))))))
        // Favourites are starred here (or on the card, for the one it is).
        .child((() => {
          const on = isFavorite(favs(), pv);
          return button("preview-fav", on ? "★ Favorite" : "☆ Favorite", on, (_e, cx) => { setFavs(toggleFavorite(favs(), pv.form ? { dex: pv.dex, form: pv.form } : { dex: pv.dex })); cx.notify(); });
        })())
        .when(hasShiny(pv.dex, pv.form), (el) => el.child(button("preview-shiny", "✨ Shiny", pv.shiny, (_e, cx) => this.showPreview(pv, cx, !pv.shiny))))
        // Its Megas: each shown on asking (its animations, types, ability), again for itself.
        .children(megas.map((f) => button(`preview-mega-${f.kind || "one"}`, `◆ Mega${f.kind ? ` ${f.kind}` : ""}`, mv === f.kind, (_e, cx) => {
          pv.megaView = mv === f.kind ? null : f.kind;
          if (pv.megaView != null) this.want({ ...pv, mega: "on", megaKind: f.kind }, cx, true);
          cx.notify();
        })))
        .when(this.locked(pv), (el) => el.child(div().h(26).px(10).rounded(6).flex().items_center().flex_none().text_size(12).text_color(t.muted).border_1().border_color(t.border)
          .child("🔒 Catch one to use it")))
        // The one control that changes the agent's Pokémon: ink on paper.
        .when(!this.locked(pv), (el) => {
          const cur = this.livePick();
          const same = cur && cur.dex === pv.dex && (cur.form ?? null) === (pv.form ?? null);
          const label = this.boxing ? "Choose a new one" : same ? "Keep it" : cur?.dex ? `Replace ${cur.nick ?? nameOf(cur.dex)}` : "Choose";
          return el.child(div().id("preview-choose").h(26).px(12).rounded_full().flex().items_center().flex_none()
            .text_size(12).font_semibold().bg(t.solid).text_color(t.solid_foreground).cursor_pointer()
            .on_click(() => {
              const e = { dex: pv.dex, ...(pv.form ? { form: pv.form } : {}) };
              const shiny = pv.shiny && !pv.form;
              this.preview = null;
              this.choose(e, { ...(this.boxing ? { fresh: true } : {}), shiny });
            })
            .child(`${label}${pv.shiny && shinyUnlocked(pokedex(), pv.dex) && !pv.form ? " ✨" : ""}`));
        })
        .child(button("preview-close", "✕", false, (_e, cx) => { this.preview = null; cx.notify(); })))
      .when(inBox.length > 0, (el) => el.child(v_flex().gap(4)
        .child(div().text_size(11).text_color(t.muted).child(`In the Box (${inBox.length})`))
        // Each one there as the Box shows it: Alpha, shiny, its name, hearts, nature, jobs, what it
        // holds and the ball it was caught in.
        // (The best 3: with many of a kind it ran the picker's grid and search off the dialog.)
        .when(inBox.length > PREVIEW_BOX, (e2) => e2.child(div().text_size(10.5).text_color(t.dim).child(`The first ${PREVIEW_BOX} shown; the rest in the Box (search ${nameOf(this.preview.dex)})`)))
        .children(inBox.slice(0, PREVIEW_BOX).map(([slot, b]) => h_flex().gap(6).items_center().h(26)
          .when(!!b.alpha, (el) => el.child(div().h(16).px(4).rounded(4).flex().items_center().flex_none()
            .bg(ALPHA_RED).text_size(10).font_bold().text_color("#ffffff").child("α Alpha")))
          .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground)
            .child(sparkled([`${b.shiny ? "✨ " : ""}${nameFor(b)}`, `♥ ${heartsText(friendOf(b))}`, natureOf(b)?.name, `${allJobs(b)} jobs`].filter(Boolean).join(" · "))))
          .when(!!b.held, (el) => el.child(this.itemMark(b.held, 18)))
          .when(!!b.caught, (el) => el.child(this.itemMark(b.ball ?? "poke-ball", 16)))
          .child(button(`bring-${slot}`, "Bring out", false, () => { this.preview = null; this.choose(pv, { slot }); }))))))
      .child(h_flex().gap(8).items_start()
        .child(stage("idleD", "Standing"))
        .child(stage("walkR", "Walking"))
        .child(stage("sleep", "Asleep")))
      // Its Mega shown: its types and its own ability.
      .when(mv != null, (el) => el.child(((k) => h_flex().gap(6).items_center().flex_wrap()
        .child(div().text_size(11.5).font_semibold().text_color(t.foreground).child(`Mega ${nameOf(pv.dex)}${mv ? ` ${mv}` : ""}`))
        .children(typesOf(k).map((ty) => div().flex_none().h(15).px(5).rounded(4).flex().items_center().bg(TYPE_COLOR[ty]).text_size(9.5).font_bold().text_color(typeText(ty)).child(typeLabel(ty))))
        .when(!!megaAbility(k), (e2) => e2.child(div().text_size(11).text_color(t.muted).child(((ab) => `${abilityName(ab)}: ${abilityText(ab)}${works(ab) ? "" : " (No effect here.)"}`)(megaAbility(k))))))(fighterKey(pv.dex, { mega: mv }))))
      .child(this.moveRow(pv, t))
      .when(line.length > 1, (el) => el.child(
        h_flex().gap(4).items_center().overflow_hidden()
          .children(line.flatMap((st, i) => [
            ...(i ? [div().text_size(12).text_color(t.dim).px(2).child("›")] : []),
            ...st.map((e) => v_flex()
              .id(`pv-evo-${entryKey(e)}`).items_center().flex_none().rounded(6).px(2).py(1)
              .border_1().border_color(isPv(e) ? t.accent : "#00000000").bg(isPv(e) ? t.selected : "#00000000")
              .cursor_pointer().hover((s2) => s2.bg(t.hover))
              .on_click((_e, cx) => { if (!isPv(e)) this.showPreview(e, cx, pv.shiny); })
              .child(icon(e, 30))
              .map((el2) => this.hovers(el2, "pv", e))),
          ])),
      ));
  }

  // The Bag, for this Pokémon: Berries (a heart), Rare Candy (evolve now) and the stones it can
  // take. What does nothing for it now is greyed out.
  renderBagRow(cur, t) {
    const b = bag();
    const slot = props()?.slot;
    const night = isNight();
    const mine = new Set(evolveNeeds(cur).flatMap((n) => n.ways).filter((w) => w.startsWith("stone:")).map((w) => `${w.slice(6)}-stone`));
    const ids = ["berry", "sitrus-berry", "revive", "max-revive", "rare-candy", ...STONES.map((k) => `${k}-stone`).filter((id) => mine.has(id)), ...HELD_IDS].filter((id) => b.items[id]);
    // Wraps onto a second line when there are many (a long Bag ran past the card's edge).
    return h_flex().flex_wrap().w_full().gap(6).items_center().flex_none()
      // What it holds: click to take it back into the Bag.
      .when(!!cur.held, (el) => el.child(div()
        .id("take-held").h(24).px(8).rounded(6).flex().items_center().flex_none().text_size(11.5).border_1()
        .border_color(t.accent).text_color(t.foreground).cursor_pointer().hover((st) => st.bg(t.hover)).gap(4)
        .on_click((_e, cx) => { if (takeFrom(slot)) cx.notify(); })
        .child("Holds").child(this.itemMark(cur.held, 16)).child(`${ITEMS[cur.held].name} · take`)))
      .child(div().text_size(11.5).text_color(t.muted).mr(2).child("Bag"))
      .when(!ids.length, (el) => el.child(div().text_size(11).text_color(t.dim)
        .child("Nothing for it yet. Idle Pokémon find Berries and stones; a long job earns a Rare Candy.")))
      .children(ids.map((id) => {
        const use = itemUse(cur, slot, id, { night, day: dayOf(Date.now()), hpOf });
        return div()
          .id(`use-${id}`).h(24).px(8).rounded(6).flex().items_center().flex_none().gap(4).text_size(11.5).border_1()
          .border_color(t.border).text_color(use ? t.foreground : t.dim)
          .when(!!use, (el) => el.cursor_pointer().hover((st) => st.bg(t.hover)).on_click((_e, cx) => {
            useOn(slot, id);
            this.fetchIcons(cx);
            cx.notify();
          }))
          .child(this.itemMark(id, 16)).child(`${ITEMS[id].name} ×${b.items[id]}`); // (its art, as the Shop's: the emoji read poorly)
      }));
  }

  renderPicker(cx) {
    const t = theme();
    const p = props() ?? {};
    const all = searchEntries(this.filter, Infinity, this.searchOnly()).entries; // every match: scroll to browse them all
    const narrowed = !!(this.filter.trim() || this.only.region || this.only.mega || this.only.fav || this.only.legend || this.only.box || this.only.types);
    const favKeys = favs();
    const dexNow = pokedex();
    // Read here, not in the list's renderer: shared state read in there (Herdr's layout pass)
    // left the whole grid blank.
    const legendsOpen = settingsNow().legendsOpen;
    const lockedHere = (e) => isLocked(e.dex, dexNow, legendsOpen); // (a legendary's forms with it)
    const activeFilters = [this.only.fav, this.only.box, this.only.mega, this.only.legend, this.only.region].filter(Boolean).length + (this.only.types?.length ?? 0);
    // A small toggle: the filter row's chips.
    const chip = (id, label, on, flip) => div()
      .id(id).h(22).px(6).rounded(5).flex().items_center().flex_none().text_size(11).border_1()
      .border_color(on ? t.accent : t.border)
      .bg(on ? t.selected : "#00000000")
      .text_color(on ? t.foreground : t.muted).cursor_pointer().hover((st) => st.bg(t.hover))
      .on_click((_e, cx) => { flip(); this.fetchIcons(cx); cx.notify(); })
      .child(sparkled(label));
    const cur = this.livePick();
    const onScreen = new Set(agents().map((a) => a.pane).filter(Boolean));
    const waiting = waitingNow().filter((x) => x.slot !== p.slot);
    // Two tabs: Choose (the search, its filters, the grid, a preview, the Box's row) and This one
    // (its card, moves, Bag, Mega), each with the room (its card grew and pushed the grid out).
    const tab = this.preview || !cur?.dex ? "choose" : this.pickTab ?? "choose";
    const tabChip = (id, label, on, click) => div().id(id).h(26).px(12).rounded(6).flex().items_center().text_size(12).border_1()
      .border_color(on ? t.accent : t.border).bg(on ? t.selected : "#00000000").text_color(t.foreground).cursor_pointer().hover((st) => st.bg(t.hover))
      .on_click((_e, cx) => { click(); cx.notify(); }).child(label);
    return v_flex()
      .id("pokemon-picker")
      .size_full()
      .min_h(0)
      .p(18)
      .gap(12)
      .bg(t.popover)
      .child(
        h_flex().items_center().justify_between()
          .child(
            v_flex().min_w(0).gap(2)
              .child(div().text_size(15).font_semibold().text_color(t.foreground).child("Choose a Pokémon"))
              .child(div().text_size(11.5).text_color(t.muted).truncate().child(this.boxing ? `${nameFor(cur ?? {})} goes to the Box: pick a new one (1 in ${charmOdds()} shiny)`
                : settingsNow().trainer ? `for ${p.tag ?? "this agent"} · Trainer mode: the ones you caught` : `for ${p.tag ?? "this agent"}`)),
          )
          .child(
            h_flex().gap(10).items_center().flex_none()
              // Any Pokémon (of those the search shows), preferring one nobody else on screen has.
              .child(div()
                .id("pick-random").h(26).px(10).rounded(6).flex().items_center().text_size(12).border_1()
                .border_color(t.border).text_color(t.foreground).cursor_pointer().hover((st) => st.bg(t.hover))
                .on_click((_e, cx) => this.chooseRandom(all, cx))
                .child(narrowed ? "🎲 Random match" : "🎲 Random"))
              .child(div().text_size(11).text_color(t.dim).child("Esc")),
          ),
      )
      .when(!!cur?.dex, (el) => el.child(h_flex().gap(6).items_center().flex_none()
        .child(tabChip("pick-tab-choose", "Choose", tab === "choose", () => { this.pickTab = "choose"; }))
        .child(tabChip("pick-tab-cur", `This one: ${nameFor(cur)}`, tab === "cur", () => { this.pickTab = "cur"; this.preview = null; }))))
      .when(!!this.preview, (el) => el.child(this.renderPreview(t, cx)))
      // (While the filters are open, the card shrinks to one line and the Box row goes, for the
      // list's room; the Box row goes while a search or a filter narrows it too: then you're
      // looking for a kind.)
      // (Its moves being changed: the card takes half the room and scrolls, as the Box's: their
      // whole list squeezed the grid to nothing and ran the search off the dialog.)
      // This one: its whole card, scrolling; Choose: it in a line.
      .when(!this.preview && !!cur?.dex, (el) => el.child(tab === "cur" ? div().id("pick-current").flex_1().min_h(0).overflow_y_scrollbar().child(this.renderCurrent(cur, t)) : this.renderCurrentLine(cur, t)))
      // Waiting in the Box (raised, their agents gone), latest first: one click brings one out
      // here, whatever its kind (else only found by its species' preview).
      .when(tab === "choose" && !this.preview && !this.boxing && !narrowed && !this.filtersOpen && waiting.length > 0, (el) => el.child(v_flex().gap(4).flex_none()
        .child(div().text_size(11.5).text_color(t.muted).child(`📤 Waiting in your Box (${waiting.length}), ★ favourites first: click one to bring it out`))
        .child(h_flex().h(66).flex_none().gap(4).items_center().overflow_hidden()
          .children(waiting.slice(0, WAIT_ROW).map(({ slot, pick: b }) => v_flex().id(`pk-box-${slot}`).w(62).h(66).flex_none().items_center().justify_center().gap(1)
            .relative().rounded(8).border_1().border_color(t.border).cursor_pointer().hover((st) => st.bg(t.hover).border_color(t.accent))
            .on_click(() => this.choose(b, { slot }))
            .child(this.icons[entryKey(b)] === "ready" ? image(iconPath(b.dex, b.form)).size(34).flex_none() : div().size(34).flex_none())
            .child(div().w_full().px(2).text_center().truncate().text_size(10).text_color(t.foreground).child(sparkled(`${b.shiny ? "✨" : ""}${nameFor(b)}`)))
            .child(div().text_size(9).text_color(t.muted).child(`♥ ${heartsText(friendOf(b))}`))
            .when(!!b.alpha, (e2) => e2.child(div().absolute().top(2).left(3).text_size(9).font_bold().text_color(ALPHA_RED).child("α")))
            .when(isFavorite(favKeys, b.form ? { dex: b.dex, form: b.form } : { dex: b.dex }), (e2) => e2.child(div().absolute().top(2).right(4).text_size(10).text_color(SHINY_GOLD).child("★")))
            .map((el2) => this.hovers(el2, "wait", b, slot)))) // (last: the card wraps the whole cell)
          .when(waiting.length > WAIT_ROW, (e2) => e2.child(div().id("pk-box-more").h(66).px(10).flex().items_center().flex_none().rounded(8).border_1().border_color(t.border)
            .text_size(11.5).text_color(t.muted).cursor_pointer().hover((st) => st.bg(t.hover))
            .on_click(() => { closeOverlay(p.overlay); openBag("box"); })
            .child(`+${waiting.length - WAIT_ROW} · Box →`))))))
      // Mega: Off / On / Auto (Mega while its agent works), for a Pokémon that has one.
      .when(tab === "cur" && !!megaForm(p.current?.dex) && !p.current?.form, (el) => el.child(
        h_flex().gap(6).items_center()
          .child(div().text_size(11.5).text_color(t.muted).mr(4).child("Mega"))
          .children([["off", "Off"], ["on", "Always"], ["auto", "Auto: working & battles"]].map(([mode, txt]) => div()
            .id(`mega-${mode}`).h(26).px(10).rounded(6).flex().items_center().text_size(12).border_1()
            .border_color(this.megaMode === mode ? t.accent : t.border)
            .bg(this.megaMode === mode ? t.selected : "#00000000")
            .text_color(t.foreground).cursor_pointer().hover((st) => st.bg(t.hover))
            .on_click((_e, cx) => {
              this.megaMode = mode;
              this.saveMega(p);
              cx.notify();
            })
            .child(txt))),
      ))
      // Mega X or Y, for a species with both drawn (Charizard, Mewtwo, Raichu as SpriteCollab adds them).
      .when(tab === "cur" && megaForms(p.current?.dex).length > 1 && !p.current?.form, (el) => el.child(
        h_flex().gap(6).items_center()
          .child(div().text_size(11.5).text_color(t.muted).mr(4).child("Form"))
          .children(megaForms(p.current?.dex).map(({ kind }) => {
            const on = (this.megaKind ?? megaForm(p.current?.dex).kind) === kind;
            return div()
              .id(`mega-kind-${kind}`).h(26).px(10).rounded(6).flex().items_center().text_size(12).border_1()
              .border_color(on ? t.accent : t.border)
              .bg(on ? t.selected : "#00000000")
              .text_color(t.foreground).cursor_pointer().hover((st) => st.bg(t.hover))
              .on_click((_e, cx) => {
                this.megaKind = kind;
                this.saveMega(p);
                cx.notify();
              })
              .child(`Mega ${kind}`);
          })),
      ))
      .when(tab === "choose", (el) => el.child(
        Input.new(this.input).h(34).flex_none().px(10).rounded(8).border_1().border_color(t.accent)
          .bg(t.background).text_size(12.5).text_color(t.foreground),
      ))
      // Filters: one button (how many are on), opening a panel with them all: ★, Mega, Legendary,
      // a region, and up to two types (both: Fire + Flying; a third replaces the first picked).
      .when(tab === "choose", (el) => el.child(h_flex().gap(6).items_center().flex_none()
        .child(chip("filters", `Filters${activeFilters ? ` · ${activeFilters}` : ""} ${this.filtersOpen ? "▴" : "▾"}`, this.filtersOpen || activeFilters > 0, () => { this.filtersOpen = !this.filtersOpen; }))
        .when(activeFilters > 0, (el) => el.child(chip("filters-clear", "Clear", false, () => { this.only = {}; })))
        // What's on, at a glance, when the panel is shut.
        .when(!this.filtersOpen, (el) => el.child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.muted).child([
          this.only.fav && "★", this.only.box && "Box", this.only.mega && "Mega", this.only.legend && "Legendary", this.only.region, ...(this.only.types ?? []).map(typeLabel)].filter(Boolean).join(" · "))))))
      .when(tab === "choose" && !!this.filtersOpen, (el) => el.child(v_flex().gap(6).p(8).rounded(8).bg(t.raised).flex_none()
        .child(h_flex().flex_wrap().gap(4).items_center()
          .child(chip("only-fav", favKeys.length ? `★ ${favKeys.length}` : "★", !!this.only.fav, () => { this.only = { ...this.only, fav: !this.only.fav }; }))
          .child(chip("only-box", `📦 Box ${boxKinds().length}`, !!this.only.box, () => { this.only = { ...this.only, box: !this.only.box }; }))
          .child(chip("only-mega", "Mega", !!this.only.mega, () => { this.only = { ...this.only, mega: !this.only.mega }; }))
          .child(chip("only-legend", "✦ Legendary", !!this.only.legend, () => { this.only = { ...this.only, legend: !this.only.legend }; })))
        .child(h_flex().flex_wrap().gap(4).items_center().children(REGIONS.map((r) => chip(`only-${r}`, r, this.only.region === r, () => {
          this.only = { ...this.only, region: this.only.region === r ? undefined : r };
        }))))
        .child(h_flex().flex_wrap().gap(3).items_center().children(TYPES.map((ty) => {
          const picked = this.only.types ?? [], on = picked.includes(ty);
          return div().id(`only-type-${ty}`).h(20).px(7).rounded(10).flex().items_center().flex_none().text_size(10.5).font_semibold()
            .bg(TYPE_COLOR[ty]).text_color(typeText(ty)).opacity(on || !picked.length ? 1 : 0.45)
            .border_1().border_color(on ? t.foreground : "#00000000").cursor_pointer()
            .on_click((_e, cx) => {
              const types = on ? picked.filter((x) => x !== ty) : [...picked, ty].slice(-2); // two at most
              this.only = { ...this.only, types: types.length ? types : undefined };
              this.fetchIcons(cx);
              cx.notify();
            })
            .child(typeLabel(ty));
        })))))
      // A virtual list of grid rows: only what's on screen is drawn, so all ~974 scroll smoothly.
      // It reports only the row clicked; the pointer's x says which cell.
      .when(tab === "choose", (el) => el.child(
        div().flex_1().min_h(0).relative()
          .on_mouse_move((e) => { this.pickX = e.local_position.x / zoom(); })
          .child(v_virtual_list("picks", Math.ceil(all.length / PICK_COLS), PICK_ROW, (i) => `r${i}`, (range) => {
            this.visible = all.slice(range.start * PICK_COLS, range.end * PICK_COLS);
            const rows = [];
            for (let r = range.start; r < range.end; r++) {
              // No ids or handlers on these rows or cells: the list draws them in a pass of its own,
              // and a row with an on_hover left the whole grid empty (1.6.0). Clicks come through
              // on_item_click, with the pointer's x for the column.
              rows.push(h_flex().h(PICK_ROW).gap(PICK_GAP)
                .children(all.slice(r * PICK_COLS, (r + 1) * PICK_COLS).map((e) => {
                const current = e.dex === p.current?.dex && (e.form ?? null) === (p.current?.form ?? null);
                return v_flex()
                  .relative()
                  .w(PICK_W).h(96).flex_none()
                  .items_center().justify_center().gap(2)
                  .rounded(8).border_1()
                  .border_color(current ? t.accent : "#00000000")
                  .bg(current ? t.selected : "#00000000")
                  .child(this.icons[entryKey(e)] === "ready" ? image(iconPath(e.dex, e.form)).size(48).flex_none() : div().size(48).flex_none())
                  .child(div().text_size(9.5).text_color(t.dim).child(dexNo(e.dex)))
                  // Its types, as badges in their colours.
                  .child(h_flex().gap(2).flex_none().children(entryTypes(e).map((ty) => div().h(11).px(3).rounded(3).flex().items_center()
                    .bg(TYPE_COLOR[ty]).text_size(7.5).font_bold().text_color(typeText(ty)).child(typeLabel(ty)))))
                  .child(div().w_full().px(2).text_center().truncate().text_size(11).text_color(t.foreground).child(fullName(e.dex, e.form)))
                  .when(isFavorite(favKeys, e), (el) => el.child(div().absolute().top(4).right(6).text_size(12).text_color("#f2c94c").child("★")))
                  .when(lockedHere(e), (el) => el.opacity(0.4).child(div().absolute().top(4).left(6).text_size(11).child("🔒")))
                  .when(!lockedHere(e) && !e.form && shinyUnlocked(dexNow, e.dex), (el) => el.child(div().absolute().top(4).left(6).text_size(11).text_color(SHINY_GOLD).child("✨")));
              })));
            }
            return rows;
          }).size_full().cursor_pointer()
          // A click (or a right-click): a preview of that one (how it stands, walks and sleeps) in the card's place.
          .on_item_secondary_click((key, _e, cx) => {
            const col = Math.floor(this.pickX / (PICK_W + PICK_GAP));
            const e = all[Number(key.slice(1)) * PICK_COLS + col];
            if (col >= 0 && col < PICK_COLS && e) this.showPreview(e, cx);
          })
          .on_item_click((key, cx) => {
            const col = Math.floor(this.pickX / (PICK_W + PICK_GAP));
            const e = all[Number(key.slice(1)) * PICK_COLS + col];
            if (!(col >= 0 && col < PICK_COLS && e)) return;
            this.showPreview(e, cx); // a click previews it; Replace there chooses it
          }))
          .child(Scrollbar.vertical("picks").absolute().inset_0()),
      ))
      .when(tab === "choose" && all.length === 0, (el) => el.child(div().text_size(11.5).text_color(t.muted).child(this.only.box && !boxKinds().length ? "None waiting in your Box." : this.only.region || this.only.mega || this.only.legend || this.only.box || this.only.types ? "No Pokémon matches the search and filters." : settingsNow().trainer ? "None you caught by that name. Catch wild ones as they walk by (Trainer mode, Settings)." : "No Pokémon by that name or number.")));
  }
}
