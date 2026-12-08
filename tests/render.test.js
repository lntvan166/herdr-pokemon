// The views drawn in Node (gpui-kit, gpui-base and herdr stood in for by tests/render/mocks):
// the picker in every state (filters open, a search, a preview, Box it), a Pokémon's menu, the
// Bag's Box tab and the strip draw without throwing, and their buttons do what they say. A
// render that throws in Herdr shows "This view could not be re-rendered" and its clicks do
// nothing (the picker with its filters open, 2.26.0).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

register("./render/loader.mjs", import.meta.url);
globalThis.__freezePicks = true; // the saved Pokémon, never changed in place: a write to them throws
process.env.POKEMON_TEST_HOME = mkdtempSync(join(tmpdir(), "pokemon-render-"));
after(() => rmSync(process.env.POKEMON_TEST_HOME, { recursive: true, force: true })); // (one a run was left in /tmp)

let H, K, Herd, ids;
const cx = { spawn() {}, notify() {}, timer: { every() {}, after() {} }, stop_propagation() {}, open_url() {} };

before(async () => {
  H = await import("herdr");
  K = await import("gpui-kit");
  ids = await import("../mods/pokemon-herd/id.js");
  ({ default: Herd } = await import("../mods/pokemon-herd/main.js"));
});

// Three agents (p0 Charizard, p1 Vulpix, p2 Eevee) and three waiting in the Box: a raised
// Eevee, a locked Pikachu, and a Lucario (a favourite kind).
let rev = 1;
const setPanes = (panes) => { H.store.set(ids.MOD, { v: 2, panes }); H.store.set(`${ids.MOD}-picks-rev`, ++rev); }; // as savePicks does
function seed() {
  H.store.clear();
  globalThis.__copies?.clear(); // (each test's view the strip that counts, not one from a test before)
  setPanes({
    "box-1-133": { dex: 133, hearts: 2, jobs: 4 },
    "box-2-25": { dex: 25, locked: true, jobs: 1 },
    "box-3-448": { dex: 448, hearts: 1, jobs: 2 },
    p0: { dex: 6, hearts: 3, jobs: 12, held: "lucky-egg" },
    p1: { dex: 37, jobs: 1 },
    p2: { dex: 133 },
  });
  H.store.set(ids.BAG_KEY, { v: 1, money: 5000, items: { berry: 3, "sitrus-berry": 2, revive: 1, "fire-stone": 1, "soothe-bell": 1 }, marks: {} });
  H.store.set(ids.FAVORITES_KEY, { v: 1, keys: ["448"] });
  for (const k of Object.keys(K.handlers)) delete K.handlers[k];
  H.log.closed.length = 0;
  H.log.opened.length = 0;
}
const picks = () => H.store.get(ids.MOD).panes;
function view(p) {
  H.__setProps(p);
  const v = new Herd();
  v.init({}, cx);
  return v;
}
const picker = () => view({ picker: true, slot: "p0", current: { dex: 6 }, tag: "api", overlay: "ov-pick" });
const click = (key, ...args) => {
  const f = K.handlers[key];
  assert.ok(f, `no handler ${key} (have: ${Object.keys(K.handlers).filter((k) => k.startsWith(key.split(/[-:]/)[0])).slice(0, 8).join(", ")})`);
  return f(...(args.length ? args : [{}, cx]));
};

test("the picker draws in every state", () => {
  seed();
  const v = picker();
  v.render(cx);
  v.filtersOpen = true; v.render(cx);
  v.only = { types: ["fire"] }; v.render(cx);
  v.only = { fav: true, region: "Kanto", mega: true, legend: true, types: ["fire", "flying"] }; v.render(cx);
  v.only = {}; v.filter = "pika"; v.render(cx);
  v.filter = ""; v.showPreview({ dex: 38 }, cx); v.render(cx);
  v.filtersOpen = false; v.render(cx);
  v.preview = null; v.boxing = true; v.render(cx);
});

test("the picker with its filters open: a cell still previews, and Replace chooses it", () => {
  seed();
  const v = picker();
  v.filtersOpen = true;
  v.render(cx);
  v.pickX = 1; // the first column
  click("picks:on_item_click", "r0", cx);
  assert.ok(v.preview, "a click on a cell previews it");
  v.render(cx);
  click("preview-choose:on_click");
  assert.deepEqual(H.log.closed, ["ov-pick"], "it closes");
  assert.equal(picks().p0.dex, v.preview?.dex ?? picks().p0.dex);
});

test("Replace gives a new one, never one of its kind from the Box", () => {
  seed();
  const v = picker();
  v.showPreview({ dex: 133 }, cx);
  v.render(cx);
  click("preview-choose:on_click");
  assert.equal(picks().p0.dex, 133);
  assert.ok(!picks().p0.jobs, "a new Eevee, no jobs");
  assert.ok(picks()["box-1-133"], "the boxed Eevee still waits");
  assert.ok(Object.values(picks()).some((p) => p.dex === 6 && p.jobs === 12), "Charizard went to the Box");
});

// A legendary's forms are legendaries: Black and White Kyurem locked till Kyurem's caught, and
// listed under ✦ Legendary.
test("the picker: a legendary's forms locked with it, and among the legendaries", () => {
  seed();
  const v = picker();
  assert.equal(v.locked({ dex: 646, form: "0001" }), "legend", "Black Kyurem, Kyurem not caught");
  assert.equal(v.locked({ dex: 646 }), "legend");
  v.only = { legend: true };
  assert.ok(v.searchOnly().keys.has("646-0001") && v.searchOnly().keys.has("646"), "listed");
  H.store.set(`${ids.MOD}-dex`, { v: 1, seen: [646], caught: [646], shiny: [], alpha: [], male: [], female: [], sizes: {} });
  assert.equal(v.locked({ dex: 646, form: "0002" }), false, "Kyurem caught: White Kyurem too");
});

test("the picker's Box row: favourites first, a click brings one out", () => {
  seed();
  const v = picker();
  v.render(cx);
  assert.ok(K.handlers["pk-box-box-3-448:on_click"], "the favourite (Lucario) is in the row");
  click("pk-box-box-3-448:on_click");
  assert.equal(picks().p0.dex, 448);
  assert.equal(picks().p0.jobs, 2, "the very one, with its jobs");
  assert.equal(picks()["box-3-448"], undefined);
  assert.deepEqual(H.log.closed, ["ov-pick"]);
});

// Many items to hold: the best four for it (holdOrder), and More for the rest.
test("a Pokémon's menu: the best items to hold, the rest on More", () => {
  seed();
  const b = H.store.get(ids.BAG_KEY);
  H.store.set(ids.BAG_KEY, { ...b, items: { ...b.items, "life-orb": 1, "choice-band": 1, "choice-specs": 1, "focus-sash": 1, "rocky-helmet": 1, "shell-bell": 1, leftovers: 1, "soothe-bell": 1 } });
  for (const k of Object.keys(K.handlers)) delete K.handlers[k];
  const v = view({ mon: true, slot: "p1", current: { dex: 37 }, tag: "web", overlay: "ov-mon" }); // Vulpix: special
  v.render(cx);
  const shown = Object.keys(K.handlers).filter((k) => /^mon-hold-(?!more)/.test(k));
  assert.equal(shown.length, 4, shown.join());
  assert.ok(K.handlers["mon-hold-choice-specs:on_click"] && K.handlers["mon-hold-life-orb:on_click"], "its side's first");
  assert.ok(!K.handlers["mon-hold-choice-band:on_click"]);
  assert.ok(K.handlers["mon-hold-more:on_click"]);
  v.allHold = true;
  for (const k of Object.keys(K.handlers)) delete K.handlers[k];
  v.render(cx);
  assert.ok(K.handlers["mon-hold-choice-band:on_click"], "every one, on More");
});

test("a Pokémon's menu: draws, uses an item, brings one out, opens the picker", () => {
  seed();
  const v = view({ mon: true, slot: "p1", current: { dex: 37 }, tag: "web", overlay: "ov-mon" });
  v.render(cx);
  click("mon-use-fire-stone:on_click");
  assert.equal(picks().p1.dex, 38, "the Fire Stone evolved Vulpix");
  assert.equal(H.store.get(ids.BAG_KEY).items["fire-stone"], undefined);
  v.render(cx);
  click("mon-bring-box-1-133:on_click");
  assert.equal(picks().p1.dex, 133);
  assert.equal(picks().p1.jobs, 4);
  assert.deepEqual(H.log.closed, ["ov-mon"]);
  seed();
  const w = view({ mon: true, slot: "p0", current: { dex: 6 }, tag: "api", overlay: "ov-mon" });
  w.render(cx);
  click("mon-take:on_click");
  assert.equal(picks().p0.held, undefined);
  assert.equal(H.store.get(ids.BAG_KEY).items["lucky-egg"], 1);
  w.render(cx);
  click("mon-pick:on_click");
  assert.ok(H.log.opened.some((o) => o.props?.picker && o.props.slot === "p0"), "the picker opens for it");
});

// Right-clicked while Mega Evolved on the strip: its Mega's card (name, types, moves).
test("a Pokémon's menu, Mega Evolved: drawn as its Mega", () => {
  seed();
  const m = view({ mon: true, slot: "p0", current: { dex: 6 }, tag: "api", megaNow: "X" });
  m.render(cx);
  assert.ok(K.handlers["mon-pick:on_click"], "drawn");
});

test("the Bag's Box tab: a card's actions", () => {
  seed();
  const v = view({ bag: true, tab: "box", sel: "box-1-133" });
  v.render(cx);
  click("box-bring-box-1-133:on_click");
  v.render(cx);
  click("box-to-box-1-133-p2:on_click");
  assert.equal(picks().p2.dex, 133);
  assert.equal(picks().p2.jobs, 4);
  seed();
  const w = view({ bag: true, tab: "box", sel: "box-1-133" });
  w.render(cx);
  click("box-feed-berry-box-1-133:on_click");
  assert.equal(picks()["box-1-133"].fed?.n, 1, "it ate the Berry");
  assert.equal(H.store.get(ids.BAG_KEY).items.berry, 2);
  w.render(cx);
  click("box-lock-box-1-133:on_click");
  assert.equal(picks()["box-1-133"].locked, true);
});

// Battle a friend: three picked in the Box, in order (a Mega if you say), a trainer name, then a
// room opened or joined by its code. It only asks (LAN_KEY); the strip plays it.
test("the Bag's Box tab: battle a friend picks three, a name, and opens or joins a room", async () => {
  const lan = await import("../mods/pokemon-herd/lan.js");
  const LAN = `${ids.MOD}-lan`, NAME = `${ids.MOD}-lan-name`;
  seed();
  // Every one with a 16-letter nickname (the Box allows 16, a friend's battle sends 12 at most).
  setPanes(Object.fromEntries(Object.entries(picks()).map(([k, p]) => [k, { ...p, nick: "Abcdefghijklmnop" }])));
  const v = view({ bag: true, tab: "box" });
  v.render(cx);
  click("box-lan:on_click");
  v.render(cx);
  assert.equal(K.handlers["lan-open:on_click"], undefined, "nothing picked: locked");
  // A cell by its column in the first row (the grid's click: the pointer's x says which).
  const pickCol = (col) => { v.boxX = col * 90 + 10; click("box:on_item_click", "r0", cx); v.render(cx); };
  for (let c = 0; c < 4; c++) pickCol(c);
  const order = v.lanPicks;
  assert.equal(order.length, 3, "three at most");
  for (const [i, s] of order.entries()) assert.ok(K.handlers[`lan-pick-${s}:on_click`], `pick ${i + 1} listed`);
  pickCol(1); // one picked, clicked again: dropped, the others keep their order
  assert.deepEqual(v.lanPicks, [order[0], order[2]]);
  pickCol(1);
  assert.deepEqual(v.lanPicks, [order[0], order[2], order[1]]);
  const all = picks();
  const megaSlot = v.lanPicks.find((s) => [6, 448].includes(all[s].dex));
  const plain = v.lanPicks.find((s) => [133, 37, 25].includes(all[s].dex));
  assert.ok(megaSlot && plain, "the first row has one that can Mega Evolve and one that can't");
  assert.ok(K.handlers[`lan-mega-${megaSlot}:on_click`], "one that can Mega Evolve: its toggle");
  assert.equal(K.handlers[`lan-mega-${plain}:on_click`], undefined, "one that can't: none");
  // No name yet: its field shows, and both are locked.
  assert.equal(K.handlers["lan-open:on_click"], undefined, "no name: Open room locked");
  assert.equal(K.handlers["lan-join:on_click"], undefined, "no name: Join locked");
  v.lanNameInput.set_value("  Ash  ");
  v.render(cx);
  click(`lan-mega-${megaSlot}:on_click`);
  v.render(cx);
  const t0 = Date.now();
  click("lan-open:on_click");
  const room = H.store.get(LAN);
  assert.equal(room.role, "host");
  assert.equal(room.phase, "open");
  assert.equal(room.name, "Ash");
  assert.equal(H.store.get(NAME), "Ash", "the name kept");
  assert.equal(lan.parseCode(room.code), room.code);
  assert.ok(Number.isInteger(room.seed) && room.seed >= 0 && room.seed < 2 ** 32);
  assert.ok(room.at >= t0);
  assert.equal(room.team.length, 3);
  for (const [i, f] of room.team.entries()) {
    assert.equal(f.look.dex, all[v.lanPicks[i]].dex, "in the order picked");
    assert.deepEqual(lan.clampFighter(f), f, "kept as the friend's screen will see it (clamped)");
    assert.ok(f.look.nick.length <= 12, "the nickname cut to 12");
  }
  assert.match(String(room.team[v.lanPicks.indexOf(megaSlot)].side.key), /^\d+m[XY]?$/, "the Mega asked for");
  assert.equal(room.team[v.lanPicks.indexOf(plain)].side.key, all[plain].dex);
  // A room in progress: said, and no second one opened; its code (once it's up) copied.
  for (const k of Object.keys(K.handlers)) delete K.handlers[k];
  v.render(cx);
  assert.equal(K.handlers["lan-open:on_click"], undefined, "a room open: no second");
  assert.equal(K.handlers["lan-copy:on_click"], undefined, "no code before it's up");
  H.store.set(LAN, { ...H.store.get(LAN), posted: true });
  v.render(cx);
  let copied = null;
  click("lan-copy:on_click", {}, { ...cx, write_to_clipboard: (s) => { copied = s; } });
  assert.equal(copied, room.code);

  // Join: the name remembered (no field), a code that isn't one refused, a good one asked for.
  H.store.delete(LAN);
  for (const k of Object.keys(K.handlers)) delete K.handlers[k];
  const w = view({ bag: true, tab: "box" });
  w.render(cx);
  click("box-lan:on_click");
  w.render(cx);
  for (let c = 0; c < 3; c++) { w.boxX = c * 90 + 10; click("box:on_item_click", "r0", cx); w.render(cx); }
  w.lanCodeInput.set_value("abc");
  w.render(cx);
  click("lan-join:on_click");
  assert.equal(H.store.get(LAN), undefined, "a wrong code: nothing asked");
  assert.equal(w.lanError, "That code isn't right");
  w.render(cx);
  w.lanCodeInput.set_value("hj k-2m3");
  click("lan-join:on_click");
  const g = H.store.get(LAN);
  assert.equal(g.role, "guest");
  assert.equal(g.phase, "joining");
  assert.equal(g.code, "HJK2M3");
  assert.equal(g.name, "Ash");
  assert.equal(g.team.length, 3);
  assert.equal(w.lanError, null);
});

// ---- Battle a friend on the strip: the room run by the strip that counts, over an in-memory
// ntfy (makeRelay with a fetch of its own, no socket: the poll), handed in as globalThis.__lanRelay.
const LAN = "pokemon-herd-lan", LAN_RECS = "pokemon-herd-lan-records";
async function lanWorld({ status = 200, hang = false } = {}) {
  const { makeRelay } = await import("../mods/pokemon-herd/lan-relay.js");
  const w = { topics: new Map(), n: 0 };
  const list = (t) => w.topics.get(t) ?? w.topics.set(t, []).get(t);
  const fetch = async (url, init = {}) => {
    if (hang) return new Promise(() => {});
    const u = new URL(url), topic = u.pathname.split("/")[1];
    if (status !== 200) return { status, ok: false, text: async () => "" };
    if (init.method === "POST") { list(topic).push({ id: `m${++w.n}`, time: 1, event: "message", message: init.body }); return { status: 200, ok: true, text: async () => "" }; }
    const l = list(topic), i = l.findIndex((e) => e.id === u.searchParams.get("since"));
    return { status: 200, ok: true, text: async () => (i >= 0 ? l.slice(i + 1) : l).map((e) => JSON.stringify(e)).join("\n") };
  };
  w.relay = makeRelay({ fetch, connectWs: async () => { throw new Error("no socket here"); }, now: () => 1_000_000, sleep: () => new Promise((r) => setImmediate(r)) });
  w.msgs = (code) => list(`pkmn-lan-${code.toLowerCase()}`).map((e) => JSON.parse(e.message));
  globalThis.__lanRelay = w.relay;
  return w;
}
// A team as the Box sends it.
async function lanTeam(dexes) {
  const lan = await import("../mods/pokemon-herd/lan.js");
  return dexes.map((d) => lan.clampFighter(lan.fighterOf({ dex: d }, d, { key: d, hearts: 2, size: 1, effort: 1.02, moves: null, ab: "", nfe: false })));
}
// Its relay work runs (spawn), its sleeps never end unless asked (the join's deadline).
const lanCx = (sleep = () => new Promise(() => {})) => { const c = { ...cx, sleep, spawn: (f) => { void Promise.resolve().then(() => f(c)); } }; return c; };
const settle = async (done, n = 3000) => { for (let i = 0; i < n && !done(); i++) await new Promise((r) => setImmediate(r)); };
// The clock the strip reads, moved on by hand.
function lanClock() { const real = Date.now; let t = real(); Date.now = () => t; return { add: (ms) => { t += ms; }, restore: () => { Date.now = real; } }; }
// Every strip made here: its room stopped at the end of a test (a listening room never ends by itself).
const lanViews = [];
const lanStop = () => { for (const v of lanViews.splice(0)) if (v.lanRun) v.lanRun.signal.aborted = true; delete globalThis.__lanRelay; };
function lanStrip() {
  const st = view({ rows: 1, scale: 0.75 });
  lanViews.push(st);
  st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.portraits = new Proxy({}, { get: () => "ready", set: () => true }); // (no icon fetched)
  return st;
}
const drawn = (st) => { K.texts.length = 0; st.render(cx); return K.texts.join("\n"); };
const ME = (i) => `lan:me:${i}`, THEM = (i) => `lan:them:${i}`;
// Ticks on, a quarter second at a time, till `done` (each tick as the strip's timer does).
function playOn(st, acx, clock, done, n = 4000, ms = 250) { for (let i = 0; i < n && !done(); i++) { clock.add(ms); st.tick(acx); } }

test("battle a friend on the strip: the room waits there, a friend joins, winner stays as spars, the result and the record once", async () => {
  const lan = await import("../mods/pokemon-herd/lan.js"), R = await import("../mods/pokemon-herd/lan-relay.js");
  seed();
  const w = await lanWorld(), clock = lanClock();
  try {
    // (Its first, Charizard, is p0's own, on the strip with its agent: drawn once, in the battle.)
    H.store.set(LAN, { role: "host", code: "K7F2QX", name: "Ash", team: await lanTeam([6, 37, 133]), slots: ["p0", "box-1-133", "box-3-448"], at: Date.now(), seed: 42, phase: "open" });
    const st = lanStrip(), acx = lanCx();
    st.tick(acx);
    assert.match(drawn(st), /space0/, "p0's own on the strip before the battle");
    assert.match(drawn(st), /Opening room…/, "no code before the room is up");
    await settle(() => H.store.get(LAN).posted);
    const text = drawn(st);
    assert.match(text, /Waiting · K7F2QX/);
    assert.match(text, /Cancel/);
    assert.ok(K.handlers["lan-cancel:on_mouse_down:left"]);
    assert.equal(w.msgs("K7F2QX")[0].k, "host");
    assert.equal(w.msgs("K7F2QX")[0].ver, ids.VERSION);
    // The friend joins (their screen: joinRoom).
    await R.joinRoom(w.relay, { code: "K7F2QX", name: "Mai", team: await lanTeam([9, 25, 448]), ver: ids.VERSION, id: "g1" });
    await settle(() => H.store.get(LAN).phase === "matched");
    const room = H.store.get(LAN);
    assert.equal(room.opp.name, "Mai");
    const play = lan.lanPlay(room);
    assert.ok(play, "a match to play");
    // No wild one comes while it's on.
    st.visitAt = 0;
    let six = false, visitor = false, done = false, strolled = false;
    const seen = [], carried = [], stood = [];
    playOn(st, acx, clock, () => {
      const r = H.store.get(LAN), s = st.lanShown;
      if (["matched", "playing"].includes(r?.phase) && st.visitor) visitor = true;
      if (!six && [0, 1, 2].every((i) => st.mons[ME(i)] && st.mons[THEM(i)])) {
        six = true;
        const text = drawn(st);
        assert.doesNotMatch(text, /Battling Mai…/, "no line over the fight");
        assert.doesNotMatch(text, /space0/, "p0's own isn't drawn twice: it's in the battle");
        assert.match(text, /space1/, "the others still are");
        for (let i = 0; i < 3; i++) assert.ok(st.mons[ME(i)].x < st.mons[THEM(i)].x, "yours on the left");
      }
      // Each meeting as it's fought: which two, who won it ("won!"), the health each came in with.
      // The others keep out of the way: from the second meeting on, none of them strolls about.
      if (s?.step === "fight" && s.i >= 1 && ["t1", "t2"].some((k) => st.mons[k]?.moving)) strolled = true;
      if (s?.step === "fight" && seen.length === s.i) {
        const m = play.match.meetings[s.i], [me, them] = [ME(m.h), THEM(m.g)];
        seen.push({ h: m.h, g: m.g, won: [!!st.mons[me].sparWin, !!st.mons[them].sparWin] });
        carried.push([st.mons[me].sparHp.start, st.mons[them].sparHp.start]);
        stood.push([st.mons[me].x, st.mons[them].x]);
      }
      if (r?.phase === "done") done = true;
      return done;
    });
    assert.ok(six, "all six on the strip");
    assert.equal(visitor, false, "no visitor meanwhile");
    assert.equal(strolled, false, "the others stood out of the way, watching");
    assert.ok(done, `done (phase ${H.store.get(LAN)?.phase})`);
    // Every meeting lanMatch says (you the host, side a), each won by the one it says.
    assert.deepEqual(seen, play.match.meetings.map((m) => ({ h: m.h, g: m.g, won: [m.result.winner === "a", m.result.winner === "b"] })));
    // The one that stays: where it stood, with the health it had left.
    for (let i = 1; i < seen.length; i++) {
      const p = play.match.meetings[i - 1], q = play.match.meetings[i];
      if (p.h === q.h) { assert.equal(carried[i][0], p.result.hp.a, `meeting ${i}: yours carried on`); assert.equal(stood[i][0], stood[i - 1][0], "where it stood"); }
      else assert.equal(carried[i][0], 1);
      if (p.g === q.g) { assert.equal(carried[i][1], p.result.hp.b, `meeting ${i}: theirs carried on`); assert.equal(stood[i][1], stood[i - 1][1], "where it stood"); }
      else assert.equal(carried[i][1], 1);
    }
    const rec = { Mai: { w: play.won ? 1 : 0, l: play.won ? 0 : 1 } };
    assert.deepEqual(H.store.get(LAN_RECS), rec);
    const said = lan.lanResultText(play, "Mai", [rec.Mai.w, rec.Mai.l]);
    assert.equal(H.store.get(LAN).result, said);
    assert.match(said, play.won ? /^You (won · [12] left|swept 3–0) · vs Mai 1–0$/ : /^Mai (won · [12] left|swept 3–0) · vs Mai 0–1$/);
    assert.ok(drawn(st).includes(said));
    // The words go, the room with them, the six walk off; the record written once.
    playOn(st, acx, clock, () => !H.store.get(LAN) && !Object.keys(st.mons).some((k) => k.startsWith("lan:")));
    assert.equal(H.store.get(LAN) ?? null, null);
    assert.ok(!Object.keys(st.mons).some((k) => k.startsWith("lan:")), "they left");
    for (let i = 0; i < 20; i++) { clock.add(250); st.tick(acx); }
    assert.deepEqual(H.store.get(LAN_RECS), rec, "counted once");
    st.render(cx);
  } finally { clock.restore(); lanStop(); }
});

// Winner stays asleep: Venusaur, put to sleep by Drowzee and winning anyway, comes into the next
// meeting with SLP over it from the start (lan.js lanMatch: statusStart), not only once it's said.
test("battle a friend: the one that stays asleep shows SLP from the next meeting's start", async () => {
  const lan = await import("../mods/pokemon-herd/lan.js"), R = await import("../mods/pokemon-herd/lan-relay.js");
  seed();
  const w = await lanWorld(), clock = lanClock();
  const team = (l) => l.map(([d, moves]) => lan.clampFighter(lan.fighterOf({ dex: d }, d, { key: d, hearts: 2, size: 1, effort: 1.02, moves, ab: "", nfe: false })));
  try {
    H.store.set(LAN, { role: "host", code: "K7F2QX", name: "Ash", team: team([[3], [37], [133]]), slots: ["p0", "box-1-133", "box-3-448"], at: Date.now(), seed: 29, phase: "open" });
    const st = lanStrip(), acx = lanCx();
    st.tick(acx);
    await settle(() => H.store.get(LAN).posted);
    await R.joinRoom(w.relay, { code: "K7F2QX", name: "Mai", team: team([[97, ["Hypnosis", "Confusion"]], [25], [448]]), ver: ids.VERSION, id: "g1" });
    await settle(() => H.store.get(LAN).phase === "matched");
    const play = lan.lanPlay(H.store.get(LAN));
    assert.deepEqual(play.match.meetings[1].result.statusStart, { a: "slp", b: null }, "Venusaur stays asleep");
    st.visitAt = 0;
    let first = null, before = null;
    playOn(st, acx, clock, () => {
      const s = st.lanShown;
      if (s?.step === "fight" && s.i === 0 && before === null) before = drawn(st);
      if (s?.step === "fight" && s.i === 1) { first = drawn(st); return true; }
      return false;
    });
    assert.doesNotMatch(before ?? "", /\bSLP\b/, "awake as the first meeting starts");
    assert.ok(first !== null, "the second meeting");
    assert.equal(st.mons[ME(0)].sparStatus.start, "slp");
    assert.match(first, /\bSLP\b/, "asleep from the start");
  } finally { clock.restore(); lanStop(); }
});

test("battle a friend on the strip: joining, the host's seed, your team on the left", async () => {
  const lan = await import("../mods/pokemon-herd/lan.js"), R = await import("../mods/pokemon-herd/lan-relay.js");
  seed();
  const w = await lanWorld(), clock = lanClock(), signal = { aborted: false };
  try {
    H.store.set(LAN_RECS, { Ash: { w: 4, l: 3 } });
    const h = R.hostRoom(w.relay, { code: "HJK2M3", name: "Ash", team: await lanTeam([94, 3, 65]), seed: 99, ver: ids.VERSION, signal });
    h.catch(() => {});
    await settle(() => w.msgs("HJK2M3").length > 0);
    H.store.set(LAN, { role: "guest", code: "HJK2M3", name: "Mai", team: await lanTeam([6, 37, 133]), at: Date.now(), phase: "joining" });
    const st = lanStrip(), acx = lanCx();
    st.tick(acx);
    assert.match(drawn(st), /Joining HJK2M3…/);
    await settle(() => H.store.get(LAN).phase === "matched");
    const got = await h;
    assert.equal(got.guest.name, "Mai");
    const room = H.store.get(LAN);
    assert.equal(room.seed, 99, "the host's seed");
    assert.equal(room.opp.name, "Ash");
    const play = lan.lanPlay(room);
    let left = null;
    playOn(st, acx, clock, () => {
      if (left === null && [0, 1, 2].every((i) => st.mons[ME(i)] && st.mons[THEM(i)])) left = [0, 1, 2].every((i) => st.mons[ME(i)].target < st.mons[THEM(i)].target);
      return H.store.get(LAN)?.phase === "done";
    });
    assert.equal(left, true, "yours on the left, though the host is side a");
    const rec = { Ash: { w: 4 + (play.won ? 1 : 0), l: 3 + (play.won ? 0 : 1) } };
    assert.deepEqual(H.store.get(LAN_RECS), rec);
    assert.equal(H.store.get(LAN).result, lan.lanResultText(play, "Ash", [rec.Ash.w, rec.Ash.l]));
    playOn(st, acx, clock, () => !H.store.get(LAN) && !Object.keys(st.mons).some((k) => k.startsWith("lan:")));
  } finally { signal.aborted = true; clock.restore(); lanStop(); }
});

test("battle a friend on the strip: each thing that goes wrong, said, and OK clears it", async () => {
  const R = await import("../mods/pokemon-herd/lan-relay.js"), lan = await import("../mods/pokemon-herd/lan.js");
  const team = await lanTeam([6, 37, 133]);
  const hostMsg = (o = {}) => ({ lan: 1, k: "host", ver: ids.VERSION, at: 0, name: "Ash", team, seed: 1, ...o });
  const T = "pkmn-lan-k7f2qx";
  const cases = [
    ["no room", {}, async () => {}, "No room with that code"],
    ["taken", {}, async (w) => { await w.relay.publish(T, hostMsg()); await w.relay.publish(T, { lan: 1, k: "guest", ver: ids.VERSION, name: "Cy", team, id: "c" }); }, "Someone's already in that room"],
    ["closed", {}, async (w) => { await w.relay.publish(T, hostMsg()); await w.relay.publish(T, { lan: 1, k: "cancel" }); }, "That room was closed"],
    ["versions", {}, async (w) => { await w.relay.publish(T, hostMsg({ ver: "0.0.1" })); }, `You both need the same version (you ${ids.VERSION}, them 0.0.1)`],
    ["busy", { status: 429 }, async () => {}, "The relay is busy, try again later"],
    ["no answer", { hang: true }, async () => {}, "Lost touch with the other side", () => Promise.resolve()],
    ["joining, then a reload long after", { hang: true }, async () => {}, "Lost touch with the other side", undefined, { at: Date.now() - lan.LAN_STEP_MS - 1000 }],
    ["open ten minutes, nobody came", { hang: true }, async () => {}, "No one came in 10 minutes", undefined, { role: "host", phase: "open", seed: 5, posted: true, at: Date.now() - lan.LAN_ROOM_MS - 1000 }],
  ];
  try {
    for (const [what, opts, before, said, sleep, room] of cases) {
      seed();
      const w = await lanWorld(opts);
      await before(w);
      H.store.set(LAN, { role: "guest", code: "K7F2QX", name: "Mai", team, at: Date.now(), phase: "joining", ...room });
      const st = lanStrip(), acx = lanCx(sleep);
      st.tick(acx);
      await settle(() => H.store.get(LAN)?.phase === "error");
      assert.equal(H.store.get(LAN)?.error, said, what);
      const text = drawn(st);
      assert.ok(text.includes(said), `${what}: said on the strip`);
      assert.match(text, /OK/);
      click("lan-ok:on_mouse_down:left");
      assert.equal(H.store.get(LAN) ?? null, null, `${what}: OK clears it`);
      st.tick(acx);
      st.render(cx);
    }
  } finally { lanStop(); }
});

test("battle a friend on the strip: a room open before a reload is listened to again, not posted twice", async () => {
  const R = await import("../mods/pokemon-herd/lan-relay.js");
  seed();
  const w = await lanWorld();
  try {
    const team = await lanTeam([6, 37, 133]);
    await w.relay.publish("pkmn-lan-k7f2qx", { lan: 1, k: "host", ver: ids.VERSION, at: 0, name: "Ash", team, seed: 42 });
    H.store.set(LAN, { role: "host", code: "K7F2QX", name: "Ash", team, at: Date.now() - 60000, seed: 42, phase: "open", posted: true });
    const st = lanStrip(), acx = lanCx();
    st.tick(acx);
    assert.match(drawn(st), /Waiting · K7F2QX/);
    await settle(() => false, 30);
    assert.equal(w.msgs("K7F2QX").length, 1, "its host message not posted again");
    await R.joinRoom(w.relay, { code: "K7F2QX", name: "Mai", team: await lanTeam([9, 25, 448]), ver: ids.VERSION, id: "g1" });
    await settle(() => H.store.get(LAN).phase === "matched");
    assert.equal(H.store.get(LAN).opp.name, "Mai");
  } finally { lanStop(); }
});

// A reload mid-join: its guest id kept with the room, so the join asked again finds its own message
// (already posted) and is in, not told the room is taken while the host plays.
test("battle a friend on the strip: a join a reload cut short is taken up again as the same guest", async () => {
  seed();
  const w = await lanWorld();
  try {
    const team = await lanTeam([6, 37, 133]);
    await w.relay.publish("pkmn-lan-hjk2m3", { lan: 1, k: "host", ver: ids.VERSION, at: 0, name: "Ash", team, seed: 7 });
    await w.relay.publish("pkmn-lan-hjk2m3", { lan: 1, k: "guest", ver: ids.VERSION, name: "Mai", team, id: "g7" });
    H.store.set(LAN, { role: "guest", code: "HJK2M3", name: "Mai", team, at: Date.now() - 5000, phase: "joining", id: "g7" });
    const st = lanStrip(), acx = lanCx();
    st.tick(acx);
    await settle(() => H.store.get(LAN).phase !== "joining");
    assert.equal(H.store.get(LAN).phase, "matched", H.store.get(LAN).error);
    assert.equal(H.store.get(LAN).seed, 7);
    assert.equal(w.msgs("HJK2M3").length, 2, "no second guest message");
    // A fresh join: its id kept with the room, the one it posted.
    seed();
    const w2 = await lanWorld();
    await w2.relay.publish("pkmn-lan-hjk2m3", { lan: 1, k: "host", ver: ids.VERSION, at: 0, name: "Ash", team, seed: 7 });
    H.store.set(LAN, { role: "guest", code: "HJK2M3", name: "Mai", team, at: Date.now(), phase: "joining" });
    const st2 = lanStrip();
    st2.tick(acx);
    await settle(() => H.store.get(LAN).phase !== "joining");
    const id = H.store.get(LAN).id;
    assert.ok(typeof id === "string" && id.length > 0, "its id kept");
    assert.equal(w2.msgs("HJK2M3").find((m) => m.k === "guest").id, id);
  } finally { lanStop(); }
});

// A raid on (its egg, or its boss): no match starts (the boss holds the middle), no egg is laid
// while a match waits or plays; a match that never got a free strip is finished after ten minutes
// without the show (the friend's screen played it): the record written, the result said.
test("battle a friend on the strip: a raid holds it back and lays no egg meanwhile; held past ten minutes, still recorded", async () => {
  const lan = await import("../mods/pokemon-herd/lan.js"), ev = await import("../mods/pokemon-herd/events.js");
  const RAID = `${ids.MOD}-raid`;
  seed();
  H.store.set(`${ids.MOD}-settings`, { v: 1, raids: true });
  await new Promise((r) => setTimeout(r, 300)); // (settings are read again after 250 ms)
  const clock = lanClock();
  try {
    const team = await lanTeam([6, 37, 133]);
    const room = { role: "host", code: "K7F2QX", name: "Ash", team, at: Date.now(), seed: 42, phase: "matched", matchedAt: Date.now(), opp: { name: "Mai", team: await lanTeam([9, 25, 448]) } };
    H.store.set(LAN, room);
    const raid = ev.newRaid(Date.now(), Math.random, { caught: new Set(), agents: 3, day: "d", eggs: 0 });
    assert.ok(ev.loadRaid(raid) && ev.raidPhase(ev.loadRaid(raid), Date.now()) === "egg");
    H.store.set(RAID, raid);
    const st = lanStrip(), acx = lanCx();
    for (let i = 0; i < 40; i++) { clock.add(250); st.tick(acx); }
    assert.equal(H.store.get(LAN).phase, "matched", "a raid's egg: it waits");
    assert.match(drawn(st), /Waiting for the raid…/);
    H.store.delete(RAID);
    st.raidEgg(lan.LAN_STEP_MS, ev.RAID_WORK + 1, Date.now());
    assert.equal(H.store.get(RAID), undefined, "no egg laid while it waits");
    for (let i = 0; i < 8 && H.store.get(LAN).phase === "matched"; i++) { clock.add(250); st.tick(acx); }
    assert.equal(H.store.get(LAN).phase, "playing", "the raid gone: it starts");
    // (And with no room, the same work lays one: the hold is what kept it.)
    H.store.set(LAN, null);
    st.raidEgg(ev.RAID_WORK - 1, ev.RAID_WORK + 1, Date.now());
    assert.ok(H.store.get(RAID), "an egg, with no match on");
    // Matched, a raid holding it the whole ten minutes: finished all the same, recorded once.
    H.store.set(RAID, ev.newRaid(Date.now(), Math.random, { caught: new Set(), agents: 3, day: "d", eggs: 0 }));
    H.store.set(LAN, { ...room, matchedAt: Date.now() - lan.LAN_ROOM_MS - 1000 });
    st.tick(acx);
    const play = lan.lanPlay(room), rec = { Mai: { w: play.won ? 1 : 0, l: play.won ? 0 : 1 } };
    assert.equal(H.store.get(LAN)?.phase, "done");
    assert.deepEqual(H.store.get(LAN_RECS), rec);
    assert.equal(H.store.get(LAN).result, lan.lanResultText(play, "Mai", [rec.Mai.w, rec.Mai.l]));
    assert.ok(drawn(st).includes(H.store.get(LAN).result), "said on the strip");
    for (let i = 0; i < 12; i++) { clock.add(250); st.tick(acx); }
    assert.deepEqual(H.store.get(LAN_RECS), rec, "counted once");
    assert.ok(!Object.keys(st.mons).some((k) => k.startsWith("lan:")), "finished without the show: nobody walks in over the raid");
    // Said long enough: gone (the Box can open another).
    clock.add(lan.LAN_SAY_MS + 1000);
    st.tick(acx);
    assert.equal(H.store.get(LAN) ?? null, null);
  } finally { clock.restore(); lanStop(); }
});

test("battle a friend on the strip: it starts at the time both agreed on, not before", async () => {
  seed();
  const clock = lanClock();
  try {
    const startAt = Date.now() + 15000;
    H.store.set(LAN, { role: "guest", code: "K7F2QX", name: "Ash", team: await lanTeam([6, 37, 133]), at: Date.now(), seed: 42, phase: "matched", matchedAt: Date.now(), startAt, posted: true, opp: { name: "Mai", team: await lanTeam([9, 25, 448]) } });
    const st = lanStrip(), acx = lanCx();
    st.leader = true;
    for (let i = 0; i < 40; i++) { clock.add(250); st.tick(acx); } // ten seconds: sprites in, strip free
    assert.equal(H.store.get(LAN).phase, "matched", "not before its time");
    assert.match(drawn(st), /Battling Mai in [1-5]s…/);
    for (let i = 0; i < 24 && H.store.get(LAN).phase === "matched"; i++) { clock.add(250); st.tick(acx); }
    assert.equal(H.store.get(LAN).phase, "playing");
    assert.ok(H.store.get(LAN).playAt >= startAt, "at its time");
    assert.ok(H.store.get(LAN).playAt < startAt + 1000);
  } finally { clock.restore(); lanStop(); }
});

// Both screens keep time: strips of other widths, ticking at other moments, start each meeting's
// fight at the same moment (each walk as long, each step from when the one before was due).
test("battle a friend on the strip: two widths, two tick rates, the same moments", async () => {
  const lan = await import("../mods/pokemon-herd/lan.js");
  const run = async (width, step, role) => {
    seed();
    const clock = lanClock();
    try {
      const t = Date.now(), team = await lanTeam([6, 37, 133]), opp = await lanTeam([9, 25, 448]);
      const room = { role, code: "K7F2QX", name: "Ash", team: role === "host" ? team : opp, at: t, seed: 42, phase: "playing", playAt: t, startAt: t, matchedAt: t, opp: { name: "Mai", team: role === "host" ? opp : team } };
      H.store.set(LAN, room);
      const st = lanStrip(), acx = lanCx();
      st.width = width; st.leader = true;
      const at = [];
      playOn(st, acx, clock, () => {
        const s = st.lanShown;
        if (s?.step === "fight" && at.length === s.i) {
          const m = lan.lanPlay(room).match.meetings[s.i];
          const k = role === "host" ? `lan:me:${m.h}` : `lan:them:${m.h}`; // (the host's, either screen)
          at.push(st.mons[k].react.seq[0].at - t);
        }
        return H.store.get(LAN)?.phase === "done";
      }, 4000, step);
      return at;
    } finally { clock.restore(); lanStop(); }
  };
  const a = await run(1200, 250, "host"), b = await run(1700, 330, "guest");
  assert.ok(a.length >= 3, "its meetings");
  assert.deepEqual(b, a, "each fight at the same moment on both");
});

test("battle a friend on the strip: what went wrong goes by itself after a while, not OK'd", async () => {
  seed();
  const clock = lanClock();
  try {
    H.store.set(LAN, { role: "guest", code: "K7F2QX", name: "Mai", team: await lanTeam([6, 37, 133]), at: Date.now(), phase: "error", error: "You both need the same version (you 2.47.5, them 2.47.2)" });
    const st = lanStrip(), acx = lanCx();
    st.leader = true;
    st.tick(acx);
    assert.match(drawn(st), /same version/);
    clock.add(10000); st.tick(acx);
    assert.equal(H.store.get(LAN)?.phase, "error", "still said a while");
    clock.add(11000); st.tick(acx);
    assert.equal(H.store.get(LAN) ?? null, null, "then gone");
    assert.doesNotMatch(drawn(st), /same version/);
  } finally { clock.restore(); lanStop(); }
});

test("battle a friend on the strip: Cancel closes the room (a cancel on the relay) and forgets it", async () => {
  seed();
  const w = await lanWorld();
  try {
    H.store.set(LAN, { role: "host", code: "K7F2QX", name: "Ash", team: await lanTeam([6, 37, 133]), at: Date.now(), seed: 42, phase: "open" });
    const st = lanStrip(), acx = lanCx();
    st.tick(acx);
    await settle(() => H.store.get(LAN).posted);
    drawn(st);
    click("lan-cancel:on_mouse_down:left");
    assert.equal(H.store.get(LAN) ?? null, null);
    st.tick(acx);
    await settle(() => w.msgs("K7F2QX").some((m) => m.k === "cancel"));
    assert.deepEqual(w.msgs("K7F2QX").map((m) => m.k), ["host", "cancel"]);
    await settle(() => false, 50);
    assert.equal(H.store.get(LAN) ?? null, null, "no error written for it");
  } finally { lanStop(); }
});

// A guest message posted, then a reload long past the join's 30 s: the host has it and plays, so
// this side is in too (the host's message kept with the room), not "Lost touch".
test("battle a friend on the strip: a guest message posted before a reload long after: matched, not an error", async () => {
  seed();
  await lanWorld({ hang: true }); // (no answer from the relay: what was kept is enough)
  try {
    const team = await lanTeam([6, 37, 133]), opp = await lanTeam([9, 25, 448]);
    H.store.set(LAN, { role: "guest", code: "HJK2M3", name: "Mai", team, at: Date.now() - 60000, phase: "joining", id: "g7", posting: true, posted: true, seed: 7, opp: { name: "Ash", team: opp } });
    const st = lanStrip(), acx = lanCx();
    st.tick(acx);
    await settle(() => H.store.get(LAN).phase !== "joining", 50);
    assert.ok(["matched", "playing"].includes(H.store.get(LAN).phase), JSON.stringify(H.store.get(LAN).error ?? H.store.get(LAN).phase));
    assert.equal(H.store.get(LAN).seed, 7);
    assert.equal(H.store.get(LAN).opp.name, "Ash");
  } finally { lanStop(); }
});

// The join's deadline past before it posts: nothing posted (else the host would play a match this
// side calls lost); and the guest message kept with the room once it is.
test("battle a friend on the strip: a join past its deadline posts nothing; one posted is kept", async () => {
  seed();
  const w = await lanWorld();
  try {
    const team = await lanTeam([6, 37, 133]);
    await w.relay.publish("pkmn-lan-hjk2m3", { lan: 1, k: "host", ver: ids.VERSION, at: 0, name: "Ash", team, seed: 7 });
    H.store.set(LAN, { role: "guest", code: "HJK2M3", name: "Mai", team, at: Date.now(), phase: "joining" });
    const st = lanStrip();
    st.tick(lanCx(() => Promise.resolve())); // (its deadline at once)
    await settle(() => H.store.get(LAN).phase !== "joining");
    await settle(() => false, 50);
    assert.equal(H.store.get(LAN).phase, "error");
    assert.deepEqual(w.msgs("HJK2M3").map((m) => m.k), ["host"], "no guest message after its deadline");
    // In time: posted, and kept so (a reload after resumes it as matched).
    H.store.set(LAN, { role: "guest", code: "HJK2M3", name: "Mai", team, at: Date.now(), phase: "joining" });
    st.tick(lanCx());
    await settle(() => H.store.get(LAN).phase !== "joining");
    assert.ok(["matched", "playing"].includes(H.store.get(LAN).phase), H.store.get(LAN).phase);
    assert.equal(H.store.get(LAN).posted, true);
  } finally { lanStop(); }
});

// The strip that counts handed over (its window hidden, another shown): its run stops (no two
// polling), the room still open (no cancel), and the new one takes it up.
test("battle a friend on the strip: handed to another copy, the room's run moves with it, no cancel", async () => {
  const R = await import("../mods/pokemon-herd/lan-relay.js");
  seed();
  const w = await lanWorld();
  try {
    H.store.set(LAN, { role: "host", code: "K7F2QX", name: "Ash", team: await lanTeam([6, 37, 133]), at: Date.now(), seed: 42, phase: "open" });
    const a = lanStrip(), b = lanStrip(), acx = lanCx();
    a.tick(acx);
    b.tick(acx);
    assert.ok(a.leader && !b.leader);
    await settle(() => H.store.get(LAN).posted);
    const run = a.lanRun;
    assert.ok(run, "a runs it");
    a.sized = false; // (hidden)
    a.tick(acx);
    assert.equal(a.leader, false);
    assert.equal(a.lanRun, null, "its run stopped");
    assert.ok(run.signal.aborted);
    b.tick(acx);
    assert.ok(b.leader && b.lanRun, "b takes it up");
    await settle(() => false, 50);
    assert.deepEqual(w.msgs("K7F2QX").map((m) => m.k), ["host"], "still open: no cancel, not posted twice");
    await R.joinRoom(w.relay, { code: "K7F2QX", name: "Mai", team: await lanTeam([9, 25, 448]), ver: ids.VERSION, id: "g1" });
    await settle(() => H.store.get(LAN).phase === "matched");
    assert.equal(H.store.get(LAN).opp.name, "Mai");
  } finally { lanStop(); }
});

// The Box while a room is on: the code only once it's up, Cancel there too (no strip may be
// running it), and what went wrong said with OK.
test("battle a friend in the Box: the code once the room is up, Cancel, and an error with OK", async () => {
  seed();
  const team = await lanTeam([6, 37, 133]);
  const box = () => { const w = view({ bag: true, tab: "box" }); w.render(cx); click("box-lan:on_click"); return w; };
  const text = (w) => { K.texts.length = 0; w.render(cx); return K.texts.join("\n"); };
  H.store.set(LAN, { role: "host", code: "K7F2QX", name: "Ash", team, at: Date.now(), seed: 42, phase: "open" });
  let w = box();
  assert.ok(!text(w).includes("K7F2QX"), "no code before it's up");
  H.store.set(LAN, { ...H.store.get(LAN), posted: true });
  assert.ok(text(w).includes("K7F2QX"), "the code once it's up");
  click("lan-box-cancel:on_click");
  assert.equal(H.store.get(LAN) ?? null, null, "Cancel forgets it");
  H.store.set(LAN, { role: "guest", code: "K7F2QX", name: "Ash", team, at: Date.now(), phase: "error", error: "That room was closed" });
  w = box();
  assert.ok(text(w).includes("That room was closed"));
  click("lan-box-ok:on_click");
  assert.equal(H.store.get(LAN) ?? null, null, "OK clears it");
});



// Every Pokémon saved, read once per render: each read checks them all (loadPicks), and a
// preview read them a dozen times; with ~250 in the Box that went past Herdr's time for a
// render ("This view could not be re-rendered: interrupted", its buttons dead).
test("a render reads the saved Pokémon once", () => {
  seed();
  // The saved Pokémon, the Pokédex and the favourites: each read once at most.
  const keys = [ids.MOD, `${ids.MOD}-dex`, ids.FAVORITES_KEY];
  const once = (v, label) => {
    const r0 = Object.fromEntries(keys.map((k) => [k, H.reads[k] ?? 0]));
    v.render(cx);
    for (const k of keys) assert.ok((H.reads[k] ?? 0) - r0[k] <= 1, `${label}: ${k} read ${(H.reads[k] ?? 0) - r0[k]} times`);
  };
  const v = picker();
  once(v, "picker");
  v.showPreview({ dex: 38 }, cx);
  once(v, "preview");
  v.filtersOpen = true;
  v.only = { types: ["dragon"] };
  once(v, "preview, filters open");
  once(view({ mon: true, slot: "p0", current: { dex: 6 }, tag: "api" }), "a Pokémon's menu");
  const st = view({ rows: 1, scale: 0.75 });
  st.sized = true; st.width = 1200; st.height = 112;
  once(st, "strip");
});

// A reload (an update, a reinstall) mid-battle or mid-catch: the wild one or the trainer is
// back as last settled (keepVisitor → VISITOR_KEY), not gone.
test("a visitor is back after a reload; not one caught", () => {
  seed();
  const strip = () => { const v = view({ rows: 1, scale: 0.75 }); v.leader = true; v.sized = true; v.width = 1200; v.height = 112; return v; };
  const KEY = `${ids.MOD}-visitor`;
  const a = strip();
  const now = Date.now();
  a.visitor = { id: `${now}-25`, pick: { dex: 25, hp: 0.4 }, dir: "l", row: 0, from: 1100, to: -40, start: now - 1000, dur: 60000, throws: 2, gift: "berry", purse: 0 };
  a.keepVisitor();
  assert.equal(H.store.get(KEY)?.v.pick.hp, 0.4);
  // Mid-hit: the last settled state stays.
  a.visitor.fight = { at: now, until: now + 2000, hp: 0.1 };
  a.visitor.pick.hp = 0.1;
  a.keepVisitor();
  assert.equal(H.store.get(KEY).v.pick.hp, 0.4);
  // Reloaded: a new strip has it back, health and balls as they were.
  const b = strip();
  b.visit(H.agents(), {}, null, now, cx);
  assert.equal(b.visitor?.id, `${now}-25`);
  assert.equal(b.visitor.pick.hp, 0.4);
  assert.equal(b.visitor.throws, 2);
  // A trainer, its second Pokémon out: back the same.
  a.visitor = { id: `${now}-9`, pick: { dex: 9, hp: 0.7 }, dir: "l", row: 0, from: 1100, to: 1099, start: now - 1000, dur: 1000, gift: "none", purse: 0,
    trainer: { cls: "swimmer", title: "Swimmer", name: "Lia", team: [{ dex: 131, nature: "bold" }, { dex: 9, nature: "calm" }], idx: 1, at: now - 30000 },
    halt: { kind: "trainer", x: 1100, at: now - 1000, until: now + 120000, icon: "❗", face: "L" } };
  a.keepVisitor();
  const c = strip();
  c.visit(H.agents(), {}, null, now, cx);
  assert.equal(c.visitor?.trainer?.idx, 1);
  assert.equal(c.visitor.pick.hp, 0.7);
  // Caught: none kept.
  a.caught({ ...a.visitor, trainer: undefined, throw: { ball: "poke-ball" } });
  assert.equal(H.store.get(KEY), null);
});

// From one tick or render to the next, the saved Pokémon are read again only after a save (its
// stamp, PICKS_REV_KEY): not ~250 of them read and checked 4 times a second.
test("the saved Pokémon are read again only after a save", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.sized = true; st.width = 1200; st.height = 112;
  st.render(cx);
  const r0 = H.reads[ids.MOD] ?? 0;
  st.render(cx); st.render(cx);
  assert.equal((H.reads[ids.MOD] ?? 0) - r0, 0, "nothing saved: not read again");
  const m = view({ mon: true, slot: "p0", current: { dex: 6 }, tag: "api" });
  m.render(cx);
  click("mon-take:on_click"); // a save
  const r1 = H.reads[ids.MOD] ?? 0;
  st.render(cx);
  assert.equal((H.reads[ids.MOD] ?? 0) - r1, 1, "saved: read once more");
  assert.equal(H.store.get(ids.MOD).panes.p0.held, undefined);
});

// The Battle Tower: started from the menu, its trainers come one by one (no other visitor);
// three faints of yours end the climb, its wins kept as the best.
test("the Battle Tower: start, a trainer, three faints and it's over", () => {
  seed();
  const KEY = `${ids.MOD}-tower`;
  const menu = view({ menu: true });
  menu.render(cx);
  click("menu-tower:on_click");
  assert.ok(H.store.get(KEY)?.run, "a climb on");
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: { Hop: cut("hop") } };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.visit(H.agents(), {}, null, Date.now(), cx);
  assert.equal(st.visitor?.trainer?.tower, 1, "its first trainer");
  st.visit(H.agents(), {}, null, Date.now() + 1000, cx); // its sprite in: it sets off, and waits in its corner
  st.visit(H.agents(), {}, null, Date.now() + 1100, cx);
  assert.equal(st.visitor.trainer.team.length, 3);
  st.render(cx);
  H.store.set(KEY, { ...H.store.get(KEY), best: 2, run: { ...H.store.get(KEY).run, wins: 5 } });
  st.visitor.trainer.gloat = Date.now(); // the last of yours just fainted to it
  for (let i = 0; i < 3; i++) st.towerFaint(`t${i}`, Date.now());
  assert.equal(H.store.get(KEY).run, null, "over");
  assert.equal(H.store.get(KEY).best, 5, "its 5 wins, the best now");
  // The trainer won: it says so a moment (its Pokémon cheering), then walks off and is gone.
  assert.ok(st.visitor?.trainer?.leaving, "it goes, not vanishes");
  st.render(cx);
  const later = Date.now() + 3000;
  st.visit(H.agents(), {}, null, later, cx);
  assert.equal(st.visitor?.dir, "r", "walking off to the right");
  st.visit(H.agents(), {}, null, later + 60000, cx);
  assert.equal(st.visitor, null, "out of the strip, gone");
  // Given up from the menu: its trainer goes.
  menu.render(cx);
  click("menu-tower:on_click");
  st.visit(H.agents(), {}, null, Date.now(), cx);
  assert.ok(st.visitor?.trainer?.tower);
  menu.render(cx);
  click("menu-tower:on_click");
  st.visit(H.agents(), {}, null, Date.now(), cx);
  assert.ok(st.visitor?.trainer?.leaving, "given up: it goes");
});

// A trainer beaten: its balls, its words, its pay rising, then it walks off: all drawn.
// In a climb, or any trainer's battle: no limit on healing items (each takes your turn, as the
// games': the trainer's Pokémon strikes), each one counted for its turn.
test("a trainer's battle and the Tower: heals without limit, each one counted", () => {
  seed();
  const KEY = `${ids.MOD}-tower`, VK = `${ids.MOD}-visitor`, HP = `${ids.MOD}-hp`;
  H.store.set(KEY, { v: 1, best: 0, run: { at: Date.now() - 1000, wins: 0, faints: 0, out: [], nextAt: 0 } });
  H.store.set(VK, { at: Date.now(), v: { id: 7, trainer: { fought: true, idx: 0, team: [{ dex: 25 }], fighter: H.agents().find((a) => a.pane === "p0").address } } });
  H.store.set(`${ids.MOD}-fighting`, { id: 7, pane: "p0" }); // (the strip's: p0 faces it)
  H.store.set(ids.BAG_KEY, { ...H.store.get(ids.BAG_KEY), items: { ...H.store.get(ids.BAG_KEY).items, berry: 5 } });
  const hurt = () => H.store.set(HP, { p0: { hp: 0.2, at: Date.now() } });
  const m = view({ mon: true, slot: "p0", current: { dex: 6 }, tag: "api" });
  const again = () => { hurt(); for (const k of Object.keys(K.handlers)) delete K.handlers[k]; m.render(cx); };
  for (let i = 0; i < 3; i++) { again(); click("mon-use-berry:on_click"); }
  again();
  assert.ok(K.handlers["mon-use-berry:on_click"], "a fourth, still");
  assert.equal(H.store.get(ids.BAG_KEY).items.berry, 2, "three eaten");
  assert.equal(H.store.get(`${ids.MOD}-trainer-heals`).n, 3, "each counted: its turn");
  // One not fighting, in the climb: one heal a floor (TOWER_BENCH_HEALS), then none.
  H.store.set(VK, { at: Date.now(), v: { id: 7, trainer: { fought: true, idx: 0, team: [{ dex: 25 }], fighter: "nobody" } } });
  H.store.set(`${ids.MOD}-fighting`, null); // (between its Pokémon, or beaten: no one faces it)
  again(); click("mon-use-berry:on_click");
  again();
  assert.ok(!K.handlers["mon-use-berry:on_click"], "not fighting: its floor's one heal used");
  assert.equal(H.store.get(KEY).run.benchHeals, 1);
  assert.equal(H.store.get(`${ids.MOD}-trainer-heals`).n, 3, "not fighting: no turn of the one fighting taken");
});

// In a climb, switching between yours on the strip is free; one swapped in from the Box comes in
// with its agent's health as it stood, less 10% (not a fresh one).
test("the Battle Tower: from the Box costs 10%, switching on the strip doesn't", () => {
  seed();
  const KEY = `${ids.MOD}-tower`, HP = `${ids.MOD}-hp`;
  H.store.set(KEY, { v: 1, best: 0, run: { at: Date.now() - 1000, wins: 0, faints: 0, out: [], nextAt: 0 } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.tick(cx);
  const now = Date.now();
  const tr = { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 9, nature: "calm" }], idx: 0, tower: 1, effort: 1.1, waited: true };
  st.visitor = { id: "sw", pick: { dex: 9, nature: "calm", trainer: true, mega: "off" }, dir: "l", row: 0, from: 600, to: 599, start: now - 5000, dur: 1000, x: 600, gift: "none", purse: 0, trainer: tr,
    halt: { kind: "trainer", x: 600, at: now, until: now + 120000, icon: "❗", face: "L" } };
  for (const a of ["t0", "t1"]) { const m = st.mons[a]; m.x = 560; m.moving = false; m.row = 0; }
  const hpOf = (a) => (Number.isFinite(st.mons[a].hp) ? st.mons[a].hp : 1);
  st.dropAt = { addr: "t0", dizzy: false };
  st.tick(cx);
  const t1Before = hpOf("t1");
  st.visitor.fight = null; st.visitor.pick.hp = 1;
  st.dropAt = { addr: "t1", dizzy: false };
  st.tick(cx);
  assert.equal(hpOf("t1"), t1Before, "switched on the strip: no cost");
  // From the Box, into p2 (hurt to 0.8): 0.7.
  H.store.set(HP, { p2: { hp: 0.8, at: Date.now() } });
  const menu = view({ mon: true, slot: "p2", current: { dex: 133 }, tag: "web", overlay: "ov" });
  menu.render(cx);
  click("mon-bring-box-1-133:on_click");
  assert.ok(Math.abs(H.store.get(HP).p2.hp - 0.7) < 1e-9, `from the Box: ${H.store.get(HP).p2.hp}`);
});

// Two of yours only: two lives, and the climb ends once both are out (it waited, three lives and
// nobody to send, till its trainer gave up).
test("the Battle Tower: as many lives as Pokémon, ended when none is left", () => {
  seed();
  const KEY = `${ids.MOD}-tower`;
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  H.store.set(KEY, { v: 1, best: 0, run: { at: Date.now(), wins: 2, faints: 0, out: [], nextAt: Date.now() + 99999 } });
  // Three agents: t0..t2 (p0..p2). Two of them out, the third closed: none left.
  st.towerFaint("t0", Date.now());
  st.towerFaint("t1", Date.now());
  assert.ok(H.store.get(KEY).run, "one still up: on");
  H.store.set(KEY, { ...H.store.get(KEY), run: { ...H.store.get(KEY).run, out: ["p0", "p1", "p2"] } });
  st.visit(H.agents(), {}, null, Date.now(), cx);
  assert.equal(H.store.get(KEY).run, null, "nobody left: over");
  assert.equal(st.towerOver?.why, "no one left");
  // Begun with two lives: a third agent opened in it adds one (three at most).
  H.store.set(KEY, { v: 1, best: 0, run: { at: Date.now(), wins: 0, faints: 0, out: [], nextAt: Date.now() + 99999, lives: 2 } });
  st.visit(H.agents(), {}, null, Date.now(), cx);
  assert.equal(H.store.get(KEY).run.lives, 3, "three on screen: three lives");
  st.towerFaint("t0", Date.now());
  st.towerFaint("t1", Date.now());
  assert.ok(H.store.get(KEY).run, "two down of three: on");
});

// A climb begun with a wild one walking by: it hurries off (not a whole walk across the strip),
// and the Tower's trainer comes in right after.
test("the Battle Tower: a wild one here hurries off for its trainer", () => {
  seed();
  const KEY = `${ids.MOD}-tower`;
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  const now = Date.now();
  st.visitor = { id: "wild", pick: { dex: 25 }, dir: "r", row: 0, from: -40, to: 1240, start: now - 2000, dur: 60000, x: 0, purse: 0 };
  H.store.set(KEY, { v: 1, best: 0, run: { at: now, wins: 0, faints: 0, out: [], nextAt: 0 } });
  st.visit(H.agents(), {}, null, now, cx);
  assert.ok(st.visitor.hurry && st.visitor.dur < 15000, `it hurries (${Math.round(st.visitor.dur)} ms)`);
  st.render(cx);
  st.visit(H.agents(), {}, null, now + st.visitor.dur + 10, cx);
  assert.equal(st.visitor, null, "gone");
  st.visit(H.agents(), {}, null, now + 20000, cx);
  assert.equal(st.visitor?.trainer?.tower, 1, "the Tower's trainer, right after");
});

// A Revive in a climb: the one fainted is back in it (its heal for the floor; the life stays lost).
test("the Battle Tower: a Revive brings one back into the climb", () => {
  seed();
  const KEY = `${ids.MOD}-tower`, HP = `${ids.MOD}-hp`;
  H.store.set(KEY, { v: 1, best: 0, run: { at: Date.now() - 1000, wins: 1, faints: 1, out: ["p0"], nextAt: 0, lives: 3 } });
  H.store.set(HP, { p0: { hp: 0, at: Date.now() - 500, rest: Date.now() + 600000 } });
  const m = view({ mon: true, slot: "p0", current: { dex: 6 }, tag: "api", overlay: "ov" });
  m.render(cx);
  click("mon-use-revive:on_click");
  const run = H.store.get(KEY).run;
  assert.ok(!run.out.includes("p0"), "back in the climb");
  assert.equal(run.faints, 1, "its life stays lost");
  assert.equal(run.heals, 1, "the floor's heal");
  // Fainted again, a second Revive the same floor: none (one heal a floor for ones not fighting,
  // the one that fainted fighting too).
  H.store.set(KEY, { ...H.store.get(KEY), run: { ...H.store.get(KEY).run, out: ["p0"] } });
  H.store.set(`${ids.MOD}-visitor`, { at: Date.now(), v: { id: 9, trainer: { fought: true, idx: 0, team: [{ dex: 25 }], fighter: H.agents().find((a) => a.pane === "p0").address } } });
  H.store.set(`${ids.MOD}-fighting`, { id: 9, pane: "p0" });
  H.store.set(HP, { p0: { hp: 0, at: Date.now() - 500, rest: Date.now() + 600000 } });
  H.store.set(ids.BAG_KEY, { ...H.store.get(ids.BAG_KEY), items: { ...H.store.get(ids.BAG_KEY).items, revive: 2 } });
  for (const k of Object.keys(K.handlers)) delete K.handlers[k];
  m.render(cx);
  assert.ok(!K.handlers["mon-use-revive:on_click"], "no second Revive this floor");
});

// A climb over: each one's health as it stood (no healing in it), healing again from now.
test("the Battle Tower: health as it stood when the climb ends", () => {
  seed();
  const KEY = `${ids.MOD}-tower`, HP = `${ids.MOD}-hp`;
  const now = Date.now(), from = now - 5 * 60000;
  H.store.set(KEY, { v: 1, best: 0, run: { at: from, wins: 1, faints: 0, out: [], nextAt: 0 } });
  H.store.set(HP, { p0: { hp: 0.3, at: from + 60000 } }); // hurt in the climb, 4 minutes ago
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  st.towerEnd(now, "given up");
  const r = H.store.get(HP).p0;
  assert.equal(r.hp, 0.3, "not healed in the climb");
  assert.ok(r.at >= now, "healing from now");
});

test("a trainer beaten draws its win (balls, words, pay, walking off)", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  const now = Date.now();
  for (const won of [100, 2600, 4000]) {
    st.visitor = { id: `w-${won}`, pick: { dex: 9, hp: 0 }, dir: "l", row: 0, from: 1100, to: 1099, start: now - 9000, dur: 1000, fainted: now - won - 2200,
      fight: { at: now - won - 3000, until: now - won - 2500, x: 1100, ownX: 1000, fainted: true, hp: 0, own: "t0" },
      trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 3 }, { dex: 6 }, { dex: 9 }], idx: 2, beaten: now - won, winner: "t0", paid: { money: 540, items: [["rare-candy", 3]] } } };
    st.render(cx);
  }
});

// Who moves first in a battle: the faster. Snorlax (slow) on an Electrode (fast): it strikes first,
// and Snorlax after it lands (if still up).
test("the faster moves first against a wild one", () => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p0: { dex: 143, jobs: 3 } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: "fast", pick: { dex: 101, hp: 1 }, dir: "l", row: 0, from: 600, to: 599, start: now - 5000, dur: 1000, x: 600, purse: 0, halt: { kind: "curious", x: 600, at: now, until: now + 60000 } };
  const m = st.mons.t0; m.x = 560; m.moving = false;
  st.dropAt = { addr: "t0", dizzy: false };
  st.tick(cx);
  const fx = st.visitor.fight;
  assert.ok(fx, "a fight");
  assert.equal(fx.wildFirst, true, "Electrode is faster");
  assert.ok(fx.backHit < fx.hitAt, "its blow lands first");
  // The other way round: yours the Electrode, the wild one a Snorlax: yours first.
  st.visitor = { id: "slow", pick: { dex: 143, hp: 1 }, dir: "l", row: 0, from: 600, to: 599, start: now - 5000, dur: 1000, x: 600, purse: 0, halt: { kind: "curious", x: 600, at: now, until: now + 60000 } };
  setPanes({ ...H.store.get(ids.MOD).panes, p0: { dex: 101, jobs: 3 } });
  st.mons.t0.restUntil = 0; st.mons.t0.react = null; st.mons.t0.pauseUntil = 0;
  st.tick(cx);
  st.mons.t0.x = 560; st.mons.t0.moving = false;
  st.dropAt = { addr: "t0", dizzy: false };
  st.tick(cx);
  const fx2 = st.visitor.fight;
  assert.ok(fx2 && !fx2.wildFirst && fx2.hitAt < fx2.backHit, "yours faster: yours first");
});

// Moments: a trainer's ball arcing out and opening, a shiny's sparkles walking in, one of yours
// greying out as it faints: each drawn at each beat.
test("send-out ball, shiny sparkles, a faint: drawn at every beat", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  const now = Date.now();
  for (const t of [10, 300, 560, 900, 2000]) {
    st.visitor = { id: `s${t}`, pick: { dex: 9, trainer: true }, dir: "l", row: 0, from: 1100, to: 1099, start: now - 9000, dur: 1000, x: 1100, purse: 0, gift: "none",
      sentOut: { at: now - t, dex: 9 }, halt: { kind: "trainer", x: 1100, at: now - t, until: now + 60000, icon: "❗", face: "L" },
      trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 3 }, { dex: 9 }], idx: 1, waited: true } };
    st.render(cx);
  }
  for (const t of [10, 400, 1500]) {
    st.visitor = { id: `y${t}`, pick: { dex: 25, shiny: true }, dir: "r", row: 0, from: -40, to: 1240, start: now - t, dur: 60000, purse: 0 };
    st.render(cx);
  }
  st.visitor = null;
  st.tick(cx);
  st.mons.t0.faintAt = now - 100;
  st.render(cx);
});

test("the strip draws", () => {
  seed();
  const v = view({ rows: 1, scale: 0.75 });
  v.sized = true; v.width = 1200; v.height = 112;
  v.render(cx);
});

// A trainer in its corner: the others on its row walk out of its side, so the fight reads on its
// own; the one fighting it stays.
test("a trainer: those not fighting it step out of its side of the strip", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: "tr", pick: { dex: 9, hp: 1 }, dir: "l", row: 0, from: 1100, to: 1099, start: now - 9000, dur: 1000, x: 1100, purse: 0,
    halt: { kind: "trainer", x: 1100, at: now, until: now + 60000, face: "L" },
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 9 }, { dex: 6 }], idx: 0, waited: true, fighter: "t0" } };
  for (const [k, x] of [["t0", 1000], ["t1", 1050], ["t2", 1080]]) Object.assign(st.mons[k], { x, from: x, target: x, moving: false, pauseUntil: now + 60000, react: null });
  st.tick(cx);
  const [f, o, o2] = ["t0", "t1", "t2"].map((k) => st.mons[k]);
  assert.ok(!f.moving || f.target > 900, "the fighter stays");
  assert.ok(o.moving && o.target < 1100 - 80 - 37, `t1 steps out (to ${o.target})`);
  assert.ok(o2.moving && o2.target < 1100 - 80 - 37, `t2 steps out (to ${o2.target})`);
  // Apart, with room for their names (they bunched up at the zone's edge, names cut short).
  assert.ok(Math.abs(o.target - o2.target) >= 100, `${o.target} ${o2.target}`);
  // One far off stays put.
  Object.assign(st.mons.t1, { x: 300, from: 300, target: 300, moving: false, pauseUntil: now + 60000 });
  st.tick(cx);
  assert.ok(!st.mons.t1.moving, "one far off stays");
});

// A raid boss up mid-strip (or a friend's battle there): yours on its row don't walk through its
// spot (only the stop was kept clear before) nor wrap off that row while it's up.
test("a raid boss up: those on its row keep to their side of it and don't wrap", async () => {
  const ev = await import("../mods/pokemon-herd/events.js");
  seed();
  H.store.set(`${ids.MOD}-settings`, { v: 1, raids: true });
  await new Promise((r) => setTimeout(r, 300)); // (settings are read again after 250 ms)
  H.store.set(`${ids.MOD}-raid`, ev.newRaid(Date.now(), Math.random, { caught: new Set(), agents: 3, day: "d", eggs: 0 }));
  const st = view({ rows: 2, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.tick(cx);
  const real = Math.random;
  let walked = 0;
  try {
    for (const [r, x] of [[0.99, 200], [0.001, 200], [0.01, 1000], [0.3, 1000]]) {
      Math.random = () => r;
      const now = Date.now();
      for (const k of ["t0", "t1"]) Object.assign(st.mons[k], { x, from: x, target: x, moving: false, pauseUntil: now - 1, react: null, row: 0, entering: false, wrap: false, battleUntil: 0, seat: undefined });
      st.tick(cx);
      for (const k of ["t0", "t1"]) {
        const m = st.mons[k];
        if (!m.moving) continue;
        walked++;
        assert.equal(m.wrap, false, `${k} (${r}): no wrap off the boss's row`);
        if (x < 600) assert.ok(m.target < 600, `${k} (${r}) stays left of the boss (to ${m.target})`);
        else assert.ok(m.target > 600, `${k} (${r}) stays right of the boss (to ${m.target})`);
      }
    }
  } finally { Math.random = real; }
  assert.ok(walked > 0, "some walked");
});

// The Day Care: two of the Box left there from their cards, its line drawn; an egg's minutes of
// work done, it hatches into the Box (and the Pokédex), and the strip says so.
test("the Day Care: a pair from the Box, an egg hatching into it", () => {
  seed();
  const CARE = `${ids.MOD}-daycare`;
  setPanes({ ...H.store.get(ids.MOD).panes, "box-1-133": { dex: 133, gender: "m", hearts: 2 }, "box-3-448": { dex: 448, gender: "f", hearts: 1 } });
  view({ bag: true, tab: "box", sel: "box-1-133" }).render(cx);
  click("box-care-box-1-133:on_click");
  assert.deepEqual(H.store.get(CARE).pair, ["box-1-133"]);
  const v = view({ bag: true, tab: "box", sel: "box-3-448" });
  v.render(cx);
  click("box-care-box-3-448:on_click");
  assert.deepEqual(H.store.get(CARE).pair, ["box-1-133", "box-3-448"]);
  v.render(cx); // its line: Eevee ♂ & Lucario ♀, they get along
  // Taken back out: one left.
  click("box-care-box-3-448:on_click");
  assert.deepEqual(H.store.get(CARE).pair, ["box-1-133"]);
  // An egg one minute from hatching: a minute of work and it's a Riolu in the Box.
  H.store.set(CARE, { v: 1, pair: ["box-1-133", "box-3-448"], egg: { dex: 447, need: 60, done: 59, at: 1 } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  st.dayCare(2, Date.now());
  const born = Object.entries(picks()).find(([k, p]) => k.startsWith("box-") && p.dex === 447);
  assert.ok(born && born[1].hatched && born[1].hearts === 2 && born[1].nature, "a Riolu, hatched");
  assert.ok(H.store.get(`${ids.MOD}-dex`).caught.includes(447));
  const care = H.store.get(CARE);
  assert.equal(care.egg, null);
  assert.equal(care.last.dex, 447);
  st.render(cx); // "🥚 Riolu hatched · in the Box"
  // A click on it: the Box, with the Riolu picked.
  H.log.opened.length = 0;
  click("pokemon-hatched:on_mouse_down:left");
  assert.equal(care.last.slot, born[0]);
  assert.equal(H.log.opened.at(-1)?.props?.sel, born[0], JSON.stringify(H.log.opened.at(-1)));
  view({ bag: true, tab: "box", sel: born[0] }).render(cx);
});

// A wild one first drawn late (its picture came in after it set off): drawn where it has got to,
// not at the edge (from there it crossed the whole strip in what was left of its walk, flying).
test("a wild one drawn late starts where it has walked to by now", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  const now = Date.now();
  st.visitor = { id: "late", pick: { dex: 132, hp: 1 }, dir: "l", row: 0, from: 1000, to: 0, start: now - 20000, dur: 40000, purse: 0 };
  st.render(cx);
  const mid = 128 / 2, x = K.lefts["visitor-late-0"] + mid;
  assert.ok(Math.abs(x - 500) < 20, `drawn at ${x}, where it is by now: ~500`);
});

// A trainer's balls (one a Pokémon, grey once down) always show: walking in too, and no tag
// under it (sent out…, hover) over them: the tags keep off the trainer's side.
test("a trainer's balls always show: walking in, and no tag over them", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  const now = Date.now();
  const team = [{ dex: 3 }, { dex: 6 }, { dex: 9 }];
  // Walking in (not in its corner yet).
  st.visitor = { id: "walkin", pick: { dex: 3, hp: 1 }, dir: "l", row: 0, from: 1240, to: 1000, start: now - 1000, dur: 8000, purse: 0,
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team, idx: 0 } };
  st.render(cx);
  assert.ok("trainer-balls-walkin" in K.lefts, "its balls, walking in");
  // In its corner, its next one just sent out: "… sent out …" kept left of the trainer.
  st.visitor = { id: "corner", pick: { dex: 6, hp: 1 }, dir: "l", row: 0, from: 1100, to: 1099, start: now - 9000, dur: 1000, x: 1100, purse: 0,
    halt: { kind: "trainer", x: 1100, at: now, until: now + 60000, face: "L" }, sentOut: { at: now - 1000, dex: 6 },
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team, idx: 1, waited: true } };
  st.render(cx);
  const trainerX = 1100 + st.trainerGap(st.visitor, 0.75), half = st.trainerSize(st.visitor, 0.75).w / 2;
  assert.ok(K.lefts["visitor-tag-corner"] + 300 <= trainerX - half, `tag ends at ${K.lefts["visitor-tag-corner"] + 300}, trainer from ${trainerX - half}`);
});

// Abilities in a battle: yours a Gyarados (Intimidate), the wild one a Snorlax with Thick Fat:
// said in the first hit's words (no tag of their own over the fight), once each.
test("abilities in a fight: Intimidate as they meet, over its head before the moves, once", () => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p0: { dex: 130, jobs: 3, abil: 0 } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: "fat", pick: { dex: 143, hp: 1, abil: 1 }, dir: "l", row: 0, from: 600, to: 599, start: now - 5000, dur: 1000, x: 600, purse: 0, halt: { kind: "curious", x: 600, at: now, until: now + 60000 } };
  Object.assign(st.mons.t0, { x: 560, moving: false });
  st.dropAt = { addr: "t0", dizzy: false };
  st.tick(cx);
  const fx = st.visitor.fight;
  assert.ok(fx, "a fight");
  // Intimidate: over Gyarados's head at once, on its own, before any move (the fight held back).
  const note = (st.mons.t0.sparNotes ?? []).find((n) => /Intimidate/.test(n.text));
  assert.ok(note && note.at - now < 600, JSON.stringify(st.mons.t0.sparNotes));
  assert.ok(fx.at >= note.until - 400, `moves from ${fx.at - now}, Intimidate till ${note.until - now}`);
  const said = [fx.blow?.word?.[0], st.mons.t0.blows?.at(-1)?.word?.[0]].join(" | ");
  assert.doesNotMatch(said, /Intimidate/); // not in a hit's words
  assert.ok(st.visitor.abil.w.st.atk <= -1, "Snorlax's Attack a stage down (more if its own move lowered it: Superpower)");
  st.render(cx);
  assert.ok(!Object.keys(K.tops).some((k) => k.startsWith("abil-")), "no ability tag over the fight");
  // The next exchange: Intimidate isn't said again.
  st.visitor.fight = null; st.mons.t0.restUntil = 0; st.mons.t0.battleUntil = 0; st.mons.t0.blows = [];
  Object.assign(st.mons.t0, { x: 560, moving: false });
  st.dropAt = { addr: "t0", dizzy: false };
  st.tick(cx);
  const again = [st.visitor.fight?.blow?.word?.[0], st.mons.t0.blows?.at(-1)?.word?.[0], ...(st.mons.t0.sparNotes ?? []).filter((n) => n.at > note.at).map((n) => n.text)].join(" | ");
  assert.doesNotMatch(again, /Intimidate/);
});

// A big one whose head nears the strip's top: its move's name and its ability over its head go
// under its health bar, not on it (pinned to the top, they hid a trainer's Pokémon's bar).
test("a big one's words keep off its health bar", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.sized = true; st.width = 1200; st.height = 112;
  const big = { x: 4, y: 4, w: 60, h: 90 }, cut = (n) => ({ path: `x/${n}.gif`, w: 96, h: 96, box: big });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  const now = Date.now();
  st.visitor = { id: "big", pick: { dex: 143, hp: 0.6 }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
    fight: { at: now - 500, hitAt: now - 300, backAt: now - 100, backLaunch: now + 100, backHit: now + 400, until: now + 2000, x: 800, ownX: 700, own: "t0", hp: 0.6,
      back: { hp: 0.5 }, wildMove: { type: "normal", name: "Body Slam", physical: true }, ownMove: { type: "fire", name: "Ember" } } };
  st.render(cx);
  st.render(cx); // (the move's name: in place from the second draw)
  const move = K.tops["mvw-big-" + st.visitor.fight.at];
  // No room above (its head near the top): the move's name just under its bar (bar + 7), never
  // pinned to the top on the bar (2, before).
  assert.ok(move > 2, `move at ${move}`);
});

// The wild one's Intimidate: over its head as they meet, the moves after it.
test("a wild one's Intimidate: said over its head first", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: "gy", pick: { dex: 130, hp: 1, abil: 0 }, dir: "l", row: 0, from: 600, to: 599, start: now - 5000, dur: 1000, x: 600, purse: 0, halt: { kind: "curious", x: 600, at: now, until: now + 60000 } };
  Object.assign(st.mons.t0, { x: 560, moving: false });
  st.dropAt = { addr: "t0", dizzy: false };
  st.tick(cx);
  const fx = st.visitor.fight;
  assert.equal(fx.entry?.text, "Intimidate");
  assert.ok(fx.at >= fx.entry.until - 400, "the moves after it");
  st.render(cx);
});

// A wild one walking: a redraw a second or two after the last (something else on the strip) keeps
// its walk as it is (it went on a new leg, its walking picture starting over: it seemed to glide);
// only a long gap (the window hidden) sets it off again from where it is.
test("a walking wild one keeps its leg through ordinary redraws", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  const now = Date.now();
  st.visitor = { id: "walk", pick: { dex: 143, hp: 1 }, dir: "l", row: 0, from: 1000, to: -40, start: now - 3000, dur: 23000, purse: 0, leg: 0 };
  st.render(cx);
  st.drawnAt = Date.now() - 1600; // the last frame 1.6 s ago: an ordinary gap
  st.render(cx);
  assert.equal(st.visitor.leg, 0, "the same leg");
  st.drawnAt = Date.now() - 5000; // 5 s without a frame: the window was hidden
  st.render(cx);
  assert.equal(st.visitor.leg, 1, "set off again from where it is");
});

// The Bag's Day Care tab: empty, its candidates; one left there from it, its partners; Take back;
// a hatched one a click away from its card in the Box.
test("the Day Care tab: leave two, take one back, the hatched ones", () => {
  seed();
  const CARE = `${ids.MOD}-daycare`;
  setPanes({ ...H.store.get(ids.MOD).panes, "box-1-133": { dex: 133, gender: "m", hearts: 2 }, "box-3-448": { dex: 448, gender: "f", hearts: 1 }, "box-9-132": { dex: 132, caught: 5 } });
  const v = view({ bag: true, tab: "care" });
  v.render(cx);
  assert.ok(K.handlers["care-in-box-9-132:on_click"], "Ditto offered");
  // The search: "luc" leaves Lucario only.
  for (const k of Object.keys(K.handlers)) if (k.startsWith("care-in-")) delete K.handlers[k];
  v.careQuery = "luc"; v.render(cx);
  assert.ok(K.handlers["care-in-box-3-448:on_click"], "Lucario a match");
  assert.ok(!K.handlers["care-in-box-9-132:on_click"], "Ditto not");
  v.careQuery = ""; v.render(cx);
  click("care-in-box-1-133:on_click");
  assert.deepEqual(H.store.get(CARE).pair, ["box-1-133"]);
  v.render(cx);
  assert.ok(K.handlers["care-in-box-3-448:on_click"], "Lucario ♀ offered for Eevee ♂");
  click("care-in-box-3-448:on_click");
  assert.deepEqual(H.store.get(CARE).pair, ["box-1-133", "box-3-448"]);
  v.render(cx);
  click("care-out-box-1-133:on_click");
  assert.deepEqual(H.store.get(CARE).pair, ["box-3-448"]);
  // An egg, and one hatched before.
  H.store.set(CARE, { v: 1, pair: ["box-1-133", "box-3-448"], egg: { dex: 133, need: 60, done: 20, at: 1 }, hatched: 1, born: [{ dex: 448, slot: "box-3-448", at: 1 }] });
  v.render(cx);
  click("care-born-box-3-448:on_click");
  assert.equal(v.bagTab, "box");
  assert.equal(v.boxSel, "box-3-448");
});

// The picker's 📦 Box filter: only the kinds waiting in the Box (a click: its preview, those of it
// there to bring out).
test("the picker's Box filter: the kinds waiting in the Box", () => {
  seed();
  const v = picker();
  v.filtersOpen = true; // (the chips show with the filters open)
  v.render(cx);
  click("only-box:on_click");
  assert.equal(v.only.box, true);
  const keys = v.searchOnly().keys;
  assert.ok(keys.has("133") && keys.has("448"), [...keys].join(","));
  assert.ok(!keys.has("6") && !keys.has("37"), "not those with agents");
  v.render(cx);
});

// A spar: both awake through it (asleep, its zZ showed over one throwing Earthquake).
test("a spar keeps both awake", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.tick(cx);
  const now = Date.now();
  Object.assign(st.mons.t0, { x: 500, moving: false, react: null, awakeUntil: 0 });
  Object.assign(st.mons.t1, { x: 520, moving: false, react: null, awakeUntil: 0 });
  st.dropAt = { addr: "t0", dizzy: false };
  st.tick(cx);
  const [a, b] = [st.mons.t0, st.mons.t1];
  assert.ok(a.react?.seq, "a spar");
  assert.ok(a.awakeUntil > a.react.until && b.awakeUntil > b.react.until, `${a.awakeUntil - now} ${b.awakeUntil - now}`);
  st.render(cx);
});

// A spar: one put to sleep wears SLP over it from "It fell asleep!" till "It woke up!" (it showed
// only the passing words before), the fight's dice fixed (a seed that sleeps one and wakes it).
test("a spar: one put to sleep shows SLP from then till it wakes", () => {
  const realRandom = Math.random, clock = lanClock();
  try {
    let st = null, slept = null;
    for (let s = 1; s <= 200 && !slept; s++) {
      seed();
      setPanes({ ...picks(), p0: { dex: 97, jobs: 1, mega: "off", moves: ["Hypnosis", "Confusion"] }, p1: { dex: 3, jobs: 1, mega: "off" } });
      st = view({ rows: 1, scale: 0.75 });
      st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
      const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
      const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
      st.sprites = new Proxy({}, { get: () => meta, set: () => true });
      st.tick(cx);
      Object.assign(st.mons.t0, { x: 500, moving: false, react: null, awakeUntil: 0 });
      Object.assign(st.mons.t1, { x: 520, moving: false, react: null, awakeUntil: 0 });
      let x = s * 2654435761 >>> 0;
      Math.random = () => ((x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 4294967296);
      st.dropAt = { addr: "t0", dizzy: false };
      st.tick(cx);
      Math.random = realRandom;
      const m = st.mons.t1, seq = m.react?.seq ?? [];
      const fell = seq.find((x) => x.note?.[0] === "effect" && x.note[1] === "slp");
      const woke = fell && seq.find((x) => x.at > fell.at && x.note?.[0] === "skip" && x.note[1] === "wake");
      if (woke && !(st.mons.t0.react?.seq ?? []).some((x) => x.note?.[0] === "effect" && ["slp", "par", "brn", "psn", "frz"].includes(x.note[1]))) slept = { fell: fell.at, woke: woke.at, until: m.react.until };
    }
    assert.ok(slept, "a seed where Venusaur falls asleep and wakes");
    const at = (t) => { clock.add(t - Date.now()); return drawn(st); };
    assert.doesNotMatch(at(slept.fell - 50), /\bSLP\b/, "awake till then");
    assert.match(at(slept.fell + 50), /\bSLP\b/, "asleep: its tag");
    assert.match(at(slept.woke - 50), /\bSLP\b/, "still asleep");
    assert.doesNotMatch(at(slept.woke + 50), /\bSLP\b/, "woke: gone");
  } finally { Math.random = realRandom; clock.restore(); }
});

// A trainer's ❗: as it spots you, till its first battle (not over every pause between blows).
test("a trainer's ! only till its first battle", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: "tr", pick: { dex: 9, hp: 1 }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
    halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 9 }, { dex: 6 }], idx: 0, waited: true } };
  Object.assign(st.mons.t0, { x: 760, moving: false, react: null });
  st.dropAt = { addr: "t0", dizzy: false };
  st.tick(cx);
  assert.equal(st.visitor.trainer.fought, true);
  // Between blows, waiting again: no ❗.
  st.visitor.fight = null;
  st.visitor.halt = { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" };
  st.render(cx);
});

// The Rival: it comes with its starter's line (chosen the first time), counted; its entrance drawn.
test("the Rival comes: its team, its visit counted, its entrance", () => {
  seed();
  const RIVAL = `${ids.MOD}-rival`;
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { rival: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  const now = Date.now();
  const tr = st.rivalComes(now, () => null);
  assert.equal(tr.cls, "rival");
  assert.equal(tr.team.length, 3);
  const r = H.store.get(RIVAL);
  assert.equal(r.meets, 1);
  assert.ok(r.starter > 0 && r.nextAt > now);
  // In its corner, its entrance under way.
  st.visitor = { id: "rv", pick: { dex: tr.team[0].dex, hp: 1 }, dir: "l", row: 0, from: 1100, to: 1099, start: now - 9000, dur: 1000, x: 1100, purse: 0,
    halt: { kind: "trainer", x: 1100, at: now, until: now + 60000, icon: "❗", face: "L" },
    trainer: { ...tr, idx: 0, lives: 3, waited: true, introAt: now - 1000, greet: "Hey!", record: [1, 2] } };
  st.render(cx);
  assert.ok("rival-in-rv-bar0" in K.lefts && "rival-in-rv-say" in K.lefts, "its bars and challenge");
});

// The Rival's rules: swapping in one of yours while the one before is still up costs a free hit
// (it strikes, yours doesn't); its Potion on one in the red (its turn: no strike).
test("the Rival: a switch costs a free hit; its Potion", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { rival: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  const rival = (hp) => ({ id: `rv${hp}`, pick: { dex: 9, hp, abil: 0 }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
    halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
    trainer: { cls: "rival", title: "Rival", name: "Blaze", rival: true, team: [{ dex: 9 }, { dex: 3 }, { dex: 6 }], idx: 0, waited: true, lives: 3, potions: 2, effort: 1.55 } });
  // Its Potion: in the red, it drinks (+50%), and doesn't strike back.
  st.visitor = rival(0.2);
  Object.assign(st.mons.t0, { x: 760, moving: false, react: null });
  st.dropAt = { addr: "t0", dizzy: false };
  st.tick(cx);
  assert.equal(st.visitor.trainer.potions, 1);
  assert.equal(st.visitor.fight.back, null, "its turn the Potion");
  assert.match(st.visitor.fight.entry?.text ?? "", /Potion/);
  // A switch: t0 still up, t1 dropped in: it strikes, t1 doesn't.
  st.visitor = rival(1);
  st.visitor.abil = { own: "t0", idx: 0, o: { ab: "", hp: 1, st: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } }, w: { ab: "", hp: 1, st: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } } };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0 });
  st.dropAt = { addr: "t1", dizzy: false };
  st.tick(cx);
  const fx = st.visitor.fight;
  assert.ok(fx.back && fx.blow === null, "it struck, yours didn't");
  assert.ok((st.mons.t1.sparNotes ?? []).some((n) => /Switched/.test(n.text)));
});

// An item used on yours in a trainer's battle takes your turn (the games'): its Pokémon strikes the
// one of yours facing it, yours doesn't; a moment after, once.
test("a trainer: an item takes your turn", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  const side = { ab: "", hp: 1, st: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } };
  st.visitor = { id: "tri", pick: { dex: 9, hp: 1, abil: 0 }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
    halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 9 }, { dex: 6 }], idx: 0, waited: true, fought: true, fighter: "t1" },
    abil: { own: "t1", idx: 0, o: { ...side }, w: { ...side } } };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
  H.store.set(`${ids.MOD}-trainer-heals`, { id: "tri", n: 1, at: Date.now() });
  st.tick(cx);
  assert.ok(st.visitor.trainer.itemTurn && !st.visitor.fight, "its turn, in a moment");
  st.visitor.trainer.nextAt = Date.now() - 1;
  st.tick(cx); st.tick(cx); // (picked up, then played)
  const fx = st.visitor.fight;
  assert.ok(fx?.back && fx.blow === null, "it struck, yours didn't");
  assert.ok((st.mons.t1.sparNotes ?? []).some((n) => /Item used/.test(n.text)));
  assert.equal(st.visitor.trainer.itemTurn, false, "once");
});

// Picked up, healed, dropped back on it: the item's turn is still paid (it strikes, yours doesn't);
// it went unpaid when yours wasn't standing there as the turn came.
test("a trainer: an item used on one picked up still takes your turn", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  const side = { ab: "", hp: 1, st: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } };
  st.visitor = { id: "trh", pick: { dex: 9, hp: 1, abil: 0 }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
    halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 9 }, { dex: 6 }], idx: 0, waited: true, fought: true, fighter: "t1" },
    abil: { own: "t1", idx: 0, o: { ...side }, w: { ...side } } };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
  st.drag = { addr: "t1", moved: true, start: { x: 0, y: 0 } }; // (picked up)
  H.store.set(`${ids.MOD}-trainer-heals`, { id: "trh", n: 1, at: Date.now() });
  st.tick(cx);
  st.visitor.trainer.nextAt = Date.now() - 1;
  st.tick(cx);
  assert.ok(!st.visitor.fight && st.visitor.trainer.owedTurn, "held: the turn owed");
  st.dragEnd(cx); // (dropped back on it)
  st.tick(cx);
  const fx = st.visitor.fight;
  assert.ok(fx?.back && fx.blow === null, "it struck, yours didn't");
  assert.equal(st.visitor.trainer.owedTurn, false, "paid");
});

// A heal on the one fighting is paid with its turn however the next exchange comes (dropped on
// it at once, Choose moves): it was free when the drop came first. And the one facing it is
// shared only while its Pokémon can strike (none once it's fainted: heals there are limited).
test("a trainer: a heal not paid for is the next exchange's turn; no one faces a fainted one", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  const side = { ab: "", hp: 1, st: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } };
  st.visitor = { id: "trpay", pick: { dex: 9, hp: 1, abil: 0 }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
    halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 9 }, { dex: 6 }], idx: 0, waited: true, fought: true, fighter: "t1" },
    abil: { own: "t1", idx: 0, o: { ...side }, w: { ...side } } };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
  H.store.set(`${ids.MOD}-trainer-heals`, { id: "trpay", n: 1, at: Date.now() });
  st.dropAt = { addr: "t1", dizzy: false }; // (dropped on it before its turn came)
  st.tick(cx);
  const fx = st.visitor.fight;
  assert.ok(fx?.back && fx.blow === null, "the heal's turn: it struck, yours didn't");
  assert.equal(H.store.get(`${ids.MOD}-fighting`)?.pane, H.agents().find((a) => a.address === "t1").pane);
  st.visitor.fight = null; st.visitor.fainted = Date.now();
  st.tick(cx);
  assert.equal(H.store.get(`${ids.MOD}-fighting`), null, "its Pokémon fainted: no one faces it");
});

// Giga Impact chosen (not risen): its next turn resting, "It must recharge!", no blow.
test("a trainer's battle: Giga Impact, then a turn resting", () => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 143, jobs: 1, mega: "off", moves: ["Giga Impact"] } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  let rested = false;
  for (let i = 0; i < 10 && !rested; i++) {
    st.visitor = { id: `trgi${i}`, pick: { dex: 213, hp: 1, abil: 0, moves: ["Rock Slide"] }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
      halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
      trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 213, moves: ["Rock Slide"] }], idx: 0, waited: true } };
    Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
    st.dropAt = { addr: "t1", dizzy: false };
    st.tick(cx);
    if (st.visitor.fight?.ownMove?.name !== "Giga Impact" || st.visitor.fight.ownMove.miss || st.visitor.fight.fainted) continue;
    assert.equal(st.visitor.abil.o.recharge, true, "resting next");
    st.visitor.fight = null; st.mons.t1.sparNotes = [];
    st.dropAt = { addr: "t1", dizzy: false };
    st.tick(cx);
    rested = st.visitor.fight?.blow === null && st.mons.t1.sparNotes.some((n) => /recharge/.test(n.text));
  }
  assert.ok(rested, "its turn resting");
});

// Outrage, as the games: held to it (its rampage) whatever it would choose, even on a Fairy it does
// nothing to (and that ends it, no confusion); its last turn landed: confused by fatigue.
test("a trainer's battle: a rampage holds it to Outrage, then confusion by fatigue", () => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 149, jobs: 1, mega: "off", moves: ["Outrage", "Fire Punch"] } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  const stage0 = () => ({ atk: 0, def: 0, spa: 0, spd: 0, spe: 0 });
  const meet = (id, dex, moves) => {
    st.visitor = { id, pick: { dex, hp: 1, abil: 0, moves }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
      halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
      trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex, moves }], idx: 0, waited: true, fought: true, fighter: "t1" },
      abil: { own: "t1", okey: 149, idx: 0, o: { ab: "", hp: 1, st: stage0(), item: "", rampage: { move: "Outrage", left: 1 } }, w: { ab: "", hp: 1, st: stage0(), item: "" } } };
    Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [], hp: 1, hpAt: Date.now() });
    st.dropAt = { addr: "t1", dizzy: false };
    st.tick(cx);
    return st.visitor;
  };
  let fairy = 0, tired = 0;
  for (let i = 0; i < 12 && (!fairy || !tired); i++) {
    const v = meet(`trfa${i}`, 36, ["Moonblast"]); // Clefable: Outrage does nothing
    if (v.fight?.ownMove && !v.fight.wildFirst) {
      assert.equal(v.fight.ownMove.name, "Outrage", "held to it");
      assert.ok(!v.abil.o.rampage && !v.abil.o.confused, "ended, no confusion");
      fairy++;
    }
    const w = meet(`trsh${i}`, 213, ["Rock Slide"]); // Shuckle
    if (w.fight?.ownMove?.name === "Outrage" && !w.fight.ownMove.miss && w.fight.blow) { assert.ok(w.abil.o.confused >= 1, "confused by fatigue"); assert.ok(!w.abil.o.rampage); tired++; }
  }
  assert.ok(fairy > 0 && tired > 0, `${fairy} ${tired}`);
});

// Two-turn moves, as the games: Solar Beam's first exchange charging ("It took in sunlight!", no
// blow), its hit the next; Shadow Force out of reach while charging: the other's move misses.
test("a trainer's battle: Solar Beam charges an exchange, then hits; Shadow Force charging, out of reach", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.boostNow = () => ({ id: "clear", types: [] });
  st.tick(cx);
  const now = Date.now();
  const go = (id, dex, moves, keep = null) => {
    st.visitor = keep ?? { id, pick: { dex: 9, hp: 1, abil: 0, moves: ["Surf"] }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
      halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
      trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 9, moves: ["Surf"] }], idx: 0, waited: true } };
    st.visitor.fight = null;
    Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [], hp: 1, hpAt: Date.now() });
    st.dropAt = { addr: "t1", dizzy: false };
    st.tick(cx);
    return st.visitor;
  };
  let hit = 0, dodged = 0;
  for (let i = 0; i < 8 && (!hit || !dodged); i++) {
    setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 3, jobs: 1, mega: "off", moves: ["Solar Beam"] } });
    const v = go(`trsb${i}`);
    if (v.abil?.o?.charging === "Solar Beam") {
      assert.equal(v.fight.blow, null, "charging: no blow");
      assert.ok(st.mons.t1.sparNotes.some((n) => n.text === "It took in sunlight!"));
      const w = go(null, 0, 0, v);
      if (w.fight?.ownMove?.name === "Solar Beam" && w.fight.blow) { assert.equal(w.abil.o.charging, null); hit++; }
    }
    setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 487, jobs: 1, mega: "off", moves: ["Shadow Force"] } });
    const g = go(`trsf${i}`);
    if (g.abil?.o?.charging === "Shadow Force" && !g.fight.wildFirst && g.fight.back && !g.fight.back.setup) { assert.ok(g.fight.wildMove.miss, "out of reach"); dodged++; }
  }
  assert.ok(hit > 0 && dodged > 0, `${hit} ${dodged}`);
});

// Conditional power in a trainer's battle (abilities.js powerNow): Facade burned is 140; Avalanche
// (priority −4) moves after, 120 once hit.
test("a trainer's battle: Facade twice as strong burned; Avalanche last, doubled once hit", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  const go = (id, statuses = {}) => {
    st.visitor = { id, pick: { dex: 9, hp: 1, abil: 0, moves: ["Surf"] }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0, statuses,
      halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
      trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 9, moves: ["Surf"] }], idx: 0, waited: true } };
    Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [], hp: 1, hpAt: Date.now() });
    st.dropAt = { addr: "t1", dizzy: false };
    st.tick(cx);
    return st.visitor.fight;
  };
  let facade = 0, late = 0;
  for (let i = 0; i < 8 && (!facade || !late); i++) {
    setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 143, jobs: 1, mega: "off", moves: ["Facade"] } });
    const f = go(`trfc${i}`, { t1: "brn" });
    if (f?.ownMove?.name === "Facade") { assert.equal(f.ownMove.power, 140); facade++; }
    setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 461, jobs: 1, mega: "off", moves: ["Avalanche"] } });
    const a = go(`trav${i}`);
    if (a?.ownMove?.name === "Avalanche" && a.back && !a.back.setup) {
      assert.equal(a.wildFirst, true, "Avalanche after Weavile's faster Speed");
      assert.equal(a.ownMove.power, a.back.dmg > 0 ? 120 : 60);
      late++;
    }
  }
  assert.ok(facade > 0 && late > 0, `${facade} ${late}`);
});

// Dynamic Punch (always confuses): the trainer's Pokémon confused; Regenerator: switched out, a third back.
test("a trainer's battle: Dynamic Punch confuses; Regenerator heals one switched out", () => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 68, jobs: 1, mega: "off", moves: ["Dynamic Punch"] } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  let confused = false;
  for (let i = 0; i < 12 && !confused; i++) {
    st.visitor = { id: `trcf${i}`, pick: { dex: 143, hp: 1, abil: 0, moves: ["Body Slam"] }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
      halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
      trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 143, moves: ["Body Slam"] }], idx: 0, waited: true } };
    Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
    st.dropAt = { addr: "t1", dizzy: false };
    st.tick(cx);
    const fx = st.visitor.fight;
    if (fx?.ownMove?.name === "Dynamic Punch" && !fx.ownMove.miss && !fx.fainted) confused = st.visitor.abil.w.confused > 0;
  }
  assert.ok(confused, "Dynamic Punch: confused");
  // Regenerator: the one in (t1, hurt) switched out for t2: a third back.
  const side = { ab: "regenerator", hp: 0.4, st: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } };
  st.visitor = { id: "trreg", pick: { dex: 143, hp: 1, abil: 0, moves: ["Body Slam"] }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
    halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 143, moves: ["Body Slam"] }], idx: 0, waited: true, fought: true },
    abil: { own: "t1", okey: 68, idx: 0, o: { ...side }, w: { ab: "", hp: 1, st: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } } } };
  Object.assign(st.mons.t1, { hp: 0.4, hpAt: Date.now(), restUntil: 0, x: 600 });
  Object.assign(st.mons.t2, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
  st.dropAt = { addr: "t2", dizzy: false };
  st.tick(cx);
  assert.ok(st.mons.t1.hp > 0.7, `a third back: ${st.mons.t1.hp}`);
});

// Protean (Meowscarada): once it's Grass (Flower Trick first), Close Combat hits it as Grass: neutral,
// not as Grass/Dark (×2); before its move (the other faster), as Grass/Dark.
test("a trainer's battle: Protean's new type taken by the other's move", () => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 908, jobs: 1, mega: "off", abil: 2, moves: ["Flower Trick"] } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  const effs = [];
  for (let i = 0; i < 8; i++) {
    st.visitor = { id: `trpro${i}`, pick: { dex: 68, hp: 1, abil: 0, moves: ["Close Combat"] }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
      halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
      trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 68, moves: ["Close Combat"] }], idx: 0, waited: true } };
    Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
    st.dropAt = { addr: "t1", dizzy: false };
    st.tick(cx);
    const fx = st.visitor.fight;
    if (fx.back && !fx.back.setup && !fx.wildMove.miss && !fx.wildFirst && !fx.ownMove.miss && !fx.fainted) effs.push(fx.back.eff);
  }
  assert.ok(effs.length > 0);
  assert.ok(effs.every((e) => e === 1), `as Grass: neutral, ${effs}`);
  st.render(cx); // (its type tag, GRA, by its health bar)
});

// An ordinary trainer too, and the Tower's (as the games'): a switch with the one before still up
// costs a free hit.
test("a trainer: a switch costs a free hit (the Tower's too)", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  const side = { ab: "", hp: 1, st: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } };
  for (const tower of [undefined, 3]) {
    st.visitor = { id: `tr${tower}`, pick: { dex: 9, hp: 1, abil: 0 }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
      halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
      trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 9 }, { dex: 6 }], idx: 0, waited: true, ...(tower ? { tower } : {}) },
      abil: { own: "t0", idx: 0, o: { ...side }, w: { ...side } } };
    Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
    st.dropAt = { addr: "t1", dizzy: false };
    st.tick(cx);
    const fx = st.visitor.fight;
    const switchedNote = (st.mons.t1.sparNotes ?? []).some((n) => /Switched/.test(n.text));
    assert.ok(fx.back && fx.blow === null && switchedNote, `${tower ? "the Tower's" : "a trainer"}: it struck, yours didn't`);
  }
});

// A switch, as the games': the trainer's move is chosen against the one that was in (Garchomp's
// Earthquake for your Pikachu), and lands on the one that came in (your Pidgeot: no effect).
test("a trainer: switched in, its move was meant for the one before", () => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p0: { dex: 25, jobs: 1 }, p1: { dex: 18, jobs: 1 } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  const side = { ab: "", hp: 1, st: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } };
  let seen = 0;
  for (let i = 0; i < 6; i++) {
    st.visitor = { id: `trsw${i}`, pick: { dex: 445, hp: 1, abil: 0, moves: ["Earthquake", "Dragon Claw"] }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
      halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
      trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 445, moves: ["Earthquake", "Dragon Claw"] }], idx: 0, waited: true },
      abil: { own: "t0", okey: 25, idx: 0, o: { ...side }, w: { ...side } } };
    Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
    st.dropAt = { addr: "t1", dizzy: false };
    st.tick(cx);
    const fx = st.visitor.fight;
    assert.ok(["Earthquake", "Precipice Blades"].includes(fx.wildMove.name), fx.wildMove.name);
    assert.equal(fx.back.eff, 0, "Pidgeot flies: no effect");
    seen++;
  }
  assert.equal(seen, 6);
});

// Drain Punch in a trainer's battle: a share of what it dealt back, as its move lands (it was only
// in a spar between yours).
test("a trainer's battle: Drain Punch heals yours", () => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 448, jobs: 1, mega: "off", moves: ["Drain Punch"] } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  let healed = false;
  for (let i = 0; i < 8 && !healed; i++) {
    st.visitor = { id: `trdp${i}`, pick: { dex: 143, hp: 1, abil: 0, moves: ["Body Slam"] }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
      halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
      trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 143, moves: ["Body Slam"] }], idx: 0, waited: true },
      abil: { own: "t1", okey: 448, idx: 0, o: { ab: "", hp: 0.5, st: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } }, w: { ab: "", hp: 1, st: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } } } };
    Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
    st.dropAt = { addr: "t1", dizzy: false };
    st.tick(cx);
    const fx = st.visitor.fight;
    healed = fx.ownMove.name === "Drain Punch" && !fx.ownMove.miss && (st.mons.t1.sparNotes ?? []).some((n) => /drained/.test(n.text));
  }
  assert.ok(healed, "Drain Punch: health drained");
});

// One of yours down (the last blow knocked it out, still fainting): the next comes in free, as the
// games' (it counted as a switch: a free hit).
test("a trainer: the next one in after yours fainted is free", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  const side = (hp) => ({ ab: "", hp, st: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 } });
  st.visitor = { id: "tf", pick: { dex: 9, hp: 1, abil: 0 }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
    halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 9 }, { dex: 6 }], idx: 0, waited: true },
    abil: { own: "t0", idx: 0, o: side(0), w: side(1) } }; // t0 knocked out by the last blow (its kept health not written yet)
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
  st.dropAt = { addr: "t1", dizzy: false };
  st.tick(cx);
  assert.ok(!(st.mons.t1.sparNotes ?? []).some((n) => /Switched/.test(n.text)), "free: no switch");
});

// Another of yours in against a trainer: its Pokémon keeps its stages (its Moxie's), its Intimidate
// doesn't fire again. The Rival's first greeting is the first-meeting one.
test("a switch keeps the trainer's side; the Rival's first greeting", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  const side = (ab, atk = 0) => ({ ab, hp: 1, st: { atk, def: 0, spa: 0, spd: 0, spe: 0 } });
  st.visitor = { id: "ks", pick: { dex: 130, hp: 1, abil: 0 }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
    halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 130 }, { dex: 6 }], idx: 0, waited: true, tower: 1 },
    abil: { own: "t0", idx: 0, o: side(""), w: side("intimidate", 2), shown: ["w:intimidate"] } };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0 });
  st.dropAt = { addr: "t1", dizzy: false };
  st.tick(cx);
  assert.ok(st.visitor.abil.w.st.atk >= 2, `its Attack stage ${st.visitor.abil.w.st.atk}`);
  assert.equal(st.visitor.abil.o.st.atk, 0, "its Intimidate not again on yours");
  const tr = st.rivalComes(now, () => null);
  assert.match(tr.greet, /herd/);
});

// A strip that no longer counts drops its visitor (the new one takes it back as last settled);
// a trainer between its Pokémon is kept as it was, not lost to a reload.
test("a strip that stops counting drops its visitor; a trainer between Pokémon kept", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.sized = true; st.width = 1200; st.height = 112;
  const now = Date.now();
  globalThis.__copies.set("other", { at: now, shown: true }); // another strip, shown first, counts
  st.visitor = { id: "w", pick: { dex: 16, hp: 1 }, dir: "l", row: 0, from: 1000, to: -40, start: now - 3000, dur: 23000, purse: 0 };
  st.tick(cx);
  assert.equal(st.leader, false);
  assert.equal(st.visitor, null, "dropped");
  // Kept: a trainer whose Pokémon just fainted, its next to come.
  globalThis.__copies.clear();
  const KEY = `${ids.MOD}-visitor`;
  const lead = view({ rows: 1, scale: 0.75 });
  lead.sized = true; lead.width = 1200; lead.height = 112; lead.leader = true;
  lead.visitor = { id: "tk", pick: { dex: 9, hp: 0.5 }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 9 }, { dex: 6 }], idx: 0, waited: true } };
  lead.keepVisitor();
  assert.equal(H.store.get(KEY)?.v?.id, "tk");
  lead.visitor.fainted = now;
  lead.keepVisitor();
  assert.equal(H.store.get(KEY)?.v?.id, "tk", "kept as it was, not none");
});

// Both with Intimidate (your Gyarados and a wild one): said over each one's head.
test("both with Intimidate: said for each", () => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p0: { dex: 130, jobs: 3, abil: 0 } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: "gy2", pick: { dex: 130, hp: 1, abil: 0 }, dir: "l", row: 0, from: 600, to: 599, start: now - 5000, dur: 1000, x: 600, purse: 0, halt: { kind: "curious", x: 600, at: now, until: now + 60000 } };
  Object.assign(st.mons.t0, { x: 560, moving: false, react: null });
  st.dropAt = { addr: "t0", dizzy: false };
  st.tick(cx);
  // Each said, and the Attack it took off the other: "Atk↓" over the one it fell on.
  assert.equal(st.visitor.fight.entry?.text, "Intimidate · Atk↓");
  assert.ok((st.mons.t0.sparNotes ?? []).some((n) => n.text === "Intimidate · Atk↓"));
});

// A quick move first whatever the Speed: yours a slow Snorlax with Sucker Punch only, the wild
// one a fast Electrode: Snorlax strikes first.
test("a quick move (Sucker Punch) goes first, whatever the Speed", () => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p0: { dex: 143, jobs: 3, moves: ["Sucker Punch"] } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: "qk", pick: { dex: 101, hp: 1 }, dir: "l", row: 0, from: 600, to: 599, start: now - 5000, dur: 1000, x: 600, purse: 0, halt: { kind: "curious", x: 600, at: now, until: now + 60000 } };
  Object.assign(st.mons.t0, { x: 560, moving: false, react: null });
  st.dropAt = { addr: "t0", dizzy: false };
  st.tick(cx);
  const fx = st.visitor.fight;
  if (fx.ownMove.name === "Sucker Punch") assert.equal(fx.wildFirst, false, "Sucker Punch first");
});


// The Rival's next one out: the one that suits the fight against yours (your Charizard: its
// Blastoise before its Venusaur), its ace kept for last.
test("the Rival sends the best-suited one next", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { rival: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: "rs", pick: { dex: 25, hp: 0 }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0, fainted: now - 6000,
    fight: { at: now - 7000, until: now - 6000, hitAt: now - 6500, x: 800, ownX: 760, own: "t0", fainted: true, hp: 0, back: null },
    trainer: { cls: "rival", title: "Rival", name: "Blaze", rival: true, team: [{ dex: 25 }, { dex: 3 }, { dex: 9 }, { dex: 6 }], idx: 0, waited: true, lives: 3, potions: 2, effort: 1.55, fighter: "t0" } };
  st.tick(cx);
  const tr = st.visitor.trainer;
  assert.equal(tr.idx, 1);
  assert.equal(tr.team[1].dex, 9, tr.team.map((m) => m.dex).join(","));
  assert.equal(tr.team[3].dex, 6, "its ace still last");
});

// Pokémon Sidebar's card: its held item clicked asks for its card in the Box (shared
// "agent-card-open"): the counting strip opens it, once; an old ask doesn't.
test("the sidebar's held item opens its Box card", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  st.tick(cx);
  H.log.opened.length = 0;
  H.store.set("agent-card-open", { address: "t0", at: Date.now() });
  st.cardAsked();
  assert.equal(H.log.opened.at(-1)?.props?.tab, "box");
  assert.equal(H.log.opened.at(-1)?.props?.sel, "p0");
  st.cardAsked();
  assert.equal(H.log.opened.length, 1, "once");
  H.store.set("agent-card-open", { address: "t0", at: Date.now() - 60000 + 1 });
  st.cardSeen = 0;
  st.cardAsked();
  assert.equal(H.log.opened.length, 1, "an old ask: nothing");
});

// The card's right-click menu (Pokémon Sidebar) asks for its menu or the picker too.
test("the sidebar's card menu opens its Pokémon's menu, or the picker", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  st.tick(cx);
  H.log.opened.length = 0;
  H.store.set("agent-card-open", { address: "t0", kind: "mon", at: Date.now() });
  st.cardAsked();
  assert.ok(H.log.opened.at(-1)?.props?.mon && H.log.opened.at(-1).props.slot === "p0");
  H.store.set("agent-card-open", { address: "t0", kind: "pick", at: Date.now() + 1 });
  st.cardAsked();
  assert.ok(H.log.opened.at(-1)?.props?.picker);
});

// A setup move on the strip (vs a trainer): no blow on it, yours' Attack up, its words over yours.
test("a trainer's battle: Swords Dance raises yours, no blow", () => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 983, jobs: 3, moves: ["Swords Dance"] } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: "trsd", pick: { dex: 143, hp: 1, abil: 0, trainer: true }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
    halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 143 }], idx: 0, waited: true } };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
  st.dropAt = { addr: "t1", dizzy: false };
  st.tick(cx);
  const fx = st.visitor.fight;
  assert.ok(fx, "a fight");
  assert.equal(fx.blow, null, "no blow on it");
  assert.equal(st.visitor.abil.o.st.atk, 2);
  assert.ok((st.mons.t1.sparNotes ?? []).some((n) => /Swords Dance! Atk↑↑/.test(n.text)), JSON.stringify(st.mons.t1.sparNotes));
});

// Choose moves: Gigaton Hammer used last turn isn't offered again (moves.js NO_REPEAT).
test("Choose moves: no Gigaton Hammer twice in a row", async () => {
  seed();
  H.store.set(`${ids.MOD}-settings`, { v: 1, chooseMoves: true });
  await new Promise((r) => setTimeout(r, 300)); // (settings are read again after 250 ms)
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 959, jobs: 3, moves: ["Gigaton Hammer", "Play Rough"] } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  const side = () => ({ ab: "", hp: 1, st: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }, item: "", locked: null });
  st.visitor = { id: "trgh", pick: { dex: 143, hp: 1, abil: 0, trainer: true }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
    halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 143 }], idx: 0, waited: true },
    abil: { own: "t1", idx: 0, o: { ...side(), last: "Gigaton Hammer" }, w: side() } };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
  st.dropAt = { addr: "t1", dizzy: false };
  st.tick(cx);
  const ch = st.visitor.trainer.choosing;
  assert.ok(ch, "its chips");
  assert.deepEqual(ch.moves.map((m) => m.name), ["Play Rough"]);
  H.store.set(`${ids.MOD}-settings`, {});
});

// Choose moves (Settings): against a trainer, yours' turn waits on its chips; one clicked, the
// exchange with it; none in time, the AI's. Off: as before.
test("Choose moves: chips first, then the exchange with the one picked", async () => {
  seed();
  H.store.set(`${ids.MOD}-settings`, { v: 1, chooseMoves: true });
  await new Promise((r) => setTimeout(r, 300)); // (settings are read again after 250 ms)
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 983, jobs: 3, moves: ["Kowtow Cleave", "Iron Head", "Swords Dance"] } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: "trch", pick: { dex: 143, hp: 1, abil: 0, trainer: true }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
    halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 143 }], idx: 0, waited: true } };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
  st.dropAt = { addr: "t1", dizzy: false };
  st.tick(cx);
  const ch = st.visitor.trainer.choosing;
  assert.ok(ch && !st.visitor.fight, "its chips, no exchange yet");
  assert.equal(st.visitor.trainer.fighter, "t1", "it's the one fighting: held while you choose");
  assert.ok(st.mons.t1.pauseUntil > Date.now() + 5000, "it stays put");
  // Picked up: no chips, no countdown; dropped back on its Pokémon: a fresh countdown.
  const at0 = st.visitor.trainer.choosing.at;
  st.drag = { addr: "t1", start: { x: 0, y: 0 }, moved: false };
  st.dragTo({ position: { x: 30, y: 0 }, local_position: { x: 700, y: 40 } }, null, cx);
  assert.equal(st.visitor.trainer.choosing, null, "picked up: the battle waits");
  st.dragTo({ position: { x: 90, y: 0 }, local_position: { x: 760, y: 40 } }, null, cx);
  st.dragEnd(cx);
  st.tick(cx);
  assert.ok(st.visitor.trainer.choosing && st.visitor.trainer.choosing.at >= at0, "dropped back: chips again, counting afresh");
  assert.deepEqual(ch.moves.map((m) => m.name), ["Kowtow Cleave", "Iron Head", "Swords Dance"]);
  for (const k of Object.keys(K.handlers)) delete K.handlers[k];
  st.render(cx);
  assert.ok(K.handlers["choose-move-2:on_mouse_down:left"], "drawn, clickable");
  K.handlers["choose-move-2:on_mouse_down:left"]({}, cx);
  st.tick(cx); st.tick(cx);
  assert.ok(st.visitor.fight, "the exchange");
  assert.equal(st.visitor.fight.ownMove.name, "Swords Dance");
  H.store.set(`${ids.MOD}-settings`, {});
  await new Promise((r) => setTimeout(r, 300)); // (off again for the tests after)
});


// Cursed Body's disable, as the games: Choose moves never offers the disabled one (its only one: no
// chips, Struggle); a Choice-locked one whose move is disabled Struggles, in a trainer's battle too.
test("Choose moves and a disabled move: not offered; locked into it, Struggle", async () => {
  seed();
  H.store.set(`${ids.MOD}-settings`, { v: 1, chooseMoves: true });
  await new Promise((r) => setTimeout(r, 300)); // (settings are read again after 250 ms)
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 445, jobs: 3, moves: ["Dragon Claw", "Earthquake"] } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const side = () => ({ ab: "", hp: 1, st: { atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }, item: "", locked: null });
  const meet = (id, o) => {
    const now = Date.now();
    st.visitor = { id, pick: { dex: 143, hp: 1, abil: 0, trainer: true, moves: ["Amnesia"] }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
      halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
      trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 143, moves: ["Amnesia"] }], idx: 0, waited: true },
      abil: { own: "t1", idx: 0, o: { ...side(), ...o }, w: side() } };
    Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [], hp: 1, hpAt: Date.now() });
    st.dropAt = { addr: "t1", dizzy: false };
    st.tick(cx);
    return st.visitor;
  };
  const v1 = meet("trdis1", { disabled: { move: "Dragon Claw", left: 3 } });
  assert.deepEqual(v1.trainer.choosing?.moves.map((m) => m.name), ["Earthquake"], "the disabled one not offered");
  const v2 = meet("trdis2", { item: "choice-band", locked: "Dragon Claw", disabled: { move: "Dragon Claw", left: 3 } });
  assert.ok(!v2.trainer.choosing, "nothing to choose");
  assert.equal(v2.fight?.ownMove?.name, "Struggle");
  assert.equal(v2.abil.o.locked, "Dragon Claw", "its lock kept");
  assert.ok(v2.fight.ownRecoil?.hp <= 0.75 + 1e-9, `its recoil (${v2.fight.ownRecoil?.hp})`);
  const real = Date.now;
  try { for (const t of [v2.fight.at, v2.fight.hitAt, v2.fight.until]) { Date.now = () => t; st.render(cx); } } finally { Date.now = real; } // (drawn: a typeless move)
  H.store.set(`${ids.MOD}-settings`, {});
  await new Promise((r) => setTimeout(r, 300)); // (off again for the tests after)
});
// Sucker Punch into a Swords Dance fails (the games'): no damage on it, "But it failed!".
test("a trainer's battle: Sucker Punch fails on a setup move", () => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 983, jobs: 3, moves: ["Sucker Punch"] } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: "trsp", pick: { dex: 983, hp: 1, abil: 0, trainer: true, moves: ["Swords Dance"] }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
    halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 983, moves: ["Swords Dance"] }], idx: 0, waited: true } };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
  st.dropAt = { addr: "t1", dizzy: false };
  st.tick(cx);
  const fx = st.visitor.fight;
  assert.ok(fx, "a fight");
  assert.equal(fx.ownMove.name, "Sucker Punch");
  assert.equal(fx.hp, 1, "no damage");
  assert.equal(fx.text, "But it failed!");
  assert.equal(st.visitor.abil.w.st.atk, 2, "its Swords Dance");
});

// The picker's preview: its Megas on asking (Charizard: Mega X, Mega Y), their types and ability.
test("the picker's preview shows its Megas", () => {
  seed();
  const v = picker();
  v.showPreview({ dex: 6 }, cx);
  for (const k of Object.keys(K.handlers)) delete K.handlers[k];
  v.render(cx);
  assert.ok(K.handlers["preview-mega-X:on_click"], Object.keys(K.handlers).filter((k) => k.startsWith("preview")).join());
  K.handlers["preview-mega-X:on_click"]({}, cx);
  assert.equal(v.preview.megaView, "X");
  v.render(cx);
});

// Recoil over the one that took it (yours, Flare Blitz), not in its blow's words over the other;
// its health down as its blow lands.
test("recoil: said over the attacker, its health down", () => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 6, jobs: 3, moves: ["Flare Blitz"] } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: "trrc", pick: { dex: 143, hp: 1, abil: 0, trainer: true, moves: ["Body Slam"] }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
    halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 143, moves: ["Body Slam"] }], idx: 0, waited: true } };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
  st.dropAt = { addr: "t1", dizzy: false };
  st.tick(cx);
  const fx = st.visitor.fight;
  if (fx.ownMove.name !== "Flare Blitz" || fx.blow?.miss) return; // (risen 1 in 8, or missed: nothing to see)
  assert.ok(fx.ownRecoil && fx.ownRecoil.hp < 1, "its recoil");
  assert.doesNotMatch(fx.blow?.word?.[0] ?? "", /Recoil/, "not over Snorlax"); // (a plain hit: no words at all)
  assert.ok((st.mons.t1.sparNotes ?? []).some((n) => /Recoil!/.test(n.text) && n.at >= fx.hitAt), JSON.stringify(st.mons.t1.sparNotes));
});

// Its own stat drops (Superpower) over it, not in its blow's words over the other.
test("its own stages (Superpower): said over the attacker", () => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 68, jobs: 3, moves: ["Superpower"] } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: "trsu", pick: { dex: 143, hp: 1, abil: 0, trainer: true, moves: ["Body Slam"] }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
    halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 143, moves: ["Body Slam"] }], idx: 0, waited: true } };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
  st.dropAt = { addr: "t1", dizzy: false };
  st.tick(cx);
  const fx = st.visitor.fight;
  if (fx.ownMove.name !== "Superpower" || fx.blow?.miss) return; // (risen 1 in 8, or missed: nothing to see)
  assert.doesNotMatch(fx.blow?.word?.[0] ?? "", /↓/, "not over Snorlax");
  assert.ok((st.mons.t1.sparNotes ?? []).some((n) => /Atk↓ Def↓/.test(n.text)), JSON.stringify(st.mons.t1.sparNotes));
});




// Hover cards (HoverCard: over the rest, the layout untouched): a kind's facts, a move's, an
// ability's; drawn wherever they hang (the picker's lines, its waiting row, moves, abilities).
test("hover cards: a Pokémon's facts, a move's, an ability's", () => {
  seed();
  const v = picker();
  v.showPreview({ dex: 983 }, cx);
  v.render(cx);
  const t = { accent: "#fff", popover: "#000", foreground: "#fff", muted: "#aaa", dim: "#888" };
  assert.ok(v.infoCard({ dex: 983 }, null, t));
  assert.ok(v.infoCard({ dex: 6, held: "life-orb" }, "p0", t));
  for (const name of ["Sucker Punch", "Close Combat", "Flare Blitz", "Swords Dance"]) {
    const m = learnableOfFor(name);
    assert.ok(v.moveCard(m, "983", t), name);
  }
});
function learnableOfFor(name) {
  return { "Sucker Punch": { name, type: "dark", physical: true }, "Close Combat": { name, type: "fighting", physical: true }, "Flare Blitz": { name, type: "fire", physical: true },
    "Swords Dance": { name, type: "normal", physical: false, status: true, stages: [["atk", 2]] } }[name];
}

// The picker's This one tab: its moves as cards and a table; a row clicked takes it, ✕ drops one.
test("the picker's This one tab: moves as cards and a table", () => {
  seed();
  const v = view({ picker: true, slot: "p1", current: { dex: 983 }, tag: "web", tab: "cur" });
  for (const k of Object.keys(K.handlers)) delete K.handlers[k];
  v.render(cx);
  assert.ok(!Object.keys(K.handlers).some((k) => k.startsWith("lrn-")), "the table shut till Change");
  click("moves-change-p1|base:on_click");
  v.render(cx);
  const row = Object.keys(K.handlers).find((k) => k.startsWith("lrn-") && k.endsWith(":on_click"));
  assert.ok(row, Object.keys(K.handlers).filter((k) => k.startsWith("m")).slice(0, 10).join());
  K.handlers[row]({}, cx);
  assert.ok(picks().p1.moves?.length, "a choice saved");
  for (const k of Object.keys(K.handlers)) delete K.handlers[k];
  v.render(cx);
  const x = Object.keys(K.handlers).find((k) => k.startsWith("mslot-x-") && k.endsWith(":on_click"));
  assert.ok(x);
  const before = picks().p1.moves.length;
  K.handlers[x]({}, cx);
  assert.equal(picks().p1.moves.length, before - 1);
});

// The Box card's moves (movesPanel): a tab for each form; Change opens the table; a Mega's moves
// saved apart (megaMoves), the one as it is untouched; Reset back to its own four.
test("the Box card's moves: a Mega's of its own, Change, Reset", async () => {
  seed();
  const { learnableOf } = await import("../mods/pokemon-herd/moves.js");
  const v = view({ bag: true, tab: "box", sel: "p0" });
  v.render(cx);
  click("mform-X:on_click");
  v.render(cx);
  click("moves-change-p0|megaX:on_click");
  for (const k of Object.keys(K.handlers)) delete K.handlers[k];
  v.render(cx);
  const i = learnableOf("6mX").findIndex((m) => m.name === "Flare Blitz");
  click(`lrn-p0|megaX-${i}:on_click`); // Flare Blitz, one of Mega X's own four: dropped
  const p0 = picks().p0;
  assert.equal(p0.megaMoves?.X?.length, 3);
  assert.ok(!p0.megaMoves.X.includes("Flare Blitz"));
  assert.equal(p0.moves, undefined, "Charizard's own four untouched");
  v.render(cx);
  click("moves-default-p0|megaX:on_click");
  assert.equal(picks().p0.megaMoves, undefined, "back to Mega X's own four");
});

// Changing moves: a type picked, only its moves listed; its kind too.
test("the moves it can learn: filtered by type and kind", async () => {
  seed();
  const { learnableOf } = await import("../mods/pokemon-herd/moves.js");
  const v = view({ bag: true, tab: "box", sel: "p0" });
  v.render(cx);
  click("moves-change-p0|base:on_click");
  v.render(cx);
  const learned = () => Object.keys(K.handlers).filter((k) => /^lrn-p0\|base-\d+:on_click$/.test(k)).map((k) => learnableOf("6")[Number(k.split("-").at(-1).split(":")[0])]);
  assert.ok(learned().length > 30, String(learned().length));
  for (const k of Object.keys(K.handlers)) if (k.startsWith("lrn-")) delete K.handlers[k];
  click("mf2-type-p0|base-fire:on_click");
  v.render(cx);
  const fire = learned();
  assert.ok(fire.length > 3 && fire.every((m) => m.type === "fire"), fire.map((m) => m.name).join(","));
  for (const k of Object.keys(K.handlers)) if (k.startsWith("lrn-")) delete K.handlers[k];
  click("mf2-kind-p0|base-phy:on_click");
  v.render(cx);
  assert.ok(learned().every((m) => m.type === "fire" && m.physical));
});

// Opened on one's card (Its card in the Box): ✕ Close card there, and its actions before its moves.
test("the Box opened on a card: Close card, its actions first", () => {
  seed();
  for (const k of Object.keys(K.handlers)) delete K.handlers[k];
  const v = view({ bag: true, tab: "box", sel: "p0" });
  v.render(cx);
  assert.ok(K.handlers["box-close:on_click"], "✕ Close card");
  assert.ok(K.handlers["box-lock-p0:on_click"]);
  click("box-close:on_click");
  assert.equal(v.boxSel, null);
});

// Swap with another agent's: the two trade places, with their health.
test("a Pokémon's menu: swap with another agent's", () => {
  seed();
  const before = picks();
  H.store.set(`${ids.MOD}-hp`, { p0: { hp: 0.4, at: Date.now() } });
  for (const k of Object.keys(K.handlers)) delete K.handlers[k];
  const v = view({ mon: true, slot: "p0", current: before.p0, tag: "api", overlay: "ov-mon" });
  v.render(cx);
  const key = Object.keys(K.handlers).find((k) => k.startsWith("mon-swap-") && k.endsWith(":on_click"));
  assert.ok(key, Object.keys(K.handlers).filter((k) => k.startsWith("mon-")).join());
  const other = key.slice("mon-swap-".length, -":on_click".length);
  click(key);
  const after = picks();
  assert.equal(after.p0.dex, before[other].dex);
  assert.equal(after[other].dex, before.p0.dex);
  assert.equal(H.store.get(`${ids.MOD}-hp`)[other]?.hp, 0.4, "its health went with it");
});

// A Choice item locks it in its first move, a setup move too (Bulk Up first: Bulk Up on).
test("a Choice item locks it in a setup move too", () => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 475, jobs: 3, held: "choice-scarf", moves: ["Bulk Up", "Sacred Sword"] } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: "trcs", pick: { dex: 143, hp: 1, abil: 0, trainer: true, moves: ["Body Slam"] }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
    halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 143, moves: ["Body Slam"] }], idx: 0, waited: true } };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
  st.dropAt = { addr: "t1", dizzy: false, manual: true, move: "Bulk Up" };
  st.tick(cx);
  assert.equal(st.visitor.fight?.ownMove?.name, "Bulk Up");
  assert.equal(st.visitor.abil.o.locked, "Bulk Up");
});

// A swap takes all it is: what it holds, its moves, its ability's slot, its health.
test("swap: all it is goes with it", () => {
  seed();
  const cur = picks();
  const others = Object.keys(cur).filter((k) => k !== "p0" && cur[k]?.dex);
  setPanes({ ...H.store.get(ids.MOD).panes, p0: { ...cur.p0, held: "life-orb", moves: ["Flamethrower"], abil: 2 } });
  for (const k of Object.keys(K.handlers)) delete K.handlers[k];
  const v = view({ mon: true, slot: "p0", current: picks().p0, tag: "api", overlay: "ov-mon" });
  v.render(cx);
  const key = Object.keys(K.handlers).find((k) => k.startsWith("mon-swap-") && k.endsWith(":on_click"));
  const other = key.slice("mon-swap-".length, -":on_click".length);
  click(key);
  const moved = picks()[other];
  assert.equal(moved.held, "life-orb");
  assert.deepEqual(moved.moves, ["Flamethrower"]);
  assert.equal(moved.abil, 2, "its ability's slot (hidden)");
  assert.ok(others.length > 0);
});

// Statuses on the strip: Will-O-Wisp burns the trainer's Snorlax (kept on it, its tag); a frozen
// one of yours loses its turn.
test("a trainer's battle: Will-O-Wisp burns; frozen, a turn lost", () => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 609, jobs: 3, moves: ["Will-O-Wisp"] } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: "trwow", pick: { dex: 143, hp: 1, abil: 0, trainer: true, moves: ["Body Slam"] }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
    halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 143, moves: ["Body Slam"] }], idx: 0, waited: true } };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
  let burned = false;
  for (let i = 0; i < 6 && !burned; i++) {
    st.visitor.fight = null; st.visitor.pick.status = null;
    st.dropAt = { addr: "t1", dizzy: false };
    st.tick(cx);
    burned = st.visitor.pick.status === "brn";
  }
  assert.ok(burned, "Will-O-Wisp (85%) burned it in six tries");
  assert.equal(st.visitor.fight.blow, null, "no blow: a status move");
  // Drawn: flames over it as the move lands (fx.js statusAura).
  const burnAura = (st.visitor.fight.auras ?? []).find((a) => a.kind === "burn");
  assert.ok(burnAura, JSON.stringify(st.visitor.fight.auras));
  st.render(cx);
  const later = Date.now; Date.now = () => burnAura.at + 200;
  try { st.render(cx); assert.ok(st.fxSeen?.has(`aura-wild-trwow-${burnAura.at}-burn`), "its flames drawn"); } finally { Date.now = later; }
  // Frozen: its turn lost.
  st.visitor.fight = null; st.visitor.statuses = { t1: "frz" };
  const rnd = Math.random; Math.random = () => 0.9; // (no thaw)
  try { st.dropAt = { addr: "t1", dizzy: false }; st.tick(cx); } finally { Math.random = rnd; }
  assert.equal(st.visitor.fight.blow, null, "frozen: no move");
  assert.ok((st.mons.t1.sparNotes ?? []).some((n) => /Frozen solid!/.test(n.text)), JSON.stringify(st.mons.t1.sparNotes));
  assert.ok((st.mons.t1.auras ?? []).some((a) => a.kind === "freeze"), "frozen solid: drawn");
  assert.deepEqual([st.mons.t1.ice?.from, st.mons.t1.ice?.to], [0, Infinity], "tinted till it thaws");
});

// None of yours able to fight a trainer's (all resting after fainting): it wins and goes (it
// waited for ever).
test("a trainer's battle: none of yours left, it wins and goes", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.trainerArt = { ace: { custom: true, standL: "a.png", walkL: "a.png", standR: "b.png", walkR: "b.png", w: 30, h: 60 } };
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: "trnone", pick: { dex: 143, hp: 1, abil: 0, trainer: true }, dir: "l", row: 0, from: 800, to: 799, start: now - 9000, dur: 1000, x: 800, purse: 0,
    halt: { kind: "trainer", x: 800, at: now, until: now + 60000, icon: "❗", face: "L" },
    trainer: { cls: "ace", title: "Ace Trainer", name: "Mia", team: [{ dex: 143 }], idx: 0, waited: true, fought: true } };
  for (const m of Object.values(st.mons)) m.restUntil = now + 600000;
  st.tick(cx);
  assert.ok(st.visitor === null || st.visitor.trainer.won || st.visitor.trainer.leaving, "it won, going");
});

// Hover cards: only the one under the pointer builds its card (a swap row of many built them all
// every render and the view was interrupted).
test("hover cards: only the hovered one's card is built", () => {
  seed();
  const m = view({ mon: true, slot: "p0", current: { dex: 6 }, tag: "api" });
  let built = 0;
  const real = m.infoCard.bind(m);
  m.infoCard = (...a) => { built++; return real(...a); };
  m.render(cx);
  assert.equal(built, 0, "none hovered: none built");
  m.hoverKey = "hc-swap-p1";
  m.render(cx);
  assert.equal(built, 1, "the hovered one's only");
});

// A wild one a fight left asleep lies still where it was hit till it wakes (as the games'): each
// ball that doesn't catch it one of its sleeping turns, its last waking it ("It woke up!"); left
// alone 30 s, it wakes by itself. A nap (its own act) as before: a ball ends it.
test("a wild one put to sleep in a fight lies still till it wakes", () => {
  seed();
  const b = H.store.get(ids.BAG_KEY);
  H.store.set(ids.BAG_KEY, { ...b, items: { ...b.items, "poke-ball": 10 } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.tick(cx);
  const t0 = Date.now();
  // Its exchange just over: asleep, three turns to go.
  const fresh = (id) => ({ id, pick: { dex: 143, hp: 0.6, status: "slp", sleep: 3 }, dir: "l", row: 0, from: 1000, to: -40, start: t0 - 5000, dur: 60000, x: 600, purse: 0, gift: "berry", giftAt: t0 - 10000,
    fight: { x: 600, at: t0 - 4000, hitAt: t0 - 3500, until: t0 - 10, hp: 0.6, own: "t0" } });
  st.visitor = fresh("zz");
  st.visit(H.agents(), {}, null, t0, cx);
  const v = st.visitor;
  assert.equal(v.fight, null);
  assert.equal(v.halt?.kind, "slp", "it lies still");
  assert.equal(v.pick.asleep, undefined, "no nap bonus on top of its sleep's");
  for (const dt of [1000, 5000, 15000]) { st.visit(H.agents(), {}, null, t0 + dt, cx); assert.equal(v.x, 600, `still at ${dt} ms`); assert.equal(v.halt?.kind, "slp"); }
  st.render(cx);
  // A ball that doesn't catch it: one turn gone, still asleep and still.
  const rnd = Math.random;
  const ball = () => { Math.random = () => 0.9999; try { st.throwAt(v); } finally { Math.random = rnd; } };
  ball();
  assert.ok(v.throw && !v.throw.caught && !v.throw.fled, "broke out, didn't run");
  assert.equal(v.halt?.kind, "slp", "the ball doesn't end its sleep");
  st.render(cx);
  st.visit(H.agents(), {}, null, Date.now() + 10000, cx);
  assert.equal(v.throw, null);
  assert.equal(v.pick.sleep, 2);
  assert.equal(v.halt?.kind, "slp", "still lying there");
  assert.equal(v.x, 600);
  ball(); st.visit(H.agents(), {}, null, Date.now() + 10000, cx);
  assert.equal(v.pick.sleep, 1);
  assert.equal(v.halt?.kind, "slp");
  ball(); st.visit(H.agents(), {}, null, Date.now() + 10000, cx);
  assert.equal(v.pick.sleep, 0, "its third turn lost");
  assert.equal(v.halt?.kind, "slp", "asleep yet: it wakes on its next turn");
  // Its next turn: it wakes and walks on.
  ball(); const at = Date.now() + 10000; st.visit(H.agents(), {}, null, at, cx);
  assert.equal(v.halt, null, "awake");
  assert.equal(v.pick.status, null);
  assert.equal(v.pick.sleep, 0);
  assert.equal(v.woke?.at, at);
  assert.equal(v.from, 600);
  st.render(cx);
  st.visit(H.agents(), {}, null, at + 2000, cx);
  assert.ok(v.x < 600, "it walks on");

  // Left alone: after 30 s it wakes by itself and walks on.
  st.visitor = fresh("zz2");
  const t1 = Date.now();
  st.visit(H.agents(), {}, null, t1, cx);
  const w = st.visitor;
  assert.equal(w.halt?.kind, "slp");
  st.visit(H.agents(), {}, null, t1 + 29000, cx);
  assert.equal(w.halt?.kind, "slp", "still asleep at 29 s");
  st.visit(H.agents(), {}, null, t1 + 30001, cx);
  assert.equal(w.halt, null);
  assert.equal(w.pick.status, null);
  assert.ok(w.woke, "It woke up!");
  st.visit(H.agents(), {}, null, t1 + 32000, cx);
  assert.ok(w.x < 600, "walks on");

  // A wild one not left asleep walks on at once, as before.
  st.visitor = { ...fresh("up"), pick: { dex: 143, hp: 0.6 } };
  st.visit(H.agents(), {}, null, Date.now(), cx);
  assert.equal(st.visitor.halt ?? null, null);

  // Its own nap: a ball ends it, as before.
  const t2 = Date.now();
  st.visitor = { id: "nap", pick: { dex: 143, hp: 1, asleep: true }, dir: "l", row: 0, from: 1000, to: -40, start: t2 - 5000, dur: 60000, x: 600, purse: 0, gift: "berry", giftAt: t2 - 10000, halt: { kind: "nap", x: 600, at: t2, until: t2 + 4000, icon: "zZ" } };
  Math.random = () => 0.9999; try { st.throwAt(st.visitor); } finally { Math.random = rnd; }
  assert.equal(st.visitor.halt, null, "the ball ends a nap");
  assert.equal(st.visitor.pick.asleep, false);
});

// Its status from a fight (paralysed…) stays as it walks on, and its tag with it: it's easier to catch.
test("a wild one's status tag shows as it walks on, not only mid-fight", () => {
  seed();
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  const now = Date.now();
  st.visitor = { id: "wpar", pick: { dex: 25, hp: 0.6, status: "par" }, dir: "r", row: 0, from: 100, to: 1240, start: now - 2000, dur: 60000, x: 200, purse: 0, gift: "none", giftAt: now - 9000 };
  K.texts.length = 0; st.render(cx);
  assert.ok(K.texts.includes("PAR"), "PAR over it as it walks");
  st.visitor.pick.status = null;
  K.texts.length = 0; st.render(cx);
  assert.ok(!K.texts.includes("PAR"));
});

// Asleep with no turns left to lose (it lost its last in the exchange that slept it): still asleep,
// it lies still too; the next ball is its turn, and it wakes.
test("a wild one asleep with 0 turns left lies still; the next ball wakes it", () => {
  seed();
  const b = H.store.get(ids.BAG_KEY);
  H.store.set(ids.BAG_KEY, { ...b, items: { ...b.items, "poke-ball": 10 } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.tick(cx);
  const t0 = Date.now();
  st.visitor = { id: "z0", pick: { dex: 143, hp: 0.6, status: "slp", sleep: 0 }, dir: "l", row: 0, from: 1000, to: -40, start: t0 - 5000, dur: 60000, x: 600, purse: 0, gift: "berry", giftAt: t0 - 10000,
    fight: { x: 600, at: t0 - 4000, hitAt: t0 - 3500, until: t0 - 10, hp: 0.6, own: "t0" } };
  st.visit(H.agents(), {}, null, t0, cx);
  const v = st.visitor;
  assert.equal(v.halt?.kind, "slp", "asleep: it lies still");
  st.visit(H.agents(), {}, null, t0 + 5000, cx);
  assert.equal(v.x, 600, "still");
  const rnd = Math.random;
  Math.random = () => 0.9999; try { st.throwAt(v); } finally { Math.random = rnd; }
  st.render(cx);
  st.visit(H.agents(), {}, null, Date.now() + 10000, cx);
  assert.equal(v.pick.status, null, "the ball was its turn: it woke");
  assert.ok(!v.halt, "and walks on");
});

// A Choice item locks yours in the first move it uses, a status move too (as the games and spars):
// Breloom with a Choice Scarf and Spore first is held to Spore, not to the False Swipe after it.
test("a wild fight: a Choice Scarf locks yours in Spore when Spore is its first move", () => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 286, jobs: 1, mega: "off", moves: ["Spore", "False Swipe", "Seed Bomb", "Close Combat"], held: "choice-scarf", abil: 1 } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: "wcs", pick: { dex: 164, hp: 0.8, abil: 1 }, dir: "l", row: 0, from: 800, to: -40, start: now - 2000, dur: 60000, x: 800, purse: 0, gift: "none", giftAt: now - 9000 };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
  st.dropAt = { addr: "t1", dizzy: false };
  st.tick(cx);
  assert.equal(st.visitor.fight?.ownMove?.name, "Spore");
  assert.equal(st.visitor.abil?.o?.locked, "Spore", "locked in Spore");
});

// The moves with a rule of their own (abilities.js moveFails, SELF_KO) in a wild fight, as in spars:
// Dream Eater on one awake fails, no blow; Explosion knocks its own user out, hit or miss.
const wildOnce = (dex, moves, wild, own = {}) => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex, jobs: 1, mega: "off", moves, abil: 0 } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: `w${dex}`, pick: { dex: wild, hp: 0.8, abil: 0 }, dir: "l", row: 0, from: 800, to: -40, start: now - 2000, dur: 60000, x: 800, purse: 0, gift: "none", giftAt: now - 9000 };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [], ...own });
  st.dropAt = { addr: "t1", dizzy: false };
  st.tick(cx);
  return st.visitor;
};
test("a wild fight: Dream Eater on one awake fails; Explosion knocks out its own user", () => {
  const de = wildOnce(94, ["Dream Eater"], 25);
  assert.equal(de.fight?.ownMove?.name, "Dream Eater");
  assert.equal(de.fight.text, "But it failed!");
  assert.equal(de.fight.dmg, 0);
  const ex = wildOnce(74, ["Explosion"], 16);
  assert.equal(ex.fight?.ownMove?.name, "Explosion");
  assert.ok(ex.fight.ownRecoil?.fainted, "it fainted");
});

// Batch C in a wild fight (abilities.js UTILITY, COUNTER), as in spars: Protect blocks its blow;
// Counter returns twice the physical hit it took; Recover at full health fails; Rain Dance makes the
// battle's weather for 5 exchanges, this one counted (v.wx).
test("a wild fight: Protect blocks its blow; Counter returns it; Recover at full fails; Sunny Day sets the weather", async () => {
  // (Dice fixed: a wild one's random pick or a miss made it fail now and then.)
  const realRandom = Math.random; let sd = 12345;
  Math.random = () => ((sd = (Math.imul(sd ^ (sd >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
  try {
  const pr = wildOnce(9, ["Protect"], 68);
  assert.equal(pr.fight?.ownMove?.name, "Protect");
  assert.equal(pr.fight.back?.text, "It protected itself!");
  assert.equal(pr.fight.back.dmg, 0);
  const co = wildOnce(202, ["Counter"], 68);
  assert.equal(co.fight?.ownMove?.name, "Counter");
  assert.ok(co.fight.back?.dmg > 0, "it was hit first");
  assert.ok(co.fight.dmg > 0, "and hit back");
  const { hpRatio } = await import("../mods/pokemon-herd/trainer.js");
  assert.ok(Math.abs(co.fight.dmg - 2 * (1 - co.fight.back.hp) * hpRatio("202", "68")) < 1e-9, "twice what it took, as a share of the other's health");
  // (Recover at full health: no blow either way of its own, nothing healed.)
  const rc = wildOnce(121, ["Recover"], 16);
  assert.equal(rc.fight?.ownMove?.name, "Recover");
  assert.equal(rc.fight.blow, null);
  assert.ok(!rc.fight.ownRecoil, "nothing healed");
  // Hurt (30%): half its health back, shown as a drain is (ownRecoil), before the other's blow.
  const rh = wildOnce(121, ["Recover"], 16, { hp: 0.3, hpAt: Date.now() });
  assert.equal(rh.fight?.ownMove?.name, "Recover");
  assert.ok(Math.abs(rh.fight.ownRecoil?.hp - 0.8) < 0.01, `healed to ${rh.fight.ownRecoil?.hp}`);
  // (The strip here is rainy: Rain Dance fails, the weather it is already; Sunny Day takes over for 5.)
  const rain = wildOnce(9, ["Rain Dance"], 16);
  assert.ok(!rain.wx);
  const sun = wildOnce(143, ["Sunny Day"], 16);
  assert.deepEqual(sun.wx, { id: "sunny", left: 4 });
  } finally { Math.random = realRandom; }
});

// Bad Dreams in a wild fight: a sleeping wild one loses an eighth as the exchange ends ("Bad Dreams!").
test("a wild fight: Darkrai's Bad Dreams takes an eighth from one asleep as the exchange ends", () => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 491, jobs: 1, mega: "off", moves: ["Dark Void"], abil: 0 } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: "bd", pick: { dex: 143, hp: 0.9, status: "slp", sleep: 2, abil: 0 }, dir: "l", row: 0, from: 800, to: -40, start: now - 2000, dur: 60000, x: 800, purse: 0, gift: "none", giftAt: now - 9000 };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
  st.dropAt = { addr: "t1", dizzy: false };
  st.tick(cx);
  const fx = st.visitor.fight;
  assert.ok(fx.left && fx.left.wild <= -0.125 + 1e-9, `an eighth down at the end (${fx.left?.wild})`);
});

// Bad Dreams on a wild one being caught leaves it a sliver (a trainer's falls to it, as the games).
test("a wild fight: Bad Dreams never knocks out a wild one, it leaves a sliver", () => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 491, jobs: 1, mega: "off", moves: ["Dark Void"], abil: 0 } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: "bd2", pick: { dex: 143, hp: 0.06, status: "slp", sleep: 2, abil: 0 }, dir: "l", row: 0, from: 800, to: -40, start: now - 2000, dur: 60000, x: 800, purse: 0, gift: "none", giftAt: now - 9000 };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
  st.dropAt = { addr: "t1", dizzy: false };
  st.tick(cx);
  const fx = st.visitor.fight;
  assert.ok(0.06 + (fx.left?.wild ?? 0) >= 0.0099, `a sliver left (${0.06 + (fx.left?.wild ?? 0)})`);
});

// A wild one being caught never faints of its burn or poison as the exchange ends, nor of its own
// confusion (Spicy Spray's burn, Poison Touch's, Poison Puppeteer's confusion): a sliver left, as any chip.
const sliverFight = (pick, abil) => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { dex: 121, jobs: 1, mega: "off", moves: ["Recover"], abil: 0 } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: `sl${Math.random()}`, pick: { dex: 143, abil: 0, moves: ["Amnesia"], ...pick } /* (no recoil of its own) */, dir: "l", row: 0, from: 800, to: -40, start: now - 2000, dur: 60000, x: 800, purse: 0, gift: "none", giftAt: now - 9000, ...(abil ? { abil } : {}) };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [], hp: 1, hpAt: Date.now() });
  st.dropAt = { addr: "t1", dizzy: false };
  st.tick(cx);
  return st.visitor;
};
test("a wild fight: a wild one being caught never faints of its burn, poison or confusion; a sliver left", () => {
  for (const status of ["brn", "psn", "tox"]) {
    const v = sliverFight({ hp: 0.02, status });
    assert.ok(v.fight, status);
    assert.ok(v.abil.w.hp >= 0.0099, `${status}: a sliver left (${v.abil.w.hp})`);
    assert.ok(!v.fight.hit?.fainted && !v.fight.fainted, `${status}: not fainted`);
  }
  const stage0 = () => ({ atk: 0, def: 0, spa: 0, spd: 0, spe: 0 });
  const realRandom = Math.random; Math.random = () => 0.05; // (its confusion: it hurts itself)
  try {
    const v = sliverFight({ hp: 0.02 }, { own: "t1", idx: -1, o: { ab: "", hp: 1, st: stage0(), item: "" }, w: { ab: "", hp: 0.02, st: stage0(), item: "", confused: 4 } });
    assert.ok(v.fight?.wildNote?.text?.includes("confusion"), `hurt itself (${JSON.stringify(v.fight?.wildNote)})`);
    assert.ok(v.abil.w.hp >= 0.0099, `confusion: a sliver left (${v.abil.w.hp})`);
  } finally { Math.random = realRandom; }
});

// A type that changes as it moves (the Legend Plate's Judgment, Protean): the exchange is reckoned
// first and played after, so its tag shows the type it was till its own move sets off, then the
// new one (not the new one from the start, under the other's blow before it).
const typeFight = (own, wild) => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { jobs: 1, mega: "off", ...own } });
  const st = view({ rows: 1, scale: 0.75 });
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: `ty${own.dex}`, pick: { hp: 1, ...wild }, dir: "l", row: 0, from: 800, to: -40, start: now - 2000, dur: 60000, x: 800, purse: 0, gift: "none", giftAt: now - 9000 };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
  st.dropAt = { addr: "t1", dizzy: false };
  st.tick(cx);
  return st;
};
const tagsAt = (st, t) => { const real = Date.now; Date.now = () => t; try { return drawn(st).split("\n").filter((s) => /^[A-Z]{3}$/.test(s)); } finally { Date.now = real; } };
test("a wild fight: the Legend Plate's Arceus, the slower, shows its Judgment's type only from its own move", async () => {
  const { judgedType } = await import("../mods/pokemon-herd/moves.js");
  const { typesOf } = await import("../mods/pokemon-herd/trainer.js");
  const realRandom = Math.random; Math.random = () => 0.5;
  try {
    const st = typeFight({ dex: 493, abil: 0, held: "legend-plate", moves: ["Judgment"] }, { dex: 101, abil: 0, moves: ["Swift"] });
    const fx = st.visitor.fight;
    assert.ok(fx.wildFirst, "Electrode first");
    assert.equal(fx.ownMove?.name, "Judgment");
    const tag = judgedType(typesOf(101)).slice(0, 3).toUpperCase();
    assert.equal(st.visitor.abil.o.typeAs, judgedType(typesOf(101)), "reckoned: it became it");
    assert.deepEqual(tagsAt(st, fx.backHit), [], "under Electrode's blow: still Normal, no tag");
    assert.deepEqual(tagsAt(st, fx.hitAt), [tag], "its Judgment landing: the new type");
  } finally { Math.random = realRandom; }
});
test("a wild fight: a wild Protean one, the slower, shows its new type only from its own move", () => {
  const realRandom = Math.random; Math.random = () => 0.5;
  try {
    const st = typeFight({ dex: 101, abil: 0, moves: ["Swift"] }, { dex: 908, abil: 2, moves: ["Flower Trick"] });
    const fx = st.visitor.fight;
    assert.ok(!fx.wildFirst, "Electrode first");
    assert.equal(fx.wildMove?.name, "Flower Trick");
    assert.equal(st.visitor.abil.w.typeAs, "grass");
    assert.deepEqual(tagsAt(st, fx.hitAt), [], "under Electrode's blow: Grass/Dark, no tag");
    assert.deepEqual(tagsAt(st, fx.backHit), ["GRA"], "its Flower Trick landing: Grass");
  } finally { Math.random = realRandom; }
});

// The Legend Plate's Arceus wears the type its Judgment made it (dex.js dressAs) from the moment its
// type tag shows it (its own move setting off), not before; asked for ahead (want), its usual
// sprite till that one's in (never a blank); out of a battle, Normal.
test("a wild fight: the Legend Plate's Arceus wears its Judgment's type from its tag's moment, its usual sprite till that one's in", async () => {
  const { judgedType } = await import("../mods/pokemon-herd/moves.js");
  const { typesOf } = await import("../mods/pokemon-herd/trainer.js");
  const { ARCEUS_COATS } = await import("../mods/pokemon-herd/dex.js");
  const realRandom = Math.random; Math.random = () => 0.5;
  try {
    const st = typeFight({ dex: 493, abil: 0, held: "legend-plate", moves: ["Judgment"] }, { dex: 101, abil: 0, moves: ["Swift"] });
    const fx = st.visitor.fight;
    const form = ARCEUS_COATS[judgedType(typesOf(101))];
    const worn = new RegExp(`^493f${form}`);
    // Which sprite sets a frame reads (the Proxy hands every one over: all "in").
    const read = new Set(), meta0 = st.sprites.x;
    const asked = [];
    st.want = (p, _cx, mega = false, typeNow = null) => { asked.push(typeNow); };
    st.sprites = new Proxy({}, { get: (_, k) => { read.add(String(k)); return meta0; }, set: () => true });
    const at = (t) => { read.clear(); const real = Date.now; Date.now = () => t; try { st.render(cx); } finally { Date.now = real; } return [...read]; };
    assert.ok(!at(fx.backHit).some((k) => worn.test(k)), "under Electrode's blow: Normal still");
    assert.ok(at(fx.hitAt).some((k) => worn.test(k)), "its Judgment landing: the new type's sprite");
    // Not in yet: its usual one, no blank.
    st.sprites = new Proxy({}, { get: (_, k) => (worn.test(String(k)) ? "loading" : meta0), set: () => true });
    assert.equal(st.spriteFor({ dex: 493, abil: 0, held: "legend-plate" }, "idle", judgedType(typesOf(101))), meta0);
    // Asked for ahead, as the exchange was reckoned (a fresh one, recorded).
    st.visitor.abil.o.typeAs = null; st.visitor.fight = null; st.dropAt = { addr: "t1", dizzy: false };
    Object.assign(st.mons.t1, { react: null, restUntil: 0, battleUntil: 0 });
    st.tick(cx);
    assert.ok(asked.includes(judgedType(typesOf(101))), `its Judgment's sprite asked for (${asked})`);
  } finally { Math.random = realRandom; }
});

// Batch 1 of the abilities in a wild fight (abilities.js changeStages, meet): Download and
// Intrepid Sword (once a battle) as yours comes in, Supersweet Syrup on the wild one, Mirror Armor
// sending Intimidate back, Dancer dancing Swords Dance too.
let lastView = null; // (wildWith's strip: a test going on from its fight)
const wildWith = (pick, wildPick) => {
  seed();
  setPanes({ ...H.store.get(ids.MOD).panes, p1: { jobs: 1, mega: "off", ...pick } });
  const st = (lastView = view({ rows: 1, scale: 0.75 }));
  st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
  const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
  const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
  st.sprites = new Proxy({}, { get: () => meta, set: () => true });
  st.tick(cx);
  const now = Date.now();
  st.visitor = { id: `w${wildPick.dex}`, pick: { hp: 0.8, ...wildPick }, dir: "l", row: 0, from: 800, to: -40, start: now - 2000, dur: 60000, x: 800, purse: 0, gift: "none", giftAt: now - 9000 };
  Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
  st.dropAt = { addr: "t1", dizzy: false };
  st.tick(cx);
  return st.visitor;
};
test("a wild fight: Download, Intrepid Sword once, Supersweet Syrup, Mirror Armor, Dancer", () => {
  const realRandom = Math.random; let sd = 777;
  Math.random = () => ((sd = (Math.imul(sd ^ (sd >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
  try {
    // Porygon's Download on a Pidgey (Defense 40 over Sp. Def 35): Sp. Atk +1.
    const dl = wildWith({ dex: 137, abil: 1, moves: ["Tackle"] }, { dex: 16, abil: 0 });
    assert.equal(dl.abil.o.ab, "download");
    assert.equal(dl.abil.o.st.spa, 1);
    // Zacian's Intrepid Sword: Attack +1, kept as used for this battle.
    const z = wildWith({ dex: 888, abil: 0, moves: ["Tackle"] }, { dex: 16, abil: 0 });
    assert.equal(z.abil.o.st.atk, 1);
    assert.ok(z.introUsed?.includes("o:t1"));
    // Dipplin's Supersweet Syrup: the wild one's evasion −1.
    const sy = wildWith({ dex: 1011, abil: 0, moves: ["Tackle"] }, { dex: 16, abil: 0 });
    assert.equal(sy.abil.w.st.eva, -1);
    // Gyarados' Intimidate on a Corviknight's Mirror Armor: back on Gyarados.
    const ma = wildWith({ dex: 130, abil: 0, moves: ["Tackle"] }, { dex: 823, abil: 2 });
    assert.equal(ma.abil.w.ab, "mirror-armor");
    assert.deepEqual([ma.abil.o.st.atk, ma.abil.w.st.atk], [-1, 0]);
    // Kingambit's Swords Dance, an Oricorio's Dancer: it dances it too.
    const dn = wildWith({ dex: 983, abil: 0, moves: ["Swords Dance"] }, { dex: 741, abil: 0 });
    assert.equal(dn.fight?.ownMove?.name, "Swords Dance");
    assert.deepEqual([dn.abil.o.st.atk, dn.abil.w.st.atk], [2, 2]);
  } finally { Math.random = realRandom; }
});

// Batch 2 of the abilities in a wild fight (abilities.js onContact, selfHurt): Toxic Debris leaving
// poison on your side's ground; Rough Skin's chip leaving a wild one being caught a sliver.
test("a wild fight: Toxic Debris scatters poison on yours' side; Rough Skin never knocks out one being caught", () => {
  const realRandom = Math.random; let sd = 4242;
  Math.random = () => ((sd = (Math.imul(sd ^ (sd >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
  try {
    // Snorlax's Tackle on a Glimmora (Toxic Debris): a physical hit, poison on yours' side.
    const td = wildWith({ dex: 143, abil: 0, moves: ["Tackle"] }, { dex: 970, abil: 0 });
    assert.equal(td.abil.w.ab, "toxic-debris");
    assert.equal(td.hazard?.o, true);
    // A Pidgey nearly down Tackles Garchomp's Rough Skin: an eighth would knock it out; a sliver left.
    const rs = wildWith({ dex: 445, abil: 2, moves: ["Swords Dance"] }, { dex: 16, abil: 0, moves: ["Tackle"], hp: 0.05 });
    assert.equal(rs.abil.o.ab, "rough-skin");
    assert.equal(rs.fight?.wildRecoil?.hp, 0.01);
  } finally { Math.random = realRandom; }
});

// Batch 3 of the abilities in a wild fight (abilities.js moldOff, meet, loafs): Mold Breaker's
// Earthquake on a Levitate, Neutralizing Gas keeping yours' Intimidate off, a Truant loafing.
test("a wild fight: Mold Breaker through Levitate, Neutralizing Gas, Truant", () => {
  const realRandom = Math.random; let sd = 9090;
  Math.random = () => ((sd = (Math.imul(sd ^ (sd >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
  try {
    // Excadrill (Mold Breaker) Earthquakes a Gastly: it lands; Levitate back after.
    const mb = wildWith({ dex: 530, abil: 2, moves: ["Earthquake"] }, { dex: 92, abil: 0 });
    assert.equal(mb.abil.o.ab, "mold-breaker");
    assert.equal(mb.abil.w.ab, "levitate");
    assert.ok(mb.fight?.dmg > 0 && mb.fight.eff === 2, "it lands, super effective");
    // Gyarados' Intimidate on a Weezing's Neutralizing Gas: none.
    const ng = wildWith({ dex: 130, abil: 0, moves: ["Waterfall"] }, { dex: 110, abil: 1 });
    assert.equal(ng.abil.w.ab, "neutralizing-gas");
    assert.deepEqual([ng.abil.o.ab, ng.abil.o.gassed, ng.abil.w.st.atk], ["", "intimidate", 0]);
    // A wild Slaking (Truant): its first turn it moves, the loaf to come.
    const tr = wildWith({ dex: 143, abil: 0, moves: ["Swords Dance"] }, { dex: 289, abil: 0, moves: ["Body Slam"] });
    assert.equal(tr.abil.w.ab, "truant");
    assert.equal(tr.abil.w.loaf, true);
  } finally { Math.random = realRandom; }
});

// Batch 4 of the abilities in a wild fight (abilities.js fieldIn, weatherIn): a wild Pelipper's Drizzle
// rain for the battle (said over it), yours' Electric Surge's terrain, Cloud Nine's no weather.
test("a wild fight: Drizzle's rain, Electric Surge's terrain, kept on the encounter a turn less each exchange", () => {
  const realRandom = Math.random; let sd = 5150;
  Math.random = () => ((sd = (Math.imul(sd ^ (sd >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
  try {
    const dz = wildWith({ dex: 143, abil: 0, moves: ["Swords Dance"] }, { dex: 279, abil: 1 });
    assert.equal(dz.abil.w.ab, "drizzle");
    assert.deepEqual(dz.wx, { id: "rain", left: 4 });
    assert.ok(dz.fight?.entry?.text.includes("It started to rain!"), dz.fight?.entry?.text);
    const es = wildWith({ dex: 785, abil: 0, moves: ["Thunderbolt"] }, { dex: 16, abil: 0, hp: 1 });
    assert.equal(es.abil.o.ab, "electric-surge");
    assert.deepEqual(es.terrain, { id: "electric", left: 4 });
    // Psyduck's Cloud Nine against a Pelipper's Drizzle: the rain set, but none to the fight (Rain Dish heals nothing).
    const c9 = wildWith({ dex: 54, abil: 1, moves: ["Swords Dance"] }, { dex: 279, abil: 1, hp: 0.5 });
    assert.equal(c9.abil.o.ab, "cloud-nine");
    assert.equal(c9.wx?.id, "rain");
  } finally { Math.random = realRandom; }
});

// Batch 5 of the abilities in a wild fight and at the ball (abilities.js wimps, trapped, fetches):
// a wild Wimpod runs off at half its health; Wobbuffet's Shadow Tag holds one that would run; Yamper's
// Ball Fetch brings the first ball that fails back, once.
test("a wild fight: Wimp Out runs off; Shadow Tag holds it at the ball; Ball Fetch once", () => {
  const realRandom = Math.random; let sd = 6060;
  const seq = () => ((sd = (Math.imul(sd ^ (sd >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
  Math.random = seq;
  // A fight, then its end (the strip's next beat well after): the view and the wild one.
  const fought = (pick, wildPick) => {
    const v = wildWith(pick, wildPick), st = lastView;
    st.visit(H.agents(), {}, null, Date.now() + 20000, cx);
    return { st, v };
  };
  // A ball that breaks and would run (the catch roll high, the shakes, the flee roll low).
  const breaks = (st, v) => { const rolls = [0.9999, 0.5, 0]; Math.random = () => rolls.shift() ?? 0.5; try { st.throwAt(v); } finally { Math.random = seq; } };
  try {
    const wo = fought({ dex: 143, abil: 0, moves: ["Body Slam"] }, { dex: 767, abil: 0, hp: 0.6 });
    assert.equal(wo.v.abil.w.ab, "wimp-out");
    assert.equal(wo.v.wimped, true);
    assert.equal(wo.v.fight, null);
    assert.ok(wo.v.speedK > 1, "off it runs");
    const b = H.store.get(ids.BAG_KEY); H.store.set(ids.BAG_KEY, { ...b, items: { ...b.items, "poke-ball": 10 } });
    wo.st.throwAt(wo.v);
    assert.equal(wo.v.throw ?? null, null, "no ball at one run off");
    // Wobbuffet (Shadow Tag) fights a Pidgey; a ball breaks and it would run: held.
    const tg = fought({ dex: 202, abil: 0, moves: ["Counter"] }, { dex: 16, abil: 0 });
    assert.equal(tg.v.abil.o.ab, "shadow-tag");
    { const b2 = H.store.get(ids.BAG_KEY); H.store.set(ids.BAG_KEY, { ...b2, items: { ...b2.items, "poke-ball": 10 } }); }
    breaks(tg.st, tg.v);
    assert.ok(tg.v.throw && !tg.v.throw.caught && !tg.v.throw.fled, "held there");
    const nt = fought({ dex: 143, abil: 0, moves: ["Tackle"] }, { dex: 16, abil: 0 });
    { const b4 = H.store.get(ids.BAG_KEY); H.store.set(ids.BAG_KEY, { ...b4, items: { ...b4.items, "poke-ball": 10 } }); }
    breaks(nt.st, nt.v);
    assert.ok(nt.v.throw?.fled, "no Shadow Tag: it runs");
    // Yamper (Ball Fetch): the first ball that fails comes back; the second doesn't.
    const bf = fought({ dex: 835, abil: 0, moves: ["Tackle"] }, { dex: 16, abil: 0 });
    assert.equal(bf.v.abil.o.ab, "ball-fetch");
    { const b3 = H.store.get(ids.BAG_KEY); H.store.set(ids.BAG_KEY, { ...b3, items: { ...b3.items, "poke-ball": 10 } }); }
    const count = () => Object.entries(H.store.get(ids.BAG_KEY).items).filter(([k]) => k.endsWith("-ball")).reduce((n, [, c]) => n + c, 0);
    const n0 = count();
    Math.random = () => 0.9999; try { bf.st.throwAt(bf.v); } finally { Math.random = seq; }
    assert.equal(count(), n0, "fetched back");
    assert.equal(bf.v.fetched, true);
    bf.st.visit(H.agents(), {}, null, Date.now() + 10000, cx);
    Math.random = () => 0.9999; try { bf.st.throwAt(bf.v); } finally { Math.random = seq; }
    assert.equal(count(), n0 - 1, "once an encounter");
    // Hippowdon's Sand Stream: the sandstorm's chip never knocks out a wild one being caught.
    const sd2 = wildWith({ dex: 450, abil: 0, moves: ["Protect"] }, { dex: 16, abil: 0, hp: 0.03, moves: ["Sand Attack"] });
    assert.equal(sd2.abil.o.ab, "sand-stream");
    assert.equal(sd2.wx?.id, "sand");
    assert.ok(Math.abs(sd2.abil.w.hp - 0.01) < 1e-9, JSON.stringify([sd2.abil.w.hp, sd2.fight?.hp, sd2.fight?.left]));
  } finally { Math.random = realRandom; }
});

// Forms in a wild or trainer fight (abilities.js formIn, formMove, onHit, formEnd): its key and how it's
// drawn change from the moment it does (fight.looks), its sprite asked for then, its usual one till it's in.
test("a wild fight: Stance Change as it sets off, Disguise as the blow lands, Imposter from the start, a trainer's Illusion till it's hit", () => {
  const realRandom = Math.random; let sd = 4242;
  Math.random = () => ((sd = (Math.imul(sd ^ (sd >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
  // As wildWith, the visitor with `more` (a trainer); `asked`: the looks asked for (want).
  const fightOf = (pick, wildPick, more = {}) => {
    seed();
    setPanes({ ...H.store.get(ids.MOD).panes, p1: { jobs: 1, mega: "off", ...pick } });
    const st = view({ rows: 1, scale: 0.75 });
    st.leader = true; st.sized = true; st.width = 1200; st.height = 112;
    const box = { x: 4, y: 4, w: 24, h: 30 }, cut = (n) => ({ path: `x/${n}.gif`, w: 64, h: 64, box });
    const meta = { walkR: cut("wr"), walkL: cut("wl"), idleR: cut("ir"), idleL: cut("il"), idleD: cut("id"), sleep: cut("s"), react: {} };
    const read = new Set();
    st.sprites = new Proxy({}, { get: (_, k) => { read.add(String(k)); return meta; }, set: () => true });
    const asked = [];
    const want0 = st.want.bind(st);
    st.want = (p, c, mega = false, now = null) => { if (now && typeof now === "object") asked.push(now); return want0(p, c, mega, now); };
    st.tick(cx);
    const now = Date.now();
    st.visitor = { id: `fm${wildPick.dex}`, pick: { hp: 0.8, ...wildPick }, dir: "l", row: 0, from: 800, to: -40, start: now - 2000, dur: 60000, x: 800, purse: 0, gift: "none", giftAt: now - 9000, ...more };
    Object.assign(st.mons.t1, { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, sparNotes: [] });
    st.dropAt = { addr: "t1", dizzy: false };
    st.tick(cx);
    const at = (t) => { read.clear(); const real = Date.now; Date.now = () => t; try { st.render(cx); } finally { Date.now = real; } return [...read]; };
    return { st, v: st.visitor, asked, at };
  };
  try {
    // Yours' Aegislash: Blade from its move's setting off (its sprite then, Shield before).
    const ae = fightOf({ dex: 681, abil: 0, moves: ["Shadow Claw"] }, { dex: 16, abil: 0, moves: ["Tackle"] });
    assert.equal(ae.v.abil.o.formKey, "681f0001");
    const step = ae.v.fight.looks.own.steps[0];
    assert.deepEqual(step.look, { dex: 681, form: "0001" });
    assert.ok(step.at < ae.v.fight.hitAt, "before its move lands");
    assert.ok(ae.asked.some((l) => l.form === "0001"), "asked for then");
    assert.ok(!ae.at(step.at - 50).some((k) => /^681f0001/.test(k)), "Shield before");
    assert.ok(ae.at(step.at + 50).some((k) => /^681f0001/.test(k)), "Blade from then");
    // A wild Mimikyu: the blow does nothing, an eighth lost, Busted as it lands.
    const mi = fightOf({ dex: 6, abil: 0, moves: ["Flamethrower"] }, { dex: 778, abil: 0, moves: ["Splash"] });
    assert.equal(mi.v.abil.w.formKey, "778f0001");
    assert.ok(Math.abs(mi.v.abil.w.hp - (0.8 - 1 / 8)) < 1e-9, `${mi.v.abil.w.hp}`);
    assert.equal(mi.v.fight.looks.wild.steps[0].at, mi.v.fight.hitAt);
    assert.ok(!mi.at(mi.v.fight.hitAt - 50).some((k) => /^778f0001/.test(k)));
    assert.ok(mi.at(mi.v.fight.hitAt + 50).some((k) => /^778f0001/.test(k)));
    // Yours' Ditto (Imposter): a Charizard from the start, its moves.
    const di = fightOf({ dex: 132, abil: 2, moves: ["Transform"] }, { dex: 6, abil: 0, moves: ["Flamethrower"] });
    assert.equal(di.v.abil.o.formKey, 6);
    assert.ok(di.v.abil.o.moves.includes("Flamethrower"));
    assert.ok(di.at(di.v.fight.at + 10).some((k) => /^6(?!\d)/.test(k)), "drawn as Charizard");
    // A trainer's Zoroark: its team's last, Pikachu, till yours' hit lands.
    const zo = fightOf({ dex: 68, abil: 0, moves: ["Karate Chop"] }, { dex: 571, abil: 0, moves: ["Night Daze"], trainer: true },
      { trainer: { cls: "ace", title: "Ace Trainer", name: "Zed", team: [{ dex: 571 }, { dex: 25 }], idx: 0, at: Date.now() - 30000, effort: 1 }, halt: { kind: "trainer", x: 800, at: Date.now() - 1000, until: Date.now() + 120000, icon: "❗", face: "L" } });
    const zf = zo.v.fight;
    assert.equal(zo.v.abil.w.ab, "illusion");
    assert.deepEqual(zf.looks.wild.from, { dex: 25, form: null });
    assert.ok(zo.at(zf.at + 10).some((k) => /^25(?!\d)/.test(k)), "a Pikachu to look at");
    const broke = zf.looks.wild.steps.find((x) => x.look === null);
    assert.ok(broke && broke.at === zf.hitAt, "itself as yours' blow lands");
    assert.equal(zo.v.abil.w.illusion, null);
  } finally { Math.random = realRandom; }
});

// Zero to Hero: yours' Palafin switched out comes back a Hero (v.formKept, by its spot); Disguise's Busted
// kept the same way.
test("a wild fight: Palafin switched out and back in, a Hero (said as it comes in)", () => {
  const realRandom = Math.random; let sd = 99;
  Math.random = () => ((sd = (Math.imul(sd ^ (sd >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
  try {
    const v = wildWith({ dex: 964, abil: 0, moves: ["Wave Crash"] }, { dex: 143, abil: 0, hp: 1, moves: ["Rest"] }), st = lastView;
    assert.equal(v.abil.o.formKey ?? null, null, "Zero, the first time in");
    const other = Object.keys(st.mons).find((k) => k !== "t1");
    const again = (addr, t) => { Object.assign(st.mons[addr], { x: 760, moving: false, react: null, restUntil: 0, battleUntil: 0, pauseUntil: 0, sparNotes: [] }); v.fight = null; st.dropAt = { addr, dizzy: false }; const real = Date.now; Date.now = () => t; try { st.tick(cx); } finally { Date.now = real; } };
    again(other, Date.now() + 20000);
    assert.equal(v.abil.own, other);
    again("t1", Date.now() + 40000);
    assert.equal(v.abil.own, "t1");
    assert.equal(v.abil.o.formKey, "964f0001");
    assert.ok(v.abil.shown.includes("o:zero-to-hero"), "said");
  } finally { Math.random = realRandom; }
});
