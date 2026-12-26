import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { eval5, bestHand } from './hands.js';
import { chooseAction, equity } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
const H = (str) => str.split(' ');
// Replace this hand's cards: holes per seat and the five board cards to come.
function rig(s, holes, board) {
  holes.forEach((h, i) => { if (h) s.hole[i] = H(h); });
  const b = H(board);
  s.deck = [b[4], b[3], b[2], b[1], b[0]];
  return s;
}
const totalChips = (s) => s.chips.reduce((a, b) => a + b, 0) + R.potTotal(s);

test('hand ranking order and tie-breaks', () => {
  const order = ['As Ks Qs Js Ts', '9c 9d 9h 9s 2c', '8c 8d 8h 3s 3c', 'Ah 9h 7h 4h 2h', '5c 4d 3h 2s Ac', '7c 7d 7h Ks 2c',
    'Jc Jd 4h 4s Ac', 'Tc Td 8h 6s 2c', 'Ac Qd 9h 6s 3c'];
  const scores = order.map((h) => eval5(H(h)));
  for (let i = 1; i < scores.length; i++) assert.ok(scores[i - 1] > scores[i], `${order[i - 1]} beats ${order[i]}`);
  assert.ok(eval5(H('6c 5d 4h 3s 2c')) > eval5(H('5c 4d 3h 2s Ac')), 'six-high straight beats the wheel');
  assert.ok(eval5(H('Ac Ad Kh Qs Jc')) > eval5(H('Ac Ad Kh Qs Tc')), 'kicker decides');
  assert.equal(eval5(H('Ac Ad Kh Qs Jc')), eval5(H('Ah As Kd Qc Jd')));
  const b = bestHand(H('Ah Kh 2c 3d Qh Jh Th'));
  assert.equal(b.name, 'Straight flush');
});

test('heads-up: button posts the small blind and acts first preflop, last after', () => {
  let s = R.createGame(2, { seed: 1 });
  assert.equal(s.button, 0);
  assert.deepEqual(s.bet, [10, 20]);
  assert.equal(s.toAct, 0);
  assert.equal(totalChips(s), 2000);
  s = act(s, 0, { type: 'call' });
  assert.equal(s.toAct, 1, 'big blind has the option');
  assert.match(R.applyAction(s, 1, { type: 'call' }).error, /check/);
  s = act(s, 1, { type: 'check' });
  assert.equal(s.street, 'flop');
  assert.equal(s.board.length, 3);
  assert.equal(s.toAct, 1, 'big blind acts first after the flop');
});

test('raises: minimum size, reopening the action, folding out wins the pot', () => {
  let s = R.createGame(3, { seed: 2 });
  // Button 0, SB 1, BB 2: seat 0 first to act.
  assert.equal(s.toAct, 0);
  assert.match(R.applyAction(s, 0, { type: 'raise', to: 30 }).error, /smallest raise is to 40/);
  s = act(s, 0, { type: 'raise', to: 60 });
  assert.equal(s.minRaise, 40);
  s = act(s, 1, { type: 'raise', to: 100 });
  s = act(s, 2, { type: 'fold' });
  assert.equal(s.toAct, 0, 'the raise reopens the action');
  s = act(s, 0, { type: 'fold' });
  // Seat 1 wins 60 + 100 + 20 uncontested; a new hand starts with the button on seat 1.
  assert.equal(s.lastHand.showdown, false);
  assert.deepEqual(s.lastHand.pots[0], { amount: 180, winners: [1] });
  assert.equal(s.hand, 2);
  assert.equal(s.button, 1);
  assert.equal(totalChips(s), 3000);
});

test('showdown picks the best hand and splits ties', () => {
  let s = rig(R.createGame(2, { seed: 3 }), ['As Ad', 'Kc Kd'], '2c 7h 9s Jd 3c');
  s = act(s, 0, { type: 'call' });
  s = act(s, 1, { type: 'check' });
  for (let k = 0; k < 3; k++) { s = act(s, s.toAct, { type: 'check' }); s = act(s, s.toAct, { type: 'check' }); }
  assert.equal(s.lastHand.showdown, true);
  assert.deepEqual(s.lastHand.pots[0].winners, [0]);
  assert.equal(s.lastHand.shown[1].hand, 'Pair');
  let t = rig(R.createGame(2, { seed: 4 }), ['2c 3d', '2d 3c'], 'Ah Kh Qs Jd Tc');
  t = act(t, 0, { type: 'call' });
  t = act(t, 1, { type: 'check' });
  for (let k = 0; k < 3; k++) { t = act(t, t.toAct, { type: 'check' }); t = act(t, t.toAct, { type: 'check' }); }
  assert.deepEqual(t.lastHand.pots[0].winners, [0, 1]);
  assert.deepEqual(t.lastHand.net, { 0: 0, 1: 0 });
});

test('side pots: a short all-in can only win what it covered', () => {
  let s = R.createGame(3, { seed: 5, chips: 1000 });
  s.chips = [980, 290, 980]; // seat 1 short (after posting 10)
  rig(s, ['Kc Kd', 'Ac Ad', 'Qc Qd'], '2c 7h 9s Jd 3h');
  s = act(s, 0, { type: 'raise', to: 500 });
  s = act(s, 1, { type: 'allin' });        // 300 total
  s = act(s, 2, { type: 'call' });
  // Seat 0 and 2 still to act on the flop... check it down.
  while (s.hand === 1) s = act(s, s.toAct, { type: 'check' });
  const pots = s.lastHand.pots;
  assert.equal(pots[0].amount, 900);       // 300 x 3, aces win
  assert.deepEqual(pots[0].winners, [1]);
  assert.equal(pots[1].amount, 400);       // 200 x 2, kings beat queens
  assert.deepEqual(pots[1].winners, [0]);
  assert.equal(s.lastHand.net[1], 600);
});

test("a folded player's chips join the main pot rather than making a side pot", () => {
  let s = rig(R.createGame(3, { seed: 9 }), ['Kc Kd', 'Ac Ad', '7c 2d'], '2c 7h 9s Jd 3h');
  s = act(s, 0, { type: 'allin' });
  s = act(s, 1, { type: 'call' });
  s = act(s, 2, { type: 'fold' });
  assert.equal(s.lastHand.pots.length, 1);
  assert.equal(s.lastHand.pots[0].amount, 2020);
});

test('busted players are out; the last player standing wins', () => {
  let s = rig(R.createGame(2, { seed: 6 }), ['As Ah', '7c 2d'], 'Ac Kd 9s 4h 3c');
  s = act(s, 0, { type: 'allin' });
  s = act(s, 1, { type: 'call' });
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [0]);
  assert.equal(s.result.ranking[1].detail, 'knocked out in hand 1');
  assert.equal(s.chips[0], 2000);
});

test('hidden cards: you see only your own hole cards', () => {
  const s = R.createGame(3, { seed: 7 });
  const v = R.viewFor(s, 1);
  assert.deepEqual(v.hole[0], ['??', '??']);
  assert.equal(v.hole[1], s.hole[1]);
  assert.equal(v.deck, undefined);
  assert.equal(v.seed, undefined);
});

test('leaving folds your hand and the game carries on', () => {
  let s = R.createGame(3, { seed: 8 });
  s = act(s, 2, { type: 'resign' });       // big blind leaves before acting
  assert.equal(s.folded[2], true);
  assert.equal(s.toAct, 0);
  s = act(s, 0, { type: 'fold' });
  assert.equal(s.hand, 2);                 // seat 1 took the blinds
  assert.ok(s.out[2]);
  assert.equal(s.inHand[2], false);
});

test('equity estimates are sensible', () => {
  assert.ok(equity(H('As Ad'), [], 1, 400) > 0.75);
  assert.ok(equity(H('7c 2d'), [], 1, 400) < 0.45);
  assert.equal(equity(H('As Ks'), H('Qs Js Ts'), 1, 50), 1);
});

test('bots play whole games; chips are conserved', () => {
  for (let g = 0; g < 6; g++) {
    let s = R.createGame(2 + (g % 7), { seed: 200 + g, chips: 500, blindsEvery: 5 });
    const start = totalChips(s);
    let n = 0;
    while (s.phase !== 'over') {
      const seat = s.toAct;
      s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, g % 2 ? 'easy' : 'normal'));
      assert.equal(totalChips(s), start);
      assert.ok(++n < 20000);
    }
    assert.equal(s.result.winners.length, 1);
    assert.equal(s.chips[s.result.winners[0]], start);
  }
});
