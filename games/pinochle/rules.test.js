import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { newDeck, legalCards, trickWinner } from './deck.js';
import { chooseAction, bestTrump } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
const total = (s) => s.hands.reduce((a, h) => a + h.length, 0);
const mt = (hand, trump) => R.meldFor(hand, trump).total;

test('deck: 48 unique cards, two of each; 12 each', () => {
  const d = newDeck();
  assert.equal(d.length, 48);
  assert.equal(new Set(d).size, 48);
  assert.equal(d.filter((c) => c.startsWith('As')).length, 2);
  const s = R.createGame(4, { seed: 1 });
  assert.deepEqual(s.hands.map((h) => h.length), [12, 12, 12, 12]);
  assert.equal(new Set(s.hands.flat()).size, 48);
});

test('meld table', () => {
  // Run in hearts + extra K-Q of hearts (royal marriage) + dix.
  assert.equal(mt(['Ah1', 'Th1', 'Kh1', 'Qh1', 'Jh1', 'Kh2', 'Qh2', '9h1'], 'h'), 150 + 40 + 10);
  // The run's K-Q is not also a royal marriage.
  assert.equal(mt(['Ah1', 'Th1', 'Kh1', 'Qh1', 'Jh1'], 'h'), 150);
  assert.equal(mt(['Ah1', 'Th1', 'Kh1', 'Qh1', 'Jh1', 'Ah2', 'Th2', 'Kh2', 'Qh2', 'Jh2'], 'h'), 1500);
  // Marriages in other suits, and nothing for a K-Q of trumps outside a run beyond 40.
  assert.equal(mt(['Kc1', 'Qc1', 'Kd1', 'Qd1', 'Kd2', 'Qd2'], 's'), 60);
  assert.equal(mt(['Ks1', 'Qs1'], 's'), 40); // royal marriage (Q♠ without J♦ is no pinochle)
  // Pinochle and double pinochle; the Q♠ also counts in a marriage.
  assert.equal(mt(['Qs1', 'Jd1'], 'h'), 40);
  assert.equal(mt(['Qs1', 'Jd1', 'Qs2', 'Jd2'], 'h'), 300);
  assert.equal(mt(['Qs1', 'Jd1', 'Ks1'], 'h'), 40 + 20);
  // Around: one of each suit, and the double.
  assert.equal(mt(['As1', 'Ah1', 'Ad1', 'Ac1'], 'h'), 100);
  assert.equal(mt(['As1', 'Ah1', 'Ad1', 'Ac1', 'As2', 'Ah2', 'Ad2', 'Ac2'], 'h'), 1000);
  assert.equal(mt(['Ks1', 'Kh1', 'Kd1', 'Kc1'], 'c'), 80);
  assert.equal(mt(['Qs1', 'Qh1', 'Qd1', 'Qc1'], 'c'), 60);
  assert.equal(mt(['Js1', 'Jh1', 'Jd1', 'Jc1'], 'c'), 40 + 0);
  assert.equal(mt(['Js1', 'Jh1', 'Jd1', 'Jc1', 'Qs1'], 'c'), 40 + 40);
  assert.equal(mt(['9c1', '9c2'], 'c'), 20);
});

test('trick play: follow, head the trick, trump, over-trump; first identical card wins', () => {
  const trick = [{ seat: 0, card: 'Kh1' }];
  assert.deepEqual(legalCards(['9h1', 'Ah1', 'Ts1'], trick, 's'), ['Ah1'], 'must head the trick');
  assert.deepEqual(legalCards(['9h1', 'Qh1', 'Ts1'], trick, 's'), ['9h1', 'Qh1'], 'follow when you cannot beat it');
  assert.deepEqual(legalCards(['9c1', 'Ts1', '9s1'], trick, 's').sort(), ['9s1', 'Ts1'], 'trump when void');
  const trumped = [{ seat: 0, card: 'Kh1' }, { seat: 1, card: 'Ts1' }];
  assert.deepEqual(legalCards(['9c1', 'As1', '9s1'], trumped, 's'), ['As1'], 'over-trump if you can');
  assert.deepEqual(legalCards(['9h1', 'Ah1'], trumped, 's').sort(), ['9h1', 'Ah1'], 'no need to head a trumped trick');
  assert.equal(trickWinner([{ seat: 2, card: 'Ah1' }, { seat: 3, card: 'Ah2' }, { seat: 0, card: '9h1' }, { seat: 1, card: 'Kh1' }], 's'), 2);
  assert.equal(trickWinner([{ seat: 2, card: 'Ah1' }, { seat: 3, card: '9s1' }, { seat: 0, card: '9s2' }, { seat: 1, card: 'Kh1' }], 's'), 3);
});

test('bidding: minimum, steps of 10, pass is final, dealer stuck', () => {
  let s = R.createGame(4, { seed: 2 });
  const first = s.turn;
  assert.equal(first, (s.dealer + 1) % 4);
  assert.match(R.applyAction(s, first, { type: 'bid', amount: 240 }).error, /at least 250/);
  assert.match(R.applyAction(s, first, { type: 'bid', amount: 255 }).error, /tens/);
  assert.match(R.applyAction(s, (first + 1) % 4, { type: 'pass' }).error, /not your turn/);
  s = act(s, first, { type: 'bid', amount: 250 });
  assert.match(R.applyAction(s, s.turn, { type: 'bid', amount: 250 }).error, /at least 260/);
  s = act(s, s.turn, { type: 'pass' });
  s = act(s, s.turn, { type: 'pass' });
  const fourth = s.turn;
  s = act(s, fourth, { type: 'bid', amount: 300 });
  assert.equal(s.turn, first, 'passed players are skipped');
  s = act(s, first, { type: 'pass' });
  assert.equal(s.phase, 'trump');
  assert.equal(s.declarer, fourth);
  assert.equal(s.bid, 300);
  assert.match(R.applyAction(s, fourth, { type: 'trump', suit: 'x' }).error, /suit/);
  s = act(s, fourth, { type: 'trump', suit: 'h' });
  assert.equal(s.phase, 'play');
  assert.equal(s.turn, fourth, 'the bidder leads');
  assert.equal(s.meld.length, 4);
  // Everyone passes: the dealer is stuck.
  let t = R.createGame(4, { seed: 3 });
  for (let k = 0; k < 3; k++) t = act(t, t.turn, { type: 'pass' });
  assert.equal(t.phase, 'trump');
  assert.equal(t.declarer, t.dealer);
  assert.equal(t.bid, 250);
  assert.equal(t.stuck, true);
});

test('hand scoring: made, set, and meld needs a counter', () => {
  // Declarer seat 0 (team 0) bid 300: meld 120 + 80 + counters 110 = 310, made.
  let r = R.scoreHand({ declarer: 0, bid: 300, meld: [120, 40, 80, 20], points: [110, 140], took: [true, true] });
  assert.deepEqual(r.map((x) => x.score), [310, 200]);
  assert.equal(r[0].made, true);
  // Same but short: set by the bid.
  r = R.scoreHand({ declarer: 0, bid: 350, meld: [120, 40, 80, 20], points: [110, 140], took: [true, true] });
  assert.deepEqual(r.map((x) => x.score), [-350, 200]);
  // A side with no counters loses its meld.
  r = R.scoreHand({ declarer: 1, bid: 250, meld: [100, 60, 40, 0], points: [0, 250], took: [false, true] });
  assert.deepEqual(r.map((x) => x.score), [0, 310]);
  assert.equal(r[0].lostMeld, 140);
});

test('a full hand: counters total 250 and the bidding side wins when both pass the target', () => {
  let s = R.createGame(4, { seed: 4, target: 500 });
  while (s.hand === 1) { const seat = s.turn; s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, 'normal')); }
  const lh = s.lastHand;
  assert.equal(lh.res[0].points + lh.res[1].points, 250);
  assert.equal(total(s), 48);
  // Both sides over the target on one hand: the bidder's side wins even with the lower score.
  let t = R.createGame(4, { seed: 5, target: 500 });
  for (let k = 0; k < 3; k++) t = act(t, t.turn, { type: 'pass' });
  const D = R.team(t.declarer);
  t = act(t, t.turn, { type: 'trump', suit: 's' });
  t.teamScores[D] = 480; t.teamScores[1 - D] = 490;
  t.meld = [0, 1, 2, 3].map(() => ({ total: 100, items: [] }));
  t.points[D] = 60; t.points[1 - D] = 140; t.counters = [1, 1];
  t.trickNo = 11;
  t.hands = [['9c1'], ['9c2'], ['Jc1'], ['Jc2']];
  for (let k = 0; k < 4; k++) t = act(t, t.turn, { type: 'play', card: t.hands[t.turn][0] });
  assert.equal(t.phase, 'over');
  assert.ok(t.teamScores[1 - D] > t.teamScores[D]);
  assert.ok(t.teamScores[D] >= 500);
  assert.equal(R.team(t.result.winners[0]), D);
  assert.equal(t.result.winners.length, 2);
});

test('illegal plays are rejected and input is not mutated', () => {
  let s = R.createGame(4, { seed: 6 });
  for (let k = 0; k < 3; k++) s = act(s, s.turn, { type: 'pass' });
  s = act(s, s.turn, { type: 'trump', suit: 'h' });
  const lead = s.turn;
  s.hands[lead][0] = 'Kc1';
  s = act(s, lead, { type: 'play', card: 'Kc1' });
  const nx = s.turn;
  s.hands[nx] = ['Ac1', '9c1', 'Th1', '9d1'];
  const before = structuredClone(s);
  assert.match(R.applyAction(s, nx, { type: 'play', card: '9c1' }).error, /beat/);
  assert.match(R.applyAction(s, nx, { type: 'play', card: 'Th1' }).error, /follow suit/);
  assert.match(R.applyAction(s, nx, { type: 'play', card: 'Zz9' }).error, /not in your hand/);
  assert.equal(R.applyAction(s, nx, { type: 'bid', amount: 300 }).ok, false);
  assert.deepEqual(s, before);
  s = act(s, nx, { type: 'play', card: 'Ac1' });
  assert.deepEqual(before.trick.length, 1);
});

test('views hide other hands and the seed; meld is public', () => {
  let s = R.createGame(4, { seed: 7 });
  const v = R.viewFor(s, 0);
  assert.equal(v.seed, undefined);
  assert.ok(Array.isArray(v.hands[0]));
  assert.deepEqual(v.hands.slice(1), [12, 12, 12]);
  assert.deepEqual(R.viewFor(s, -1).hands, [12, 12, 12, 12]);
  assert.equal(R.applyAction(s, s.turn, { type: 'teleport' }).ok, false);
});

test('a player who leaves is played automatically and places last', () => {
  let s = R.createGame(4, { seed: 8, target: 500 });
  s = act(s, 2, { type: 'resign' });
  let n = 0;
  while (s.phase !== 'over') { const seat = s.turn; assert.notEqual(seat, 2); s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, 'normal')); assert.ok(++n < 5000); }
  assert.equal(s.result.ranking.at(-1).seat, 2);
  assert.equal(s.result.ranking.at(-1).place, 3);
  assert.ok(!s.result.winners.includes(2));
});

test('bots play 24 whole games with only legal moves', () => {
  for (let g = 0; g < 24; g++) {
    let s = R.createGame(4, { seed: 100 + g, target: g % 3 ? 500 : 1500 });
    const lv = (i) => ((g + i) % 3 ? 'normal' : 'easy');
    let n = 0;
    while (s.phase !== 'over') {
      const seat = s.turn;
      const a = chooseAction(R.viewFor(s, seat), seat, lv(seat));
      if (s.phase === 'play') assert.ok(R.playable(s, seat).includes(a.card));
      const next = act(s, seat, a);
      assert.equal(next.moves, s.moves + 1);
      s = next;
      if (s.phase !== 'over') assert.equal(total(s) + s.trick.length + 4 * s.trickNo, 48);
      assert.ok(++n < 20000);
    }
    const r = s.result;
    assert.equal(r.ranking.length, 4);
    assert.equal(Math.min(...r.ranking.map((x) => x.place)), 1);
  }
});

test('normal partnerships beat easy ones', () => {
  let wins = 0;
  for (let g = 0; g < 30; g++) {
    let s = R.createGame(4, { seed: 900 + g, target: 1500 });
    const lv = (i) => (R.team(i) === g % 2 ? 'normal' : 'easy');
    while (s.phase !== 'over') { const seat = s.turn; s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, lv(seat))); }
    if (s.result.winners.length && lv(s.result.winners[0]) === 'normal') wins++;
  }
  assert.ok(wins >= 19, `normal won ${wins} of 30`); // about 85% over many games
  assert.equal(bestTrump(['Ah1', 'Th1', 'Kh1', 'Qh1', 'Jh1', '9h1', 'Ac1', 'As1', 'Ad1', '9c1', '9s1', '9d1']).suit, 'h');
});
