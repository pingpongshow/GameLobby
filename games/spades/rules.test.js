import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction, estimateTricks } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));

test("bidding goes round from the dealer's left, then that player leads", () => {
  let s = R.createGame(4, { seed: 1 });
  assert.equal(s.dealer, 0);
  assert.equal(s.turn, 1);
  assert.equal(R.applyAction(s, 1, { type: 'bid', n: 14 }).ok, false);
  assert.equal(R.applyAction(s, 1, { type: 'play', card: s.hands[1][0] }).ok, false);
  for (const seat of [1, 2, 3, 0]) s = act(s, seat, { type: 'bid', n: 3 });
  assert.equal(s.phase, 'play');
  assert.equal(s.turn, 1);
});

test("spades trump, must follow suit, and can't be led until broken", () => {
  let s = R.createGame(4, { seed: 2 });
  for (const seat of [1, 2, 3, 0]) s = act(s, seat, { type: 'bid', n: 3 });
  s.hands = [['Ah', '2s', '3d'], ['Kh', '5c', 'As'], ['2h', '3s', '4c'], ['3h', 'Ks', '9d']];
  assert.match(R.applyAction(s, 1, { type: 'play', card: 'As' }).error, /broken/);
  s = act(s, 1, { type: 'play', card: 'Kh' });
  assert.match(R.applyAction(s, 2, { type: 'play', card: '3s' }).error, /follow suit/);
  s = act(s, 2, { type: 'play', card: '2h' });
  s = act(s, 3, { type: 'play', card: '3h' });
  s = act(s, 0, { type: 'play', card: 'Ah' });
  assert.equal(s.lastTrick.winner, 0);
  s = act(s, 0, { type: 'play', card: '3d' });
  s = act(s, 1, { type: 'play', card: 'As' });   // void in diamonds: trumps
  assert.equal(s.spadesBroken, true);
  s = act(s, 2, { type: 'play', card: '4c' });
  s = act(s, 3, { type: 'play', card: '9d' });
  assert.equal(s.lastTrick.winner, 1);
});

test('scoring: contracts, sets, bags and nil', () => {
  assert.deepEqual(R.scoreTeam([4, 3, 3, 2], [5, 3, 4, 1], 0), { points: 72, bags: 2, detail: 'made 7' });
  assert.equal(R.scoreTeam([4, 3, 3, 2], [4, 1, 2, 2], 0).points, -70);
  assert.equal(R.scoreTeam([0, 3, 5, 2], [0, 3, 6, 2], 0).points, 151);
  assert.equal(R.scoreTeam([0, 3, 5, 2], [1, 3, 5, 2], 0).points, -100 + 1 + 50);
});

test('ten bags cost 100 points', () => {
  let s = R.createGame(4, { seed: 3, target: 1000 });
  s.bags = [9, 0];
  for (const seat of [1, 2, 3, 0]) s = act(s, seat, { type: 'bid', n: 1 });
  // Seat 0 (team 0) takes every trick: bid 2 combined, 13 taken = 11 bags.
  s.hands = [[], [], [], []].map((_, i) => s.hands[i]);
  s.tricksWon = [12, 0, 0, 0]; s.trickNo = 12;
  s.hands = [['As'], ['2c'], ['3c'], ['4c']]; s.turn = 1; s.spadesBroken = true;
  for (const seat of [1, 2, 3, 0]) s = act(s, seat, { type: 'play', card: s.hands[seat][0] });
  assert.equal(s.lastHand.points[0], 20 + 11 - 200);
  assert.equal(s.bags[0], 0);
});

test('bots play whole games; normal partnerships beat easy ones', () => {
  let normalWins = 0;
  for (let g = 0; g < 20; g++) {
    let s = R.createGame(4, { seed: 60 + g, target: 300 });
    const lv = (i) => (R.team(i) === g % 2 ? 'normal' : 'easy');
    let n = 0;
    while (s.phase !== 'over') { const seat = s.turn; s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, lv(seat))); assert.ok(++n < 20000); }
    if (s.result.winners.length === 2 && lv(s.result.winners[0]) === 'normal') normalWins++;
  }
  assert.ok(normalWins >= 11, `normal won ${normalWins} of 20`); // about 78% over many games
  assert.ok(estimateTricks(['As', 'Ks', 'Qs', 'Js', 'Ah', 'Ad', 'Ac', '2h', '3h', '4d', '5d', '6c', '7c']) > 6);
});

test('hidden hands; a player who leaves is played automatically and places last', () => {
  let s = R.createGame(4, { seed: 5, target: 200 });
  assert.equal(R.viewFor(s, 0).hands[1], 13);
  s = act(s, 3, { type: 'resign' });
  while (s.phase !== 'over') { const seat = s.turn; assert.notEqual(seat, 3); s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, 'normal')); }
  assert.equal(s.result.ranking.at(-1).seat, 3);
});
