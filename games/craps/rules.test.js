import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
const bet = (s, seat, kind, amount, n) => act(s, seat, { type: 'bet', bet: n === undefined ? { kind } : { kind, n }, amount });
// Force the next roll: find a seed that gives this total (any dice).
function rollTo(s, total) {
  for (let seed = 1; seed < 100000; seed++) {
    const t = act({ ...structuredClone(s), seed }, s.turn, { type: 'roll' });
    if (t.lastRoll.total === total) return t;
  }
  throw new Error('no seed');
}
// Everyone presses Done, then the shooter rolls `total`.
function round(s, total) {
  while (s.phase === 'bet') s = act(s, s.turn, { type: 'done' });
  return rollTo(s, total);
}

test('pass line: naturals, craps, point made and seven out', () => {
  const settle = (bets, total, point) => R.resolveRoll(bets, total, point);
  const pass = [{ kind: 'pass', amount: 10 }];
  assert.equal(settle(pass, 7, null).back, 20);
  assert.equal(settle(pass, 11, null).back, 20);
  for (const t of [2, 3, 12]) assert.equal(settle(pass, t, null).back, 0);
  assert.deepEqual(settle(pass, 6, null).keep, pass);
  assert.equal(settle(pass, 6, 6).back, 20);
  assert.equal(settle(pass, 7, 6).back, 0);
  assert.equal(settle(pass, 8, 6).keep.length, 1);
  // Odds at true odds.
  assert.equal(settle([{ kind: 'pass', amount: 10, odds: 30 }], 4, 4).back, 20 + 30 + 60);
  assert.equal(settle([{ kind: 'pass', amount: 10, odds: 40 }], 9, 9).back, 20 + 40 + 60);
  assert.equal(settle([{ kind: 'pass', amount: 10, odds: 50 }], 6, 6).back, 20 + 50 + 60);
  assert.equal(settle([{ kind: 'pass', amount: 10, odds: 50 }], 7, 6).back, 0);
});

test("don't pass bars 12; don't come mirrors come", () => {
  const dp = [{ kind: 'dontpass', amount: 10 }];
  assert.equal(R.resolveRoll(dp, 2, null).back, 20);
  assert.equal(R.resolveRoll(dp, 3, null).back, 20);
  const bar = R.resolveRoll(dp, 12, null);
  assert.equal(bar.back, 0);
  assert.deepEqual(bar.keep, dp);
  assert.equal(bar.lines[0].outcome, 'push');
  assert.equal(R.resolveRoll(dp, 7, null).back, 0);
  assert.equal(R.resolveRoll(dp, 11, null).back, 0);
  assert.equal(R.resolveRoll(dp, 7, 5).back, 20);
  assert.equal(R.resolveRoll(dp, 5, 5).back, 0);
  const dc = [{ kind: 'dontcome', amount: 10 }];
  assert.equal(R.resolveRoll(dc, 12, 6).keep.length, 1);
  assert.deepEqual(R.resolveRoll(dc, 9, 6).keep, [{ kind: 'dontcome', amount: 10, n: 9 }]);
  assert.equal(R.resolveRoll([{ kind: 'dontcome', n: 9, amount: 10 }], 7, 6).back, 20);
  assert.equal(R.resolveRoll([{ kind: 'dontcome', n: 9, amount: 10 }], 9, 6).back, 0);
});

test('come bets travel, win, and their odds are off on the come-out', () => {
  const c = [{ kind: 'come', amount: 10 }];
  assert.equal(R.resolveRoll(c, 7, 6).back, 20);
  assert.equal(R.resolveRoll(c, 11, 6).back, 20);
  assert.equal(R.resolveRoll(c, 3, 6).back, 0);
  assert.deepEqual(R.resolveRoll(c, 5, 6).keep, [{ kind: 'come', amount: 10, n: 5 }]);
  const c5 = [{ kind: 'come', n: 5, amount: 10, odds: 40 }];
  assert.equal(R.resolveRoll(c5, 5, 6).back, 20 + 40 + 60);
  assert.equal(R.resolveRoll(c5, 7, 6).back, 0);
  // Come-out roll: odds come back unpaid.
  assert.equal(R.resolveRoll(c5, 5, null).back, 20 + 40);
  assert.equal(R.resolveRoll(c5, 7, null).back, 40);
  // A second come bet on the same number merges.
  const two = R.resolveRoll([{ kind: 'come', n: 8, amount: 10, odds: 20 }, { kind: 'come', amount: 15 }], 8, 6);
  assert.equal(two.back, 20 + 20 + 24);
  assert.deepEqual(two.keep, [{ kind: 'come', amount: 15, n: 8 }]);
  const m = R.resolveRoll([{ kind: 'come', n: 8, amount: 10, odds: 20 }, { kind: 'come', amount: 15 }], 9, 6);
  assert.equal(m.keep.length, 2);
  const m2 = R.resolveRoll([{ kind: 'come', n: 9, amount: 10, odds: 20 }, { kind: 'come', amount: 15 }], 9, 6);
  assert.deepEqual(m2.keep, [{ kind: 'come', amount: 15, n: 9 }]);
});

test('place bets pay 9:5, 7:5, 7:6, are off on the come-out, and stay up', () => {
  const pb = (n, amount) => [{ kind: 'place', n, amount }];
  assert.equal(R.resolveRoll(pb(4, 10), 4, 6).back, 18);
  assert.equal(R.resolveRoll(pb(10, 5), 10, 6).back, 9);
  assert.equal(R.resolveRoll(pb(5, 10), 5, 6).back, 14);
  assert.equal(R.resolveRoll(pb(9, 25), 9, 6).back, 35);
  assert.equal(R.resolveRoll(pb(6, 30), 6, 8).back, 35);
  assert.equal(R.resolveRoll(pb(8, 12 * 5), 8, 6).back, 70);
  assert.equal(R.resolveRoll(pb(6, 10), 6, 8).back, 11);   // rounded down from 11.67
  assert.equal(R.resolveRoll(pb(6, 30), 6, 8).keep.length, 1);
  assert.equal(R.resolveRoll(pb(6, 30), 7, 8).keep.length, 0);
  // Off on the come-out: a 7 doesn't lose it and its number doesn't pay.
  assert.deepEqual(R.resolveRoll(pb(6, 30), 7, null), { keep: pb(6, 30), back: 0, lines: [] });
  assert.deepEqual(R.resolveRoll(pb(6, 30), 6, null), { keep: pb(6, 30), back: 0, lines: [] });
});

test('field and props are one-roll bets', () => {
  const f = [{ kind: 'field', amount: 10 }];
  for (const t of [3, 4, 9, 10, 11]) assert.equal(R.resolveRoll(f, t, null).back, 20);
  for (const t of [2, 12]) assert.equal(R.resolveRoll(f, t, 6).back, 30);
  for (const t of [5, 6, 7, 8]) assert.equal(R.resolveRoll(f, t, 6).back, 0);
  assert.equal(R.resolveRoll(f, 4, null).keep.length, 0);
  assert.equal(R.resolveRoll([{ kind: 'any7', amount: 10 }], 7, 6).back, 50);
  assert.equal(R.resolveRoll([{ kind: 'any7', amount: 10 }], 6, 6).back, 0);
  for (const t of [2, 3, 12]) assert.equal(R.resolveRoll([{ kind: 'anycraps', amount: 10 }], t, null).back, 80);
  assert.equal(R.resolveRoll([{ kind: 'anycraps', amount: 10 }], 11, null).back, 0);
});

test('a hand: point, odds limit, come bet, place, seven out passes the dice', () => {
  let s = R.createGame(2, { rolls: 20, seed: 1 });
  assert.match(R.applyAction(s, 1, { type: 'bet', bet: { kind: 'pass' }, amount: 10 }).error, /not your turn/);
  assert.match(R.applyAction(s, 0, { type: 'bet', bet: { kind: 'come' }, amount: 10 }).error, /need a point/);
  assert.equal(R.applyAction(s, 0, { type: 'bet', bet: { kind: 'odds', n: 0 }, amount: 10 }).ok, false);
  assert.match(R.applyAction(s, 0, { type: 'roll' }).error, /closed|shooter/);
  s = bet(s, 0, 'pass', 20);
  s = bet(s, 0, 'place', 30, 6);
  s = act(s, 0, { type: 'done' });
  s = bet(s, 1, 'dontpass', 20);
  s = act(s, 1, { type: 'done' });
  assert.equal(s.phase, 'roll');
  assert.equal(s.turn, 0);
  assert.equal(R.applyAction(s, 1, { type: 'roll' }).ok, false);
  s = rollTo(s, 5);
  assert.equal(s.point, 5);
  assert.deepEqual(s.chips, [950, 980]);
  // Point on: pass/don't pass are closed, odds up to 4x on 5.
  assert.match(R.applyAction(s, 0, { type: 'bet', bet: { kind: 'pass' }, amount: 10 }).error, /come-out/);
  assert.match(R.applyAction(s, 0, { type: 'bet', bet: { kind: 'odds', n: 0 }, amount: 85 }).error, /at most 80/);
  s = bet(s, 0, 'odds', 80, 0);
  assert.equal(R.applyAction(s, 0, { type: 'bet', bet: { kind: 'odds', n: 0 }, amount: 5 }).ok, false);
  s = bet(s, 0, 'come', 10);
  // Clear takes back the come bet, the place bet and the odds, not the pass line.
  const c = act(s, 0, { type: 'clear' });
  assert.deepEqual(c.bets[0], [{ kind: 'pass', amount: 20, odds: 0 }]);
  assert.equal(c.chips[0], 860 + 120);
  s = act(s, 0, { type: 'done' });
  s = act(s, 1, { type: 'done' });
  s = rollTo(s, 6);                                   // place 6 pays 35; come travels to 6
  assert.equal(s.chips[0], 870 - 10 + 35 - 0);
  assert.ok(s.bets[0].some((b) => b.kind === 'come' && b.n === 6));
  assert.equal(s.shooter, 0);
  s = bet(s, 0, 'odds', 50, 6);
  assert.match(R.applyAction(s, 0, { type: 'bet', bet: { kind: 'odds', n: 6 }, amount: 5 }).error, /limit/);
  s = round(s, 7);                                    // seven out
  assert.equal(s.lastRoll.sevenOut, true);
  assert.equal(s.point, null);
  assert.equal(s.shooter, 1);
  assert.deepEqual(s.bets[0], []);
  assert.deepEqual(s.bets[1], []);
  assert.equal(s.chips[1], 1020);
  assert.equal(s.chips[0], 1000 - 20 - 80 - 30 - 10 - 50 + 35);
  assert.equal(s.turn, 0);                            // betting starts again in seat order
  s = round(s, 8);
  assert.equal(s.lastRoll.shooter, 1);
});

test('bad bets and actions are refused; input is not mutated', () => {
  const s = R.createGame(1, { seed: 2 });
  const snap = structuredClone(s);
  for (const a of [
    { type: 'bet', bet: { kind: 'place', n: 7 }, amount: 5 },
    { type: 'bet', bet: { kind: 'hardway' }, amount: 5 },
    { type: 'bet', bet: { kind: 'field' }, amount: 7 },
    { type: 'bet', bet: { kind: 'field' }, amount: 5000 },
    { type: 'bet', bet: { kind: 'field', n: 3 }, amount: 5 },
    { type: 'clear' }, { type: 'fly' }, null,
  ]) assert.equal(R.applyAction(s, 0, a).ok, false);
  act(s, 0, { type: 'bet', bet: { kind: 'field' }, amount: 10 });
  act(s, 0, { type: 'resign' });
  assert.deepEqual(s, snap);
});

test('views hide the seed; the game ends after the chosen rolls with bets returned', () => {
  let s = R.createGame(1, { rolls: 3, seed: 9 });
  assert.equal(R.viewFor(s).seed, undefined);
  assert.ok(!('seed' in JSON.parse(JSON.stringify(R.viewFor(s)))));
  s = bet(s, 0, 'place', 30, 6);
  s = round(s, 4);
  s = round(s, 9);
  assert.equal(s.moves, 5);
  s = round(s, 10);
  assert.equal(s.phase, 'over');
  assert.equal(s.chips[0], 1000);                    // place bet returned, never resolved
  assert.equal(s.result.ranking[0].score, 1000);
  assert.deepEqual(s.result.winners, [0]);
});

test('leaving returns chips; a leaving shooter passes the dice', () => {
  let s = R.createGame(3, { rolls: 5, seed: 3 });
  s = bet(s, 0, 'pass', 100);
  s = act(s, 0, { type: 'done' });
  s = act(s, 0, { type: 'resign' });
  assert.equal(s.chips[0], 1000);
  assert.equal(s.shooter, 1);
  assert.equal(s.turn, 1);
  s = act(s, 1, { type: 'done' });
  s = act(s, 2, { type: 'done' });
  assert.equal(s.turn, 1);
  s = act(s, 2, { type: 'resign' });
  s = act(s, 1, { type: 'resign' });
  assert.equal(s.phase, 'over');
  assert.equal(R.applyAction(s, 0, { type: 'resign' }).ok, false);
  const t = act(R.createGame(2, { rolls: 5, seed: 4 }), 1, { type: 'resign' });
  assert.equal(t.result, null);
  assert.equal(t.result?.ranking, undefined);
});

test('a broke player sits out; a game with nobody left ends', () => {
  let s = R.createGame(1, { rolls: 50, seed: 5, chips: 500 });
  s = bet(s, 0, 'any7', 500);
  s = round(s, 6);
  assert.equal(s.phase, 'over');
  assert.equal(s.chips[0], 0);
});

test('bots play whole games legally at every table size', () => {
  for (let g = 0; g < 24; g++) {
    const players = 1 + (g % 6);
    let s = R.createGame(players, { rolls: 20 + (g % 3) * 15, seed: 100 + g, chips: g % 4 ? 1000 : 300 });
    const levels = Array.from({ length: players }, (_, i) => ((g + i) % 2 ? 'easy' : 'normal'));
    let n = 0;
    while (s.phase !== 'over') {
      const v = R.viewFor(s);
      const a = chooseAction(v, s.turn, levels[s.turn]);
      const r = R.applyAction(s, s.turn, a);
      assert.ok(r.ok, `${JSON.stringify(a)}: ${r.error}`);
      assert.equal(r.state.moves, s.moves + 1);
      s = r.state;
      assert.ok(++n < 20000);
      assert.ok(s.chips.every((c) => c >= 0 && Number.isInteger(c)));
    }
    const rk = s.result.ranking;
    assert.equal(rk.length, players);
    assert.deepEqual(rk.map((r) => r.seat).sort(), [...Array(players).keys()]);
    assert.ok(rk.every((r, i) => r.place >= 1 && (i === 0 || r.place >= rk[i - 1].place)));
    assert.ok(s.result.winners.every((w) => rk.find((r) => r.seat === w).place === 1));
  }
});
