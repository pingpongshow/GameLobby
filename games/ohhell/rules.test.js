import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction, estimateTricks } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function playGame(n, seed, lv, length = 'short') {
  let s = R.createGame(n, { seed, length });
  let steps = 0;
  while (s.phase !== 'over') {
    const seat = s.turn;
    const a = chooseAction(R.viewFor(s, seat), seat, lv(seat));
    assert.ok(R.legalActions(s, seat).some((x) => same(x, a)), `illegal ${JSON.stringify(a)}`);
    const moves = s.moves;
    s = act(s, seat, a);
    assert.equal(s.moves, moves + 1);
    assert.ok(++steps < 5000);
  }
  return s;
}

test('round sizes climb and come back down', () => {
  assert.equal(R.maxCards(3), 10);
  assert.equal(R.maxCards(6), 8);
  assert.equal(R.maxCards(7), 7);
  assert.deepEqual(R.roundSizes(4, 'short'), [1, 2, 3, 4, 5, 4, 3, 2, 1]);
  assert.deepEqual(R.roundSizes(7, 'full'), [1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1]);
  assert.equal(R.roundSizes(3, 'full').length, 19);
});

test('deal, trump card and bidding order', () => {
  const s = R.createGame(5, { seed: 1 });
  assert.equal(s.dealer, 0);
  assert.equal(s.turn, 1);
  assert.equal(s.cards, 1);
  assert.ok(s.hands.every((h) => h.length === 1));
  assert.equal(s.trump, s.trumpCard[1]);
  assert.equal(new Set([...s.hands.flat(), s.trumpCard, ...s.deck]).size, 52);
});

test("the dealer can't make the bids add up (hook rule)", () => {
  let s = R.createGame(4, { seed: 2 });
  assert.equal(R.applyAction(s, 2, { type: 'bid', n: 0 }).ok, false); // not your turn
  assert.equal(R.applyAction(s, 1, { type: 'bid', n: 2 }).ok, false); // more than the cards
  assert.equal(R.applyAction(s, 1, { type: 'play', card: s.hands[1][0] }).ok, false);
  s = act(s, 1, { type: 'bid', n: 1 });
  s = act(s, 2, { type: 'bid', n: 0 });
  s = act(s, 3, { type: 'bid', n: 0 });
  assert.equal(R.hookedBid(s, 0), 0);
  assert.deepEqual(R.allowedBids(s, 0), [1]);
  assert.match(R.applyAction(s, 0, { type: 'bid', n: 0 }).error, /dealer/);
  s = act(s, 0, { type: 'bid', n: 1 });
  assert.equal(s.phase, 'play');
  assert.equal(s.turn, 1);
  // Over-bid already: nothing is barred.
  let t = R.createGame(3, { seed: 3 });
  t = act(t, 1, { type: 'bid', n: 1 });
  t = act(t, 2, { type: 'bid', n: 1 });
  assert.equal(R.hookedBid(t, 0), null);
  assert.deepEqual(R.allowedBids(t, 0), [0, 1]);
});

test('follow suit, trumps win, exact bids score 10 + bid', () => {
  let s = R.createGame(3, { seed: 4 });
  for (const seat of [1, 2, 0]) s = act(s, seat, { type: 'bid', n: R.allowedBids(s, seat).at(-1) });
  s.hands = [['2h'], ['Kc'], ['Ac']]; s.trump = 'h'; s.bids = [1, 0, 1];
  s = act(s, 1, { type: 'play', card: 'Kc' });
  s = act(s, 2, { type: 'play', card: 'Ac' });
  const before = structuredClone(s);
  s = act(s, 0, { type: 'play', card: '2h' });
  assert.equal(before.hands[0].length, 1); // input not mutated
  assert.equal(s.lastRound.tricks.join(), '1,0,0');
  assert.deepEqual(s.lastRound.points, [11, 10, 0]);
  assert.deepEqual(s.scores, [11, 10, 0]);
  assert.equal(s.round, 2);
  assert.equal(s.cards, 2);
  assert.equal(R.scoreBid(0, 0), 10);
  assert.equal(R.scoreBid(3, 2), 0);
  assert.equal(R.scoreBid(3, 4), 0);
});

test('must follow suit', () => {
  let s = R.createGame(3, { seed: 5, length: 'short' });
  for (const seat of [1, 2, 0]) s = act(s, seat, { type: 'bid', n: R.allowedBids(s, seat)[0] });
  s.hands = [['3d', '4s'], ['5d', '9c'], ['6s', 'Ts']]; s.cards = 2; s.trump = 'h';
  s = act(s, 1, { type: 'play', card: '5d' });
  s = act(s, 2, { type: 'play', card: '6s' }); // void in diamonds
  assert.match(R.applyAction(s, 0, { type: 'play', card: '4s' }).error, /follow/);
  assert.equal(R.applyAction(s, 0, { type: 'play', card: 'Ah' }).ok, false);
});

test('views hide other hands, the deck and the seed', () => {
  const s = R.createGame(4, { seed: 6, length: 'full' });
  const v = R.viewFor(s, 2);
  assert.equal(v.seed, undefined);
  assert.equal(v.deck, undefined);
  assert.equal(v.hands[0], 1);
  assert.deepEqual(v.hands[2], s.hands[2]);
  assert.equal(v.trumpCard, s.trumpCard);
  assert.ok(R.viewFor(s, -1).hands.every((h) => typeof h === 'number'));
});

test('bot estimate', () => {
  assert.ok(estimateTricks(['Ah', 'Kh', 'Qh', 'As', 'Ad'], 'h', 4, 5) > 4);
  assert.ok(estimateTricks(['2c', '3d', '4s', '5c', '6d'], 'h', 4, 5) < 1);
});

test('a leaver is played automatically and places last', () => {
  let s = R.createGame(5, { seed: 7, length: 'short' });
  s = act(s, 4, { type: 'resign' });
  assert.equal(R.applyAction(s, 4, { type: 'resign' }).ok, false);
  while (s.phase !== 'over') { const seat = s.turn; assert.notEqual(seat, 4); s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, 'normal')); }
  assert.equal(s.result.ranking.at(-1).seat, 4);
  assert.ok(!s.result.winners.includes(4));
  let t = R.createGame(3, { seed: 8 });
  for (const seat of [0, 1, 2]) t = act(t, seat, { type: 'resign' });
  assert.equal(t.phase, 'over');
});

test('bots play 25 whole games at every table size, always legally', () => {
  for (let g = 0; g < 25; g++) {
    const n = 3 + (g % 5);
    const s = playGame(n, 100 + g, (i) => ((i + g) % 2 ? 'normal' : 'easy'), g < 20 ? 'short' : 'full');
    const r = s.result;
    assert.equal(r.ranking.length, n);
    assert.deepEqual([...r.ranking.map((x) => x.seat)].sort(), [...Array(n).keys()]);
    assert.equal(r.ranking[0].place, 1);
    assert.ok(r.winners.length >= 1);
    assert.equal(s.history.length, R.roundSizes(n, g < 20 ? 'short' : 'full').length);
  }
});

test('Normal beats Easy more often than not', () => {
  let normalWins = 0;
  const games = 60;
  for (let g = 0; g < games; g++) {
    const lv = (i) => (i % 2 === g % 2 ? 'normal' : 'easy');
    const s = playGame(4, 500 + g, lv, 'full');
    if (lv(s.result.winners[0]) === 'normal') normalWins++;
  }
  assert.ok(normalWins >= 36, `normal won ${normalWins} of ${games}`);
});
