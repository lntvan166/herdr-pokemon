import test from "node:test";
import assert from "node:assert/strict";
import { LAN_POLL_MS, LAN_ROOM_MS, LAN_STEP_MS, fighterOf } from "../mods/pokemon-herd/lan.js";
import { makeRelay, hostRoom, joinRoom, RelayBusy, RelayTimeout, RoomTaken, RoomCancelled, RoomMissing, VersionMismatch } from "../mods/pokemon-herd/lan-relay.js";

const side = (o = {}) => ({ key: 6, alpha: false, shadow: false, hearts: 2, size: 1, effort: 1.02, moves: null, ab: "", megaAb: null, held: undefined, nfe: false, ...o });
const team = () => [6, 25, 9].map((d) => fighterOf({ dex: d }, d, side({ key: d })));
const T = "pkmn-lan-k7f2qx";

// An in-memory ntfy: topics of messages, a fake clock, sockets that can drop.
function world({ ws = true, status = 200 } = {}) {
  const w = { clock: 1_000_000, topics: new Map(), n: 0, subs: new Map(), reqs: [], polls: [], sockets: [], ws, status };
  const list = (t) => w.topics.get(t) ?? w.topics.set(t, []).get(t);
  const after = (t, since) => { const l = list(t); const i = l.findIndex((e) => e.id === since); return i >= 0 ? l.slice(i + 1) : l; };
  w.now = () => w.clock;
  w.sleep = (ms) => new Promise((r) => setImmediate(() => { w.clock += ms; r(); }));
  w.fetch = async (url, init = {}) => {
    w.reqs.push({ url, method: init.method ?? "GET" });
    const u = new URL(url), topic = u.pathname.split("/")[1];
    if (w.status !== 200) return { status: w.status, ok: false, text: async () => "" };
    if (init.method === "POST") {
      const e = { id: "m" + ++w.n, time: Math.floor(w.clock / 1000), event: "message", topic, message: init.body };
      list(topic).push(e);
      for (const s of w.subs.get(topic) ?? []) s.push(JSON.stringify(e));
      return { status: 200, ok: true, text: async () => JSON.stringify(e) };
    }
    w.polls.push(w.clock);
    const since = u.searchParams.get("since");
    return { status: 200, ok: true, text: async () => after(topic, since).map((e) => JSON.stringify(e)).join("\n") };
  };
  w.connectWs = async (url) => {
    if (!w.ws) throw new Error("ws refused");
    const u = new URL(url), topic = u.pathname.split("/")[1];
    const q = [], waiters = []; let dead = null;
    const push = (f) => { if (waiters.length) waiters.shift().res(f); else q.push(f); };
    const sock = {
      push, closed: false, write() {},
      drop() { dead = new Error("dropped"); for (const x of waiters.splice(0)) x.rej(dead); },
      read: () => (q.length ? Promise.resolve(q.shift()) : dead ? Promise.reject(dead) : new Promise((res, rej) => waiters.push({ res, rej }))),
      close() { sock.closed = true; sock.drop(); w.subs.set(topic, (w.subs.get(topic) ?? []).filter((s) => s !== sock)); },
    };
    push(JSON.stringify({ event: "open" }));
    for (const e of after(topic, u.searchParams.get("since"))) push(JSON.stringify(e));
    w.subs.set(topic, [...(w.subs.get(topic) ?? []), sock]);
    w.sockets.push(sock);
    return sock;
  };
  w.relay = () => makeRelay({ fetch: w.fetch, connectWs: w.connectWs, now: w.now, sleep: w.sleep });
  return w;
}
const host = (o = {}) => ({ code: "K7F2QX", name: "Ann", team: team(), seed: 12345, ver: "2.47.0", ...o });
const guest = (o = {}) => ({ code: "K7F2QX", name: "Bob", team: team(), ver: "2.47.0", id: "g1", ...o });
const hostMsg = (o = {}) => ({ lan: 1, k: "host", ver: "2.47.0", at: 0, name: "Ann", team: team(), seed: 1, ...o });
const guestMsg = (o = {}) => ({ lan: 1, k: "guest", ver: "2.47.0", name: "Bob", team: team(), id: "y", ...o });
const posts = (w) => w.reqs.filter((r) => r.method === "POST").length;

test("host and guest meet: each gets the other's message, the seed the same", async () => {
  const w = world(), r = w.relay();
  const h = hostRoom(r, host());
  await w.sleep(100);
  const j = await joinRoom(r, guest());
  const got = await h;
  assert.equal(j.host.seed, 12345);
  assert.equal(j.host.name, "Ann");
  assert.equal(got.guest.name, "Bob");
  assert.equal(got.guest.id, "g1");
  assert.equal(w.topics.get(T).length, 2);
});

test("the first guest wins; a later one is told the room is taken", async () => {
  const w = world(), r = w.relay();
  const h = hostRoom(r, host());
  await w.sleep(100);
  await joinRoom(r, guest());
  await h;
  await assert.rejects(joinRoom(r, guest({ name: "Cy", id: "g2" })), RoomTaken);
});

// The same join asked again (a reload, another strip counting) with its id: in already, not taken,
// and no second guest message.
test("a join asked again with its own id: the room is its, nothing posted twice", async () => {
  const w = world(), r = w.relay();
  const h = hostRoom(r, host());
  await w.sleep(100);
  await joinRoom(r, guest());
  await h;
  const before = posts(w);
  const again = await joinRoom(r, guest());
  assert.equal(again.host.seed, 12345);
  assert.equal(posts(w), before, "no second guest message");
  await assert.rejects(joinRoom(r, guest({ id: "g2" })), RoomTaken, "another id: still taken");
});

test("two guests at once: the one the relay put second is told it's taken", async () => {
  const w = world(), r = w.relay();
  await r.publish(T, hostMsg());
  const res = await Promise.allSettled([joinRoom(r, guest({ id: "a" })), joinRoom(r, guest({ id: "b", name: "Cy" }))]);
  assert.equal(res.filter((x) => x.status === "fulfilled").length, 1);
  assert.ok(res.find((x) => x.status === "rejected").reason instanceof RoomTaken);
});

test("a host who cancels: a guest after that finds the room cancelled", async () => {
  const w = world(), r = w.relay(), signal = { aborted: false };
  const failed = assert.rejects(hostRoom(r, host({ signal })), RoomCancelled);
  await w.sleep(100);
  signal.aborted = true;
  await failed;
  const topic = w.topics.get(T);
  assert.equal(topic.length, 2);
  assert.equal(JSON.parse(topic[1].message).k, "cancel");
  assert.ok(w.sockets[0].closed, "the blocked read ended by closing the socket");
  await assert.rejects(joinRoom(r, guest()), RoomCancelled);
});

test("no room: RoomMissing", async () => {
  const w = world(), r = w.relay();
  await assert.rejects(joinRoom(r, guest()), RoomMissing);
});

test("another version: VersionMismatch carries both, and nothing is posted", async () => {
  const w = world(), r = w.relay();
  await r.publish(T, hostMsg({ ver: "2.46.0" }));
  await assert.rejects(joinRoom(r, guest()), (e) => e instanceof VersionMismatch && e.mine === "2.47.0" && e.theirs === "2.46.0");
  assert.equal(posts(w), 1);
});

test("a host skips a guest of another version and takes the next", async () => {
  const w = world(), r = w.relay();
  const h = hostRoom(r, host());
  await w.sleep(100);
  await r.publish(T, guestMsg({ ver: "1.0.0", name: "Old", id: "x" }));
  await w.sleep(100);
  await r.publish(T, guestMsg());
  assert.equal((await h).guest.name, "Bob");
});

test("junk and an unusable team on the topic are skipped", async () => {
  const w = world(), r = w.relay();
  const h = hostRoom(r, host());
  await w.sleep(100);
  await r.publish(T, "not json");
  await r.publish(T, guestMsg({ team: [] }));
  await w.sleep(100);
  await r.publish(T, guestMsg({ name: "Good" }));
  assert.equal((await h).guest.name, "Good");
});

test("resume posts no second host message and still hears a guest", async () => {
  const w = world(), r = w.relay();
  await r.publish(T, hostMsg({ seed: 12345 }));
  const h = hostRoom(r, host({ resume: true }));
  await w.sleep(100);
  await joinRoom(r, guest());
  assert.equal((await h).guest.name, "Bob");
  assert.deepEqual(w.topics.get(T).map((e) => JSON.parse(e.message).k), ["host", "guest"]);
});

test("WebSocket refused: the poll delivers, never faster than LAN_POLL_MS", async () => {
  const w = world({ ws: false }), r = w.relay();
  const h = hostRoom(r, host());
  for (let i = 0; i < 30; i++) await w.sleep(500);
  await r.publish(T, guestMsg());
  assert.equal((await h).guest.name, "Bob");
  assert.ok(w.polls.length >= 3);
  for (let i = 1; i < w.polls.length; i++) assert.ok(w.polls[i] - w.polls[i - 1] >= LAN_POLL_MS, `gap ${w.polls[i] - w.polls[i - 1]}`);
});

test("WebSocket drops mid-way: the poll carries on from the last message seen, none twice", async () => {
  const w = world(), r = w.relay();
  const seen = [];
  const done = r.listen("t", { until: w.now() + 60000 }, (m, meta) => { seen.push(meta.id); return seen.length === 3; });
  await w.sleep(50);
  await r.publish("t", { lan: 1, k: "cancel" });
  await w.sleep(50);
  w.sockets[0].drop();
  await r.publish("t", { lan: 1, k: "cancel" });
  await r.publish("t", { lan: 1, k: "cancel" });
  await done;
  assert.deepEqual(seen, ["m1", "m2", "m3"]);
  assert.ok(w.reqs.some((q) => q.method === "GET" && q.url.includes("since=m1")));
});

test("past `until` the listen throws RelayTimeout, even blocked on a silent socket", async () => {
  const w = world(), r = w.relay();
  const start = w.now();
  await assert.rejects(r.listen("t", { until: start + 5000 }, () => false), RelayTimeout);
  assert.ok(w.now() >= start + 5000 && w.now() < start + 6000);
  assert.ok(w.sockets[0].closed);
});

test("aborting a listen blocked on a silent socket ends it and closes the socket", async () => {
  const w = world(), r = w.relay(), signal = { aborted: false };
  const p = r.listen("t", { until: w.now() + LAN_ROOM_MS, signal }, () => false);
  await w.sleep(100);
  signal.aborted = true;
  await p;
  assert.ok(w.sockets[0].closed);
});

test("a hung socket connect falls back to the poll", async () => {
  const w = world(), r = makeRelay({ fetch: w.fetch, connectWs: () => new Promise(() => {}), now: w.now, sleep: w.sleep });
  await r.publish("t", { lan: 1, k: "cancel" });
  let got = 0;
  await r.listen("t", { until: w.now() + 60000 }, () => ++got === 1);
  assert.equal(got, 1);
});

test("HTTP 429 on publish: RelayBusy and no second request", async () => {
  const w = world({ status: 429 }), r = w.relay();
  await assert.rejects(hostRoom(r, host()), RelayBusy);
  assert.equal(w.reqs.length, 1);
});

test("HTTP 429 on the poll: RelayBusy", async () => {
  const w = world({ ws: false }), r = w.relay();
  w.status = 429;
  await assert.rejects(r.listen("t", { until: w.now() + 60000 }, () => false), RelayBusy);
  assert.equal(w.reqs.length, 1);
});

test("a socket that connects after the cap is closed, not left subscribed", async () => {
  const w = world();
  let late;
  const connectWs = () => new Promise((res) => { late = res; });
  const r = makeRelay({ fetch: w.fetch, connectWs, now: w.now, sleep: w.sleep });
  await r.publish("t", { lan: 1, k: "cancel" });
  await r.listen("t", { until: w.now() + 60000 }, () => true);
  let closed = false;
  late({ read: () => new Promise(() => {}), write() {}, close() { closed = true; } });
  await w.sleep(1);
  assert.ok(closed);
});

test("read() answering null falls back to the poll, which delivers", async () => {
  const w = world(), r = makeRelay({ fetch: w.fetch, connectWs: async () => ({ read: async () => null, write() {}, close() {} }), now: w.now, sleep: w.sleep });
  await r.publish("t", { lan: 1, k: "cancel" });
  let got = 0;
  await r.listen("t", { until: w.now() + 60000 }, () => ++got === 1);
  assert.equal(got, 1);
  assert.ok(w.polls.length >= 1);
});

test("an ArrayBuffer frame is read like a string", async () => {
  const w = world(), r = w.relay();
  const done = r.listen("t", { until: w.now() + 60000 }, () => true);
  await w.sleep(50);
  const e = { id: "z1", time: 1, event: "message", message: JSON.stringify({ lan: 1, k: "cancel" }) };
  const u8 = new TextEncoder().encode(JSON.stringify(e));
  w.sockets[0].push(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength));
  await done;
  assert.equal(w.polls.length, 0, "heard on the socket, no poll");
});

test("a socket that only yields frames nobody understands: the poll takes over within about LAN_POLL_MS", async () => {
  const w = world();
  const connectWs = async () => ({ read: async () => { await w.sleep(100); return "garbage"; }, write() {}, close() {} });
  const r = makeRelay({ fetch: w.fetch, connectWs, now: w.now, sleep: w.sleep });
  await r.publish("t", { lan: 1, k: "cancel" });
  const start = w.now();
  await r.listen("t", { until: start + 60000 }, () => true);
  assert.ok(w.now() - start <= LAN_POLL_MS + 1500, `took ${w.now() - start}`);
  assert.ok(w.polls.length >= 1);
});

// The whole office shares one public IP, and ntfy.sh refills a request every 5 s per IP: the poll
// is slower than that, so a room or two still leave the others room.
test("the poll's pace: one request every 12 s at most", () => {
  assert.equal(LAN_POLL_MS, 12000);
});

// A socket half-open (the laptop slept, the Wi-Fi roamed): its open event came, then nothing ever.
// ntfy sends a keepalive about every 45 s, so a socket silent far longer than that is dead.
test("a socket silent long past ntfy's keepalive: the poll takes over from the last message, long before the deadline", async () => {
  const w = world();
  let reads = 0;
  const connectWs = async () => ({ read: () => (reads++ === 0 ? Promise.resolve(JSON.stringify({ event: "open" })) : new Promise(() => {})), write() {}, close() {} });
  const r = makeRelay({ fetch: w.fetch, connectWs, now: w.now, sleep: w.sleep });
  const start = w.now();
  const p = r.listen("t", { until: start + LAN_ROOM_MS }, () => true);
  await w.sleep(1000);
  await r.publish("t", { lan: 1, k: "cancel" });
  await p;
  assert.ok(w.now() - start <= 120000 + LAN_POLL_MS + 2000, `took ${w.now() - start}`);
  assert.ok(w.polls.length >= 1);
});

test("a socket that keeps sending keepalives is kept: no poll", async () => {
  const w = world();
  const connectWs = async () => {
    let n = 0;
    return { read: async () => { if (n++) await w.sleep(45000); return JSON.stringify({ event: n === 1 ? "open" : "keepalive" }); }, write() {}, close() {} };
  };
  const r = makeRelay({ fetch: w.fetch, connectWs, now: w.now, sleep: w.sleep });
  await assert.rejects(r.listen("t", { until: w.now() + 400000 }, () => true), RelayTimeout);
  assert.equal(w.polls.length, 0);
});

// A host's wait that ends any way but a guest (its deadline, the relay busy) still says the room
// is closed: a friend who joins later is told so, not let in to a match nobody plays.
test("a host whose wait ends without a guest (the deadline, the relay busy) posts its cancel", async () => {
  const w = world(), r = w.relay();
  await assert.rejects(hostRoom(r, host({ until: w.now() + 20000 })), RelayTimeout);
  assert.deepEqual(w.topics.get(T).map((e) => JSON.parse(e.message).k), ["host", "cancel"]);
  const w2 = world({ ws: false });
  const busyGets = async (u, i = {}) => (i.method === "POST" ? w2.fetch(u, i) : { status: 429, ok: false, text: async () => "" });
  const r2 = makeRelay({ fetch: busyGets, connectWs: w2.connectWs, now: w2.now, sleep: w2.sleep });
  await assert.rejects(hostRoom(r2, host()), RelayBusy);
  assert.deepEqual(w2.topics.get(T).map((e) => JSON.parse(e.message).k), ["host", "cancel"]);
});

// A host message the relay never answers: given up after LAN_STEP_MS ("Opening room…" not forever).
test("a host message that hangs: RelayTimeout after LAN_STEP_MS", async () => {
  const w = world(), r = makeRelay({ fetch: () => new Promise(() => {}), connectWs: w.connectWs, now: w.now, sleep: w.sleep });
  const start = w.now();
  await assert.rejects(hostRoom(r, host()), RelayTimeout);
  assert.ok(w.now() - start >= LAN_STEP_MS && w.now() - start < LAN_STEP_MS + 2000, `took ${w.now() - start}`);
});

// The guest message posted, the host has it and plays: the guest must be in too, whatever the check after says.
test("a guest whose check after posting fails (429): in, not an error", async () => {
  const w = world();
  let gets = 0;
  const fetch = async (u, i = {}) => ((i.method ?? "GET") === "GET" && ++gets === 2 ? { status: 429, ok: false, text: async () => "" } : w.fetch(u, i));
  const r = makeRelay({ fetch, connectWs: w.connectWs, now: w.now, sleep: w.sleep });
  await r.publish(T, hostMsg({ seed: 77 }));
  const said = [];
  const j = await joinRoom(r, guest(), (st, h) => said.push([st, h?.seed]));
  assert.equal(j.host.seed, 77);
  assert.deepEqual(said.find(([st]) => st === "posted"), ["posted", 77], "told it's posted, with the host's message");
  assert.equal(gets, 2);
});

test("a join given up (late) before it posts: nothing posted", async () => {
  const w = world(), r = w.relay();
  await r.publish(T, hostMsg());
  await assert.rejects(joinRoom(r, guest({ signal: { aborted: true } })), RelayTimeout);
  assert.equal(posts(w), 1);
});

// Its POST never answered, though it landed: the check finds it the first guest's, so in.
test("a guest message whose answer never comes, though it landed: in", async () => {
  const w = world();
  const fetch = (u, i = {}) => { if (i.method === "POST" && i.body.includes('"guest"')) { void w.fetch(u, i); return new Promise(() => {}); } return w.fetch(u, i); };
  const r = makeRelay({ fetch, connectWs: w.connectWs, now: w.now, sleep: w.sleep });
  await r.publish(T, hostMsg({ seed: 5 }));
  assert.equal((await joinRoom(r, guest())).host.seed, 5);
  // Not landed: lost touch.
  const w2 = world();
  const r2 = makeRelay({ fetch: (u, i = {}) => (i.method === "POST" && i.body.includes('"guest"') ? new Promise(() => {}) : w2.fetch(u, i)), connectWs: w2.connectWs, now: w2.now, sleep: w2.sleep });
  await r2.publish(T, hostMsg());
  await assert.rejects(joinRoom(r2, guest()), RelayTimeout);
});

// Handed to another copy of the strip (it listens on): stopped, but the room stays open.
test("a host aborted with handoff posts no cancel", async () => {
  const w = world(), r = w.relay(), signal = { aborted: false };
  const p = assert.rejects(hostRoom(r, host({ signal })), RoomCancelled);
  await w.sleep(100);
  signal.handoff = true; signal.aborted = true;
  await p;
  assert.deepEqual(w.topics.get(T).map((e) => JSON.parse(e.message).k), ["host"]);
});

// Both start at once: each learns when the relay took the guest message (its server time), the
// host from the message it hears, the guest from its post's answer (or its check, or its own
// message found again).
test("host and guest both learn the relay's time of the guest message", async () => {
  const w = world(), r = w.relay();
  const h = hostRoom(r, host());
  await w.sleep(100);
  w.clock += 7000;
  const j = await joinRoom(r, guest());
  const got = await h;
  const t = w.topics.get("pkmn-lan-k7f2qx").find((e) => JSON.parse(e.message).k === "guest").time;
  assert.ok(t > 0);
  assert.equal(j.time, t, "the guest's");
  assert.equal(got.time, t, "the host's");
  // Asked again (a reload): the same time, from its own message found.
  const again = await joinRoom(w.relay(), guest());
  assert.equal(again.time, t);
});
