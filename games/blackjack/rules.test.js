import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
// Stack the shoe so the next cards drawn are `cards` in order (plenty of filler after).
function rig(s, cards) { s.shoe = [...Array(100).fill('2c'), ...cards.slice().reverse()]; return s; }

test('hand totals count aces as 11 or 1', () => {
  assert.deepEqual(R.handTotal(['As', 'Kd']), { total: 21, soft: true });
  assert.deepEqual(R.handTotal(['As', 'Ad', '9c']), { total: 21, soft: true });
  assert.deepEqual(R.handTotal(['As', '9d', '5c']), { total: 15, soft: false });
  assert.equal(R.isBlackjack(['As', 'Kd']), true);
  assert.equal(R.isBlackjack(['As', 'Kd'], true), false);
});

test('a round: bets, deal order, hit, stand, dealer draws, payouts', () => {
  const s = rig(R.createGame(2, { rounds: 3, seed: 1 }), [
    // deal: p0, p1, dealer, p0, p1, dealer(hole)
    'Td', '9s', '6h', '7c', 'Ts', 'Th',
    '5d',  // p0 hits -> 22 bust
    '5s',  // dealer draws: 16 -> 21
  ]);
  let t = act(s, 0, { type: 'bet', amount: 100 });
  assert.equal(t.chips[0], 900);
  assert.match(R.applyAction(t, 0, { type: 'bet', amount: 50 }).error, /not your turn/);
  t = act(t, 1, { type: 'bet', amount: 50 });
  assert.equal(t.phase, 'play');
  assert.deepEqual(R.viewFor(t).dealer, ['6h', '??']);
  assert.equal(R.viewFor(t).shoe, undefined);
  t = act(t, 0, { type: 'hit' });               // 17 + 5 = 22
  assert.equal(t.turn, 1);
  t = act(t, 1, { type: 'stand' });             // 19
  assert.equal(t.round, 2);
  const lr = t.lastRound;
  assert.deepEqual(lr.dealer, ['6h', 'Th', '5s']);
  assert.equal(lr.results[0].hands[0].outcome, 'bust');
  assert.equal(lr.results[1].hands[0].outcome, 'lose');
  assert.deepEqual(t.chips, [900, 950]);
});

test('blackjack pays 3:2; dealer blackjack ends the round at once', () => {
  let s = rig(R.createGame(1, { rounds: 2, seed: 2 }), ['As', '9d', 'Kc', '7d']);
  s = act(s, 0, { type: 'bet', amount: 100 });
  // Player has blackjack: no decisions, dealer just turns over.
  assert.equal(s.round, 2);
  assert.equal(s.lastRound.results[0].hands[0].outcome, 'blackjack');
  assert.equal(s.chips[0], 1150);
  let d = rig(R.createGame(1, { rounds: 2, seed: 3 }), ['9s', 'Ad', '9c', 'Kd']);
  d = act(d, 0, { type: 'bet', amount: 100 });
  assert.equal(d.lastRound.dealerBJ, true);
  assert.equal(d.lastRound.results[0].hands[0].outcome, 'lose');
  assert.equal(d.chips[0], 900);
});

test('double takes one card for twice the bet; split makes two hands', () => {
  let s = rig(R.createGame(1, { rounds: 2, seed: 4 }), ['6s', '9d', '5c', '7d', 'Th', 'Ts']);
  s = act(s, 0, { type: 'bet', amount: 100 });
  s = act(s, 0, { type: 'double' });            // 11 + T = 21; dealer 16 draws T -> bust
  assert.equal(s.lastRound.results[0].hands[0].bet, 200);
  assert.equal(s.lastRound.results[0].hands[0].outcome, 'win');
  assert.equal(s.chips[0], 1200);
  let p = rig(R.createGame(1, { rounds: 2, seed: 5 }), ['8s', 'Td', '8c', '7d', '3h', 'Kh', 'Ks']);
  p = act(p, 0, { type: 'bet', amount: 100 });
  p = act(p, 0, { type: 'split' });
  assert.equal(p.hands[0].length, 2);
  assert.equal(p.chips[0], 800);
  assert.deepEqual(p.hands[0][0].cards, ['8s', '3h']);
  p = act(p, 0, { type: 'stand' });            // 11
  p = act(p, 0, { type: 'stand' });            // 8 + K = 18; dealer 17 stands
  const hs = p.lastRound.results[0].hands;
  assert.deepEqual(hs.map((h) => h.outcome), ['lose', 'win']);
  assert.equal(p.chips[0], 1000);
});

test('illegal actions are refused', () => {
  const s = R.createGame(2, { seed: 6 });
  assert.match(R.applyAction(s, 0, { type: 'hit' }).error, /bet/);
  assert.equal(R.applyAction(s, 0, { type: 'bet', amount: 7 }).ok, false);
  assert.equal(R.applyAction(s, 0, { type: 'bet', amount: 5000 }).ok, false);
  assert.equal(R.applyAction(s, 1, { type: 'bet', amount: 10 }).ok, false);
});

test('leaving mid-round forfeits the bet and play carries on', () => {
  let s = rig(R.createGame(2, { rounds: 1, seed: 7 }), ['Td', '9s', '6h', '7c', 'Ts', 'Th']);
  s = act(s, 0, { type: 'bet', amount: 100 });
  s = act(s, 1, { type: 'bet', amount: 100 });
  s = act(s, 1, { type: 'resign' });            // not their turn
  s = act(s, 0, { type: 'stand' });             // 17 vs dealer 16 -> dealer draws 2 -> 18
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [0]);
  assert.equal(s.result.ranking.at(-1).seat, 1);
});

test('bots play whole games without getting stuck', () => {
  for (let g = 0; g < 20; g++) {
    let s = R.createGame(1 + (g % 5), { rounds: 15, seed: 50 + g, chips: 500 });
    let n = 0;
    while (s.phase !== 'over') {
      const v = R.viewFor(s);
      s = act(s, s.turn, chooseAction(v, s.turn, g % 2 ? 'easy' : 'normal'));
      assert.ok(++n < 5000);
      assert.ok(s.chips.every((c) => c >= 0 && Number.isInteger(c)));
    }
    assert.ok(s.result.ranking.length === s.players);
  }
});
