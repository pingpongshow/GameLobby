import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { scoreHand, pegPoints } from './scoring.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
const H = (x) => x.split(' ');

test('show scoring: the famous hands', () => {
  assert.equal(scoreHand(H('5c 5d 5h Js'), '5s').total, 29);              // the perfect hand
  assert.equal(scoreHand(H('7h 8h 8d 9s'), '6c').total, 16);              // double run of 4, a pair, three fifteens
  assert.deepEqual(scoreHand(H('2h 4h 6h 8h'), 'Kc'), { fifteens: 0, pairs: 0, runs: 0, flush: 4, nobs: 0, total: 4 });
  assert.equal(scoreHand(H('2h 4h 6h 8h'), 'Kc', true).flush, 0, 'the crib needs five for a flush');
  assert.equal(scoreHand(H('2h 4h 6h 8h'), 'Kh', true).flush, 5);
  assert.equal(scoreHand(H('Jd 2c 3c Ks'), '7d').nobs, 1);
  assert.equal(scoreHand(H('3c 4d 5h 5s'), '6c').runs, 8);              // two runs of 4
  assert.equal(scoreHand(H('As 2s 3d Kd'), 'Qh').total, 3 + 4, 'run of 3; K+2+3 and Q+2+3 make two fifteens');
});

test('pegging points: fifteen, 31, pairs, runs out of order', () => {
  assert.deepEqual(pegPoints(H('Kc 5d'), 15), [{ pts: 2, why: 'fifteen' }]);
  assert.deepEqual(pegPoints(H('7c 7d 7h'), 21), [{ pts: 6, why: 'three of a kind' }]);
  assert.deepEqual(pegPoints(H('4c 6d 5h'), 15), [{ pts: 2, why: 'fifteen' }, { pts: 3, why: 'run of 3' }]);
  assert.deepEqual(pegPoints(H('Kc Qd Jh As'), 31), [{ pts: 2, why: 'thirty-one' }]);
  assert.deepEqual(pegPoints(H('9c 3d 4h 2s'), 18), [{ pts: 3, why: 'run of 3' }]);
});

function dealt(h0, h1, starter = '2d', dealer = 0) {
  const s = R.createGame(2, { seed: 1 });
  s.dealer = dealer; s.turn = 1 - dealer;
  s.hands = [H(h0), H(h1)];
  s.deck = ['9s', starter];
  return s;
}

test("discards go to the dealer's crib; the starter is cut; a jack starter scores 2 for the dealer", () => {
  let s = dealt('Ac 2c 3c 4c 5c 6c', 'Ad 2h 3h 4h 5h 6h', 'Jd', 0);
  assert.equal(R.applyAction(s, 0, { type: 'discard', cards: ['Ac', '2c'] }).ok, false, 'non-dealer first');
  s = act(s, 1, { type: 'discard', cards: ['Ad', '2h'] });
  s = act(s, 0, { type: 'discard', cards: ['Ac', '2c'] });
  assert.equal(s.phase, 'peg');
  assert.equal(s.starter, 'Jd');
  assert.deepEqual(s.scores, [2, 0]);
  assert.equal(s.turn, 1);
  assert.equal(R.viewFor(s, 1).crib, 4);
  assert.equal(typeof R.viewFor(s, 1).hands[0], 'number');
});

test('pegging with go and last card, then the show', () => {
  let s = dealt('Kc Kd Kh Ks 9c 9d', '5c 5d 5h 5s Qc Qd', '2d', 0);
  s = act(s, 1, { type: 'discard', cards: ['Qc', 'Qd'] });
  s = act(s, 0, { type: 'discard', cards: ['9c', '9d'] });
  // Pone (seat 1) holds four 5s, dealer four kings.
  s = act(s, 1, { type: 'play', card: '5c' });     // 5
  s = act(s, 0, { type: 'play', card: 'Kc' });     // 15 for 2
  assert.equal(s.scores[0], 2);
  s = act(s, 1, { type: 'play', card: '5d' });     // 20
  s = act(s, 0, { type: 'play', card: 'Kd' });     // 30, pone can't play a 5: go; dealer can't either: 1 for go
  assert.equal(s.scores[0], 3);
  assert.equal(s.count, 0);
  assert.equal(s.turn, 1);
  s = act(s, 1, { type: 'play', card: '5h' });
  s = act(s, 0, { type: 'play', card: 'Kh' });     // 15 for 2
  s = act(s, 1, { type: 'play', card: '5s' });     // 20
  assert.match(R.applyAction(s, 1, { type: 'play', card: '5s' }).error, /not your turn|not in your hand/);
  s = act(s, 0, { type: 'play', card: 'Ks' });     // 30, last card: 1
  // Show: pone 5555+2: fifteens 0? 5+5+5=15 four ways (8) + pairs 12 = 20; dealer KKKK+2: pairs 12; crib 9 9 Q Q + 2: pairs 4.
  assert.equal(s.lastShow.parts[0].score.total, 20);
  assert.equal(s.lastShow.parts[1].score.total, 12);
  assert.equal(s.lastShow.parts[2].score.total, 4);
  assert.deepEqual(s.scores, [2 + 1 + 2 + 1 + 12 + 4, 20]);
  assert.equal(s.deal, 2);
  assert.equal(s.dealer, 1);
});

test('the game ends the moment someone reaches 121', () => {
  let s = dealt('Kc Kd Kh Ks 9c 9d', '5c 5d 5h 5s Qc Qd', '2d', 0);
  s.scores = [119, 100];
  s = act(s, 1, { type: 'discard', cards: ['Qc', 'Qd'] });
  s = act(s, 0, { type: 'discard', cards: ['9c', '9d'] });
  s = act(s, 1, { type: 'play', card: '5c' });
  s = act(s, 0, { type: 'play', card: 'Kc' });
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [0]);
});

test('bots play whole games; normal beats easy', () => {
  let normal = 0;
  for (let g = 0; g < 10; g++) {
    let s = R.createGame(2, { seed: 300 + g });
    const lv = (i) => (i === g % 2 ? 'normal' : 'easy');
    let n = 0;
    while (s.phase !== 'over') { const seat = s.turn; s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, lv(seat))); assert.ok(++n < 5000); }
    assert.ok(Math.max(...s.scores) >= 121);
    if (lv(s.result.winners[0]) === 'normal') normal++;
  }
  assert.ok(normal >= 6, `normal won ${normal} of 10`);
});
