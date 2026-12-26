import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
// A game where `seat` has just rolled `dice`.
function rolled(dice, { players = 2, seat = 0, turnPts = 0, diceLeft = dice.length, entry = true, seed = 1 } = {}) {
  const s = R.createGame(players, { seed, entry });
  Object.assign(s, { turn: seat, phase: 'keep', dice: dice.slice(), turnPts, diceLeft });
  return s;
}

test('scoring table', () => {
  assert.equal(R.scoreSet([1]), 100);
  assert.equal(R.scoreSet([5]), 50);
  assert.equal(R.scoreSet([1, 1, 5]), 250);
  assert.equal(R.scoreSet([2, 2, 2]), 200);
  assert.equal(R.scoreSet([1, 1, 1]), 1000);
  assert.equal(R.scoreSet([4, 4, 4, 4]), 800);
  assert.equal(R.scoreSet([4, 4, 4, 4, 4]), 1600);
  assert.equal(R.scoreSet([3, 3, 3, 3, 3, 3]), 2400);
  assert.equal(R.scoreSet([1, 1, 1, 1, 1, 1]), 8000);
  assert.equal(R.scoreSet([1, 2, 3, 4, 5, 6]), 1500);
  assert.equal(R.scoreSet([2, 2, 3, 3, 6, 6]), 1500);
  assert.equal(R.scoreSet([2, 2, 2, 2, 3, 3]), null);          // four of a kind + a pair is not three pairs
  assert.equal(R.scoreSet([2, 2, 2, 2, 1, 5]), 550);
  assert.equal(R.scoreSet([1, 2]), null);                        // the 2 doesn't score
  assert.equal(R.scoreSet([]), null);
  assert.equal(R.hasScore([2, 3, 4, 6, 6, 2]), false);
  assert.equal(R.hasScore([2, 3, 3, 6, 6, 2]), true);            // three pairs
  assert.equal(R.hasScore([2, 2, 2]), true);
});

test('keep, roll on, bank; non-scoring keeps and wrong phases are refused', () => {
  let s = rolled([1, 5, 2, 3, 4, 6]);
  assert.match(R.applyAction(s, 0, { type: 'keep', dice: [0, 2] }).error, /must score/);
  assert.match(R.applyAction(s, 0, { type: 'keep', dice: [0, 0] }).error, /Choose/);
  assert.match(R.applyAction(s, 0, { type: 'keep', dice: [9] }).error, /Choose/);
  assert.match(R.applyAction(s, 0, { type: 'roll' }).error, /Set aside/);
  assert.match(R.applyAction(s, 0, { type: 'bank' }).error, /Set aside/);
  assert.match(R.applyAction(s, 1, { type: 'keep', dice: [0] }).error, /not your turn/);
  s = act(s, 0, { type: 'keep', dice: [0, 1] });
  assert.equal(s.turnPts, 150);
  assert.equal(s.diceLeft, 4);
  assert.deepEqual(s.kept, [1, 5]);
  assert.equal(s.phase, 'roll');
  // Not on the board yet: 150 is below 500.
  assert.match(R.applyAction(s, 0, { type: 'bank' }).error, /500/);
  s.turnPts = 600;
  s = act(s, 0, { type: 'bank' });
  assert.deepEqual(s.scores, [600, 0]);
  assert.equal(s.onBoard[0], true);
  assert.equal(s.turn, 1);
  assert.equal(s.turnPts, 0);
  // With the entry rule off, any amount banks.
  let t = rolled([5, 2, 3], { entry: false });
  t = act(t, 0, { type: 'keep', dice: [0] });
  t = act(t, 0, { type: 'bank' });
  assert.equal(t.scores[0], 50);
});

test('hot dice: setting aside all six lets you roll six again', () => {
  let s = rolled([1, 1, 1, 5, 5, 1], { turnPts: 0 });
  s = act(s, 0, { type: 'keep', dice: [0, 1, 2, 3, 4, 5] });
  assert.equal(s.turnPts, 2100);                 // four 1s (2000) + two 5s (100)
  assert.equal(s.diceLeft, 6);
  assert.equal(s.hot, true);
  // Last two dice both scoring is hot dice too.
  let t = rolled([5, 1], { turnPts: 300, diceLeft: 2 });
  t = act(t, 0, { type: 'keep', dice: [1, 0] });
  assert.equal(t.turnPts, 450);
  assert.equal(t.diceLeft, 6);
});

test('a roll with nothing scoring busts and loses the turn points', () => {
  let found = 0;
  for (let seed = 1; seed < 200 && !found; seed++) {
    const s = R.createGame(2, { seed });
    Object.assign(s, { diceLeft: 2, turnPts: 700, kept: [1, 1, 1, 1] });
    const t = act(s, 0, { type: 'roll' });
    if (t.last.type !== 'bust') continue;
    found++;
    assert.equal(R.hasScore(t.last.dice), false);
    assert.equal(t.last.lost, 700);
    assert.deepEqual(t.scores, [0, 0]);
    assert.equal(t.turn, 1);
    assert.equal(t.diceLeft, 6);
    assert.equal(t.turns[0], 1);
  }
  assert.ok(found);
});

test('reaching the target gives everyone else one last turn', () => {
  let s = R.createGame(3, { target: 2000, seed: 4 });
  Object.assign(s, { turn: 1, scores: [1500, 1800, 100], onBoard: [true, true, true], turnPts: 300 });
  s = act(s, 1, { type: 'bank' });
  assert.equal(s.finalFrom, 1);
  assert.equal(s.turn, 2);
  s.turnPts = 2500; s = act(s, 2, { type: 'bank' });  // seat 2 overtakes
  assert.equal(s.turn, 0);
  s.turnPts = 100; s = act(s, 0, { type: 'bank' });
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [2]);
  assert.deepEqual(s.result.ranking.map((r) => [r.seat, r.place]), [[2, 1], [1, 2], [0, 3]]);
  // Solo: the game ends as soon as you reach the target.
  let solo = R.createGame(1, { target: 2000, seed: 5 });
  Object.assign(solo, { scores: [1900], onBoard: [true], turnPts: 150, turns: [7] });
  solo = act(solo, 0, { type: 'bank' });
  assert.equal(solo.phase, 'over');
  assert.deepEqual(solo.result.winners, [0]);
  assert.match(solo.result.title, /2000 in 8 turns/);
});

test('input is not mutated and the view hides the seed', () => {
  const s = R.createGame(2, { seed: 9 });
  const copy = structuredClone(s);
  act(s, 0, { type: 'roll' });
  R.applyAction(s, 0, { type: 'resign' });
  assert.deepEqual(s, copy);
  const v = R.viewFor(s);
  assert.equal(v.seed, undefined);
  assert.equal(v.moves, 0);
  assert.equal(R.applyAction(s, 0, { type: 'teleport' }).ok, false);
  assert.equal(R.applyAction(s, 0, null).ok, false);
});

test('resigning: skipped seat, last one standing wins, solo resign ends with no winner', () => {
  let s = R.createGame(3, { seed: 3 });
  s = act(s, 1, { type: 'resign' });
  assert.equal(s.turn, 0);
  s = act(s, 0, { type: 'resign' });                 // resigning on your turn passes it on
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [2]);
  assert.equal(s.result.ranking.find((r) => r.seat === 2).place, 1);
  assert.equal(s.result.ranking.length, 3);
  assert.equal(R.applyAction(s, 2, { type: 'roll' }).ok, false);
  let t = R.createGame(3, { seed: 3 });
  t = act(t, 0, { type: 'resign' });
  assert.equal(t.turn, 1);
  assert.equal(R.applyAction(t, 0, { type: 'roll' }).ok, false);
  let solo = act(R.createGame(1, { seed: 1 }), 0, { type: 'resign' });
  assert.equal(solo.phase, 'over');
  assert.deepEqual(solo.result.winners, []);
  assert.equal(solo.result.ranking.length, 1);
});

function play(players, levels, seed, target = 2000) {
  let s = R.createGame(players, { target, seed, entry: seed % 3 !== 0 });
  let n = 0;
  while (s.phase !== 'over') {
    const seat = s.turn;
    const a = chooseAction(R.viewFor(s), seat, levels[seat]);
    s = ok(R.applyAction(s, seat, a));
    assert.equal(s.moves, n + 1);
    assert.ok(++n < 20000, 'game too long');
  }
  return s;
}

test('bots finish games at every player count', () => {
  for (let g = 0; g < 24; g++) {
    const players = 1 + (g % 6);
    const levels = Array.from({ length: players }, (_, i) => ((g + i) % 2 ? 'easy' : 'normal'));
    const s = play(players, levels, 1000 + g);
    const r = s.result;
    assert.equal(r.ranking.length, players);
    assert.ok(r.winners.length >= 1);
    for (const w of r.winners) assert.equal(r.ranking.find((x) => x.seat === w).place, 1);
    assert.ok(s.scores.some((x) => x >= 2000));
  }
});

test('Normal beats Easy more often than not', () => {
  let normal = 0, easy = 0;
  for (let g = 0; g < 200; g++) {
    const levels = g % 2 ? ['easy', 'normal'] : ['normal', 'easy'];
    const s = play(2, levels, 5000 + g, 10000);
    for (const w of s.result.winners) levels[w] === 'normal' ? normal++ : easy++;
  }
  assert.ok(normal >= 0.55 * (normal + easy), `normal ${normal}, easy ${easy}`);
});
