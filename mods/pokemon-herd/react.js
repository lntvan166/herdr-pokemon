import { megaForm } from "./dex.js";

// Reactions: short one-shot animations a Pokémon plays when something happens to its agent.

// Each reaction's animations, in order of preference. Sprites cut whichever of these exist.
export const REACTIONS = {
  wake: ["Wake", "Hop"],
  celebrate: ["Dance", "Hop"],
  startle: ["Hurt", "Shake"],
  charge: ["Charge", "Hop"],
  // By the season (Scenery), now and then while idle. Few sprites have the fitting animation
  // (Eat, LookUp, Shake…), so each ends in one nearly all have (Hop, Rotate, Hurt).
  sniff: ["Eat", "Nod", "Hop"], // spring: the flowers
  bask: ["Laying", "Sit", "DeepBreath", "Hop"], // summer: the sun
  lookUp: ["LookUp", "Rotate"], // autumn: the falling leaves
  shiver: ["Shake", "Cringe", "Hurt"], // winter: the cold
  spar: ["Attack", "Strike", "Swing", "Shoot", "Hop"], // two idle ones spar
  poke: ["Head", "Pull", "Double", "Attack", "Hop"], // it pokes a sleeping one awake
  dizzy: ["Tumble", "LostBalance", "Rotate", "Hurt"], // shaken about while you drag it
  special: ["SpAttack", "Shoot", "Charge", "Attack"],
  hopBack: ["Hop"], // before a battle, they hop apart // a battle's last move: it throws its type
};

// Animations cut facing left and right as well (<name>L, <name>R), so in a battle they go for
// each other instead of bobbing at the viewer.
export const FACING = ["Attack", "Strike", "Swing", "Shoot", "SpAttack", "Charge", "Double", "Head", "Pull", "Hurt", "Shake"];

// Idle now and then, whatever the season: one of these, at random among those its sprite has
// (each about one sprite in four). Hop and Rotate, which nearly all have, only when it has none.
export const FIDGETS = ["Nod", "Sit", "LookUp", "DeepBreath", "Eat", "Twirl", "Pose", "Float", "Appeal", "TailWhip", "Lick", "Sing", "Wiggle"];
const FIDGET_FALLBACK = ["Hop", "Rotate"];

// Spring, summer, autumn, winter (scene.js's seasons): the reaction, and an icon over its head
// that says what it is about, whichever animation it got.
export const SEASON_KINDS = [
  { kind: "sniff", icon: "🌸" },
  { kind: "bask", icon: "🌻" },
  { kind: "lookUp", icon: "🍂" },
  { kind: "shiver", icon: "🥶" },
];
export const SEASON_MS = 2000; // a seasonal reaction plays its animation over again for this long

// The animation to play for a reaction, given the ones this sprite has; null: none fits.
export function reactionAnim(kind, has) {
  for (const name of REACTIONS[kind] ?? []) if (has.has(name)) return name;
  return null;
}

export const LOOK_MS = 1500; // how long it faces you
export const AWAKE_MS = 15000; // after you look at it, it stays up this long before napping again
const NO_ANIM_MS = 600; // a reaction with no fitting animation: a short stand facing you

// m.react = { anim, animUntil, until }: plays `anim` (null: stands facing you) until animUntil,
// then faces you until `until`.
function play(m, kind, now, has, msOf, look) {
  const anim = reactionAnim(kind, has);
  const animUntil = now + (anim ? msOf(anim) : NO_ANIM_MS);
  m.react = { anim, animUntil, until: animUntil + (look ? LOOK_MS : 0) };
}

// Which agent has focus now, and which one just got it (null at startup and when it leaves).
export function focusEdge(prev, list) {
  const addr = list.find((a) => a.focused)?.address ?? null;
  return { addr, react: prev !== undefined && addr !== null && addr !== prev ? addr : null };
}

// You focused its agent: it wakes up if asleep, then looks at you, and stays up a while.
export function onFocus(m, mood, now, has, msOf) {
  if (mood === "sleep") play(m, "wake", now, has, msOf, true);
  else m.react = { anim: null, animUntil: now, until: now + LOOK_MS };
  m.awakeUntil = now + AWAKE_MS;
}

// Its agent changed status: finished (celebrate, then look at you), needs you (startle),
// or got to work (charge).
export function onStatus(m, prev, next, now, has, msOf) {
  if (prev === next) return;
  if (prev === "working" && (next === "done" || next === "idle")) play(m, "celebrate", now, has, msOf, true);
  else if (next === "blocked") play(m, "startle", now, has, msOf, false);
  else if (next === "working" && (prev === "idle" || prev === "done")) play(m, "charge", now, has, msOf, false);
}

// Idle, it reacts to the season: true when it does (false: no fitting animation, it strolls on).
export function onSeason(m, season, now, has, msOf) {
  const { kind, icon } = SEASON_KINDS[season];
  const anim = reactionAnim(kind, has);
  if (!anim) return false;
  const ms = Math.max(100, msOf(anim));
  const until = now + ms * Math.ceil(SEASON_MS / ms);
  m.react = { anim, animUntil: until, until, icon };
  return true;
}

// The fidget to play: a random one of FIDGETS it has, else Hop or Rotate; null: none at all.
export function fidgetAnim(has, rnd = Math.random) {
  for (const list of [FIDGETS, FIDGET_FALLBACK]) {
    const got = list.filter((n) => has.has(n));
    if (got.length) return got[Math.floor(rnd() * got.length) % got.length];
  }
  return null;
}

// Idle, it fidgets (nods, sits, looks up, twirls…): true when it does.
// `dance` (Soda Pop): half the time it dances instead, when it can.
export function onFidget(m, now, has, msOf, rnd = Math.random, dance = false) {
  const anim = dance && has.has("Dance") && rnd() < 0.5 ? "Dance" : fidgetAnim(has, rnd);
  if (!anim) return false;
  const ms = Math.max(100, msOf(anim));
  const until = now + ms * Math.max(1, Math.ceil(1500 / ms));
  m.react = { anim, animUntil: until, until };
  return true;
}

// A Festival Ticket: it celebrates (Dance, else Hop) for about 3 s, 🎉 over its head.
export function onCelebrate(m, now, has, msOf) {
  const anim = reactionAnim("celebrate", has);
  const ms = anim ? Math.max(100, msOf(anim)) : NO_ANIM_MS;
  const until = now + ms * Math.max(1, Math.ceil(3000 / ms));
  m.react = { anim, animUntil: until, until, icon: "🎉" };
}

// Idle this long and it falls asleep: sooner at night.
export const sleepAfter = (night) => (night > 0.5 ? 60000 : 180000);

// Asleep, unless you looked at it recently.
export const effectiveMood = (mood, m, now) => (mood === "sleep" && now < (m.awakeUntil ?? 0) ? "idle" : mood);

// Which sprite to show: a reaction, walking, facing you (done), turned to you on hover, asleep, standing.
export function pose(m, mood, now, hovered, side) {
  const r = m.react;
  if (r && now < r.until) {
    const st = r.seq ? stepAt(r, now) : r.anim && now < r.animUntil ? r : null;
    if (st?.anim) return r.face ? { sprite: "react", anim: st.anim, face: r.face } : { sprite: "react", anim: st.anim };
    return { sprite: r.face === "r" ? "idleR" : r.face === "l" ? "idleL" : "idleD" };
  }
  if (m.moving) return { sprite: m.dir === "r" ? "walkR" : "walkL" };
  if (mood === "done") return { sprite: "idleD" };
  if (hovered) return { sprite: side === "r" ? "idleR" : "idleL" };
  if (mood === "sleep") return { sprite: "sleep" };
  return { sprite: m.dir === "r" ? "idleR" : "idleL" };
}

// A battle's step playing now, or undefined (between its moves it stands facing the other).
const stepAt = (r, now) => r.seq.find((s) => now >= s.at && now < s.until);
// The last blow that landed on it (a step with `blow` begun at most `ms` ago), or null.
export function blowOn(m, now, ms = 700) {
  const r = m.react;
  if (!r?.seq) return null;
  let last = null;
  for (const s of r.seq) if (s.blow && now >= s.at && now < s.at + ms) last = s;
  return last;
}

// The icon over its head now: the step's (💢 hit, 💥 knocked back), else the reaction's.
export function reactIcon(m, now) {
  const r = m.react;
  if (!r || now >= r.until) return null;
  return (r.seq && stepAt(r, now)?.icon) || r.icon || null;
}

// A battle (sparring, teasing, dropping one on another): each strikes once, the other flinching
// as the blow lands, then one of them (at random) lets loose its special move: SpAttack, Shoot or
// Charge facing the other, and its type's icon (`shot`) flies across and knocks the other back
// (💥). `A`, `B`: { has, msOf, icon, move? } for a and b (`move`: its special move against the
// other, { type, eff, blue? }, for fx.js). Both face each other throughout. A step where a blow
// lands has `blow`: "strike" or "special" (the target is knocked back, fx.js knockOf).
// Sets a.react and b.react ({ seq, until, face, shot? }) and lastSpar; returns when it's over.
// `at`: { ax, bx, back } when they first hop back to ax and bx (battleSpots), taking `back` ms
// (a Hop, if it has one), the battle starting after.
export function battle(a, b, A, B, now, rnd = Math.random, at = null) {
  const len = (S, anim, min) => (anim ? Math.max(min, S.msOf(anim)) : NO_ANIM_MS);
  const seq = { a: [], b: [] };
  const [ax, bx] = at ? [at.ax, at.bx] : [a.x, b.x];
  let t = now;
  if (at?.back) {
    seq.a.push({ at: now, until: now + at.back, anim: reactionAnim("hopBack", A.has) });
    seq.b.push({ at: now, until: now + at.back, anim: reactionAnim("hopBack", B.has) });
    t += at.back + 100;
  }
  const strike = (S, D, k, dk) => {
    const anim = reactionAnim("spar", S.has);
    const d = len(S, anim, 500);
    seq[k].push({ at: t, until: t + d, anim });
    const hurt = reactionAnim("startle", D.has);
    const hit = t + Math.round(d * 0.5);
    const hd = len(D, hurt, 400);
    seq[dk].push({ at: hit, until: hit + hd, anim: hurt, blow: "strike" });
    t = Math.max(t + d, hit + hd) + 150;
  };
  strike(A, B, "a", "b");
  strike(B, A, "b", "a");
  const aWins = rnd() < 0.5;
  const [W, L, wk, lk, wx, lx] = aWins ? [A, B, "a", "b", ax, bx] : [B, A, "b", "a", bx, ax];
  const sp = reactionAnim("special", W.has);
  const sd = len(W, sp, 700);
  seq[wk].push({ at: t, until: t + sd, anim: sp });
  const shot = { at: t + Math.round(sd * 0.4), until: t + Math.round(sd * 0.4) + 450, from: wx, to: lx, icon: W.icon, ...(W.move ? { move: W.move } : {}) };
  const hurt = reactionAnim("startle", L.has);
  const hd = len(L, hurt, 600);
  seq[lk].push({ at: shot.until, until: shot.until + hd, anim: hurt, blow: "special", eff: W.move?.eff ?? 1 });
  const end = Math.max(t + sd, shot.until + hd) + 300;
  a.dir = bx > ax ? "r" : "l";
  b.dir = ax > bx ? "r" : "l";
  a.react = { seq: seq.a, until: end, face: a.dir, ...(aWins ? { shot } : {}) };
  b.react = { seq: seq.b, until: end, face: b.dir, ...(aWins ? {} : { shot }) };
  a.lastSpar = b.lastSpar = now;
  return end;
}

// Sparring as a real battle (spar.js sparTurns: `fight` { turns, winner }): turn by turn, the one
// moving plays its attack (rushing in: a strike; firing: its special), its move flies (`shots`,
// one per turn, for fx.js), and the other flinches as it lands (a `blow` step carrying the move,
// the damage and the health it's left with; a miss: no flinch). Then the winner celebrates (🎉,
// `result: "win"`) and the loser sits dizzy (💫). Sets a.react and b.react ({ seq, until, face,
// shots, sts: its main status as it changes, { at, status } }) and lastSpar; returns when it's over. `at`: as battle().
export const DUEL_FLY = 420; // a move's flight, launch to landing
// How long a note stays up ("It's burned!", "It flinched!").
export const NOTE_MS = 1100;
const MAIN_STATUS = ["slp", "par", "brn", "psn", "frz"]; // (confusion isn't one: no tag)
export function duel(a, b, A, B, now, fight, at = null) {
  const len = (S, anim, min) => (anim ? Math.max(min, S.msOf(anim)) : NO_ANIM_MS);
  const seq = { a: [], b: [] }, shots = { a: [], b: [] };
  const pos = at ? { a: at.ax, b: at.bx } : { a: a.x, b: b.x };
  const side = { a: A, b: B };
  let t = now;
  // Each one's main status through it (SLP, PAR…: its tag over it), from how it came in: `sts` { at, status } as it changes.
  const cur = { a: fight.statusStart?.a ?? null, b: fight.statusStart?.b ?? null }, sts = { a: [], b: [] };
  // How each is drawn as its form changes (spar.js turn `looks`: Stance Change as it moves, Disguise as
  // the blow lands, Zen Mode as the round ends): `looks` { at, look } (main.js m.sparLook).
  const looks = { a: [], b: [] };
  const lookAt = (tn, when, at) => { for (const x of tn.looks ?? []) if (x.when === when) looks[x.k].push({ at, look: x.look }); };
  const statusTo = (k, s, when) => { if (cur[k] !== s) { cur[k] = s; sts[k].push({ at: when, status: s }); } };
  const given = (k, e, when) => { if (MAIN_STATUS.includes(e)) statusTo(k, e, when); };
  if (at?.back) {
    seq.a.push({ at: now, until: now + at.back, anim: reactionAnim("hopBack", A.has) });
    seq.b.push({ at: now, until: now + at.back, anim: reactionAnim("hopBack", B.has) });
    t += at.back + 100;
  }
  for (const tn of fight.turns) {
    const k = tn.by, dk = k === "a" ? "b" : "a", S = side[k], D = side[dk];
    // Leftovers at the round's end (spar.js `left`: each one's health after): its words, its bar.
    // (And what the round's end did before: Shed Skin's cure, Perish Body's count run out: spar.js `ends`.)
    const leftNotes = () => {
      lookAt(tn, "end", t);
      for (const x of tn.ends ?? []) { seq[x.k].push({ at: t, until: t + NOTE_MS, anim: null, note: ["effect", x.e], ...(x.hp !== undefined ? { hp: x.hp } : {}) }); if (x.e === "cured") statusTo(x.k, null, t); given(x.k, x.e, t); t += NOTE_MS + 100; } // (a Flame Orb's burn: its tag)
      if (!tn.left) return; for (const [kk, h] of Object.entries(tn.left)) seq[kk].push({ at: t, until: t + NOTE_MS, anim: null, note: ["recoil", "Leftovers"], hp: h }); t += NOTE_MS + 100; };
    // It woke up (asleep before): said first, then its turn.
    if (tn.woke) { seq[k].push({ at: t, until: t + NOTE_MS, anim: null, note: ["skip", "wake"] }); statusTo(k, null, t); t += NOTE_MS + 100; }
    if (tn.thaw) { seq[k].push({ at: t, until: t + NOTE_MS, anim: null, note: ["skip", "thaw"] }); statusTo(k, null, t); t += NOTE_MS + 100; }
    if (tn.snap) { seq[k].push({ at: t, until: t + NOTE_MS, anim: null, note: ["skip", "snap"] }); t += NOTE_MS + 100; }
    lookAt(tn, "move", t);
    // It can't move (paralysed, frozen, flinched, resting, hurt in its confusion: its health then): a shudder and the game's words.
    if (tn.skip) {
      // (A two-turn move's charging turn: it gathers power, the games' words: "It took in sunlight!".)
      const charging = tn.skip === "charge";
      seq[k].push({ at: t, until: t + NOTE_MS, anim: charging ? reactionAnim("special", S.has) : reactionAnim("startle", S.has), note: charging ? ["charge", tn.charge] : ["skip", tn.skip], ...(tn.hp !== undefined ? { hp: tn.hp } : {}) });
      t += NOTE_MS + 200;
      leftNotes();
      continue;
    }
    // A move that failed (Fake Out past its first turn, Dream Eater on one awake: spar.js `failed`):
    // a shudder and the games' words ("But it failed!"), no blow.
    if (tn.move.failed) {
      seq[k].push({ at: t, until: t + NOTE_MS, anim: reactionAnim("startle", S.has), note: ["fail", tn.move.failed] });
      t += NOTE_MS + 200;
      // (Into a Protect: a crash, Steel Beam's half, a self-KO all the same.)
      if (tn.recoil) { seq[k].push({ at: t, until: t + NOTE_MS, anim: reactionAnim("startle", S.has), note: ["recoil", tn.recoil.word], hp: tn.recoil.hp }); t += NOTE_MS + 100; }
      leftNotes();
      continue;
    }
    // A setup move (Swords Dance): it gathers power, and its stages rise over it; no blow.
    if (tn.move.status) {
      const sa = reactionAnim("special", S.has) ?? reactionAnim("spar", S.has);
      const sd = len(S, sa, 700);
      seq[k].push({ at: t, until: t + sd, anim: sa });
      seq[k].push({ at: t + Math.round(sd * 0.4), until: t + Math.round(sd * 0.4) + NOTE_MS, anim: null, note: ["setup", tn.move.inflict || tn.move.utility ? tn.move.name : `${tn.move.name}|${tn.setup ?? ""}`] });
      t += Math.max(sd, Math.round(sd * 0.4) + NOTE_MS) + 200;
      // One with a rule of its own (spar.js `util`): what it did ("Healed! +50%", "It started to rain!"), its health then.
      if (tn.rest) statusTo(k, "slp", t); // (Rest: asleep as it says so)
      if (tn.util) { seq[k].push({ at: t, until: t + NOTE_MS, anim: null, note: ["util", tn.util], ...(tn.heal ? { hp: tn.heal.hp } : {}) }); t += NOTE_MS + 100; }
      // A status move (Spore): what it did to the other ("It fell asleep!", "It doesn't affect it!"), or its miss.
      if (tn.move.inflict && (tn.effect || tn.move.miss)) { seq[dk].push({ at: t, until: t + NOTE_MS, anim: null, note: tn.effect ? ["effect", tn.effect] : ["effect", "missed"] }); given(dk, tn.effect, t); t += NOTE_MS + 100; }
      if (tn.effect2) { seq[dk].push({ at: t, until: t + NOTE_MS, anim: null, note: ["effect", tn.effect2] }); t += NOTE_MS + 100; } // (Poison Puppeteer's confusion)
      // Magic Bounce: back on its user (spar.js `userEffect`).
      if (tn.userEffect) { seq[k].push({ at: t, until: t + NOTE_MS, anim: null, note: ["effect", tn.userEffect] }); given(k, tn.userEffect, t); t += NOTE_MS + 100; }
      // The abilities it touched (no blow to say them with: Wonder Skin, Opportunist…; main.js names them, move.abil).
      if (tn.move.abil?.length) { seq[k].push({ at: t, until: t + NOTE_MS, anim: null, note: ["util", tn.move.abil.join(" · ")] }); t += NOTE_MS + 100; }
      // Dancer: the other dances it too, its stages up (spar.js `danced`).
      if (tn.danced) { seq[dk].push({ at: t, until: t + NOTE_MS, anim: null, note: ["setup", `Dancer|${tn.danced}`] }); t += NOTE_MS + 100; }
      leftNotes();
      continue;
    }
    const anim = reactionAnim(tn.move.physical ? "spar" : "special", S.has) ?? reactionAnim("spar", S.has);
    const d = len(S, anim, 700);
    seq[k].push({ at: t, until: t + d, anim });
    const launch = t + Math.round(d * 0.4), land = launch + DUEL_FLY;
    shots[k].push({ at: launch, until: land, from: pos[k], to: pos[dk], move: tn.move });
    lookAt(tn, "hit", land);
    const hurt = tn.move.miss ? null : reactionAnim("startle", D.has);
    const hd = len(D, hurt, 500);
    seq[dk].push({ at: land, until: land + hd, anim: hurt, blow: "special", eff: tn.move.eff ?? 1, move: tn.move, dmg: tn.dmg, hp: tn.hp });
    t = Math.max(t + d, land + hd) + 200;
    // What its move did besides ("It's paralyzed!"), then its own burn or poison hurting it.
    if (tn.self) { seq[k].push({ at: t, until: t + NOTE_MS, anim: null, note: ["self", tn.self] }); t += NOTE_MS + 100; }
    if (tn.recoil) { seq[k].push({ at: t, until: t + NOTE_MS, anim: reactionAnim("startle", S.has), note: ["recoil", tn.recoil.word], hp: tn.recoil.hp }); t += NOTE_MS + 100; }
    if (tn.drain) { seq[k].push({ at: t, until: t + NOTE_MS, anim: null, note: ["drain", tn.drain.ooze ? "ooze" : "drain"], hp: tn.drain.hp }); t += NOTE_MS + 100; }
    if (tn.effect) { seq[dk].push({ at: t, until: t + NOTE_MS, anim: null, note: ["effect", tn.effect] }); given(dk, tn.effect, t); t += NOTE_MS + 100; }
    if (tn.effect2) { seq[dk].push({ at: t, until: t + NOTE_MS, anim: null, note: ["effect", tn.effect2] }); given(dk, tn.effect2, t); t += NOTE_MS + 100; }
    // What touching it or hitting it did besides (spar.js `more`: Static on the one that hit, Poison Touch on the one hit…).
    for (const x of tn.more ?? []) { seq[x.k].push({ at: t, until: t + NOTE_MS, anim: null, note: ["effect", x.e], ...(x.hp !== undefined ? { hp: x.hp } : {}) }); given(x.k, x.e, t); t += NOTE_MS + 100; }
    if (tn.knock) { seq[dk].push({ at: t, until: t + NOTE_MS, anim: null, note: ["effect", "knock"] }); t += NOTE_MS + 100; }
    if (tn.cure) { seq[dk].push({ at: t, until: t + NOTE_MS, anim: null, note: ["effect", tn.cure] }); statusTo(dk, null, t); t += NOTE_MS + 100; }
    if (tn.fatigue) { seq[k].push({ at: t, until: t + NOTE_MS, anim: null, note: ["effect", "fatigue"] }); t += NOTE_MS + 100; }
    if (tn.tick) { seq[k].push({ at: t, until: t + NOTE_MS, anim: reactionAnim("startle", S.has), note: ["tick", tn.tick.kind], hp: tn.tick.hp }); t += NOTE_MS + 100; }
    leftNotes();
  }
  const w = fight.winner, l = w === "a" ? "b" : "a";
  seq[w].push({ at: t, until: t + 1500, anim: reactionAnim("celebrate", side[w].has), icon: "🎉", result: "win" });
  seq[l].push({ at: t, until: t + 1500, anim: null, icon: "💫", result: "lose" });
  const end = t + 1700;
  a.dir = pos.b > pos.a ? "r" : "l";
  b.dir = pos.a > pos.b ? "r" : "l";
  a.react = { seq: seq.a, until: end, face: a.dir, shots: shots.a, sts: sts.a, ...(looks.a.length ? { looks: looks.a } : {}) };
  b.react = { seq: seq.b, until: end, face: b.dir, shots: shots.b, sts: sts.b, ...(looks.b.length ? { looks: looks.b } : {}) };
  a.lastSpar = b.lastSpar = now;
  return end;
}

// Where two about to battle stand: BATTLE_GAP apart about their middle, each keeping its side,
// inside lo..hi (pushed in together at an edge). Already that far apart: where they are.
export const BATTLE_GAP = 70;
// `gap`: how far apart (fx.js fightGap: by their sizes).
export function battleSpots(ax, bx, lo, hi, gap = BATTLE_GAP) {
  if (Math.abs(ax - bx) >= gap || hi - lo < gap) return { ax, bx };
  const side = ax <= bx ? -1 : 1;
  const mid = Math.min(hi - gap / 2, Math.max(lo + gap / 2, (ax + bx) / 2));
  return { ax: mid + side * gap / 2, bx: mid - side * gap / 2 };
}

// Whether it shows its Mega form now: On always, Auto while its agent works, Off never.
export const megaShown = (pick, status) => !pick.form && !!megaForm(pick.dex) && (pick.mega === "on" || (pick.mega !== "off" && status === "working"));

// Sparring: two idle Pokémon standing still on one row, close but not on top of each other, and
// neither sparred in the last SPAR_GAP. `cands`: [{ addr, x, row, lastSpar }]. The first such
// pair, or null.
export const SPAR_GAP = 10 * 60000;
export function sparPair(cands, now, gap = SPAR_GAP) {
  const ready = cands.filter((c) => now - (c.lastSpar ?? -Infinity) >= gap);
  for (let i = 0; i < ready.length; i++) {
    for (let j = i + 1; j < ready.length; j++) {
      const [a, b] = [ready[i], ready[j]];
      const dx = Math.abs(a.x - b.x);
      if (a.row === b.row && dx >= 30 && dx <= 160) return [a, b];
    }
  }
  return null;
}

// Teasing: an idle one standing still walks over to one asleep on its row and pokes it; the
// sleeper wakes with a start and they spar. Neither may have sparred in the last SPAR_GAP.
// `cands`: [{ addr, x, row, mood, lastSpar }] (standing still, not reacting). The nearest such
// pair as [teaser, sleeper], or null.
export function teasePair(cands, now, gap = SPAR_GAP) {
  const ready = cands.filter((c) => now - (c.lastSpar ?? -Infinity) >= gap);
  let best = null;
  for (const a of ready.filter((c) => c.mood === "idle")) {
    for (const b of ready.filter((c) => c.mood === "sleep" && c.row === a.row)) {
      const d = Math.abs(a.x - b.x);
      if (!best || d < best.d) best = { d, pair: [a, b] };
    }
  }
  return best?.pair ?? null;
}

// X Attack: any two on a row will do. The attacker idle or working, the other anything but
// needing you (asleep: it gets poked awake), neither battled within `gap`. The nearest such pair
// as [attacker, other], or null.
export function attackPair(cands, now, gap) {
  const ready = cands.filter((c) => c.mood !== "blocked" && now - (c.lastSpar ?? -Infinity) >= gap);
  let best = null;
  for (const a of ready.filter((c) => c.mood === "idle" || c.mood === "working")) {
    for (const b of ready) {
      if (b === a || b.row !== a.row) continue;
      const d = Math.abs(a.x - b.x);
      if (!best || d < best.d) best = { d, pair: [a, b] };
    }
  }
  return best?.pair ?? null;
}

// Where the teaser stops: beside the sleeper on its own side (the other when that is past the
// edge), TEASE_GAP away.
export const TEASE_GAP = 40;
export function teaseSpot(x, sleeperX, lo, hi) {
  const side = x <= sleeperX ? -1 : 1;
  const spots = [side, -side].map((d) => sleeperX + d * TEASE_GAP);
  return spots.find((s) => s >= lo && s <= hi) ?? Math.min(hi, Math.max(lo, spots[0]));
}

// It got there: it turns to the sleeper and pokes it (😜); the sleeper wakes with a start (💢)
// and stays up a while. Returns when the poke is over, for the spar that follows.
export function onPoke(m, s, now, has, sHas, msOf, sMsOf) {
  m.dir = s.x > m.x ? "r" : "l";
  const anim = reactionAnim("poke", has);
  const ms = anim ? Math.max(100, msOf(anim)) : NO_ANIM_MS;
  const until = now + ms * Math.max(1, Math.ceil(800 / ms));
  m.react = { anim, animUntil: until, until, icon: "🤪" };
  s.dir = m.x > s.x ? "r" : "l";
  const wake = reactionAnim("wake", sHas);
  const wUntil = Math.max(until, now + (wake ? sMsOf(wake) : NO_ANIM_MS));
  s.react = { anim: wake, animUntil: wUntil, until: wUntil, icon: "💢" };
  s.awakeUntil = Math.max(s.awakeUntil ?? 0, now + 20000);
  return Math.max(until, wUntil);
}

// Dragged and dropped (by you). Shaken: the pointer turned back at least 4 times in the last
// 1.5 s (`flips`: when it turned). Pure.
export const SHAKE_FLIPS = 4;
export const shaken = (flips, now) => (flips ?? []).filter((t) => now - t <= 1500).length >= SHAKE_FLIPS;

// The one it was dropped on: the nearest other on its row within DROP_REACH px, or null.
// `cands`: [{ addr, x, row }].
export const DROP_REACH = 36;
export function dropTarget(cands, x, row) {
  let best = null;
  for (const c of cands) {
    const d = Math.abs(c.x - x);
    if (c.row === row && d <= DROP_REACH && (!best || d < best.d)) best = { d, c };
  }
  return best?.c ?? null;
}

// Shaken about, it reels for about 2.5 s (💫).
export function onDizzy(m, now, has, msOf) {
  const anim = reactionAnim("dizzy", has);
  const ms = anim ? Math.max(100, msOf(anim)) : NO_ANIM_MS;
  const until = now + ms * Math.max(1, Math.ceil(2500 / ms));
  m.react = { anim, animUntil: until, until, icon: "💫" };
}

// A combo: an agent's Pokémon and its sub-agent's, both working, attack together facing the same
// way, for about two seconds (⚡ over one). At most every COMBO_GAP per pair.
export const COMBO_GAP = 5 * 60000;
export function onCombo(m, dir, now, has, msOf, icon) {
  const anim = reactionAnim("spar", has);
  const ms = anim ? Math.max(100, msOf(anim)) : NO_ANIM_MS;
  const until = now + ms * Math.max(1, Math.ceil(2000 / ms));
  m.dir = dir;
  m.react = { anim, animUntil: until, until, face: dir, ...(icon ? { icon } : {}) };
  m.lastCombo = now;
}

// Asleep, it stirs now and then: wakes (its wake animation), is up a while (it strolls, reacts,
// watches visitors), then sleeps again. Each on its own clock, so they don't all wake at once:
// by day every 1.5 to 4 minutes, at night every 4 to 10; up for 10 to 30 seconds.
export const stirGap = (night, rnd = Math.random) => (night ? 4 + rnd() * 6 : 1.5 + rnd() * 2.5) * 60000;
export const stirFor = (rnd = Math.random) => (10 + rnd() * 20) * 1000;

// It's asleep and its time has come: it wakes for a while (awakeUntil, as when you look at it),
// playing its wake animation. Returns true when it stirred; schedules the next time either way.
export function onStir(m, mood, now, night, has, msOf, rnd = Math.random) {
  if (mood !== "sleep") { m.stirAt = undefined; return false; }
  if (m.stirAt === undefined) { m.stirAt = now + stirGap(night, rnd); return false; }
  if (now < m.stirAt) return false;
  m.stirAt = now + stirGap(night, rnd);
  play(m, "wake", now, has, msOf, false);
  m.awakeUntil = now + stirFor(rnd);
  return true;
}
