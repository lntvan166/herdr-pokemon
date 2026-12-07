import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LEGENDARY, isLegendary, isLocked, wildPick, catchChance, throwBall, ballFor, NATURES, natureMul, caughtPick,
  loadDex, withSeen, withCaught, shinyUnlocked, dueGoals, nextGoal, dexByRegion, DEX_TOTAL, trainerEntries, openEntries,
  rollTasks, loadDaily, progress, recap, recapText, taskText, taskPay, dayOf, BALLS,
} from "../mods/pokemon-herd/trainer.js";
import { loadPicks, raised } from "../mods/pokemon-herd/picks.js";
import { ITEMS, PRICE, itemAbout } from "../mods/pokemon-herd/items.js";

test("legendaries: Mewtwo and Rayquaza are, Pikachu isn't; locked until caught or opened", () => {
  assert.ok(isLegendary(150) && isLegendary(384));
  assert.ok(!isLegendary(25));
  assert.ok(LEGENDARY.size > 50);
  const d = loadDex(null);
  assert.equal(isLocked(150, d), true);
  assert.equal(isLocked(150, d, true), false);
  assert.equal(isLocked(25, d), false);
  assert.equal(isLocked(150, withCaught(d, { dex: 150 })), false);
  assert.ok(!openEntries(d).some((e) => e.dex === 150));
  assert.ok(openEntries(d, true).some((e) => e.dex === 150));
});

test("wildPick: legendary only when asked or very rarely", () => {
  let n = 0;
  for (let i = 0; i < 300; i++) if (wildPick(new Set(), () => (i + 0.5) / 300).legend) n++;
  assert.ok(n <= 3, String(n));
  const l = wildPick(new Set(), Math.random, { legend: true });
  assert.ok(isLegendary(l.dex) && l.legend);
});

test("catching: the Master Ball never fails; legendaries are much harder", () => {
  assert.equal(catchChance("master-ball", { dex: 150 }), 1);
  assert.equal(catchChance("poke-ball", { dex: 25 }), catchChance("poke-ball", { dex: 25, shiny: true })); // as in GO
  assert.ok(catchChance("ultra-ball", { dex: 150 }) < 0.3);
  assert.ok(catchChance("great-ball", { dex: 25 }) > catchChance("poke-ball", { dex: 25 }));
  assert.equal(catchChance("berry", { dex: 25 }), 0);
  assert.deepEqual(throwBall("master-ball", { dex: 150 }, () => 0.99), { caught: true, shakes: 3, fled: false });
  const miss = throwBall("poke-ball", { dex: 25 }, () => 0.99);
  assert.equal(miss.caught, false);
  assert.ok(miss.shakes < 3);
  assert.equal(miss.fled, false);
  assert.equal(throwBall("poke-ball", { dex: 25 }, () => 0.05).caught, true);
});

test("ballFor: cheapest first; an Ultra Ball for a rare one; the Master Ball only when chosen", () => {
  const all = { "poke-ball": 1, "great-ball": 1, "ultra-ball": 1, "master-ball": 1 };
  assert.equal(ballFor(all, { dex: 25 }), "poke-ball");
  assert.equal(ballFor(all, { dex: 25, shiny: true }), "ultra-ball");
  // An Alpha (a Shadow one too): a Great Ball first, the Ultra Balls kept for shinies and legendaries.
  assert.equal(ballFor(all, { dex: 25, alpha: true }), "great-ball");
  assert.equal(ballFor(all, { dex: 25, alpha: true, shadow: true }), "great-ball");
  assert.equal(ballFor({ "poke-ball": 2, "ultra-ball": 2 }, { dex: 25, alpha: true }), "poke-ball", "no Great Ball: a Poké Ball, the Ultras still kept");
  assert.equal(ballFor({ "ultra-ball": 2 }, { dex: 25, alpha: true }), "ultra-ball", "nothing else: an Ultra Ball");
  assert.equal(ballFor(all, { dex: 25, alpha: true, shiny: true }), "ultra-ball", "a shiny Alpha: an Ultra Ball");
  assert.equal(ballFor(all, { dex: 150 }), "ultra-ball"); // a legendary: Auto keeps the Master Ball
  assert.equal(ballFor({ "master-ball": 3, "poke-ball": 1 }, { dex: 150 }), "poke-ball");
  assert.equal(ballFor(all, { dex: 150 }, "master-ball"), "master-ball"); // chosen
  assert.equal(ballFor({ "master-ball": 3 }, { dex: 25 }), null);
  assert.equal(ballFor({}, { dex: 25 }), null);
});

test("a caught Pokémon: ♥1, a nature, raised (it shows in the Box), kept when loaded", () => {
  const p = caughtPick({ dex: 25, shiny: true, mega: "off" }, 1234, () => 0);
  assert.equal(p.hearts, 1);
  assert.equal(p.caught, 1234);
  assert.ok(NATURES[p.nature]);
  assert.ok(raised({ dex: 25, mega: "auto", caught: 5 }));
  const back = loadPicks({ v: 2, panes: { "box-1-25": p } }).panes["box-1-25"];
  assert.equal(back.nature, p.nature);
  assert.equal(back.caught, 1234);
  assert.equal(loadPicks({ v: 2, panes: { a: { dex: 25, nature: "grumpy" } } }).panes.a.nature, undefined);
  assert.equal(natureMul({ nature: "hasty" }, "speed"), 1.35);
  assert.equal(natureMul({}, "speed"), 1);
});

test("the Pokédex: seen, caught, shiny unlocked, goals, regions", () => {
  let d = loadDex({ v: 1, seen: [1, 1, 99999, "x"], caught: [4], shiny: [4, 7], goals: [5, 7] });
  assert.deepEqual(d.seen, [1, 4]);
  assert.deepEqual(d.shiny, [4]);
  assert.deepEqual(d.goals, [5]);
  assert.equal(withSeen(d, [1, 4]), null);
  assert.deepEqual(withSeen(d, [25]).seen, [1, 4, 25]);
  d = withCaught(d, { dex: 25, shiny: true });
  assert.ok(shinyUnlocked(d, 25) && d.caught.includes(25) && d.seen.includes(25));
  assert.deepEqual(dueGoals(d), []);
  for (const x of [1, 7, 10]) d = withCaught(d, { dex: x });
  assert.deepEqual(dueGoals({ ...d, goals: [] }).map((g) => g.n), [5]);
  assert.equal(nextGoal(d).n, 15);
  const kanto = dexByRegion(d).find((r) => r.region === "Kanto");
  assert.equal(kanto.caught, 5);
  assert.equal(dexByRegion(d).reduce((t, r) => t + r.total, 0), DEX_TOTAL);
});

test("Trainer mode: the starters and what was caught", () => {
  const d = withCaught(loadDex(null), { dex: 25 });
  assert.deepEqual(trainerEntries(d).map((e) => e.dex), [1, 4, 7, 25]);
});

test("Research: three tasks a day, the same for every window, one about jobs", () => {
  const a = rollTasks("2026-11-12", { wild: true, types: ["fire"] });
  assert.deepEqual(a, rollTasks("2026-11-12", { wild: true, types: ["fire"] }));
  assert.equal(a.length, 3);
  assert.ok(["job", "type"].includes(a[0].id));
  assert.equal(new Set(a.map((t) => t.id)).size, 3);
  for (let i = 1; i <= 28; i++) {
    const t = rollTasks(`2026-02-${String(i).padStart(2, "0")}`, { wild: false, types: [] });
    assert.ok(t.every((x) => !["catch", "gift", "type"].includes(x.id)), JSON.stringify(t));
    for (const x of t) assert.ok(taskText(x).length > 5);
  }
});

test("Research: progress, rewards once, the bonus once; a new day sums up yesterday", () => {
  const now = new Date(2026, 10, 12, 10).getTime();
  let d = loadDaily(null, now);
  d = { ...d, tasks: [{ id: "job", goal: 2, n: 0 }, { id: "type", goal: 1, n: 0, type: "electric" }, { id: "pet", goal: 1, n: 0 }] };
  let r = progress(d, "job", 1, 25); // Pikachu: a job, and electric
  assert.deepEqual(r.done.map((t) => t.id), ["type"]);
  r = progress(r.daily, "job", 1, 4);
  assert.deepEqual(r.done.map((t) => t.id), ["job"]);
  assert.equal(r.bonus, false);
  r = progress(r.daily, "pet");
  assert.equal(r.bonus, true);
  assert.equal(progress(r.daily, "pet").bonus, false);
  assert.equal(r.daily.count.top[25], 1);
  assert.deepEqual(taskPay({ id: "job", goal: 10 }), { money: 300 });
  const kept = loadDaily(JSON.parse(JSON.stringify(r.daily)), now);
  assert.equal(kept.bonus, true);
  const next = loadDaily(r.daily, now + 24 * 3600000);
  assert.equal(next.day, dayOf(now + 24 * 3600000));
  assert.equal(next.bonus, false);
  assert.deepEqual(next.yesterday, recap(r.daily));
  assert.equal(next.yesterday.jobs, 2);
  assert.equal(next.yesterday.done, 3);
  assert.match(recapText(next.yesterday), /^Yesterday: 2 jobs · Research 3\/3 · busiest (Pikachu|Charmander)$/);
});

test("the balls are items: sold, described", () => {
  for (const id of BALLS) {
    assert.ok(ITEMS[id], id);
    assert.equal(ITEMS[id].kind, "ball");
    assert.ok(PRICE[id] > 0, id);
    assert.ok(itemAbout(id).length > 10, id);
  }
});

import { BAIT } from "../mods/pokemon-herd/trainer.js";
import { useItem } from "../mods/pokemon-herd/picks.js";
test("berries: Sitrus is half a heart; Razz and Golden Razz make a catch likelier; Pinap doubles the gift", () => {
  assert.equal(useItem({ dex: 4, friend: 0 }, "p", "sitrus-berry").pick.friend, 10);
  const p = { dex: 25 };
  assert.ok(catchChance("poke-ball", p, "razz-berry") > catchChance("poke-ball", p));
  assert.ok(catchChance("poke-ball", { dex: 150 }, "golden-razz-berry") > 2 * catchChance("poke-ball", { dex: 150 }));
  assert.equal(catchChance("poke-ball", p, "pinap-berry"), catchChance("poke-ball", p));
  assert.ok(catchChance("ultra-ball", p, "golden-razz-berry") <= 0.97);
  for (const id of Object.keys(BAIT)) { assert.equal(ITEMS[id].kind, "bait"); assert.ok(PRICE[id] > 0); }
});

import { LEGEND_THROWS } from "../mods/pokemon-herd/trainer.js";
test("a legendary: 20 balls, and it may get away", () => {
  const over = (ball, bait) => 1 - (1 - catchChance(ball, { dex: 150 }, bait)) ** LEGEND_THROWS;
  assert.equal(LEGEND_THROWS, 20);
  assert.ok(over("poke-ball") > 0.4 && over("poke-ball") < 0.55, String(over("poke-ball")));
  assert.ok(over("ultra-ball") > 0.62 && over("ultra-ball") < 0.78, String(over("ultra-ball")));
  assert.ok(over("ultra-ball", "golden-razz-berry") > 0.9 && over("ultra-ball", "golden-razz-berry") < 0.99);
  assert.equal(PRICE["azure-flute"], 1000);
});

import { purse } from "../mods/pokemon-herd/trainer.js";
test("a visitor's purse: ₽10–30 mostly, ₽60–100 now and then, more for a shiny or a legendary", () => {
  assert.equal(purse({ dex: 150 }), 400);
  assert.equal(purse({ dex: 25, shiny: true }), 150);
  assert.equal(purse({ dex: 25 }, () => 0.5), 20);
  assert.equal(purse({ dex: 25 }, () => 0.05), 62);
  let total = 0;
  for (let i = 0; i < 1000; i++) total += purse({ dex: 25 }, Math.random);
  assert.ok(total / 1000 > 20 && total / 1000 < 32);
});

test("ballFor: the ball chosen in the Bag, while there are some", () => {
  const items = { "poke-ball": 2, "ultra-ball": 1, "master-ball": 1 };
  assert.equal(ballFor(items, { dex: 25 }, "ultra-ball"), "ultra-ball");
  assert.equal(ballFor(items, { dex: 25 }, "master-ball"), "master-ball");
  assert.equal(ballFor(items, { dex: 25 }, "great-ball"), "poke-ball"); // none: as if not chosen
  assert.equal(ballFor(items, { dex: 25 }, "berry"), "poke-ball");
});

import { allowance, DAY_CAP } from "../mods/pokemon-herd/trainer.js";
test("purses and tips stop at the day's cap", () => {
  const d = { count: { top: {}, purse: DAY_CAP.purse - 10 } };
  assert.equal(allowance(d, "purse", 25), 10);
  assert.equal(allowance({ count: { top: {}, purse: DAY_CAP.purse } }, "purse", 25), 0);
  assert.equal(allowance({ count: { top: {} } }, "tip", 10), 10);
  assert.equal(progress({ ...loadDaily(null, 0), tasks: [] }, "tip", 10).daily.count.tip, 10);
});

import { PURSE_CHANCE } from "../mods/pokemon-herd/trainer.js";
test("purses by the visitors' pace: fewer when they come often", () => {
  let n = 0;
  for (let i = 0; i < 3000; i++) if (purse({ dex: 25 }, Math.random, PURSE_CHANCE.lots)) n++;
  assert.ok(n > 800 && n < 1200, String(n));
  assert.equal(purse({ dex: 150 }, () => 0.99, PURSE_CHANCE.lots), 400);
  assert.equal(purse({ dex: 25, shiny: true }, () => 0.99, PURSE_CHANCE.lots), 150);
  assert.ok(purse({ dex: 25 }, () => 0.99, PURSE_CHANCE.rare) > 0);
});

test("a legendary called over carries ₽100; one that just walks by ₽400", () => {
  const called = wildPick(new Set(), Math.random, { legend: true });
  assert.equal(called.called, true);
  assert.equal(purse(called), 100);
  assert.equal(purse({ dex: 150, legend: true }), 400);
});

test("a caught Pokémon remembers its ball", () => {
  const p = caughtPick({ dex: 480 }, 5, () => 0, "master-ball");
  assert.equal(p.ball, "master-ball");
  assert.equal(loadPicks({ v: 2, panes: { b: p } }).panes.b.ball, "master-ball");
  assert.equal(loadPicks({ v: 2, panes: { b: { ...p, ball: "berry" } } }).panes.b.ball, undefined);
});

import { baseRate, fleeAfter, speciesCatch } from "../mods/pokemon-herd/trainer.js";
test("catch rates as in Pokémon GO: base by stage, the ball and Berry as a power", () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`);
  // By stage, times its kind's own catch rate from the games (×0.8 at 45 or less, ×1.2 at 255).
  near(speciesCatch(1), 0.8); near(speciesCatch(16), 1.2); near(speciesCatch(128), 0.8);
  near(baseRate(1), 0.24); // Bulbasaur, a first stage (45: hard to catch)
  near(baseRate(16), 0.36); // Pidgey (255: easy)
  near(baseRate(2), 0.144); // Ivysaur
  near(baseRate(3), 0.08); // Venusaur
  near(baseRate(128), 0.176); // Tauros, on its own
  assert.equal(baseRate(150), 0.03);
  near(catchChance("poke-ball", { dex: 1 }), 0.24);
  near(catchChance("ultra-ball", { dex: 1 }), 1 - 0.76 ** 2);
  near(catchChance("great-ball", { dex: 3 }, "razz-berry"), 1 - 0.92 ** 2.25);
  // A final evolution in the red: a better ball is worth it now (it fled 1 time in 20 before, and
  // a Poké Ball caught it 92% of the time all the same).
  const before = (ball) => { const p = catchChance(ball, { dex: 3, hp: 0.15 }); let alive = 1, got = 0; for (let i = 0; i < 60; i++) { got += alive * p; alive *= (1 - p) * (1 - fleeAfter(i)); } return got; };
  assert.ok(before("poke-ball") < 0.85 && before("ultra-ball") - before("poke-ball") > 0.1, `${before("poke-ball")} ${before("ultra-ball")}`);
  // A wild one that isn't legendary sometimes flees after a miss; a legendary doesn't (it has 20 balls).
  const seq = (...xs) => () => xs.shift();
  assert.equal(throwBall("poke-ball", { dex: 3 }, seq(0.9, 0.5, 0.01)).fled, true); // missed, then fled
  assert.equal(throwBall("poke-ball", { dex: 3 }, seq(0.9, 0.5, 0.5)).fled, false);
  // The likelier the more it has dodged: 2% after the first miss, 4% after the second… 10% at most.
  assert.equal(throwBall("poke-ball", { dex: 3 }, seq(0.9, 0.5, 0.03), null, { throws: 0 }).fled, false);
  assert.equal(throwBall("poke-ball", { dex: 3 }, seq(0.9, 0.5, 0.03), null, { throws: 1 }).fled, true);
  assert.equal(fleeAfter(0), 0.02); assert.equal(fleeAfter(30), 0.1);
  assert.equal(throwBall("poke-ball", { dex: 150 }, seq(0.9, 0.5, 0.02)).fled, false);

});

import { ALPHA_ODDS, ALPHA_PURSE } from "../mods/pokemon-herd/trainer.js";
test("Alphas: now and then a wild one, harder to catch, a fatter purse; caught, an Alpha with two hearts", () => {
  let n = 0;
  for (let i = 0; i < 4000; i++) if (wildPick(new Set(), Math.random).alpha) n++;
  assert.ok(n > 4000 / ALPHA_ODDS / 2 && n < 4000 / ALPHA_ODDS * 2, String(n));
  assert.ok(!wildPick(new Set(), () => 0, { legend: true }).alpha); // a legendary is never one
  assert.ok(Math.abs(catchChance("poke-ball", { dex: 1, alpha: true }) - 0.12) < 1e-9);
  assert.equal(purse({ dex: 1, alpha: true }), ALPHA_PURSE);
  const p = caughtPick({ dex: 1, alpha: true }, 5, () => 0);
  assert.equal(p.alpha, true);
  assert.equal(p.hearts, 2);
  assert.equal(loadPicks({ v: 2, panes: { b: p } }).panes.b.alpha, true);
  assert.equal(loadPicks({ v: 2, panes: { b: { dex: 1, alpha: true } } }).panes.b.alpha, undefined); // only a caught one
  const d = withCaught(loadDex(null), p);
  assert.deepEqual(loadDex(d).alpha, [1]);
});

import { hitWild, strongAgainst, gameDamage, isPhysicalKey, OVERKILL, OVERKILL_GREEN, RED } from "../mods/pokemon-herd/trainer.js";
test("weakening: hits as the games reckon them; weakened, easier to catch; it hangs on above the red", () => {
  assert.ok(strongAgainst(4, 1)); // Charmander (fire) against Bulbasaur (grass)
  assert.ok(!strongAgainst(1, 4));
  const exp = gameDamage(4, 1, 80, isPhysicalKey(4), 2, 0); // its best type (fire, ×2), power 80, the low roll
  const h = hitWild({ dex: 1 }, 4, () => 0);
  assert.ok(Math.abs(h.hp - (1 - exp)) < 1e-9 && h.strong && !h.fainted);
  // Mewtwo: far too much (over OVERKILL times what's left, OVERKILL_GREEN above the red) knocks it
  // out; a little too much, it hangs on.
  const big = gameDamage(150, 1, 80, isPhysicalKey(150), 2, 1);
  for (const hp of [0.1, 0.2, 0.3, 0.4, 0.6, 0.8]) assert.equal(hitWild({ dex: 1, hp }, 150, () => 1).fainted, big >= (hp > RED ? OVERKILL_GREEN : OVERKILL) * hp, String(hp));
  const small = gameDamage(25, 1, 80, isPhysicalKey(25), 0.5, 1); // Pikachu's electric on grass: ½
  const sliver = hitWild({ dex: 1, hp: small * 0.9 }, 25, () => 1);
  assert.ok(!sliver.fainted && sliver.hp > 0 && sliver.hp <= 0.05);
  assert.ok(Math.abs(catchChance("poke-ball", { dex: 3, hp: 0.1 }) - 0.08 * 1.9) < 1e-9);
  assert.equal(catchChance("poke-ball", { dex: 3, hp: 1 }), catchChance("poke-ball", { dex: 3 }));
  assert.ok(catchChance("poke-ball", { dex: 1, hp: 0 }) <= 0.95);
});
test("the games' damage: physical by Attack on Defense, special by Sp. Atk on Sp. Def, over HP", () => {
  // Alakazam (Sp. Atk 135, Attack 50): its special hits far harder than a physical move would.
  assert.ok(gameDamage(65, 68, 80, false, 1, 0.5) > 2 * gameDamage(65, 68, 80, true, 1, 0.5));
  // Snorlax (HP 160) takes less of its health than Pikachu from the same move.
  assert.ok(gameDamage(6, 143, 90, false, 1, 0.5) < gameDamage(6, 25, 90, false, 1, 0.5));
  assert.ok(gameDamage(6, 3, 90, false, 2, 0.5) / gameDamage(6, 3, 90, false, 1, 0.5) > 1.9); // ×2 as the games
});
test("an Alpha of yours hits harder", () => {
  assert.ok(Math.abs(hitWild({ dex: 4 }, 1, () => 0, true).hp - (1 - gameDamage(1, 4, 80, isPhysicalKey(1), 1, 0) * 1.3)) < 1e-9);
});

import { effectOn, bestEffect, EFFECT, hitBack, typesOf } from "../mods/pokemon-herd/trainer.js";
test("the type chart, both types: extremely, super, not very, no effect", () => {
  assert.deepEqual(typesOf(130), ["water", "flying"]); // Gyarados
  assert.equal(effectOn("electric", 130), 4);
  assert.equal(EFFECT[effectOn("electric", 130)].text, "It's extremely effective!");
  assert.equal(effectOn("fire", 1), 2); // Bulbasaur: grass ×2, poison ×1
  assert.equal(effectOn("normal", 94), 0); // Gengar: ghost
  assert.equal(effectOn("grass", 6), 0.25); // Charizard: fire and flying
  assert.equal(bestEffect(25, 130), 4); // Pikachu on Gyarados
  assert.equal(hitWild({ dex: 94 }, 143, () => 0.5).hp, 1); // Snorlax's normal on Gengar: nothing
});
test("a wild one hits back; yours faints at 0", () => {
  const r = hitBack({ dex: 1, hp: 0.1 }, { dex: 6 }, () => 1); // Charizard's fire on Bulbasaur
  assert.equal(r.eff, 2);
  assert.equal(r.fainted, true);
  assert.ok(hitBack({ dex: 1 }, { dex: 7 }, () => 0).hp > 0.8); // Squirtle's water on grass: not very
});

import { MEGA_HIT } from "../mods/pokemon-herd/trainer.js";
test("a Mega hits harder and takes less", () => {
  assert.ok(Math.abs((1 - hitWild({ dex: 4 }, 6, () => 0, false, true).hp) - (1 - hitWild({ dex: 4 }, 6, () => 0).hp) * MEGA_HIT) < 1e-9);
  assert.ok(hitBack({ dex: 6, mega: true }, { dex: 9 }, () => 0).hp > hitBack({ dex: 6 }, { dex: 9 }, () => 0).hp);
});

import { withEvolved } from "../mods/pokemon-herd/trainer.js";
test("an evolved caught Pokémon registers its new species as caught; a picked one doesn't", () => {
  const d = withCaught(loadDex(null), { dex: 4 });
  const after = withEvolved(d, [{ dex: 5, caught: 1 }, { dex: 25 }]); // Charmeleon caught as Charmander; a picked Pikachu
  assert.deepEqual(after.caught, [4, 5]);
  assert.equal(withEvolved(after, [{ dex: 5, caught: 1 }]), null); // nothing new
  assert.deepEqual(withEvolved(after, [{ dex: 5, caught: 1, shiny: true, alpha: true }]).shiny, [5]);
  assert.deepEqual(withEvolved(after, [{ dex: 5, caught: 1, alpha: true }]).alpha, [5]);
});

test("every stage between the species caught and what it is now", () => {
  const d = withCaught(loadDex(null), { dex: 498 }); // Tepig caught
  assert.deepEqual(withEvolved(d, [{ dex: 500, caught: 1, caughtAs: 498 }]).caught.sort((a, b) => a - b), [498, 499, 500]);
  const mid = withCaught(loadDex(null), { dex: 499 }); // Pignite caught
  assert.deepEqual(withEvolved(mid, [{ dex: 500, caught: 1, caughtAs: 499 }]).caught.sort((a, b) => a - b), [499, 500]);
  // Caught before caughtAs was kept: back along its line only if it evolved (evolvedAt).
  const old = withCaught(withCaught(loadDex(null), { dex: 498 }), { dex: 500 }); // Emboar in already, Pignite missed
  assert.deepEqual(withEvolved(old, [{ dex: 500, caught: 1, evolvedAt: 5 }]).caught.sort((a, b) => a - b), [498, 499, 500]);
  assert.equal(withEvolved(withCaught(loadDex(null), { dex: 500 }), [{ dex: 500, caught: 1 }]), null); // a wild Emboar
  assert.deepEqual(withEvolved(loadDex(null), [{ dex: 500, caught: 1, caughtAs: 500 }]).caught, [500]);
  assert.equal(caughtPick({ dex: 498 }, 1, () => 0).caughtAs, 498);
});

import { fighterKey, isFormKey, bestType, damage } from "../mods/pokemon-herd/trainer.js";
test("forms fight with their own types and stats", () => {
  assert.equal(fighterKey(6, { mega: "X" }), "6mX");
  assert.deepEqual(typesOf("6mX"), ["fire", "dragon"]);
  assert.deepEqual(typesOf("6mY"), ["fire", "flying"]);
  assert.deepEqual(typesOf(6), ["fire", "flying"]);
  assert.equal(isFormKey("6mX"), true);
  assert.equal(isFormKey(6), false);
  assert.equal(fighterKey(37, { form: "0001" }), "37f0001");
  assert.deepEqual(typesOf("37f0001"), ["ice"]); // Alolan Vulpix
  assert.equal(fighterKey(25, { mega: "" }), 25); // no Mega: itself
  assert.equal(fighterKey(25, { form: "9999" }), 25);
  // A Mega's stats: Mega Charizard X hits harder than Charizard.
  assert.ok(damage("6mX", 3, () => 0.5).dmg > damage(6, 3, () => 0.5).dmg);
  // Its move: the type that does most. Charizard X on Lucario (steel/fighting): fire; on a dragon: dragon.
  assert.equal(bestType("6mX", 448), "fire");
  assert.equal(bestType("6mX", 149), "dragon");
  assert.equal(bestType(25, 7), "electric");
});

import { baitFor, AUTO_BAIT } from "../mods/pokemon-herd/trainer.js";
test("Auto Berry: the best for a rare one, a Razz only when the ball would likely miss", () => {
  const all = { "razz-berry": 5, "golden-razz-berry": 2, "pinap-berry": 3 };
  assert.equal(baitFor(all, { dex: 16, shiny: true }, "poke-ball"), "golden-razz-berry"); // unset = Auto
  assert.equal(baitFor(all, { dex: 16, alpha: true }, "ultra-ball", AUTO_BAIT), "golden-razz-berry");
  assert.equal(baitFor({ "razz-berry": 1 }, { dex: 150 }, "ultra-ball", AUTO_BAIT), "razz-berry");
  assert.equal(baitFor(all, { dex: 150 }, "master-ball", AUTO_BAIT), null); // a Master Ball needs none
  assert.equal(baitFor(all, { dex: 16 }, "ultra-ball", AUTO_BAIT), null); // easy (Pidgey): Berries kept
  assert.equal(baitFor(all, { dex: 3 }, "poke-ball", AUTO_BAIT), "razz-berry"); // a final stage, a Poké Ball: likely a miss
  assert.equal(baitFor(all, { dex: 3 }, "poke-ball", null), null); // None
  assert.equal(baitFor(all, { dex: 3 }, "poke-ball", "pinap-berry"), "pinap-berry"); // the one chosen
  assert.equal(baitFor({}, { dex: 3 }, "poke-ball", "pinap-berry"), null); // none left
  assert.equal(baitFor(all, { dex: 3 }, null, AUTO_BAIT), null); // no ball
});
test("Auto ball: an Alpha gets a Great Ball first; the Ultra Balls are a shiny's and a legendary's", () => {
  const items = { "poke-ball": 5, "great-ball": 3, "ultra-ball": 2 };
  assert.equal(ballFor(items, { dex: 16, alpha: true }), "great-ball");
  assert.equal(ballFor(items, { dex: 16, shiny: true }), "ultra-ball");
  assert.equal(ballFor(items, { dex: 16 }), "poke-ball");
});

import { WALKABLE as WALKABLE_DEX } from "../mods/pokemon-herd/dex.js";
test("a legendary walking by is one not caught yet, while any are left", () => {
  const legends = [...LEGENDARY].filter((d) => WALKABLE_DEX.includes(d));
  const caught = new Set(legends.slice(1));
  for (let i = 0; i < 50; i++) assert.equal(wildPick(new Set(), Math.random, { legend: true, caught }).dex, legends[0]);
  const all = new Set(legends); // every one caught: any again
  const seen = new Set();
  for (let i = 0; i < 200; i++) seen.add(wildPick(new Set(), Math.random, { legend: true, caught: all }).dex);
  assert.ok(seen.size > 3);
  // Others aren't steered by the Pokédex.
  assert.ok(!isLegendary(wildPick(new Set(), () => 0.5, { caught }).dex));
});

import { SHADOW_SHARE, SHADOW_HIT } from "../mods/pokemon-herd/trainer.js";
import { canPurify, purified, PURIFY_HEARTS, HEART_PTS as HP, loadPicks as lp } from "../mods/pokemon-herd/picks.js";
test("Shadow: some Alphas, hitting and taking harder; purified at enough hearts, still an Alpha", () => {
  let a = 0, s = 0;
  for (let i = 0; i < 20000; i++) { const p = wildPick(new Set(), Math.random); if (p.alpha) a++; if (p.shadow) { s++; assert.ok(p.alpha); } }
  assert.ok(Math.abs(s / a - SHADOW_SHARE) < 0.08, `${s}/${a}`);
  const plain = damage(6, 3, () => 0.5).dmg;
  assert.ok(Math.abs(damage(6, 3, () => 0.5, { shadowAttacker: true }).dmg / plain - SHADOW_HIT) < 1e-9);
  assert.ok(damage(6, 3, () => 0.5, { shadowTarget: true }).dmg > plain);
  const c = caughtPick({ dex: 94, alpha: true, shadow: true }, 1, () => 0);
  assert.equal(c.shadow, true);
  assert.equal(caughtPick({ dex: 94, shadow: true }, 1, () => 0).shadow, undefined); // only an Alpha is
  assert.equal(lp({ v: 2, panes: { b: c } }).panes.b.shadow, true); // kept when read back
  assert.equal(canPurify(c), false); // 2 hearts
  const trusted = { ...c, friend: PURIFY_HEARTS * HP };
  assert.equal(canPurify(trusted), true);
  const p = purified(trusted);
  assert.equal(p.shadow, undefined);
  assert.equal(p.alpha, true);
  assert.equal(p.hearts, PURIFY_HEARTS + 1);
});

test("effort: +1% a heart (5 at most), level 50 for all; natures ±10%", async () => {
  const { effortOf, gameDamage, speedOf } = await import("../mods/pokemon-herd/trainer.js");
  assert.equal(effortOf(null), 1);
  assert.equal(effortOf({}), 1);
  assert.equal(effortOf({ hearts: 3 }), 1.03);
  assert.equal(effortOf({ hearts: 9 }), 1.05);
  const plain = gameDamage(6, 9, 90, true, 1, 0.5);
  assert.ok(gameDamage(6, 9, 90, true, 1, 0.5, { ea: 1.05 }) > plain);
  assert.ok(gameDamage(6, 9, 90, true, 1, 0.5, { ea: 1.05 }) < plain * 1.08); // a little
  assert.ok(gameDamage(6, 9, 90, true, 1, 0.5, { na: "calm" }) < plain); // Calm: −10% Attack
  assert.equal(gameDamage(6, 9, 90, false, 1, 0.5, { na: "calm" }), gameDamage(6, 9, 90, false, 1, 0.5)); // its Sp. Atk as it was
  assert.ok(speedOf(6, { nature: "jolly" }) > speedOf(6));
});

test("a Berry heals one hurt (Oran ¼, Sitrus ½), even with no hearts left to give; not one resting", async () => {
  const { itemUse, useItem, HEAL, FED_MAX } = await import("../mods/pokemon-herd/picks.js");
  const { healthNow, OWN_REST } = await import("../mods/pokemon-herd/trainer.js");
  const hurt = { hpOf: () => 0.4, day: 5 }, fine = { hpOf: () => 1, day: 5 }, resting = { hpOf: () => null, day: 5 };
  const full = { dex: 25, friend: 1e9, fed: { day: 5, n: FED_MAX } };
  assert.equal(itemUse(full, "p", "berry", fine), null);
  assert.equal(itemUse(full, "p", "berry", resting), null);
  assert.equal(itemUse(full, "p", "berry", hurt), "heal");
  assert.equal(useItem(full, "p", "sitrus-berry", hurt).heal, HEAL["sitrus-berry"]);
  const r = useItem({ dex: 25 }, "p", "berry", hurt);
  assert.equal(r.heal, 0.25);
  assert.ok(r.pick.friend > 0); // and a quarter of a heart
  assert.equal(useItem({ dex: 25 }, "p", "berry", fine).heal, undefined);
  // Its health: back to full over OWN_REST; null while it rests.
  assert.equal(healthNow(null, 0), 1);
  assert.equal(healthNow({ hp: 0.5, at: 0 }, OWN_REST / 4), 0.75);
  assert.equal(healthNow({ hp: 0, at: 0, rest: 1000 }, 500), null);
});

test("a Revive brings one that fainted back (half its health; a Max Revive all); not one awake", async () => {
  const { itemUse, useItem, REVIVE } = await import("../mods/pokemon-herd/picks.js");
  const { PRICE, ITEMS, groupOf } = await import("../mods/pokemon-herd/items.js");
  const resting = { hpOf: () => null }, awake = { hpOf: () => 0.3 };
  assert.equal(itemUse({ dex: 25 }, "p", "revive", resting), "revive");
  assert.equal(itemUse({ dex: 25 }, "p", "revive", awake), null);
  assert.equal(itemUse({ dex: 25 }, "p", "berry", resting), "hearts"); // a Berry: a heart, no heal while it rests
  assert.equal(useItem({ dex: 25 }, "p", "revive", resting).revive, 0.5);
  assert.equal(useItem({ dex: 25 }, "p", "max-revive", resting).revive, 1);
  assert.deepEqual(REVIVE, { revive: 0.5, "max-revive": 1 });
  assert.ok(PRICE.revive > 0 && PRICE["max-revive"] > PRICE.revive && ITEMS.revive.art);
  assert.equal(groupOf("revive"), "Medicine");
});

test("special balls, as in the games: Quick first, Dusk at night, Timer the longer the chase; never Auto's", async () => {
  const { ballMul, catchChance, ballFor, BALLS } = await import("../mods/pokemon-herd/trainer.js");
  const { PRICE, ITEMS, groupOf } = await import("../mods/pokemon-herd/items.js");
  assert.equal(ballMul("quick-ball", { throws: 0 }), 5);
  assert.equal(ballMul("quick-ball", { throws: 1 }), 1);
  assert.equal(ballMul("dusk-ball", { night: true }), 3);
  assert.equal(ballMul("dusk-ball", { night: false }), 1);
  assert.equal(ballMul("timer-ball", { throws: 0 }), 1);
  assert.ok(Math.abs(ballMul("timer-ball", { throws: 5 }) - 2.5) < 1e-9);
  assert.equal(ballMul("timer-ball", { throws: 30 }), 4);
  const p = { dex: 3 };
  assert.ok(catchChance("quick-ball", p, null, { throws: 0 }) > catchChance("ultra-ball", p));
  assert.equal(catchChance("quick-ball", p, null, { throws: 2 }), catchChance("poke-ball", p));
  for (const id of ["quick-ball", "dusk-ball", "timer-ball"]) {
    assert.ok(BALLS.includes(id) && PRICE[id] > 0 && ITEMS[id].kind === "ball" && groupOf(id) === "Balls");
  }
  // Auto never spends one (only when chosen).
  assert.equal(ballFor({ "quick-ball": 3 }, { dex: 3 }), null);
  assert.equal(ballFor({ "quick-ball": 3 }, { dex: 3 }, "quick-ball"), "quick-ball");
});

test("health heals by itself, but not while a Battle Tower climb is on (from when it began)", async () => {
  const { healthNow, OWN_REST } = await import("../mods/pokemon-herd/trainer.js");
  const rec = { hp: 0.2, at: 1000 };
  const half = OWN_REST / 2;
  assert.equal(healthNow(rec, 1000 + half), 0.7);
  assert.equal(healthNow(rec, 1000 + half, 1000 + half / 2), 0.2 + 0.25); // healed till the climb, then not
  assert.equal(healthNow({ hp: 0.3, at: 5000 }, 5000 + half, 1000), 0.3); // hurt in the climb: as it is
  assert.equal(healthNow({ hp: 0, at: 1, rest: 9e15 }, 2, 1), null); // fainted: resting still
});

// The type task counts either of its types: Gallade (Psychic/Fighting) finishing a job counts for a
// Fighting-type task, not only one whose first type is Fighting.
test("the type task: a job by a Pokémon of that type as its second type counts", () => {
  const d0 = { day: "d", tasks: [{ id: "type", goal: 3, n: 0, type: "fighting" }], count: { top: {} } };
  const r = progress(d0, "job", 1, 475);
  assert.equal(r.daily.tasks[0].n, 1, "Gallade counts");
  assert.equal(progress(d0, "job", 1, 25).daily.tasks[0].n, 0, "Pikachu doesn't");
});

// The games' 25 natures: each one's stats (Timid: Speed ×1.1, Atk ×0.9); the neutral five none; the
// mod's five keep their ways on the strip too.
test("natures: all 25, their stats, said on the Box", async () => {
  const T = await import("../mods/pokemon-herd/trainer.js");
  assert.equal(Object.keys(T.NATURES).length, 25);
  assert.equal(T.natureText("timid"), "Timid: Speed ↑ Atk ↓");
  assert.equal(T.natureText("hardy"), "Hardy: no stat changes");
  assert.equal(T.natureText("hasty"), "Hasty: Speed ↑ Def ↓, walks faster");
  const st = (nature) => T.sixStats ? T.sixStats("491", { nature }) : null;
  if (st("timid")) {
    const t = st("timid"), h = st("hardy");
    assert.ok(t[5].value > h[5].value && t[1].value < h[1].value, "Timid: faster, weaker Atk");
    assert.equal(t[3].value, h[3].value, "Sp. Atk unchanged");
  }
  const seen = new Set(); for (let i = 0; i < 2000; i++) seen.add(T.caughtPick({ dex: 25 }, 1).nature);
  assert.equal(seen.size, 25, "a caught one: any of the 25");
});

// A raid in a climb: healing as usual while it's on (its window), frozen again after.
test("Battle Tower: healing as usual during a raid in the climb", async () => {
  const { healthNow, OWN_REST } = await import("../mods/pokemon-herd/trainer.js");
  const q = OWN_REST / 4, rec = { hp: 0.2, at: 1000 };
  assert.equal(healthNow(rec, 1000 + q, 1000), 0.2, "climb: frozen");
  assert.equal(healthNow(rec, 1000 + 2 * q, 1000, [1000 + q, 1000 + 3 * q]), 0.45, "a raid on: heals");
  assert.equal(healthNow(rec, 1000 + 4 * q, 1000, [1000 + q, 1000 + 2 * q]), 0.45, "raid over: frozen again");
  assert.equal(healthNow({ hp: 0.2, at: 0 }, 1000 + q, 1000, [1000, 1000 + q]), 0.2 + 1000 / OWN_REST + 0.25, "before the climb and in the raid, nothing twice");
});
