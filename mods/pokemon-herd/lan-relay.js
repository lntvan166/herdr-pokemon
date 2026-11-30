// Battle a friend, the part that touches the network: ntfy.sh as the meeting place.
// Two machines that can't reach each other both reach ntfy.sh; a room is a topic and the handshake
// is one message each way (host, then guest). A listener holds a WebSocket and, if it drops or never
// opens, polls no faster than LAN_POLL_MS (the whole office shares one IP, a 429 means stop).
// Everything outside is injected (fetch, connectWs, now, sleep) so the tests run on a fake relay.
import { LAN_RELAY, LAN_ROOM_MS, LAN_POLL_MS, LAN_STEP_MS, topicOf, encodeMsg, decodeMsg } from "./lan.js";

export class RelayBusy extends Error { constructor() { super("The relay is busy, try again in a minute."); this.name = "RelayBusy"; } }
export class RelayTimeout extends Error { constructor() { super("Nobody answered in time."); this.name = "RelayTimeout"; } }
export class RoomTaken extends Error { constructor() { super("Someone else is already in that room."); this.name = "RoomTaken"; } }
export class RoomCancelled extends Error { constructor() { super("The host closed that room."); this.name = "RoomCancelled"; } }
export class RoomMissing extends Error { constructor() { super("No room with that code."); this.name = "RoomMissing"; } }
export class VersionMismatch extends Error {
  constructor(mine, theirs) { super(`Different versions: yours is ${mine}, theirs is ${theirs}.`); this.name = "VersionMismatch"; this.mine = mine; this.theirs = theirs; }
}

const SLICE_MS = 500; // a blocked read is raced against this, so an abort or the deadline is noticed
const WS_OPEN_MS = 5000; // a socket that hasn't opened, or said nothing ntfy would, by then: the poll instead
// ntfy sends a keepalive about every 45 s: a socket silent this long is half-open (the laptop
// slept, the Wi-Fi roamed), and the poll carries on from the last message heard.
const WS_QUIET_MS = 100000;
const ABORT = { end: "abort" }, TIME = { end: "time" }, FAIL = { end: "fail" };

// Bytes from a socket → text. QuickJS has no Buffer.
const textOf = (d) => {
  if (typeof d === "string") return d;
  try {
    const b = d instanceof ArrayBuffer ? new Uint8Array(d) : d;
    return decodeURIComponent(escape(String.fromCharCode(...b)));
  } catch { return ""; }
};
// One ntfy event (an object) → { id, time, message } if it's a message, else null.
const eventOf = (o) => (o && o.event === "message" && typeof o.id === "string" && typeof o.message === "string" ? { id: o.id, time: Number(o.time) || 0, message: o.message } : null);
const parseLine = (line) => { try { return eventOf(JSON.parse(line)); } catch { return null; } };

export function makeRelay({ fetch, connectWs, now, sleep }) {
  const url = (topic) => `${LAN_RELAY}/${topic}`;

  // A message posted, given up after LAN_STEP_MS unanswered (RelayTimeout: it may still have
  // landed). A slice at a time on now(), as listen waits. → { id, time } as the relay took it (its
  // answer), or null when its answer can't be read.
  async function publish(topic, msg) {
    let done = false, r, err;
    fetch(url(topic), { method: "POST", body: encodeMsg(msg) }).then((x) => { done = true; r = x; }, (e) => { done = true; err = e ?? new Error("relay unreachable"); });
    const t0 = now();
    for (let i = 0; !done; i++) {
      if (now() - t0 >= LAN_STEP_MS) throw new RelayTimeout();
      await (i < 3 ? Promise.resolve() : sleep(Math.min(SLICE_MS, Math.max(1, LAN_STEP_MS - (now() - t0)))));
    }
    if (err) throw err;
    if (r.status === 429) throw new RelayBusy();
    if (!r.ok) throw new Error(`relay answered ${r.status}`);
    try { const e = JSON.parse(String(await r.text())); return typeof e?.id === "string" ? { id: e.id, time: Number(e.time) || 0 } : null; } catch { return null; }
  }

  // Every message after `since`, oldest first: [{ id, time, message }]. One GET, no waiting.
  async function pollOnce(topic, since) {
    const r = await fetch(`${url(topic)}/json?poll=1&since=${encodeURIComponent(since)}`);
    if (r.status === 429) throw new RelayBusy();
    if (!r.ok) throw new Error(`relay answered ${r.status}`);
    return String(await r.text()).split("\n").map(parseLine).filter(Boolean);
  }
  // The room as it stands: its messages decoded, junk dropped.
  async function peek(topic, since = "10m") {
    return (await pollOnce(topic, since)).map((e) => ({ msg: decodeMsg(e.message), id: e.id, time: e.time })).filter((x) => x.msg);
  }

  // Calls onMsg(msg, { id, time }) for each message, until it returns true, `signal.aborted`
  // (resolves quietly) or `until` (ms on now(); throws RelayTimeout).
  async function listen(topic, { since = "10m", until = Infinity, signal } = {}, onMsg) {
    let last = null;
    const aborted = () => signal?.aborted === true;
    const left = () => until - now();
    const deliver = (e) => {
      last = e.id;
      const msg = decodeMsg(e.message);
      return msg ? onMsg(msg, { id: e.id, time: e.time }) === true : false;
    };
    // Wait for p, a slice at a time, so an abort or the deadline is noticed (a read can block for good).
    // → { v } when it settles, or ABORT / TIME / FAIL (past `cap` ms).
    const wait = async (p, cap = Infinity) => {
      let done = false, ok = false, v;
      p.then((x) => { done = ok = true; v = x; }, () => { done = true; });
      const t0 = now();
      while (!done) {
        if (aborted()) return ABORT;
        if (left() <= 0) return TIME;
        if (now() - t0 >= cap) return FAIL;
        await Promise.race([p.catch(() => {}), sleep(Math.max(1, Math.min(SLICE_MS, left())))]);
      }
      return ok ? { v } : FAIL;
    };
    const nap = async (ms) => {
      for (let t = ms; t > 0 && !aborted() && left() > 0; t -= SLICE_MS) await sleep(Math.min(t, SLICE_MS, left()));
    };
    const over = (r) => { if (r === TIME) throw new RelayTimeout(); };

    // The socket: backlog since `since`, then live. Any failure just falls through to the poll.
    let sock = null;
    try {
      const conn = connectWs(`${LAN_RELAY.replace(/^http/, "ws")}/${topic}/ws?since=${encodeURIComponent(since)}`);
      const c = await wait(conn, WS_OPEN_MS);
      if (c.v) sock = c.v;
      else {
        // Gave up on it, but it may still open: close it then, or it stays subscribed (ntfy caps those per IP).
        conn.then((s) => { try { s.close(); } catch { /* gone */ } }, () => {});
        if (c === ABORT) return;
        over(c);
      }
    } catch (e) { if (e instanceof RelayTimeout) throw e; }
    if (sock) {
      try {
        // ntfy sends an "open" event first; a socket that says nothing it understands within
        // WS_OPEN_MS isn't one to wait on for ten minutes. Heard: each read waits WS_QUIET_MS at
        // most (keepalives come every 45 s), then the poll.
        const t0 = now();
        let heard = false;
        for (;;) {
          if (!heard && now() - t0 >= WS_OPEN_MS) break;
          const r = await wait(sock.read(), heard ? WS_QUIET_MS : Math.max(1, WS_OPEN_MS - (now() - t0)));
          if (r === ABORT) return;
          over(r);
          if (r === FAIL || r.v == null) break;
          let o = null;
          try { o = JSON.parse(textOf(r.v)); } catch { /* not ours */ }
          if (o && typeof o === "object" && typeof o.event === "string") heard = true;
          const e = eventOf(o);
          if (e && deliver(e)) return;
        }
      } finally { try { sock.close(); } catch { /* already gone */ } }
    }

    // The poll: from the last message heard, never more often than LAN_POLL_MS.
    for (;;) {
      if (aborted()) return;
      if (left() <= 0) throw new RelayTimeout();
      let events = [];
      try { events = await pollOnce(topic, last ?? since); } catch (e) { if (e instanceof RelayBusy) throw e; }
      for (const e of events) if (deliver(e)) return;
      await nap(LAN_POLL_MS);
    }
  }

  return { publish, listen, peek, now, sleep };
}

// Open a room and wait for someone to join. Unless `resume` (the host message is already there),
// posts the host message first (given up after LAN_STEP_MS: RelayTimeout). → { guest } the first
// guest of the same version. Aborting through `signal` throws RoomCancelled; running out of time
// throws RelayTimeout; the relay busy, RelayBusy. Any way out but a guest posts a cancel first (best
// effort, once), so a friend who joins after is told the room is closed, not let into a match
// nobody plays. (A host message that hung may yet land: its cancel goes too, not waited on.)
// `signal.handoff` with the abort: another copy takes the room up, so no cancel.
export async function hostRoom(relay, { code, name, team, seed, ver, resume, signal, until }, onStatus = () => {}) {
  const topic = topicOf(code);
  let up = !!resume, unsure = false, guest = null, time = 0;
  const cancel = () => relay.publish(topic, { lan: 1, k: "cancel" }).catch(() => { /* the room lapses by itself */ });
  try {
    if (!resume) {
      onStatus("posting");
      try { await relay.publish(topic, { lan: 1, k: "host", ver, at: relay.now(), name, team, seed }); } catch (e) { if (e instanceof RelayTimeout) unsure = true; throw e; }
      up = true;
    }
    onStatus("waiting");
    await relay.listen(topic, { since: "10m", until: until ?? relay.now() + LAN_ROOM_MS, signal }, (m, e) => {
      if (m.k === "guest" && m.ver === ver) { guest = m; time = e?.time ?? 0; return true; }
      return false;
    });
  } finally {
    // (Handed to another copy of the strip, which listens on: no cancel.)
    if (signal?.handoff) { /* still open */ }
    else if (!guest && up) await cancel();
    else if (!guest && unsure) void cancel();
  }
  if (guest) return { guest, time }; // (`time`: the relay's, seconds, when it took the guest message)
  throw new RoomCancelled();
}

// Join a room: read what's there (one request), and if a host is waiting and nobody has joined,
// post the guest message (one already there with its `id`: this join asked again, so in already). → { host }. Throws RoomMissing, RoomCancelled, RoomTaken or VersionMismatch.
// `signal.aborted` (its deadline past) checked right before posting: RelayTimeout, nothing posted.
// Once posted the host may already be playing, so this side is in too: onStatus("posted", host)
// says so (to be kept), and the check after, if it fails (429, the network), counts as in.
export async function joinRoom(relay, { code, name, team, ver, id, signal }, onStatus = () => {}) {
  const topic = topicOf(code);
  onStatus("looking");
  const list = await relay.peek(topic);
  const at = list.findIndex((x) => x.msg.k === "host");
  if (at < 0) throw new RoomMissing();
  const after = list.slice(at + 1);
  if (after.some((x) => x.msg.k === "cancel")) throw new RoomCancelled();
  const host = list[at].msg;
  // Its first guest ours (this same join asked again: a reload, another strip): in already.
  const firstGuest = after.find((x) => x.msg.k === "guest");
  if (firstGuest?.msg.id === id) { onStatus("joining"); return { host, time: firstGuest.time }; }
  if (firstGuest) throw new RoomTaken();
  if (host.ver !== ver) throw new VersionMismatch(ver, host.ver);
  onStatus("joining");
  if (signal?.aborted) throw new RelayTimeout();
  onStatus("posting"); // (from here the host may have it: its caller stops counting time)
  // Its answer never came (RelayTimeout): it may have landed, the check says.
  let unsure = false, time = 0;
  try { time = (await relay.publish(topic, { lan: 1, k: "guest", ver, name, team, id }))?.time ?? 0; } catch (e) { if (!(e instanceof RelayTimeout)) throw e; unsure = true; }
  if (!unsure) onStatus("posted", host, time);
  // Two at once both saw an empty room; the relay's order says whose guest message is the first.
  await relay.sleep(1000);
  let again;
  try { again = await relay.peek(topic); } catch { if (unsure) throw new RelayTimeout(); return { host, time }; }
  const first = again.find((x, i, a) => i > a.findIndex((y) => y.msg.k === "host") && x.msg.k === "guest");
  if (first && first.msg.id !== id) throw new RoomTaken();
  if (first?.time) time = first.time; // (the relay's own word for it)
  if (unsure) { if (!first) throw new RelayTimeout(); onStatus("posted", host, time); }
  return { host, time };
}

// What the Herdr runtime gives it: its fetch, its WebSocket (a module that exists only there, so
// it's imported when first needed), and the sleep it is handed (the mod's cx.sleep: a mod has no timers of its own).
export function ntfyDeps(sleep) {
  return {
    fetch: globalThis.fetch,
    connectWs: async (u) => { const { WebSocket } = await import("websocket"); return WebSocket.connect(u); },
    now: Date.now,
    sleep,
  };
}
