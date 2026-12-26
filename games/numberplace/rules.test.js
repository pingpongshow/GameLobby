import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import game from './index.js';
import { chooseAction, helpMove, nextDigit } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const at = (i) => ({ r: Math.floor(i / 9), c: i % 9 });
const empties = (s) => s.givens.flatMap((x, i) => (x ? [] : [i]));

// Fill seat p's grid with the answer, leaving `leave` cells empty.
function fillAll(s, p, leave = 0) {
  const cells = empties(s);
  for (const i of cells.slice(0, cells.length - leave)) s = ok(R.applyAction(s, p, { type: 'place', ...at(i), d: s.solution[i] }));
  return s;
}

function runBots(n, levels, difficulty = 'easy', cap = 30000) {
  let s = game.setup(n, { difficulty });
  let steps = 0;
  while (!game.isOver(s)) {
    const seat = game.currentSeat(s);
    assert.notEqual(seat, null);
    s = ok(game.applyAction(s, seat, game.bot(s, seat, levels[seat])));
    assert.ok(++steps < cap, 'game finished within the step cap');
  }
  return s;
}

const validGrid = (g) => R.UNITS.every((u) => new Set(u.map((i) => g[i])).size === 9 && u.every((i) => g[i] >= 1 && g[i] <= 9));

test('puzzles: unique, consistent with the solution, levels by technique, fast, repeatable from the seed', () => {
  for (const difficulty of R.LEVELS) {
    for (let seed = 1; seed <= 8; seed++) {
      const cpu = process.cpuUsage(); // processor time, so other programs running don't count
      const s = R.createGame(1, { difficulty, seed });
      const used = process.cpuUsage(cpu);
      assert.ok((used.user + used.system) / 1000 < 300, `${difficulty} generated in under 300 ms`);
      assert.ok(validGrid(s.solution));
      s.givens.forEach((g, i) => { if (g) assert.equal(g, s.solution[i]); });
      assert.equal(R.countSolutions(s.givens, 2), 1, 'exactly one solution');
      const singles = R.logicSolve(s.givens, 1).solved;
      if (difficulty === 'hard') assert.equal(singles, false, 'hard needs more than singles');
      else assert.equal(singles, true, `${difficulty} needs only singles`);
      assert.ok(R.logicSolve(s.givens, 2).solved, 'solvable by logic');
      const givens = 81 - R.toFill(s);
      if (difficulty === 'easy') assert.ok(givens >= 34, `easy has plenty of givens (${givens})`);
      assert.deepEqual(R.createGame(1, { difficulty, seed }).givens, s.givens, 'same seed, same puzzle');
    }
  }
  assert.equal(R.createGame(2, { difficulty: 'bogus' }).difficulty, 'easy');
  assert.throws(() => R.createGame(5));
});

test('hard is always hard: a slow computer or an unlucky seed never gives an easier puzzle', () => {
  const needsMore = (s) => !R.logicSolve(s.givens, 1).solved && R.logicSolve(s.givens, 2).solved;
  // Seed 8714 is unlucky: its first 60 attempts are all too easy.
  assert.ok(needsMore(R.createGame(1, { difficulty: 'hard', seed: 8714 })), 'unlucky seed');
  const normal = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => R.createGame(1, { difficulty: 'hard', seed }).givens);
  const realNow = Date.now;
  let clock = 0;
  Date.now = () => (clock += 1000); // a computer so busy that every look at the clock is a second later
  try {
    normal.forEach((givens, i) => {
      const s = R.createGame(1, { difficulty: 'hard', seed: i + 1 });
      assert.ok(needsMore(s), `seed ${i + 1} on a slow computer`);
      assert.deepEqual(s.givens, givens, 'same seed, same puzzle, however busy the computer is');
    });
  } finally { Date.now = realNow; }
});

test('solver helpers: counting, conflicts', () => {
  const s = R.createGame(1, { seed: 3 });
  const open = [...s.solution];
  open[0] = 0; open[1] = 0;
  assert.equal(R.countSolutions(open, 2), 1);
  assert.equal(R.countSolutions(Array(81).fill(0), 2), 2, 'an empty grid has many');
  const bad = [...s.solution];
  bad[1] = bad[0];
  assert.equal(R.countSolutions(bad, 2), 0);
  const grid = Array(81).fill(0);
  const i = empties(s)[0];
  const clash = R.PEERS[i].find((j) => s.givens[j]);
  grid[i] = s.givens[clash];
  assert.ok(R.conflicts(s.givens, grid).has(i));
  assert.ok(R.conflicts(s.givens, grid).has(clash));
  assert.equal(R.conflicts(s.givens, Array(81).fill(0)).size, 0);
});

test('placing, replacing, clearing, solving solo; illegal moves rejected', () => {
  let s = R.createGame(1, { seed: 5 }, 1000);
  const [a, b] = empties(s);
  const given = s.givens.findIndex((x) => x);
  for (const [act, why] of [
    [{ type: 'place', ...at(given), d: 1 }, 'given cell'],
    [{ type: 'place', ...at(a), d: 0 }, 'digit 0'],
    [{ type: 'place', ...at(a), d: 10 }, 'digit 10'],
    [{ type: 'place', ...at(a), d: '5' }, 'string digit'],
    [{ type: 'place', r: 9, c: 0, d: 1 }, 'off the grid'],
    [{ type: 'clear', ...at(a) }, 'already empty'],
    [{ type: 'ready' }, 'solo'],
    [{ type: 'pass' }, 'unknown'],
    [null, 'junk'],
  ]) assert.equal(R.applyAction(s, 0, act).ok, false, why);
  assert.equal(R.applyAction(s, 1, { type: 'think' }).ok, false, 'no such seat');
  const wrongD = s.solution[a] === 9 ? 1 : s.solution[a] + 1;
  s = ok(R.applyAction(s, 0, { type: 'place', ...at(a), d: wrongD }));
  assert.equal(s.mistakes[0], 1);
  assert.equal(R.applyAction(s, 0, { type: 'place', ...at(a), d: wrongD }).ok, false, 'same digit again');
  s = ok(R.applyAction(s, 0, { type: 'place', ...at(a), d: s.solution[a] }));
  s = ok(R.applyAction(s, 0, { type: 'clear', ...at(a) }));
  assert.equal(s.grids[0][a], 0);
  // A full grid with one wrong digit is not solved.
  s = fillAll(s, 0);
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [0]);
  assert.match(s.result.title, /^Solved in/);
  let t = R.createGame(1, { seed: 5 });
  t = fillAll(t, 0, 1);
  const lastCell = empties(t).at(-1);
  t = ok(R.applyAction(t, 0, { type: 'place', ...at(lastCell), d: t.solution[lastCell] === 9 ? 1 : t.solution[lastCell] + 1 }));
  assert.equal(t.phase, 'play', 'a wrong digit means not solved');
  t = ok(R.applyAction(t, 0, { type: 'place', ...at(lastCell), d: t.solution[lastCell] }));
  assert.equal(t.phase, 'over');
  void b;
});

test('race: first correct grid wins and ends it; others rank by correct cells; ties share', () => {
  let s = R.createGame(3, { seed: 8 }, 0);
  const cells = empties(s);
  s = ok(R.applyAction(s, 1, { type: 'place', ...at(cells[0]), d: s.solution[cells[0]] }));
  s = ok(R.applyAction(s, 1, { type: 'place', ...at(cells[1]), d: s.solution[cells[1]] }));
  s = ok(R.applyAction(s, 2, { type: 'place', ...at(cells[0]), d: s.solution[cells[0]] }));
  s = ok(R.applyAction(s, 2, { type: 'place', ...at(cells[1]), d: s.solution[cells[1]] === 9 ? 1 : s.solution[cells[1]] + 1 }));
  s = fillAll(s, 0);
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [0]);
  assert.deepEqual(s.result.ranking.map((x) => [x.seat, x.place, x.score]), [[0, 1, cells.length], [1, 2, 2], [2, 3, 1]]);
  assert.equal(R.applyAction(s, 1, { type: 'think' }).ok, false, 'over');
  let t = R.createGame(2, { seed: 8 });
  t = ok(R.applyAction(t, 0, { type: 'resign' }));
  t = ok(R.applyAction(t, 1, { type: 'resign' }));
  assert.equal(t.phase, 'over');
  assert.deepEqual(t.result.winners, []);
  assert.deepEqual(t.result.ranking.map((x) => x.place), [1, 1]);
});

test('resign: solo gives up; a racer drops out and places last, the race goes on', () => {
  let s = R.createGame(1, { seed: 2 });
  s = ok(R.applyAction(s, 0, { type: 'resign' }));
  assert.equal(s.phase, 'over');
  assert.match(s.result.title, /^Given up: 0 of/);
  let r = R.createGame(3, { seed: 2 });
  const i = empties(r)[0];
  r = ok(R.applyAction(r, 0, { type: 'place', ...at(i), d: r.solution[i] }));
  r = ok(R.applyAction(r, 0, { type: 'resign' }));
  assert.equal(r.phase, 'play');
  assert.equal(R.applyAction(r, 0, { type: 'place', ...at(i), d: 1 }).ok, false, 'out of the race');
  assert.equal(R.applyAction(r, 0, { type: 'resign' }).ok, false);
  r = fillAll(r, 2);
  assert.equal(r.result.ranking.at(-1).seat, 0, 'resigned places last despite a correct cell');
});

test('turn rotation skips people (ready or out-of-turn moves); null when only people race', () => {
  let s = R.createGame(3, { seed: 4 });
  assert.equal(R.currentSeat(s), 0);
  s = ok(R.applyAction(s, 0, { type: 'think' }));
  assert.equal(R.currentSeat(s), 1);
  s = ok(R.applyAction(s, 2, { type: 'ready' }));
  assert.equal(R.currentSeat(s), 1);
  s = ok(R.applyAction(s, 1, { type: 'think' }));
  assert.equal(R.currentSeat(s), 0);
  s = ok(R.applyAction(s, 1, { type: 'think' })); // out of turn: a person
  assert.equal(R.currentSeat(s), 0);
  s = ok(R.applyAction(s, 0, { type: 'resign' }));
  assert.equal(R.currentSeat(s), null);
  assert.equal(R.currentSeat(R.createGame(1)), 0);
});

test('applyAction never mutates its input', () => {
  const s = R.createGame(2, { seed: 6 });
  const copy = structuredClone(s);
  const i = empties(s)[0];
  for (const a of [{ type: 'place', ...at(i), d: 3 }, { type: 'resign' }, { type: 'ready' }, { type: 'think' }]) {
    R.applyAction(s, 0, a);
    assert.deepEqual(s, copy);
  }
});

test('views never carry the solution or the seed; others see only counts; check mistakes flags wrong cells', () => {
  let s = R.createGame(3, { seed: 7, check: true });
  const [a, b] = empties(s);
  s = ok(R.applyAction(s, 1, { type: 'place', ...at(a), d: s.solution[a] }));
  s = ok(R.applyAction(s, 1, { type: 'place', ...at(b), d: s.solution[b] === 9 ? 1 : s.solution[b] + 1 }));
  for (const seat of [0, 1, 2, -1]) {
    const v = R.viewFor(s, seat);
    const json = JSON.stringify(v);
    assert.equal(v.seed, undefined);
    assert.equal(v.solution, undefined);
    assert.ok(!json.includes('"solution"'));
    assert.ok(!json.includes(s.solution.join(',')));
    if (seat >= 0) assert.equal(v.grids, null, 'only your own grid');
    else assert.equal(v.grids.length, 3);
    assert.equal(v.progress[1].filled, 2);
    assert.equal(v.progress[1].correct, undefined, 'correctness of others is not shown during play');
  }
  assert.deepEqual(R.viewFor(s, 1).wrong, [b]);
  assert.deepEqual(R.viewFor(s, 0).wrong, []);
  assert.equal(R.viewFor(s, -1).wrong, undefined);
  assert.equal(R.viewFor(R.createGame(1, { seed: 7 }), 0).wrong, undefined, 'off by default');
  assert.equal(R.viewFor(s, 0).last.r, undefined, "another player's move does not say where");
});

test('bot: plays the next logical digit, fixes wrong digits, never peeks', () => {
  let s = R.createGame(1, { seed: 9, difficulty: 'hard' });
  const v = R.viewFor(s, 0);
  const nd = nextDigit(v);
  assert.equal(nd.d, s.solution[nd.i]);
  const i = empties(s)[0];
  s = ok(R.applyAction(s, 0, { type: 'place', ...at(i), d: s.solution[i] === 9 ? 1 : s.solution[i] + 1 }));
  assert.deepEqual(helpMove(R.viewFor(s, 0)), { type: 'clear', ...at(i) });
  assert.deepEqual(chooseAction(R.viewFor(s, 0), 0, 'normal'), { type: 'clear', ...at(i) });
  assert.deepEqual(chooseAction(null, 0, 'easy'), { type: 'think' });
  // The turn-timer helper fills a correct digit.
  let t = R.createGame(1, { seed: 10 });
  t = ok(game.applyAction(t, 0, game.autoAction(t, 0)));
  assert.equal(t.mistakes[0], 0);
  assert.equal(R.filled(t, 0), 1);
});

test('bots finish 24 games at every level and player count with legal moves only', () => {
  let g = 0;
  for (const n of [1, 2, 3, 4]) {
    for (let k = 0; k < 6; k++, g++) {
      const levels = Array.from({ length: n }, (_, i) => ((i + k) % 2 ? 'easy' : 'normal'));
      const s = runBots(n, levels, R.LEVELS[(n + k) % 3]);
      const r = game.result(s);
      assert.equal(r.ranking.length, n);
      assert.deepEqual(r.ranking.map((x) => x.seat).sort(), [...Array(n).keys()]);
      assert.equal(r.winners.length, 1);
      assert.equal(r.ranking.find((x) => x.seat === r.winners[0]).place, 1);
      assert.ok(R.UNITS.every((u) => new Set(u.map((i) => s.givens[i] || s.grids[r.winners[0]][i])).size === 9));
    }
  }
  assert.equal(g, 24);
});

test('Normal beats Easy in a race more often than not', () => {
  let normal = 0;
  for (let g = 0; g < 20; g++) {
    const levels = g % 2 ? ['normal', 'easy'] : ['easy', 'normal'];
    const s = runBots(2, levels);
    if (levels[game.result(s).winners[0]] === 'normal') normal++;
  }
  assert.ok(normal >= 14, `normal won ${normal} of 20`);
});
