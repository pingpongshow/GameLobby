import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
const total = (s) => s.stock.length + s.discard.length + s.hands.reduce((a, h) => a + h.length, 0);

test('deal: 7 each for two players, 5 for more; the starter is never an 8', () => {
  for (let seed = 1; seed < 40; seed++) {
    const s = R.createGame(2 + (seed % 5), { seed });
    assert.equal(s.hands[0].length, s.players === 2 ? 7 : 5);
    assert.notEqual(R.top(s)[0], '8');
    assert.equal(total(s), 52);
  }
});

test('match suit or rank; 8s are wild and name the suit', () => {
  let s = R.createGame(2, { seed: 3 });
  s.discard = ['9h']; s.suit = 'h'; s.turn = 0;
  s.hands = [['9c', '2s', '8d', 'Kh'], ['3c', '4c', '5c']];
  assert.match(R.applyAction(s, 0, { type: 'play', card: '2s' }).error, /heart/);
  assert.match(R.applyAction(s, 0, { type: 'play', card: '8d' }).error, /Name a suit/);
  s = act(s, 0, { type: 'play', card: '9c' });              // same rank
  assert.equal(s.suit, 'c');
  s = act(s, 1, { type: 'play', card: '3c' });
  s = act(s, 0, { type: 'play', card: '8d', suit: 's' });
  assert.equal(s.suit, 's');
  assert.equal(R.playable(s, 1).length, 0);
});

test('draw once, then play or pass; a reshuffle keeps the top card', () => {
  let s = R.createGame(2, { seed: 4 });
  s.turn = 0;
  s = act(s, 0, { type: 'draw' });
  assert.equal(s.hands[0].length, 8);
  assert.match(R.applyAction(s, 0, { type: 'draw' }).error, /already drawn/);
  s = act(s, 0, { type: 'pass' });
  assert.equal(s.turn, 1);
  assert.match(R.applyAction(s, 1, { type: 'pass' }).error, /Draw/);
  s.stock = []; s.discard = ['2c', '3c', '4c'];
  s = act(s, 1, { type: 'draw' });
  assert.deepEqual(s.discard, ['4c']);
  assert.equal(s.stock.length, 1);
});

test('going out scores the cards left in other hands', () => {
  let s = R.createGame(3, { seed: 5, target: 100 });
  s.discard = ['5h']; s.suit = 'h'; s.turn = 0;
  s.hands = [['6h'], ['8s', 'Kd', 'Ac'], ['2c', '3d']];
  s = act(s, 0, { type: 'play', card: '6h' });
  assert.equal(s.lastHand.winner, 0);
  assert.equal(s.lastHand.won, 50 + 10 + 1 + 2 + 3);
  assert.equal(s.scores[0], 66);
  assert.equal(s.phase, 'play', 'a new hand starts until someone reaches 100');
});

test('one-hand games end at once; hidden hands are counts', () => {
  let s = R.createGame(2, { seed: 6 });
  const v = R.viewFor(s, 0);
  assert.equal(typeof v.hands[1], 'number');
  assert.equal(v.stock, undefined);
  let n = 0;
  while (s.phase !== 'over') { const seat = s.turn; s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, 'normal')); assert.ok(++n < 3000); }
  assert.equal(s.result.winners.length, 1);
  assert.equal(s.hand, 1);
});

test('bots play long games with up to 6 players; cards are conserved; leaving drops the seat', () => {
  for (let g = 0; g < 10; g++) {
    let s = R.createGame(2 + (g % 5), { seed: 70 + g, target: 200 });
    if (g === 3) s = act(s, 1, { type: 'resign' });
    let n = 0;
    while (s.phase !== 'over') {
      const seat = s.turn;
      assert.ok(!s.resigned[seat]);
      s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, g % 2 ? 'easy' : 'normal'));
      assert.equal(total(s), 52);
      assert.ok(++n < 50000);
    }
  }
});
