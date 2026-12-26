import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction, expected } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
// `seat` has rolled `dice` with these tiles open.
function rolled(dice, open, { players = 2, seat = 0, rounds = 1, tiles = 9 } = {}) {
  const s = R.createGame(players, { seed: 1, rounds, tiles });
  Object.assign(s, { turn: seat, phase: 'shut', dice: dice.slice(), open: open.slice() });
  return s;
}

test('combinations that add up to the roll', () => {
  assert.deepEqual(R.combos([1, 2, 3, 4, 5, 6, 7, 8, 9], 6), [[1, 2, 3], [1, 5], [2, 4], [6]]);
  assert.deepEqual(R.combos([2, 9], 7), []);
  assert.deepEqual(R.combos([3, 4], 7), [[3, 4]]);
  assert.equal(R.boxSum(9), 45);
  assert.equal(R.boxSum(12), 78);
  assert.ok(R.oneDieAllowed([1, 5, 6]));
  assert.ok(!R.oneDieAllowed([1, 7]));
});

test('shutting tiles: must be open, distinct, and add up to the roll', () => {
  let s = rolled([4, 5], [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.match(R.applyAction(s, 0, { type: 'shut', tiles: [9, 1] }).error, /add up to 9/);
  assert.match(R.applyAction(s, 0, { type: 'shut', tiles: [4, 4, 1] }).error, /open tiles/);
  assert.match(R.applyAction(s, 0, { type: 'shut', tiles: [10] }).error, /open tiles/);
  assert.match(R.applyAction(s, 0, { type: 'roll' }).error, /Shut tiles/);
  assert.match(R.applyAction(s, 1, { type: 'shut', tiles: [9] }).error, /not your turn/);
  s = act(s, 0, { type: 'shut', tiles: [6, 2, 1] });
  assert.deepEqual(s.open, [3, 4, 5, 7, 8, 9]);
  assert.equal(s.phase, 'roll');
  assert.match(R.applyAction(s, 0, { type: 'shut', tiles: [9] }).error, /Roll/);
  // One die only once 7, 8 and 9 are shut.
  assert.match(R.applyAction(s, 0, { type: 'roll', dice: 1 }).error, /7 up/);
  assert.equal(R.applyAction(s, 0, { type: 'roll', dice: 3 }).ok, false);
  const t = Object.assign(structuredClone(s), { open: [3, 4, 5] });
  const u = act(t, 0, { type: 'roll', dice: 1 });
  assert.equal(u.last.dice?.length ?? u.last.dice, 1);
});

test('no matching tiles ends the turn and scores what is open', () => {
  // Search seeds for a roll that can't be used with only tile 1 open (any two-dice roll).
  const s = R.createGame(2, { seed: 3 });
  s.open = [1];
  const t = act(s, 0, { type: 'roll', dice: 2 });
  assert.equal(t.last.type, 'stuck');
  assert.equal(t.scores[0][0], 1);
  assert.equal(t.turn, 1);
  assert.deepEqual(t.open, [1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test('shutting the box scores 0 and ends the round; anyone yet to play scores a full box', () => {
  let s = rolled([1, 2], [3], { players: 3, rounds: 2 });
  s = act(s, 0, { type: 'shut', tiles: [3] });
  assert.equal(s.last.shutBox, true);
  assert.deepEqual(s.scores[0], [0, 45, 45]);
  assert.deepEqual(s.shutBy, [0, null]);
  assert.equal(s.round, 2);
  assert.equal(s.turn, 1);                       // the first player moves on a seat
  assert.deepEqual(s.totals, [0, 45, 45]);
  // Last round: someone who already played keeps their score.
  s.scores[1][1] = 10;
  s = Object.assign(s, { turn: 2, phase: 'shut', dice: [6, 6], open: [12 - 3, 3] });
  s = act(s, 2, { type: 'shut', tiles: [3, 9] });
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.scores[1], [45, 10, 0]);
  assert.deepEqual(s.totals, [45, 55, 45]);
  assert.deepEqual(s.result.winners.sort(), [0, 2]);
  assert.equal(s.result.draw, false);
  assert.deepEqual(s.result.ranking.map((r) => r.place), [1, 1, 3]);
});

test('input is not mutated, views hide the seed, junk is refused', () => {
  const s = R.createGame(2, { seed: 7 });
  const copy = structuredClone(s);
  act(s, 0, { type: 'roll' });
  act(s, 1, { type: 'resign' });
  assert.deepEqual(s, copy);
  assert.equal(R.viewFor(s).seed, undefined);
  assert.equal(R.viewFor(s).moves, 0);
  assert.equal(R.applyAction(s, 0, { type: 'teleport' }).ok, false);
  assert.equal(R.applyAction(s, 1, { type: 'roll' }).ok, false);
  assert.throws(() => R.createGame(2, { tiles: 10 }));
});

test('resigning skips the seat; the last player left wins; solo resign ends the game', () => {
  let s = R.createGame(3, { seed: 2 });
  s = act(s, 0, { type: 'resign' });
  assert.equal(s.turn, 1);
  assert.equal(R.applyAction(s, 0, { type: 'roll' }).ok, false);
  s = act(s, 2, { type: 'resign' });
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [1]);
  assert.equal(s.result.ranking.length, 3);
  assert.equal(s.result.ranking[0].seat, 1);
  const solo = act(R.createGame(1, { seed: 2 }), 0, { type: 'resign' });
  assert.equal(solo.phase, 'over');
  assert.deepEqual(solo.result.winners, []);
});

test('the Normal bot plays the best set by exact expectation', () => {
  assert.equal(expected([]), 0);
  // Tile 1 alone: roll one die, a 1 in 6 chance to shut it. Tile 7 alone: two dice make 7 one time in 6.
  assert.ok(Math.abs(expected([1]) - 5 / 6) < 1e-9);
  assert.ok(Math.abs(expected([7]) - 35 / 6) < 1e-9);
  // A 7 with 1..9 open: Normal never prefers a combination with a worse expectation than [7].
  const v = rolled([3, 4], [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const a = chooseAction(R.viewFor(v), 0, 'normal');
  const left = (c) => v.open.filter((x) => !c.includes(x));
  for (const c of R.combos(v.open, 7)) assert.ok(expected(left(a.tiles)) <= expected(left(c)) + 1e-9);
  assert.deepEqual(chooseAction(R.viewFor(v), 0, 'easy').tiles, [1, 2, 4]);
});

function play(players, levels, seed, opts = {}) {
  let s = R.createGame(players, { seed, ...opts });
  let n = 0;
  while (s.phase !== 'over') {
    const seat = s.turn;
    const a = chooseAction(R.viewFor(s), seat, levels[seat]);
    assert.ok(R.legalActions(s, seat).some((l) => JSON.stringify(l) === JSON.stringify(a)), `legal: ${JSON.stringify(a)}`);
    s = ok(R.applyAction(s, seat, a));
    assert.equal(s.moves, n + 1);
    assert.ok(++n < 5000);
  }
  return s;
}

test('bots finish games at every player count, tile set and length', () => {
  for (let g = 0; g < 24; g++) {
    const players = 1 + (g % 4);
    const levels = Array.from({ length: players }, (_, i) => ((g + i) % 2 ? 'easy' : 'normal'));
    const s = play(players, levels, 300 + g, { rounds: [1, 3, 5][g % 3], tiles: g % 2 ? 12 : 9 });
    assert.equal(s.result.ranking.length, players);
    assert.ok(s.result.winners.length >= 1);
    for (const w of s.result.winners) assert.equal(s.result.ranking.find((x) => x.seat === w).place, 1);
    for (const row of s.scores) for (const x of row) assert.ok(x === null || (x >= 0 && x <= R.boxSum(s.max)));
  }
});

test('Normal beats Easy more often than not', () => {
  let normal = 0, easy = 0;
  for (let g = 0; g < 300; g++) {
    const levels = g % 2 ? ['easy', 'normal'] : ['normal', 'easy'];
    const s = play(2, levels, 9000 + g, { rounds: 3 });
    if (s.result.winners.length === 1) levels[s.result.winners[0]] === 'normal' ? normal++ : easy++;
  }
  assert.ok(normal >= 0.55 * (normal + easy), `normal ${normal}, easy ${easy}`);
});
