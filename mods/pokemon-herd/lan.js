// Battle a friend, the part that needs no network. Pure.
// Two trainers each bring three of their Box; the machines swap one message each through a relay
// (ntfy.sh, a room code as the topic) and each works out the same match (winner stays) from the
// host's seed. So nothing a stranger sends is trusted: a team is clamped (clampFighter) to what the game
// itself could have made, the same on both screens, and the dice are the seed's, never the machine's.
import { sparTurns } from "./spar.js";
import { MAX_HEARTS } from "./picks.js";
import { EFFORT_PER_HEART, NATURES, isFormKey } from "./trainer.js";
import { WALKABLE, hasForm } from "./dex.js";
import { megaAbility, abilityOf, BATTLE_ITEMS } from "./abilities.js";
import { ITEMS } from "./items.js";
import { chosenOf } from "./moves.js";

export const LAN_RELAY = "https://ntfy.sh";
export const LAN_TOPIC_PREFIX = "pkmn-lan-";
export const LAN_ROOM_MS = 600000; // a room stays open ten minutes
export const LAN_STEP_MS = 30000; // each step of the handshake waits this long
export const LAN_POLL_MS = 12000; // ntfy.sh refills one request per 5 s per IP, and the office shares one
export const LAN_MAX_BYTES = 3500; // a message bigger than this is no team's
export const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
const NAME_MAX = 20, NICK_MAX = 12;

export function newCode(rnd = Math.random) {
  let c = "";
  for (let i = 0; i < 6; i++) c += CODE_CHARS[Math.min(CODE_CHARS.length - 1, Math.floor(rnd() * CODE_CHARS.length))];
  return c;
}
// What was typed (spaces and dashes dropped, any case) → the code, or null.
export function parseCode(input) {
  const c = String(input ?? "").replace(/[\s-]/g, "").toUpperCase();
  return c.length === 6 && [...c].every((ch) => CODE_CHARS.includes(ch)) ? c : null;
}
export const topicOf = (code) => LAN_TOPIC_PREFIX + String(code).toLowerCase();

// mulberry32: the seed's dice, [0,1).
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const num = (v) => typeof v === "number" && Number.isFinite(v);
const clean = (v, max) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max).trim() : "");
// A trainer's name as it's sent: no control characters, trimmed, 20 at most ("" when there's none).
export const trainerName = (v) => clean(v, NAME_MAX);
const megaKind = (key) => /^\d+m([XY]?)$/.exec(String(key))?.[1];
const walks = (d) => Number.isInteger(d) && WALKABLE.includes(d);
// A key a fighter may have: a dex number, a form's key, or a Mega's ("6mX", "3m"), a form or Mega
// only one the mod's own static data has (base-stats.js FORM_BASE: the same on every machine, not
// the Megas fetched at run time), so "25m" or "3mY" is no fighter on either screen.
const keyOk = (key) => (typeof key === "number" ? walks(key) : isFormKey(key) && (megaKind(key) === undefined || walks(parseInt(key, 10))));
const heldOk = (h) => typeof h === "string" && (Object.hasOwn(BATTLE_ITEMS, h) || Object.hasOwn(ITEMS, h));

// One of yours as it fights and as it looks: `sideOf`'s fields (main.js) and what's needed to draw it.
export function fighterOf(pick, key, side) {
  const kind = megaKind(key);
  const look = { dex: pick?.dex, ...(pick?.form ? { form: pick.form } : {}), ...(pick?.shiny ? { shiny: true } : {}), ...(pick?.gender ? { gender: pick.gender } : {}), ...(pick?.nick ? { nick: pick.nick } : {}), ...(side?.alpha ? { alpha: true } : {}), ...(side?.shadow ? { shadow: true } : {}), ...(side?.size !== undefined ? { size: side.size } : {}), ...(kind !== undefined ? { mega: kind } : {}) };
  return { side: { key, alpha: !!side?.alpha, shadow: !!side?.shadow, hearts: side?.hearts, size: side?.size, effort: side?.effort, nature: side?.nature, moves: side?.moves, ab: side?.ab, megaAb: side?.megaAb, held: side?.held, nfe: !!side?.nfe, ...(pick?.gender ? { gender: pick.gender } : {}) }, look };
}

// What a stranger's fighter may be: its numbers inside the game's, what's unknown dropped, its
// Mega ability the game's own. A pure function of its input (both screens must agree), and clamping
// what's already clamped changes nothing. null when it isn't a fighter at all.
export function clampFighter(f) {
  const s = f?.side, l = f?.look;
  if (!s || typeof s !== "object" || !l || typeof l !== "object" || !keyOk(s.key) || !walks(l.dex)) return null;
  const key = s.key, kind = megaKind(key);
  const size = num(s.size) ? Math.min(1.5, Math.max(0.5, s.size)) : undefined;
  const moves = Array.isArray(s.moves) ? chosenOf(key, s.moves.filter((n) => typeof n === "string")) : null;
  // Its ability: one of its kind's slots (its form's own: the key's, else its look's; or its Mega's),
  // else its first slot's (no Drizzle or Neutralizing Gas on a Charizard by a stranger's word).
  const dex = parseInt(key, 10), fAt = typeof key === "string" ? key.indexOf("f") : -1;
  const form = fAt > 0 ? key.slice(fAt + 1) : l.dex === dex && typeof l.form === "string" ? l.form : null;
  const slotAbs = [0, 1, 2].map((abil) => abilityOf({ dex, form, abil }));
  const side = {
    key, alpha: s.alpha === true, shadow: s.shadow === true,
    hearts: num(s.hearts) ? Math.min(MAX_HEARTS, Math.max(0, Math.floor(s.hearts))) : 0,
    ...(size !== undefined ? { size } : {}),
    effort: num(s.effort) ? Math.min(1 + 5 * EFFORT_PER_HEART, Math.max(1, s.effort)) : 1,
    ...(typeof s.nature === "string" && Object.hasOwn(NATURES, s.nature) ? { nature: s.nature } : {}),
    moves: moves ? moves.map((m) => m.name) : null,
    ab: typeof s.ab === "string" && s.ab && (slotAbs.includes(s.ab) || s.ab === megaAbility(key)) ? s.ab : slotAbs[0],
    megaAb: megaAbility(key),
    ...(heldOk(s.held) ? { held: s.held } : {}),
    nfe: s.nfe === true,
    ...(l.gender === "m" || l.gender === "f" ? { gender: l.gender } : {}), // (its gender as it looks: Cute Charm)
  };
  const nick = clean(l.nick, NICK_MAX);
  const look = {
    dex: l.dex,
    ...(typeof l.form === "string" && /^[\w-]{1,12}$/.test(l.form) ? { form: l.form } : {}),
    ...(l.shiny === true ? { shiny: true } : {}),
    ...(l.gender === "m" || l.gender === "f" ? { gender: l.gender } : {}),
    ...(nick ? { nick } : {}),
    ...(side.alpha ? { alpha: true } : {}),
    ...(side.shadow ? { shadow: true } : {}),
    ...(size !== undefined ? { size } : {}),
    ...(kind !== undefined ? { mega: kind } : {}),
  };
  return { side, look };
}

// Its size in bytes; Infinity for text that isn't valid (a lone surrogate throws), so it's refused.
const textBytes = (t) => { try { return encodeURIComponent(t).replace(/%../g, "x").length; } catch { return Infinity; } };
export const encodeMsg = (msg) => JSON.stringify(msg);
// A relay message → { lan, k, … } with its team clamped, or null for anything that isn't one.
export function decodeMsg(text) {
  if (typeof text !== "string" || textBytes(text) > LAN_MAX_BYTES) return null;
  let m;
  try { m = JSON.parse(text); } catch { return null; }
  if (!m || typeof m !== "object" || m.lan !== 1) return null;
  if (m.k === "cancel") return { lan: 1, k: "cancel" };
  if (m.k !== "host" && m.k !== "guest") return null;
  if (!Array.isArray(m.team) || m.team.length !== 3) return null;
  const team = m.team.map(clampFighter);
  if (team.includes(null)) return null;
  const name = clean(m.name, NAME_MAX), ver = clean(m.ver, 16);
  if (!name) return null;
  if (m.k === "host") {
    if (!num(m.seed)) return null;
    return { lan: 1, k: "host", ver, at: num(m.at) ? m.at : 0, name, team, seed: m.seed >>> 0 };
  }
  const id = clean(m.id, 32);
  return id ? { lan: 1, k: "guest", ver, name, team, id } : null;
}

// Winner stays. Each side's first comes out; each meeting is fought till one faints (at most
// LAN_MAX_TURNS rounds: then the one with less health left goes, an exact tie the guest's). The
// one that goes is followed by its side's next, fresh; the one that won stays with the health it
// has left (only that: its status, stages and lock start again, its entry ability fires again, as
// in the games). Both down at once: both go. The side out of its three first loses (out together:
// the guest's counts as out first, the same fixed rule). Meeting i's dice are the seed's (+i), the
// host side a. → { meetings: [{ h, g, result }] (h, g: each side's index; result: sparTurns' with
// its winner as here), winner: "host"|"guest", left: the winner's still standing, 1–3 }.
// Same inputs, same match, on both screens.
export const LAN_MAX_TURNS = 50;
export function lanMatch(hostTeam, guestTeam, seed) {
  const meetings = [];
  let h = 0, g = 0, hpH = 1, hpG = 1, stay = {};
  for (let i = 0; h < hostTeam.length && g < guestTeam.length; i++) {
    // (The one still out keeps all it had, stages, status, lock, till it leaves; its Intimidate isn't again.)
    const { stay: left, ...r } = sparTurns(hostTeam[h].side, guestTeam[g].side, rng((seed + i) >>> 0), (m) => m, null, { hp: { a: hpH, b: hpG }, rounds: LAN_MAX_TURNS, stay });
    const winner = r.hp.a > r.hp.b ? "a" : r.hp.b > r.hp.a ? "b" : "a";
    meetings.push({ h, g, result: { ...r, winner } });
    const stayHp = r.hp[winner];
    stay = { ...(left.wx ? { wx: left.wx } : {}), ...(left.terrain ? { terrain: left.terrain } : {}), ...(left.hz ? { hz: left.hz } : {}) }; // (the battle's weather, Rain Dance's or Drizzle's, and terrain, their turns left: on the field, whoever's out; Toxic Debris' poison on a side)
    if (winner === "a") { g++; hpG = 1; if (stayHp > 0) { hpH = stayHp; stay.a = left.a; } else { h++; hpH = 1; } }
    else { h++; hpH = 1; if (stayHp > 0) { hpG = stayHp; stay.b = left.b; } else { g++; hpG = 1; } }
  }
  const hostWon = g >= guestTeam.length;
  return { meetings, winner: hostWon ? "host" : "guest", left: hostWon ? Math.max(1, hostTeam.length - h) : guestTeam.length - g };
}

// Matches won and lost, by the other trainer's name: { [name]: { w, l } }.
const MAX_NAMES = 100;
const own = (records, name) => (records && typeof records === "object" && Object.hasOwn(records, name) ? records[name] : null);
export function withLanResult(records, name, won) {
  const r = own(records, name) ?? {};
  const next = { w: (r.w ?? 0) + (won ? 1 : 0), l: (r.l ?? 0) + (won ? 0 : 1) };
  // By entries, not assignment: a name like "__proto__" is an ordinary key. The latest last.
  const kept = Object.entries(records && typeof records === "object" ? records : {}).filter(([k]) => k !== name);
  return Object.fromEntries([...kept, [name, next]].slice(-MAX_NAMES));
}
export const lanRecordOf = (records, name) => [own(records, name)?.w ?? 0, own(records, name)?.l ?? 0];

// ---- on the strip (main.js): its line, a stranger's look drawn, the match as each screen plays it
export const LAN_SAY_MS = 8000; // the result stays on the strip this long
// Both screens start the match together: LAN_START_MS after the relay took the guest message (its
// own clock, which both sides read off it), each having loaded its sprites by then. `time`: that
// server time in seconds (0 unknown: from now). One whose strip is busy then starts once it's free.
export const LAN_START_MS = 15000;
export const lanStartAt = (time, now) => (Number.isFinite(time) && time > 0 ? time * 1000 + LAN_START_MS : now + LAN_START_MS);
export const LAN_NOBODY = "No one came in 10 minutes";
const ERROR_TEXT = {
  RoomMissing: "No room with that code", RoomTaken: "Someone's already in that room", RoomCancelled: "That room was closed",
  RelayBusy: "The relay is busy, try again later", RelayTimeout: "Lost touch with the other side",
};
// What went wrong (lan-relay.js's errors, by name: that file imports this one) → the strip's words.
// Anything else (the network gone, the relay answering 500) is as good as lost touch.
export function lanErrorText(e) {
  if (e?.name === "VersionMismatch") return `You both need the same version (you ${e.mine}, them ${e.theirs})`;
  return typeof e?.name === "string" && Object.hasOwn(ERROR_TEXT, e.name) ? ERROR_TEXT[e.name] : ERROR_TEXT.RelayTimeout;
}

// The room as the strip says it: { text, act } (act: the word to click, or null), or null for none.
// The code only once the host message is up: a friend typing it sooner finds no room. `held.raid`:
// a raid holds the match back (its boss has the middle of the strip).
export function lanLine(room, held = {}) {
  switch (room?.phase) {
    case "open": return { text: room.posted ? `Waiting · ${room.code}` : "Opening room…", act: "Cancel" };
    case "joining": return { text: `Joining ${room.code}…`, act: null };
    case "error": return { text: String(room.error ?? ERROR_TEXT.RelayTimeout), act: "OK" };
    case "matched": {
      if (held?.raid) return { text: "Waiting for the raid…", act: null };
      const left = Number.isFinite(room.startAt) && Number.isFinite(held?.now) ? Math.ceil((room.startAt - held.now) / 1000) : 0;
      return { text: `Battling ${room.opp?.name ?? "your friend"}${left > 0 ? ` in ${left}s` : ""}…`, act: null };
    }
    case "playing": return null; // (nothing over the fight: their names say whose, the moves need the room)
    case "done": return room.result ? { text: String(room.result), act: null } : null;
    default: return null;
  }
}

// A fighter's look → a pick the strip can draw. A form its species doesn't have (a stranger's
// look.form is any short word, "__proto__" too) draws as its plain sprite; its Mega on when it
// fights as one, never by its agent's status (it has none).
export function lanPick(look) {
  const dex = look?.dex;
  const form = typeof look?.form === "string" && hasForm(dex, look.form) ? look.form : null;
  const mega = !form && typeof look?.mega === "string";
  return {
    dex, ...(form ? { form } : {}), ...(look?.shiny === true ? { shiny: true } : {}),
    ...(look?.gender === "m" || look?.gender === "f" ? { gender: look.gender } : {}),
    ...(typeof look?.nick === "string" && look.nick ? { nick: look.nick } : {}),
    ...(look?.alpha === true ? { alpha: true } : {}), ...(look?.shadow === true ? { shadow: true } : {}),
    ...(num(look?.size) ? { size: look.size } : {}), mega: mega ? "on" : "off", ...(mega && look.mega ? { megaKind: look.mega } : {}),
  };
}

// The match a room plays: both teams as the friend's screen has them (each through decodeMsg, yours
// too), winner stays from the host's seed (the host side a), and how it went for you (`won`, and
// `left`: the winner's still standing). null when it isn't a room to play.
export function lanPlay(room) {
  if (!room?.opp || (room.role !== "host" && room.role !== "guest") || !num(room.seed)) return null;
  const host = room.role === "host", seed = room.seed >>> 0;
  const as = (k, name, team) => decodeMsg(encodeMsg({ lan: 1, k, ver: "", name: trainerName(name) || "?", team, seed, id: "x" }))?.team ?? null;
  const mine = as(room.role, room.name, room.team), theirs = as(host ? "guest" : "host", room.opp.name, room.opp.team);
  if (!mine || !theirs) return null;
  const match = host ? lanMatch(mine, theirs, seed) : lanMatch(theirs, mine, seed);
  return { mine, theirs, match, host, won: (match.winner === "host") === host, left: match.left };
}
// "You won · 2 left · vs Mai 5–3" ("Mai swept 3–0 · …" with all three standing): who won, how
// many of theirs were still standing, then your record with them (matches).
export const lanResultText = (play, opp, [w, l]) => `${play.won ? "You" : opp} ${play.left >= 3 ? "swept 3–0" : `won · ${play.left} left`} · vs ${opp} ${w}–${l}`;
