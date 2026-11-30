// Battle a friend, the part that needs no network. Pure.
// Two trainers each bring three of their Box; the machines swap one message each through a relay
// (ntfy.sh, a room code as the topic) and each works out the same three rounds from the host's
// seed. So nothing a stranger sends is trusted: a team is clamped (clampFighter) to what the game
// itself could have made, the same on both screens, and the dice are the seed's, never the machine's.
import { sparTurns } from "./spar.js";
import { MAX_HEARTS } from "./picks.js";
import { EFFORT_PER_HEART, NATURES, isFormKey } from "./trainer.js";
import { WALKABLE } from "./dex.js";
import { ABILITY_KEYS } from "./ability-data.js";
import { megaAbility, BATTLE_ITEMS } from "./abilities.js";
import { ITEMS } from "./items.js";
import { chosenOf } from "./moves.js";

export const LAN_RELAY = "https://ntfy.sh";
export const LAN_TOPIC_PREFIX = "pkmn-lan-";
export const LAN_ROOM_MS = 600000; // a room stays open ten minutes
export const LAN_STEP_MS = 30000; // each step of the handshake waits this long
export const LAN_POLL_MS = 5000;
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
// A key a fighter may have: a dex number, a form's key, or a Mega's ("6mX", "3m").
const keyOk = (key) => (typeof key === "number" ? walks(key) : typeof key === "string" && (isFormKey(key) || (megaKind(key) !== undefined && walks(Number(key.split("m")[0])))));
const heldOk = (h) => typeof h === "string" && (Object.hasOwn(BATTLE_ITEMS, h) || Object.hasOwn(ITEMS, h));

// One of yours as it fights and as it looks: `sideOf`'s fields (main.js) and what's needed to draw it.
export function fighterOf(pick, key, side) {
  const kind = megaKind(key);
  const look = { dex: pick?.dex, ...(pick?.form ? { form: pick.form } : {}), ...(pick?.shiny ? { shiny: true } : {}), ...(pick?.gender ? { gender: pick.gender } : {}), ...(pick?.nick ? { nick: pick.nick } : {}), ...(side?.alpha ? { alpha: true } : {}), ...(side?.shadow ? { shadow: true } : {}), ...(side?.size !== undefined ? { size: side.size } : {}), ...(kind !== undefined ? { mega: kind } : {}) };
  return { side: { key, alpha: !!side?.alpha, shadow: !!side?.shadow, hearts: side?.hearts, size: side?.size, effort: side?.effort, nature: side?.nature, moves: side?.moves, ab: side?.ab, megaAb: side?.megaAb, held: side?.held, nfe: !!side?.nfe }, look };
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
  const side = {
    key, alpha: s.alpha === true, shadow: s.shadow === true,
    hearts: num(s.hearts) ? Math.min(MAX_HEARTS, Math.max(0, Math.floor(s.hearts))) : 0,
    ...(size !== undefined ? { size } : {}),
    effort: num(s.effort) ? Math.min(1 + 5 * EFFORT_PER_HEART, Math.max(1, s.effort)) : 1,
    ...(typeof s.nature === "string" && Object.hasOwn(NATURES, s.nature) ? { nature: s.nature } : {}),
    moves: moves ? moves.map((m) => m.name) : null,
    ab: typeof s.ab === "string" && ABILITY_KEYS.includes(s.ab) ? s.ab : "",
    megaAb: megaAbility(key),
    ...(heldOk(s.held) ? { held: s.held } : {}),
    nfe: s.nfe === true,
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

// Three rounds, the host's i-th against the guest's i-th, the dice the seed's (so +i); the host is
// side a; two rounds win it. Same inputs, same match, on both screens.
export function lanMatch(hostTeam, guestTeam, seed) {
  const rounds = hostTeam.map((h, i) => sparTurns(h.side, guestTeam[i].side, rng((seed + i) >>> 0), (m) => m, null));
  const host = rounds.filter((r) => r.winner === "a").length;
  return { rounds, winner: host >= 2 ? "host" : "guest", score: [host, rounds.length - host] };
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
