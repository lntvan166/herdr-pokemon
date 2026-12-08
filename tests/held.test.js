// Batch 5 of the abilities: held items and catching (abilities.js itemOf, steal, afterLanded, meet's
// Frisk/Forewarn/Anticipation, speedMul's Unburden, trapped, fetches, wimps), the sandstorm's chip and the
// weather's Defense (roundEnd, onHit), a Flame Orb in a spar; spars seeded, a friend's battle's `stay`.
import test from "node:test";
import assert from "node:assert/strict";
import { newSide, onHit, afterHit, afterLanded, meet, moldOff, speedMul, sturdyHolds, selfHurt, leftovers, locks, immuneTo, roundEnd, sandChip, sayName, itemOf, heldItem, steal, trapped, fetches, wimps, works } from "../mods/pokemon-herd/abilities.js";
import { foresight, movesetOf } from "../mods/pokemon-herd/moves.js";
import { sparTurns } from "../mods/pokemon-herd/spar.js";

const mv = (type, more = {}) => ({ type, name: more.name ?? "X", physical: more.physical ?? false, stab: false, eff: more.eff ?? 1, crit: false, miss: false, mul: 1, power: more.power ?? 80 });
const seeded = (s) => () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 2 ** 32);
const noRandom = (fn) => { const real = Math.random; Math.random = () => { throw new Error("Math.random reached"); }; try { return fn(); } finally { Math.random = real; } };
const never = () => { throw new Error("rolled"); };
const side = (ab, item = "", more = {}) => ({ ...newSide(ab, 1, { item }), ...more });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≉ ${b}`);
const TACKLE = { ...mv("normal", { name: "Tackle", physical: true, power: 40 }) };
const KNOCK = { ...mv("dark", { name: "Knock Off", physical: true, power: 65 }) };

test("every batch-5 ability works (no 'No effect here')", () => {
  for (const k of ["klutz", "unburden", "sticky-hold", "magician", "pickpocket", "frisk", "forewarn", "anticipation", "shadow-tag", "arena-trap", "run-away", "ball-fetch", "wimp-out", "emergency-exit"]) assert.ok(works(k), k);
  for (const k of ["gluttony", "cheek-pouch", "ripen", "cud-chew", "unnerve"]) assert.ok(!works(k), `${k}: no held Berries here`);
});

test("Klutz: its item does nothing, still held (Knock Off takes it)", () => {
  const k = side("klutz", "life-orb");
  assert.equal(itemOf(k), "");
  assert.equal(heldItem(k), "life-orb");
  near(onHit(k, side(""), mv("normal"), {}, never).mul, 1);
  near(onHit(side("", "life-orb"), side(""), mv("normal"), {}, never).mul, 1.3);
  assert.equal(selfHurt(k, mv("normal"), { mul: 1 }, 0.3, 1, side("")).hurt, 0, "no Life Orb cost");
  assert.equal(sturdyHolds(side("klutz", "focus-sash"), 1), "");
  assert.ok(!immuneTo(side("klutz", "air-balloon"), mv("ground")), "its balloon no help");
  assert.equal(leftovers({ ...side("klutz", "leftovers"), hp: 0.5 }), 0);
  assert.ok(!locks(side("klutz", "choice-band")));
  near(speedMul(side("klutz", "choice-scarf"), null), 1);
  const kk = side("klutz", "life-orb");
  assert.equal(afterLanded(KNOCK, kk, {}), "knock");
  // Neutralizing Gas on it: its ability none, its item works.
  near(onHit({ ...side("", "life-orb"), gassed: "klutz" }, side(""), mv("normal"), {}, never).mul, 1.3);
});

test("Unburden: ×2 Speed once its item's used up or lost, till it holds one again", () => {
  const u = side("unburden", "focus-sash");
  near(speedMul(u, null), 1);
  assert.equal(sturdyHolds(u, 1), "focus-sash");
  near(speedMul(u, null), 2);
  near(speedMul(side("unburden"), null), 1, "none to begin with: nothing lost");
  const k = side("unburden", "leftovers");
  afterLanded(KNOCK, k, {});
  near(speedMul(k, null), 2);
  assert.ok(steal(k, side("", "life-orb")));
  near(speedMul(k, null), 1, "holding one again");
});

test("Sticky Hold: Knock Off takes nothing (Mold Breaker: it does)", () => {
  const s = side("sticky-hold", "leftovers");
  assert.equal(afterLanded(KNOCK, s, {}), "sticky");
  assert.equal(s.item, "leftovers");
  const s2 = side("sticky-hold", "leftovers"), mb = side("mold-breaker");
  const undo = moldOff(mb, s2, KNOCK);
  assert.equal(afterLanded(KNOCK, s2, {}), "knock");
  undo();
  assert.equal(s2.item, "");
  // Arceus' Plate stays on it.
  assert.equal(afterLanded(KNOCK, side("multitype", "flame-plate"), {}), null);
});

test("Magician and Pickpocket: holding nothing, it takes the other's item for this battle", () => {
  const hit = { mul: 1, eff: 1, fainted: false, before: 1, after: 0.6 };
  const m = side("magician"), t = side("", "life-orb");
  const r = afterHit(m, t, mv("fire", { name: "Mystical Fire" }), hit, "fire", never);
  assert.ok(r.att.includes("magician:life-orb"));
  assert.deepEqual([m.item, t.item], ["life-orb", ""]);
  assert.equal(sayName("magician:life-orb"), "Magician: Life Orb");
  // Holding one already, the other's Sticky Hold, Arceus' Plate, Knock Off, one knocked out: nothing.
  assert.ok(!afterHit(side("magician", "leftovers"), side("", "life-orb"), mv("fire"), hit, "fire", never).att.some((k) => k.startsWith("magician")));
  assert.ok(!afterHit(side("magician"), side("sticky-hold", "life-orb"), mv("fire"), hit, "fire", never).att.some((k) => k.startsWith("magician")));
  assert.ok(!afterHit(side("magician"), side("multitype", "flame-plate"), mv("fire"), hit, "fire", never).att.some((k) => k.startsWith("magician")));
  assert.ok(!afterHit(side("magician"), side("", "life-orb"), KNOCK, hit, "dark", never).att.some((k) => k.startsWith("magician")));
  assert.ok(!afterHit(side("magician"), side("", "life-orb"), mv("fire"), { ...hit, fainted: true }, "fire", never).att.some((k) => k.startsWith("magician")));
  // Pickpocket: touched (Tackle), it takes the attacker's; not by a move that doesn't touch.
  const p = side("pickpocket"), a = side("", "choice-band", { locked: "Tackle" });
  const r2 = afterHit(a, p, TACKLE, hit, "normal", never);
  assert.ok(r2.def.includes("pickpocket:choice-band"));
  assert.deepEqual([p.item, a.item], ["choice-band", ""]);
  assert.equal(p.locked, null);
  assert.ok(!afterHit(side("", "life-orb"), side("pickpocket"), mv("water", { name: "Surf" }), hit, "water", never).def.some((k) => k.startsWith("pickpocket")));
});

test("Frisk, Forewarn, Anticipation as they meet", () => {
  const m = meet(side("frisk"), side("", "air-balloon"), null, { sense: { a: { warn: "Earthquake", shudder: true } } });
  assert.ok(m.a.includes("frisk:air-balloon"));
  assert.equal(sayName("frisk:air-balloon"), "Frisk: Air Balloon");
  assert.ok(!meet(side("frisk"), side("")).a.some((k) => k.startsWith("frisk")), "nothing held: nothing said");
  assert.ok(meet(side("forewarn"), side(""), null, { sense: { a: { warn: "Earthquake" } } }).a.includes("forewarn:Earthquake"));
  assert.equal(sayName("forewarn:Earthquake"), "Forewarn: Earthquake");
  assert.ok(meet(side("anticipation"), side(""), null, { sense: { a: { shudder: true } } }).a.includes("anticipation"));
  assert.ok(!meet(side("anticipation"), side(""), null, { sense: { a: { shudder: false } } }).a.includes("anticipation"));
  // moves.js foresight: the strongest (a one-hit KO 150), and one super-effective shudders it.
  const ms = [{ name: "Thunderbolt", type: "electric" }, { name: "Earthquake", type: "ground" }, { name: "Swords Dance", type: "normal", status: true }];
  assert.deepEqual(foresight(ms, ["water"]), { warn: "Earthquake", shudder: true });
  assert.deepEqual(foresight(ms, ["grass", "flying"]).shudder, false);
  assert.equal(foresight([...ms, { name: "Fissure", type: "ground" }], ["normal"]).warn, "Fissure");
  assert.equal(foresight([{ name: "Fissure", type: "ground" }], ["flying"]).shudder, true, "a one-hit KO shudders any");
});

test("a sandstorm: a sixteenth lost (not Rock, Ground, Steel, Overcoat, Sand Veil…); Rock's Sp. Def and snow's Ice Defense ×1.5", () => {
  near(sandChip(side(""), "sand", ["normal"]), 1 / 16);
  for (const t of ["rock", "ground", "steel"]) assert.equal(sandChip(side(""), "sand", [t]), 0, t);
  for (const ab of ["overcoat", "magic-guard", "sand-veil", "sand-rush", "sand-force"]) assert.equal(sandChip(side(ab), "sand", ["normal"]), 0, ab);
  assert.equal(sandChip(side(""), "snow", ["normal"]), 0, "snow (Gen 9): no chip");
  const re = roundEnd({ ...side(""), hp: 0.5 }, "sand", never, undefined, { types: ["fire"] });
  near(re.hp, -1 / 16); near(re.sand, 1 / 16);
  near(roundEnd({ ...side(""), hp: 0.03 }, "sand", never, undefined, { types: ["fire"] }).hp, -0.03);
  const sp = mv("water", { name: "Surf" }), ph = mv("normal", { physical: true });
  near(onHit(side(""), side(""), sp, { weather: "sand", defTypes: ["rock"] }, never).mul, 1 / 1.5);
  near(onHit(side(""), side(""), ph, { weather: "sand", defTypes: ["rock"] }, never).mul, 1);
  near(onHit(side(""), side(""), ph, { weather: "snow", defTypes: ["ice"] }, never).mul, 1 / 1.5);
  near(onHit(side(""), side(""), sp, { weather: "snow", defTypes: ["ice"] }, never).mul, 1);
});

test("catching: Shadow Tag, Arena Trap hold a wild one; Run Away, a Ghost go; Ball Fetch once; Wimp Out at half", () => {
  assert.equal(trapped(side("shadow-tag"), side(""), ["normal"]), "shadow-tag");
  assert.equal(trapped(side("shadow-tag"), side("run-away"), ["normal"]), "");
  assert.equal(trapped(side("shadow-tag"), side(""), ["ghost"]), "");
  assert.equal(trapped(side("shadow-tag"), side("shadow-tag"), ["psychic"]), "");
  assert.equal(trapped(side("arena-trap"), side(""), ["normal"]), "arena-trap");
  assert.equal(trapped(side("arena-trap"), side(""), ["flying"]), "");
  assert.equal(trapped(side("arena-trap"), side("levitate"), ["ghost"]), "");
  assert.equal(trapped({ ...side("shadow-tag"), hp: 0 }, side(""), ["normal"]), "", "yours down: nothing holds it");
  assert.ok(fetches(side("ball-fetch")));
  assert.ok(!fetches(side("ball-fetch", "leftovers")), "holding something");
  assert.ok(!fetches(side("ball-fetch"), true), "once an encounter");
  assert.ok(wimps(side("wimp-out"), side(""), TACKLE, 0.8, 0.4));
  assert.ok(wimps(side("emergency-exit"), side(""), TACKLE, 0.6, 0.5));
  assert.ok(!wimps(side("wimp-out"), side(""), TACKLE, 0.5, 0.3), "half or less already");
  assert.ok(!wimps(side("wimp-out"), side(""), TACKLE, 0.8, 0, true), "knocked out");
  assert.ok(!wimps(side("wimp-out"), side("sheer-force"), { ...mv("fire", { name: "Flamethrower" }) }, 0.8, 0.4), "a move Sheer Force powers");
});

test("spars: a Flame Orb burns its holder as the round ends; Guts' Attack with it", () => {
  const f = sparTurns({ key: "217", ab: "guts", moves: ["Swords Dance"], held: "flame-orb" }, { key: "143", ab: "", moves: ["Rest"] }, seeded(3), (m) => m, null, { rounds: 1 });
  assert.equal(f.stay.a.st.status, "brn");
  assert.ok(f.turns.some((t) => (t.ends ?? []).some((e) => e.k === "a" && e.e === "brn")));
  // A Fire type: no burn of its Orb.
  const g = sparTurns({ key: "6", ab: "blaze", moves: ["Swords Dance"], held: "flame-orb" }, { key: "143", ab: "", moves: ["Rest"] }, seeded(3), (m) => m, null, { rounds: 1 });
  assert.equal(g.stay.a.st.status ?? null, null);
  const t = sparTurns({ key: "286", ab: "poison-heal", moves: ["Swords Dance"], held: "toxic-orb" }, { key: "143", ab: "", moves: ["Rest"] }, seeded(3), (m) => m, null, { rounds: 1 });
  assert.equal(t.stay.a.st.status, "psn");
});

test("spars: Sand Stream's chip at the round's end; Frisk said; Magician's theft kept for the next meeting; Sticky Hold", () => {
  const s = sparTurns({ key: "248", ab: "sand-stream", moves: ["Protect"] }, { key: "143", ab: "", moves: ["Protect"] }, seeded(4), (m) => m, null, { rounds: 1 });
  const e = s.turns.flatMap((t) => t.ends ?? []);
  assert.ok(e.some((x) => x.k === "b" && x.e === "sand"), JSON.stringify(e));
  assert.ok(!e.some((x) => x.k === "a" && x.e === "sand"), "a Rock type: none");
  near(s.hp.b, 1 - 1 / 16);
  const fr = sparTurns({ key: "354", ab: "frisk", moves: ["Shadow Claw"] }, { key: "143", ab: "", moves: ["Rest"], held: "leftovers" }, seeded(4), (m) => m, null, { rounds: 1 });
  assert.ok(fr.entry.a.includes("frisk:leftovers"));
  const mg = sparTurns({ key: "655", ab: "magician", moves: ["Flamethrower"] }, { key: "143", ab: "", moves: ["Rest"], held: "leftovers" }, seeded(4), (m) => m, null, { rounds: 1 });
  assert.equal(mg.stay.a.ab.item, "leftovers");
  assert.equal(mg.stay.b.ab.item, "");
  assert.ok(mg.turns.some((t) => (t.abil ?? []).includes("magician:leftovers")));
  const sh = sparTurns({ key: "461", ab: "pressure", moves: ["Knock Off"] }, { key: "89", ab: "sticky-hold", moves: ["Rest"], held: "leftovers" }, seeded(5), (m) => m, null, { rounds: 1 });
  assert.equal(sh.stay.b.ab.item, "leftovers");
  assert.ok(sh.turns.some((t) => (t.abil ?? []).includes("sticky-hold")));
  // Unburden: its Air Balloon popped, then faster (the stay's side).
  const ub = sparTurns({ key: "143", ab: "", moves: ["Body Slam"] }, { key: "1", ab: "unburden", moves: ["Swords Dance"], held: "air-balloon" }, seeded(4), (m) => m, null, { rounds: 1 });
  assert.ok(ub.stay.b.ab.used);
  near(speedMul(ub.stay.b.ab, null), 2);
});

test("spars with the batch-5 abilities: Math.random never, the same seed the same fight", () => {
  const pairs = [
    [{ key: "217", ab: "guts", held: "flame-orb" }, { key: "248", ab: "sand-stream" }],
    [{ key: "655", ab: "magician" }, { key: "143", ab: "", held: "leftovers" }],
    [{ key: "354", ab: "frisk" }, { key: "89", ab: "sticky-hold", held: "life-orb" }],
    [{ key: "196", ab: "magic-bounce" }, { key: "1", ab: "unburden", held: "focus-sash" }],
    [{ key: "65", ab: "forewarn" }, { key: "131", ab: "anticipation" }],
    [{ key: "122", ab: "klutz", held: "choice-scarf" }, { key: "215", ab: "pickpocket" }],
  ];
  for (const [a, b] of pairs) {
    const one = noRandom(() => sparTurns(a, b, seeded(11), (m) => m, null, { rounds: 3 }));
    const two = noRandom(() => sparTurns(a, b, seeded(11), (m) => m, null, { rounds: 3 }));
    assert.deepEqual(one, two, `${a.ab} vs ${b.ab}`);
  }
});

test("Forewarn in a spar: the other's strongest move named", () => {
  const fw = sparTurns({ key: "97", ab: "forewarn", moves: ["Psychic"] }, { key: "76", ab: "sturdy", moves: ["Earthquake", "Rock Slide"] }, seeded(4), (m) => m, null, { rounds: 1 });
  assert.ok(fw.entry.a.includes("forewarn:Earthquake"), JSON.stringify(fw.entry));
  assert.deepEqual(foresight(movesetOf("76", ["Earthquake", "Rock Slide"]), ["psychic"]).warn, "Earthquake");
});
