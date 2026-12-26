import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';
import { makeSet } from '../_lib/dominoes.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
const count = (s) => s.boneyard.length + s.line.length + s.hands.reduce((a, h) => a + h.length, 0);
const line = (s) => s.line.map((x) => `${x.a}${x.b}`).join(' ');

test('deal: 7 each for two, 5 for three or four; highest double leads', () => {
  for (let seed = 1; seed < 30; seed++) {
    const n = 2 + (seed % 3);
    const s = R.createGame(n, { seed });
    assert.equal(s.hands[0].length, n === 2 ? 7 : 5);
    assert.equal(count(s), 28);
    assert.deepEqual(new Set(s.hands.flat().concat(s.boneyard)), new Set(makeSet(6)));
    const doubles = s.hands.flatMap((h, i) => h.filter((t) => t[0] === t[2]).map((t) => [Number(t[0]), i]));
    if (doubles.length) assert.equal(s.turn, doubles.sort((a, b) => b[0] - a[0])[0][1]);
  }
});

test('playing on the ends; ambiguous tiles need an end; mismatches are refused', () => {
  let s = R.createGame(2, { seed: 5 });
  s.turn = 0;
  s.hands = [['3-5', '5-6', '1-1', '0-3'], ['2-6', '4-4', '0-1']];
  s = act(s, 0, { type: 'play', tile: '3-5', end: 'left' }); // first tile: either end
  assert.deepEqual(R.ends(s), [3, 5]);
  assert.match(R.applyAction(s, 0, { type: 'play', tile: '5-6' }).error, /not your turn/);
  assert.match(R.applyAction(s, 1, { type: 'play', tile: '4-4' }).error, /doesn't match/);
  assert.match(R.applyAction(s, 1, { type: 'play', tile: '6-6' }).error, /not in your hand/);
  const drew = act(s, 1, { type: 'draw' });                  // nothing fits 3 or 5: draw
  assert.equal(drew.hands[1].length, 4);
  assert.equal(drew.turn, 1);
});

test('draw until you can play, then pass only when the boneyard is empty', () => {
  let s = R.createGame(2, { seed: 6 });
  s.turn = 1;
  s.line = [{ t: '3-5', a: 3, b: 5, seat: 0 }];
  s.hands = [['6-6', '2-2'], ['0-0', '1-1']];
  s.boneyard = ['4-4', '2-5', '1-2'];
  assert.match(R.applyAction(s, 1, { type: 'pass' }).error, /Draw/);
  s = act(s, 1, { type: 'draw' });
  assert.equal(s.hands[1].at(-1), '1-2');
  assert.deepEqual(s.knocked[1], [3, 5]);
  s = act(s, 1, { type: 'draw' });
  assert.match(R.applyAction(s, 1, { type: 'draw' }).error, /fits/);
  s = act(s, 1, { type: 'play', tile: '2-5' });              // only one end fits: end chosen for you
  assert.equal(line(s), '35 52');
  assert.equal(s.turn, 0);
});

test('ambiguous ends must be chosen', () => {
  let s = R.createGame(2, { seed: 7 });
  s.turn = 0;
  s.line = [{ t: '2-3', a: 2, b: 3, seat: 1 }];
  s.hands = [['2-6', '0-2', '0-3'], ['0-0']];
  assert.match(R.applyAction(s, 0, { type: 'play', tile: '0-2', end: 'right' }).error, /right end/);
  s.line = [{ t: '2-6', a: 2, b: 6, seat: 1 }, { t: '3-6', a: 6, b: 3, seat: 1 }];
  s.hands[0] = ['2-3', '1-1'];
  assert.match(R.applyAction(s, 0, { type: 'play', tile: '2-3' }).error, /Choose which end/);
  s = act(s, 0, { type: 'play', tile: '2-3', end: 'left' });
  assert.deepEqual(R.ends(s), [3, 3]);
});

test('block variant: no drawing; blocked hand goes to the lowest count, rounded to 5', () => {
  let s = R.createGame(3, { seed: 8, block: true, target: 100 });
  s.turn = 0;
  s.line = [{ t: '6-6', a: 6, b: 6, seat: 2 }];
  s.hands = [['0-1', '0-2'], ['3-4', '4-5'], ['1-2', '2-3']];
  assert.match(R.applyAction(s, 0, { type: 'draw' }).error, /no drawing/);
  s = act(s, 0, { type: 'pass' });
  s = act(s, 1, { type: 'pass' });
  s = act(s, 2, { type: 'pass' });
  assert.equal(s.lastHand.how, 'blocked');
  assert.equal(s.lastHand.winner, 0);
  assert.equal(s.lastHand.raw, 16 + 8);
  assert.equal(s.lastHand.won, 25);
  assert.equal(s.scores[0], 25);
  assert.equal(s.hand, 2, 'a new hand starts');
  assert.equal(s.turn, 0, 'the winner leads the next hand');
});

test('blocked tie scores nothing; one-hand games end at once', () => {
  let s = R.createGame(2, { seed: 9, block: true, target: 0 });
  s.turn = 0;
  s.line = [{ t: '6-6', a: 6, b: 6, seat: 1 }];
  s.hands = [['0-3'], ['1-2']];
  s = act(s, 0, { type: 'pass' });
  s = act(s, 1, { type: 'pass' });
  assert.equal(s.phase, 'over');
  assert.equal(s.lastHand.winner, null);
  assert.deepEqual(s.scores, [0, 0]);
  assert.deepEqual(s.result.winners, [0, 1]);
  assert.ok(s.result.draw);
});

test('dominoing scores the other hands', () => {
  let s = R.createGame(4, { seed: 10, target: 50 });
  s.turn = 2;
  s.line = [{ t: '1-4', a: 1, b: 4, seat: 1 }];
  s.hands = [['6-6'], ['5-6', '0-0'], ['4-4'], ['2-3', '3-3']];
  s = act(s, 2, { type: 'play', tile: '4-4' });
  assert.equal(s.lastHand.how, 'domino');
  assert.equal(s.lastHand.raw, 12 + 11 + 11);
  assert.equal(s.scores[2], 35);
  s.scores[2] = 45;
  s.turn = 2; s.line = [{ t: '1-4', a: 1, b: 4, seat: 1 }]; s.hands = [['6-6'], ['5-5'], ['4-4'], ['3-3']];
  s = act(s, 2, { type: 'play', tile: '4-4', end: 'right' });
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [2]);
  assert.equal(s.result.ranking[0].seat, 2);
});

test('input is never mutated; views hide other hands, the boneyard and the seed', () => {
  const s = R.createGame(3, { seed: 11 });
  const before = JSON.stringify(s);
  const a = chooseAction(R.viewFor(s, s.turn), s.turn, 'normal');
  ok(R.applyAction(s, s.turn, a));
  R.applyAction(s, s.turn, { type: 'resign' });
  R.applyAction(s, (s.turn + 1) % 3, { type: 'play', tile: 'x' });
  assert.equal(JSON.stringify(s), before);
  for (const seat of [-1, 0, 1, 2]) {
    const v = R.viewFor(s, seat);
    assert.equal(v.seed, undefined);
    assert.equal(v.boneyard, undefined);
    assert.equal(v.boneyardLeft, s.boneyard.length);
    v.hands.forEach((h, i) => assert.equal(Array.isArray(h), i === seat));
    assert.ok(!JSON.stringify(v).includes(JSON.stringify(s.boneyard)));
  }
  assert.match(R.applyAction(s, 0, null).error, /Bad action/);
  assert.match(R.applyAction(s, s.turn, { type: 'jump' }).error, /Unknown/);
});

test('resigning: the seat is skipped and placed last; the last player left wins', () => {
  let s = R.createGame(3, { seed: 12, target: 100 });
  const who = (s.turn + 1) % 3;
  s = act(s, who, { type: 'resign' });
  assert.equal(count(s), 28);
  assert.match(R.applyAction(s, who, { type: 'resign' }).error, /already left/);
  let n = 0;
  while (s.phase !== 'over' && n < 20000) { const seat = s.turn; assert.notEqual(seat, who); s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, 'easy')); n++; }
  assert.equal(s.result.ranking.at(-1).seat, who);
  let t = R.createGame(2, { seed: 13 });
  t = act(t, 0, { type: 'resign' });
  assert.equal(t.phase, 'over');
  assert.deepEqual(t.result.winners, [1]);
});

test('bots play 24 complete games (2-4 players, both variants), every move legal', () => {
  for (let g = 0; g < 24; g++) {
    const players = 2 + (g % 3);
    let s = R.createGame(players, { seed: 500 + g, target: [0, 50, 100][g % 3], block: g % 4 === 3 });
    let n = 0;
    while (s.phase !== 'over') {
      const seat = s.turn;
      const v = R.viewFor(s, seat);
      const a = chooseAction(v, seat, (seat + g) % 2 ? 'easy' : 'normal');
      assert.ok(R.legalActions(s, seat).some((l) => JSON.stringify(l) === JSON.stringify({ ...l, ...a })), JSON.stringify(a));
      s = act(s, seat, a);
      assert.equal(count(s), 28);
      assert.ok(++n < 5000, 'step cap');
    }
    const r = s.result;
    assert.deepEqual(r.ranking.map((x) => x.seat).sort(), [...Array(players).keys()]);
    for (const w of r.winners) assert.equal(r.ranking.find((x) => x.seat === w).place, 1);
  }
});

test('normal beats easy most of the time (heads-up, first to 50)', () => {
  let normal = 0;
  const G = 60;
  for (let g = 0; g < G; g++) {
    let s = R.createGame(2, { seed: 900 + g, target: 50 });
    const lv = (i) => (i === g % 2 ? 'normal' : 'easy');
    while (s.phase !== 'over') { const seat = s.turn; s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, lv(seat))); }
    if (s.result.winners.length === 1 && lv(s.result.winners[0]) === 'normal') normal++;
  }
  assert.ok(normal / G >= 0.58, `normal won ${normal} of ${G}`);
});
