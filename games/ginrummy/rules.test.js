import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
const total = (s) => s.stock.length + s.discard.length + s.hands.reduce((a, h) => a + h.length, 0);
const sum = (cards) => R.deadValue(cards);

test('deal: 10 each, one upcard, the non-dealer is offered it first', () => {
  for (let seed = 1; seed < 20; seed++) {
    const s = R.createGame(2, { seed });
    assert.deepEqual(s.hands.map((h) => h.length), [10, 10]);
    assert.equal(s.discard.length, 1);
    assert.equal(total(s), 52);
    assert.equal(s.phase, 'offer');
    assert.equal(s.turn, 1 - s.dealer);
  }
});

test('melds: sets, runs with ace low, and the least deadwood', () => {
  assert.equal(R.deadwoodOf(['Ah', '2h', '3h', '7c', '7d', '7s', 'Kd', 'Qd', 'Jd', 'Td']), 0);
  assert.equal(R.deadwoodOf(['Qh', 'Kh', 'Ah']), 21, 'no Q-K-A run');
  // 7h is best in the run, not the set.
  assert.equal(R.deadwoodOf(['5h', '6h', '7h', '7c', '7d', 'Kc', '8h']), 7 + 7 + 10);
  assert.equal(R.deadwoodOf(['5h', '6h', '7h', '7c', '7d', '7s', 'Kc']), 10);
  // Overlap: 4h 5h 6h + 4c 4d 4s — use 4h in the run, leave nothing.
  assert.equal(R.deadwoodOf(['4h', '5h', '6h', '4c', '4d', '4s']), 0);
  assert.equal(R.deadwoodOf(['4h', '5h', '6h', '4c', '4d']), 8);
  assert.equal(R.cardValue('Ac'), 1);
  assert.equal(R.cardValue('Kc'), 10);
  assert.equal(R.cardValue('9c'), 9);
});

test('layoffs extend runs before sets, and are optimal', () => {
  // Knocker: run 3c 4c 5c, set 7s 7h 7d. Defender holds 6c 7c 8c (a meld!) plus 9d.
  const lo = R.layOff([['3c', '4c', '5c'], ['7s', '7h', '7d']], ['7c', '6c', '8c']);
  assert.equal(lo.dead.length, 0, 'all three fit when 7c goes on the run');
  const d = R.defend(['6c', '7c', '8c', '9d', 'Kd', 'Ks', 'Qh', '2s', '2d', '7h'.replace('7h', 'Jc')], [['3c', '4c', '5c'], ['7s', '7h', '7d']]);
  assert.ok(d.deadwood <= R.deadValue(['9d', 'Kd', 'Ks', 'Qh', '2s', '2d', 'Jc']));
});

test('scoring: knock, undercut and gin (no layoffs after gin)', () => {
  // Knock with 5 (5d) against 20 deadwood, 9h can be laid off on the 6-7-8h run.
  let r = R.scoreKnock(['6h', '7h', '8h', 'Ks', 'Kd', 'Kc', '2c', '3c', '4c', '5d'], ['9h', 'Qs', 'Td', '2h', '2s', '2d', '4s', '5s', '6s', '7d']);
  assert.equal(r.how, 'knock');
  assert.deepEqual(r.defender.laid.map((x) => x.card), ['9h']);
  assert.equal(r.defender.deadwood, 10 + 10 + 7);
  assert.equal(r.points, 27 - 5);
  // Undercut: the defender ends with 5 or less against a knock of 8.
  r = R.scoreKnock(['6h', '7h', '8h', 'Ks', 'Kd', 'Kc', '2c', '3c', '4c', '8d'], ['9h', 'Th', 'Jh', '2h', '2s', '2d', '4s', '5s', '6s', '5d']);
  assert.equal(r.how, 'undercut');
  assert.equal(r.points, 25 + 8 - 5);
  // Equal deadwood is also an undercut.
  r = R.scoreKnock(['6h', '7h', '8h', 'Ks', 'Kd', 'Kc', '2c', '3c', '4c', '5s'], ['Jh', 'Qh', 'Kh', '2h', '2s', '2d', '9s', '9c', '9d', '5d']);
  assert.equal(r.how, 'undercut');
  assert.equal(r.points, 25);
  // Gin: 25 plus all the defender's deadwood, even cards that would fit.
  r = R.scoreKnock(['6h', '7h', '8h', 'Ks', 'Kd', 'Kc', '2c', '3c', '4c', '5c'], ['9h', 'Qs', 'Td', '2h', '2s', '2d', '4s', '5s', '6s', '7d']);
  assert.equal(r.how, 'gin');
  assert.equal(r.points, 25 + 9 + 10 + 10 + 7);
});

test('upcard offer, draw/discard rules, and knocking limits', () => {
  let s = R.createGame(2, { seed: 7 });
  const nd = s.turn, dl = s.dealer, up = s.discard[0];
  assert.match(R.applyAction(s, dl, { type: 'pass' }).error, /not your turn/);
  assert.match(R.applyAction(s, nd, { type: 'draw', from: 'stock' }).error, /upcard/);
  s = act(s, nd, { type: 'pass' });
  assert.equal(s.turn, dl);
  s = act(s, dl, { type: 'pass' });
  assert.equal(s.turn, nd);
  assert.match(R.applyAction(s, nd, { type: 'draw', from: 'discard' }).error, /stock/);
  s = act(s, nd, { type: 'draw', from: 'stock' });
  assert.equal(s.hands[nd].length, 11);
  assert.match(R.applyAction(s, nd, { type: 'draw', from: 'stock' }).error, /already drawn/);
  const c = s.hands[nd][0];
  s = act(s, nd, { type: 'discard', card: c });
  assert.equal(s.discard.at(-1), c);
  assert.equal(s.turn, dl);
  // Taking the discard: can't throw it straight back.
  s = act(s, dl, { type: 'draw', from: 'discard' });
  assert.match(R.applyAction(s, dl, { type: 'discard', card: c }).error, /just took/);
  assert.ok(up);
  // Knocking needs 10 or less.
  s.hands[dl] = ['Kc', 'Kd', 'Qs', 'Qh', 'Jc', 'Jd', '9s', '9h', '8c', '8d', c];
  assert.match(R.applyAction(s, dl, { type: 'knock', card: 'Kc' }).error, /10 or less/);
});

test('a knock scores the hand and deals the next one; the dealer alternates', () => {
  let s = R.createGame(2, { seed: 8, target: 100 });
  s.phase = 'discard'; s.turn = 0; s.taken = null;
  s.hands = [['6h', '7h', '8h', 'Ks', 'Kd', 'Kc', '2c', '3c', '4c', '5d', 'Qd'], ['9h', 'Qs', 'Td', '2h', '2s', '2d', '4s', '5s', '6s', '7d']];
  const before = structuredClone(s);
  const dealer = s.dealer;
  s = act(s, 0, { type: 'knock', card: 'Qd' });
  assert.deepEqual(before.hands[0].length, 11, 'input not mutated');
  assert.equal(s.lastHand.how, 'knock');
  assert.equal(s.lastHand.points, 22);
  assert.equal(s.scores[0], 22);
  assert.equal(s.handsWon[0], 1);
  assert.equal(s.hand, 2);
  assert.equal(s.dealer, 1 - dealer);
  assert.equal(total(s), 52);
});

test('the hand is a draw when the stock is down to 2 cards with no knock', () => {
  let s = R.createGame(2, { seed: 9 });
  s.phase = 'draw'; s.stockOnly = false; s.turn = 0;
  s.stock = s.stock.slice(0, 3);
  s.hands[0] = ['Kc', 'Kd', 'Qs', 'Qh', 'Jc', 'Jd', '9s', '9h', '8c', '8d'];
  const hand = s.hand;
  s = act(s, 0, { type: 'draw', from: 'stock' });
  s = act(s, 0, { type: 'discard', card: 'Kc' });
  assert.equal(s.lastHand.how, 'draw');
  assert.deepEqual(s.scores, [0, 0]);
  assert.equal(s.hand, hand + 1);
});

test('game end: game bonus and box bonuses', () => {
  let s = R.createGame(2, { seed: 10, target: 50 });
  s.scores = [40, 12]; s.handsWon = [3, 1];
  s.phase = 'discard'; s.turn = 0; s.taken = null;
  s.hands = [['6h', '7h', '8h', 'Ks', 'Kd', 'Kc', '2c', '3c', '4c', '5c', 'Qd'], ['9h', 'Qs', 'Td', '2h', '2s', '2d', '4s', '5s', '6s', '7d']];
  s = act(s, 0, { type: 'knock', card: 'Qd' });   // gin: 25 + 36
  assert.equal(s.phase, 'over');
  assert.equal(s.scores[0], 40 + 61);
  assert.deepEqual(s.result.winners, [0]);
  assert.equal(s.result.ranking[0].score, 101 + 100 + 4 * 25);
  assert.equal(s.result.ranking[1].score, 12 + 25);
  assert.deepEqual(s.result.ranking.map((r) => r.place), [1, 2]);
});

test('views hide the stock, the seed and the other hand', () => {
  const s = R.createGame(2, { seed: 11 });
  const v = R.viewFor(s, 0);
  assert.equal(v.seed, undefined);
  assert.equal(v.stock, undefined);
  assert.equal(v.stockLeft, 31);
  assert.equal(v.hands[1], 10);
  assert.ok(Array.isArray(v.hands[0]));
  const spec = R.viewFor(s, -1);
  assert.deepEqual(spec.hands, [10, 10]);
  assert.equal(R.applyAction(s, 0, { type: 'teleport' }).ok, false);
  assert.equal(R.applyAction(s, 0, null).ok, false);
});

test('resigning ends the game; the other player wins', () => {
  let s = R.createGame(2, { seed: 12 });
  s = act(s, 1, { type: 'resign' });
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [0]);
  assert.equal(s.result.ranking.at(-1).seat, 1);
  assert.equal(R.applyAction(s, 0, { type: 'pass' }).ok, false);
});

test('bots play 24 whole games with only legal moves; moves counts every action', () => {
  for (let g = 0; g < 24; g++) {
    let s = R.createGame(2, { seed: 200 + g, target: g % 3 ? 50 : 100 });
    const lv = (i) => ((g + i) % 2 ? 'easy' : 'normal');
    let n = 0;
    while (s.phase !== 'over') {
      const seat = s.turn;
      const a = chooseAction(R.viewFor(s, seat), seat, g % 4 === 0 ? 'easy' : lv(seat));
      const legal = R.legalActions(s, seat);
      assert.ok(legal.some((l) => JSON.stringify(l) === JSON.stringify(a)), `legal: ${JSON.stringify(a)}`);
      const next = act(s, seat, a);
      assert.equal(next.moves, s.moves + 1);
      s = next;
      if (s.phase !== 'over') assert.equal(total(s), 52);
      assert.ok(++n < 20000);
    }
    assert.equal(s.result.ranking.length, 2);
  }
});

test('timed-out turns use a safe default move', () => {
  let s = R.createGame(2, { seed: 13 });
  for (let i = 0; i < 30 && s.phase !== 'over'; i++) s = act(s, s.turn, R.defaultAction(s, s.turn));
});

test('normal beats easy more often than not', () => {
  let wins = 0;
  const N = 60;
  for (let g = 0; g < N; g++) {
    let s = R.createGame(2, { seed: 500 + g, target: 100 });
    const lv = (i) => (i === g % 2 ? 'normal' : 'easy');
    while (s.phase !== 'over') { const seat = s.turn; s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, lv(seat))); }
    if (lv(s.result.winners[0]) === 'normal') wins++;
  }
  assert.ok(wins >= 0.6 * N, `normal won ${wins} of ${N}`);
  assert.equal(sum(['Ac', 'Kc']), 11);
});
