import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));

test('which bets win', () => {
  assert.ok(R.betWins({ kind: 'straight', n: 17 }, 17));
  assert.ok(R.betWins({ kind: 'dozen', n: 2 }, 24) && !R.betWins({ kind: 'dozen', n: 2 }, 25));
  assert.ok(R.betWins({ kind: 'column', n: 1 }, 34) && R.betWins({ kind: 'column', n: 3 }, 36));
  assert.ok(R.betWins({ kind: 'red' }, 1) && R.betWins({ kind: 'black' }, 2));
  for (const k of ['red', 'black', 'odd', 'even', 'low', 'high']) assert.equal(R.betWins({ kind: k }, 0), false);
  assert.ok(R.betWins({ kind: 'straight', n: 0 }, 0));
  assert.equal(R.WHEEL.length, 37);
  assert.equal(new Set(R.WHEEL).size, 37);
  assert.equal(R.RED.size, 18);
});

test('a round: bets in turn, merge, clear, then the spin settles every bet', () => {
  let s = R.createGame(2, { rounds: 3, seed: 11 });
  assert.match(R.applyAction(s, 1, { type: 'bet', bet: { kind: 'red' }, amount: 10 }).error, /not your turn/);
  s = act(s, 0, { type: 'bet', bet: { kind: 'straight', n: 7 }, amount: 10 });
  s = act(s, 0, { type: 'bet', bet: { kind: 'straight', n: 7 }, amount: 15 });
  assert.equal(s.bets[0].length, 1);
  assert.equal(s.bets[0][0].amount, 25);
  assert.equal(s.chips[0], 975);
  s = act(s, 0, { type: 'clear' });
  assert.equal(s.chips[0], 1000);
  for (const kind of ['red', 'black', 'even']) s = act(s, 0, { type: 'bet', bet: { kind }, amount: 100 });
  s = act(s, 0, { type: 'spin' });
  assert.equal(s.turn, 1);
  s = act(s, 1, { type: 'bet', bet: { kind: 'dozen', n: 1 }, amount: 50 });
  s = act(s, 1, { type: 'spin' });
  assert.equal(s.round, 2);
  const n = s.lastSpin.number;
  const exp0 = 700 + (R.RED.has(n) ? 200 : 0) + (n && !R.RED.has(n) ? 200 : 0) + (n && n % 2 === 0 ? 200 : 0);
  const exp1 = 950 + (n >= 1 && n <= 12 ? 150 : 0);
  assert.deepEqual(s.chips, [exp0, exp1]);
  assert.equal(s.history[0], n);
});

test('bad bets are refused', () => {
  const s = R.createGame(1, { seed: 2 });
  assert.equal(R.applyAction(s, 0, { type: 'bet', bet: { kind: 'straight', n: 37 }, amount: 5 }).ok, false);
  assert.equal(R.applyAction(s, 0, { type: 'bet', bet: { kind: 'corner' }, amount: 5 }).ok, false);
  assert.equal(R.applyAction(s, 0, { type: 'bet', bet: { kind: 'red' }, amount: 7 }).ok, false);
  assert.equal(R.applyAction(s, 0, { type: 'bet', bet: { kind: 'red' }, amount: 5000 }).ok, false);
});

test('every pocket comes up over 400 spins, and spinning with no bets changes nothing', () => {
  let g = R.createGame(1, { rounds: 400, seed: 5, chips: 5000 });
  const seen = new Set();
  while (g.phase !== 'over') { g = act(g, 0, { type: 'spin' }); seen.add(g.lastSpin.number); }
  assert.equal(seen.size, 37);
  assert.equal(g.chips[0], 5000);
});

test('leaving returns chips on the layout; bots finish games', () => {
  let s = R.createGame(2, { rounds: 2, seed: 3 });
  s = act(s, 0, { type: 'bet', bet: { kind: 'odd' }, amount: 100 });
  s = act(s, 0, { type: 'resign' });
  assert.equal(s.chips[0], 1000);
  assert.equal(s.turn, 1);
  for (let g = 0; g < 10; g++) {
    let t = R.createGame(1 + (g % 6), { rounds: 20, seed: 30 + g, chips: 500 });
    let n = 0;
    while (t.phase !== 'over') {
      t = act(t, t.turn, chooseAction(R.viewFor(t), t.turn, g % 2 ? 'easy' : 'normal'));
      assert.ok(++n < 5000);
      assert.ok(t.chips.every((c) => c >= 0));
    }
  }
});
