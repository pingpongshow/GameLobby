import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';
import game from './index.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
const total = (s) => s.stock.length + s.completed.length + s.payoff.flat().length + s.hands.flat().length
  + s.discards.flat(2).length + s.build.flat().length;

test('deal: 104 unique cards, pay-off piles, a hand of 5 for the first player; higher pay-off card starts', () => {
  assert.equal(new Set(R.newDeck()).size, 104);
  for (const payoff of [13, 20, 26]) {
    for (let seed = 1; seed < 15; seed++) {
      const s = R.createGame(2, { seed, payoff });
      assert.deepEqual(s.payoff.map((p) => p.length), [payoff, payoff]);
      assert.equal(s.hands[s.turn].length, 5);
      assert.equal(s.hands[1 - s.turn].length, 0);
      assert.equal(total(s), 104);
      const r = (i) => R.rankNum(s.payoff[i].at(-1));
      assert.equal(s.turn, r(1) > r(0) ? 1 : 0);
    }
  }
});

test('building: A first, then one up in any suit; kings are wild; a pile at Q is set aside', () => {
  let s = R.createGame(2, { seed: 2 });
  s.turn = 0;
  s.hands[0] = ['Ah1', '2s1', 'Kc1', '4d1', '9c2'];
  assert.match(R.applyAction(s, 0, { type: 'play', from: 'hand', card: '2s1', to: 0 }).error, /ace/);
  const before = structuredClone(s);
  s = act(s, 0, { type: 'play', from: 'hand', card: 'Ah1', to: 0 });
  assert.deepEqual(before.build[0], [], 'input not mutated');
  assert.deepEqual(before.hands[0].length, 5);
  s = act(s, 0, { type: 'play', from: 'hand', card: '2s1', to: 0 });
  assert.match(R.applyAction(s, 0, { type: 'play', from: 'hand', card: '4d1', to: 0 }).error, /needs a 3/);
  s = act(s, 0, { type: 'play', from: 'hand', card: 'Kc1', to: 0 });
  assert.equal(s.last.as, '3');
  s = act(s, 0, { type: 'play', from: 'hand', card: '4d1', to: 0 });
  // Fill to Q.
  s.build[1] = ['Ah1', '2h1', '3h1', '4h1', '5h1', '6h1', '7h1', '8h1', '9h1', 'Th1', 'Jh1'];
  s.hands[0] = ['Qs1', '5c1'];
  const done = s.completed.length;
  s = act(s, 0, { type: 'play', from: 'hand', card: 'Qs1', to: 1 });
  assert.equal(s.build[1].length, 0);
  assert.equal(s.completed.length, done + 12);
  assert.equal(s.last.completed, true);
});

test('playing from the pay-off pile and discard piles; emptying the hand draws 5 more', () => {
  let s = R.createGame(2, { seed: 3 });
  s.turn = 0;
  s.payoff[0].push('As2');
  s.discards[0][2] = ['9d1', '2c2'];
  s.hands[0] = ['3h2'];
  s = act(s, 0, { type: 'play', from: 'payoff', to: 3 });
  assert.equal(s.build[3][0], 'As2');
  s = act(s, 0, { type: 'play', from: 'discard', index: 2, to: 3 });
  assert.deepEqual(s.discards[0][2], ['9d1']);
  const stock = s.stock.length;
  s = act(s, 0, { type: 'play', from: 'hand', card: '3h2', to: 3 });
  assert.equal(s.hands[0].length, 5, 'drew five more');
  assert.equal(s.stock.length, stock - 5);
  assert.match(R.applyAction(s, 0, { type: 'play', from: 'discard', index: 0, to: 0 }).error, /no card/);
});

test('discarding ends the turn; the next player is filled to 5; ending with cards in hand is refused', () => {
  let s = R.createGame(2, { seed: 4 });
  const p = s.turn;
  assert.match(R.applyAction(s, p, { type: 'end' }).error, /discarding/);
  assert.equal(R.applyAction(s, p, { type: 'discard', card: s.hands[p][0], pile: 4 }).ok, false);
  const c = s.hands[p][0];
  s = act(s, p, { type: 'discard', card: c, pile: 1 });
  assert.deepEqual(s.discards[p][1], [c]);
  assert.equal(s.turn, 1 - p);
  assert.equal(s.hands[1 - p].length, 5);
  assert.equal(s.hands[p].length, 4);
  assert.match(R.applyAction(s, p, { type: 'discard', card: s.hands[p][0], pile: 0 }).error, /not your turn/);
});

test('when the stock runs out, the set-aside piles are shuffled in', () => {
  let s = R.createGame(2, { seed: 5 });
  const p = s.turn;
  s.completed = s.stock.splice(0, s.stock.length - 1);
  s = act(s, p, { type: 'discard', card: s.hands[p][0], pile: 0 });
  assert.equal(s.hands[1 - p].length, 5);
  assert.equal(s.completed.length, 0);
  assert.equal(total(s), 104);
});

test('the last pay-off card wins at once', () => {
  let s = R.createGame(2, { seed: 6, payoff: 13 });
  s.turn = 1;
  s.payoff[1] = ['Kd1'];
  s = act(s, 1, { type: 'play', from: 'payoff', to: 2 });
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [1]);
  assert.deepEqual(s.result.ranking.map((r) => r.place), [1, 2]);
  assert.equal(s.result.ranking[0].score, 13);
});

test('no cards anywhere to draw and nobody playing ends the game: fewer pay-off cards wins', () => {
  let s = R.createGame(2, { seed: 7 });
  s.stock = []; s.completed = [];
  s.payoff = [['9h1', '9h2'], ['9c1']];
  s.hands = [[], []]; s.turn = 0;
  s.build = [['Ah1'], [], [], []];
  for (let i = 0; i < 4; i++) s = act(s, s.turn, { type: 'end' });
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [1]);
});

test('illegal moves are rejected', () => {
  const s = R.createGame(2, { seed: 8 });
  const p = s.turn;
  assert.equal(R.applyAction(s, p, { type: 'play', from: 'hand', card: 'Zz1', to: 0 }).ok, false);
  assert.equal(R.applyAction(s, p, { type: 'play', from: 'deck', to: 0 }).ok, false);
  assert.equal(R.applyAction(s, p, { type: 'play', from: 'payoff', to: 9 }).ok, false);
  assert.equal(R.applyAction(s, p, { type: 'jump' }).ok, false);
  assert.equal(R.applyAction(s, p, null).ok, false);
  assert.equal(R.applyAction(s, 3, { type: 'end' }).ok, false);
});

test('views hide the stock, the pay-off piles below the top, the seed and the other hand', () => {
  const s = R.createGame(2, { seed: 9 });
  const p = s.turn;
  const v = JSON.parse(JSON.stringify(game.view(s, 1 - p)));
  assert.equal(v.seed, undefined);
  assert.equal(v.stock, undefined);
  assert.equal(v.payoff, undefined);
  assert.equal(v.completed, undefined);
  assert.equal(v.hands[p], 5);
  assert.deepEqual(v.payoffTop, s.payoff.map((x) => x.at(-1)));
  assert.deepEqual(v.payoffLeft, [20, 20]);
  const spec = JSON.stringify(game.view(s, -1));
  for (const c of [...s.stock, ...s.hands.flat(), ...s.payoff.flatMap((x) => x.slice(0, -1))]) assert.ok(!spec.includes(`"${c}"`), c);
});

test('resigning ends the game; the other player wins', () => {
  let s = R.createGame(2, { seed: 10 });
  const other = 1 - s.turn;
  s = act(s, other, { type: 'resign' });
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [s.result.ranking[0].seat]);
  assert.equal(s.result.ranking[1].seat, other);
  assert.equal(R.applyAction(s, 1 - other, { type: 'end' }).ok, false);
});

test('bots play 24 complete games (easy and normal) with only legal moves', () => {
  for (let g = 0; g < 24; g++) {
    let s = R.createGame(2, { seed: 400 + g, payoff: [13, 20, 26][g % 3] });
    const lv = (i) => (g % 4 === 0 ? 'easy' : g % 4 === 1 ? 'normal' : (g + i) % 2 ? 'easy' : 'normal');
    let steps = 0;
    while (s.phase !== 'over') {
      const seat = s.turn;
      const a = chooseAction(JSON.parse(JSON.stringify(R.viewFor(s, seat))), seat, lv(seat));
      const r = R.applyAction(s, seat, a);
      assert.ok(r.ok, `${JSON.stringify(a)}: ${r.error}`);
      assert.equal(r.state.moves, s.moves + 1);
      s = r.state;
      if (s.phase !== 'over') assert.equal(total(s), 104);
      assert.ok(++steps < 10000, 'step cap');
    }
    assert.equal(game.result(s).ranking.length, 2);
  }
});

test('timed-out turns use a safe default move', () => {
  let s = R.createGame(2, { seed: 11, payoff: 13 });
  for (let i = 0; i < 500 && s.phase !== 'over'; i++) s = act(s, s.turn, game.autoAction(s, s.turn));
});

test('normal beats easy more often than not', () => {
  let wins = 0;
  const N = 40;
  for (let g = 0; g < N; g++) {
    let s = R.createGame(2, { seed: 700 + g, payoff: 13 });
    const lv = (i) => (i === g % 2 ? 'normal' : 'easy');
    while (s.phase !== 'over') { const seat = s.turn; s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, lv(seat))); }
    if (!s.result.draw && lv(s.result.winners[0]) === 'normal') wins++;
  }
  assert.ok(wins >= 0.6 * N, `normal won ${wins} of ${N}`);
});
