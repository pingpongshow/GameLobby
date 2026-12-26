import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import game from './index.js';
import { chooseAction, analyse, sureMove } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const idx = (s, r, c) => r * s.cols + c;
const at = (s, i) => ({ r: Math.floor(i / s.cols), c: i % s.cols });

// A hand-made solo field: mines at the given cells, first reveal already done elsewhere.
function fixed(mines, { rows = 5, cols = 5, players = 1 } = {}) {
  const s = R.createGame(players, { seed: 1 });
  Object.assign(s, { rows, cols, mines: mines.length, layout: Array(rows * cols).fill(0), startedAt: 0,
    boards: Array.from({ length: players }, () => Array(rows * cols).fill(R.HIDDEN)), revealed: Array(players).fill(0) });
  for (const i of mines) s.layout[i] = 1;
  return s;
}

function runBots(n, levels, size = 'beginner', cap = 40000) {
  let s = game.setup(n, { size });
  let steps = 0;
  while (!game.isOver(s)) {
    const seat = game.currentSeat(s);
    assert.notEqual(seat, null);
    const a = game.bot(s, seat, levels[seat]);
    s = ok(game.applyAction(s, seat, a));
    assert.ok(++steps < cap, 'game finished within the step cap');
  }
  return s;
}

test('setup: sizes, solo has no mines until the first tap, race opens the centre for everyone', () => {
  const solo = R.createGame(1, { size: 'intermediate' });
  assert.equal(solo.rows * solo.cols, 256);
  assert.equal(solo.mines, 40);
  assert.equal(solo.layout, null);
  assert.equal(solo.revealed[0], 0);
  assert.equal(R.createGame(1, { size: 'nonsense' }).size, 'beginner');
  const ex = R.createGame(3, { size: 'expert', seed: 42 });
  assert.equal(ex.layout.reduce((a, b) => a + b, 0), 99);
  const centre = idx(ex, 8, 15);
  assert.equal(ex.boards[0][centre], 0, 'the centre is a blank');
  assert.ok(ex.revealed[0] > 1);
  assert.deepEqual(ex.boards[1], ex.boards[0]);
  assert.deepEqual(ex.boards[2], ex.boards[0]);
  assert.throws(() => R.createGame(5));
  // Same seed, same field.
  assert.deepEqual(R.createGame(2, { seed: 7 }).layout, R.createGame(2, { seed: 7 }).layout);
});

test('solo: the first reveal is safe and opens an area; the clock starts then', () => {
  for (let seed = 1; seed < 40; seed++) {
    const s0 = R.createGame(1, { seed, size: 'expert' });
    const s = ok(R.applyAction(s0, 0, { type: 'reveal', r: 0, c: 0 }, 5000));
    assert.equal(s.boards[0][0], 0);
    assert.ok(s.revealed[0] >= 4);
    assert.equal(s.startedAt, 5000);
    assert.equal(s.phase, 'play');
  }
});

test('numbers, flood fill, flags, chord and illegal moves', () => {
  // 5x5, mines at (0,0) and (4,4).
  let s = fixed([0, 24]);
  s = ok(R.applyAction(s, 0, { type: 'reveal', r: 2, c: 2 }));
  assert.equal(s.revealed[0], 23);
  assert.equal(s.boards[0][idx(s, 0, 1)], 1);
  assert.equal(s.boards[0][idx(s, 1, 1)], 1);
  assert.equal(s.boards[0][idx(s, 2, 2)], 0);
  assert.equal(s.boards[0][0], R.HIDDEN);
  assert.equal(s.phase, 'over', 'everything but the two mines opened: cleared');
  assert.deepEqual(s.result.winners, [0]);
  assert.match(s.result.title, /Cleared in/);

  s = fixed([0, 1, 24]);
  s = ok(R.applyAction(s, 0, { type: 'reveal', r: 1, c: 1 }));
  assert.equal(s.boards[0][idx(s, 1, 1)], 2);
  assert.equal(s.revealed[0], 1);
  for (const [a, why] of [
    [{ type: 'reveal', r: 1, c: 1 }, 'already open'],
    [{ type: 'reveal', r: 9, c: 0 }, 'off the board'],
    [{ type: 'reveal', r: 1.5, c: 0 }, 'not a cell'],
    [{ type: 'chord', r: 1, c: 1 }, 'flags missing'],
    [{ type: 'chord', r: 0, c: 4 }, 'not a number'],
    [{ type: 'flag', r: 1, c: 1 }, 'open cell'],
    [{ type: 'ready' }, 'solo'],
    [{ type: 'dance' }, 'unknown'],
    [null, 'junk'],
  ]) assert.equal(R.applyAction(s, 0, a).ok, false, why);
  assert.equal(R.applyAction(s, 1, { type: 'think' }).ok, false, 'no such seat');
  s = ok(R.applyAction(s, 0, { type: 'flag', r: 0, c: 0 }));
  assert.equal(R.applyAction(s, 0, { type: 'reveal', r: 0, c: 0 }).ok, false, 'flagged cells cannot be opened');
  assert.equal(s.boards[0][0], R.FLAG);
  s = ok(R.applyAction(s, 0, { type: 'flag', r: 0, c: 1 }));
  // Chord around (1,1): two flags, so (0,2),(1,0),(1,2),(2,0),(2,1),(2,2) open.
  s = ok(R.applyAction(s, 0, { type: 'chord', r: 1, c: 1 }));
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [0]);
  // Unflag toggles back.
  let t = fixed([0, 24]);
  t = ok(R.applyAction(t, 0, { type: 'flag', r: 3, c: 3 }));
  t = ok(R.applyAction(t, 0, { type: 'flag', r: 3, c: 3 }));
  assert.equal(t.boards[0][idx(t, 3, 3)], R.HIDDEN);
});

test('solo: a mine ends the game; a wrong flag can set one off through a chord', () => {
  let s = fixed([0, 24]);
  s = ok(R.applyAction(s, 0, { type: 'reveal', r: 0, c: 0 }));
  assert.equal(s.phase, 'over');
  assert.equal(s.boards[0][0], R.BOOM);
  assert.deepEqual(s.result.winners, []);
  assert.match(s.result.title, /^Boom! 0 of 23/);
  assert.equal(R.applyAction(s, 0, { type: 'reveal', r: 1, c: 1 }).ok, false, 'over');
  const v = R.viewFor(s, 0);
  assert.deepEqual(v.mineCells, [0, 24], 'mines are shown at the end');
  assert.equal(v.mines, 2);

  s = fixed([0, 1, 24]);
  s = ok(R.applyAction(s, 0, { type: 'reveal', r: 1, c: 1 }));
  s = ok(R.applyAction(s, 0, { type: 'flag', r: 0, c: 0 }));
  s = ok(R.applyAction(s, 0, { type: 'flag', r: 1, c: 0 })); // wrong: (0,1) is the mine
  s = ok(R.applyAction(s, 0, { type: 'chord', r: 1, c: 1 }));
  assert.equal(s.phase, 'over');
  assert.equal(s.boards[0][1], R.BOOM);
  assert.equal(s.last.boom, true);
});

test('race: out on a mine, ranking by cells, first to clear wins and ends it', () => {
  let s = fixed([0, 24], { players: 3 });
  s.startedAt = 1000;
  s = ok(R.applyAction(s, 1, { type: 'reveal', r: 0, c: 0 }, 2000)); // seat 1 is out
  assert.equal(s.status[1], 'out');
  assert.equal(s.phase, 'play');
  assert.equal(R.applyAction(s, 1, { type: 'reveal', r: 3, c: 3 }).ok, false, 'out players cannot move');
  s = ok(R.applyAction(s, 2, { type: 'reveal', r: 0, c: 1 }, 3000));
  assert.equal(s.revealed[2], 1);
  s = ok(R.applyAction(s, 0, { type: 'reveal', r: 2, c: 2 }, 61000));
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [0]);
  assert.deepEqual(s.result.ranking.map((x) => [x.seat, x.place]), [[0, 1], [2, 2], [1, 3]]);
  assert.equal(s.result.ranking[0].detail, 'Cleared in 1:00');
  assert.match(s.result.ranking[2].detail, /^Hit a mine · 0\/23/);
});

test('race: everyone out ends the game with no winner; ties share a place', () => {
  let s = fixed([0, 24], { players: 2 });
  s = ok(R.applyAction(s, 0, { type: 'reveal', r: 0, c: 0 }));
  s = ok(R.applyAction(s, 1, { type: 'reveal', r: 4, c: 4 }));
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, []);
  assert.deepEqual(s.result.ranking.map((x) => x.place), [1, 1]);
});

test('resign: solo gives up; in a race the seat drops out and places last', () => {
  let s = ok(R.applyAction(R.createGame(1, { seed: 3 }), 0, { type: 'reveal', r: 4, c: 4 }));
  s = ok(R.applyAction(s, 0, { type: 'resign' }));
  assert.equal(s.phase, 'over');
  assert.match(s.result.title, /^Given up/);

  let r = R.createGame(3, { seed: 3 });
  r = ok(R.applyAction(r, 0, { type: 'resign' }));
  assert.equal(r.phase, 'play');
  assert.equal(R.applyAction(r, 0, { type: 'resign' }).ok, false);
  r = ok(R.applyAction(r, 1, { type: 'resign' }));
  assert.equal(r.phase, 'play', 'one player still racing');
  r = ok(R.applyAction(r, 2, { type: 'resign' }));
  assert.equal(r.phase, 'over');
  const last = R.createGame(2, { seed: 3 });
  const q = ok(R.applyAction(last, 1, { type: 'resign' }));
  const q2 = ok(R.applyAction(q, 0, { type: 'think' }));
  assert.equal(q2.phase, 'play');
  const res = R.scoreGame({ ...q2, endedAt: Date.now() });
  assert.equal(res.ranking.at(-1).seat, 1);
});

test('turn rotation: bots in turn, people who move freely are skipped', () => {
  let s = R.createGame(3, { seed: 9 });
  assert.equal(R.currentSeat(s), 0);
  s = ok(R.applyAction(s, 0, { type: 'think' }));
  assert.equal(R.currentSeat(s), 1);
  s = ok(R.applyAction(s, 1, { type: 'think' }));
  assert.equal(R.currentSeat(s), 2);
  s = ok(R.applyAction(s, 2, { type: 'think' }));
  assert.equal(R.currentSeat(s), 0);
  // Seat 0's browser says a person is there: it is never the current seat again.
  s = ok(R.applyAction(s, 0, { type: 'ready' }));
  assert.equal(R.currentSeat(s), 1);
  assert.equal(R.applyAction(s, 0, { type: 'ready' }).ok, false);
  s = ok(R.applyAction(s, 1, { type: 'think' }));
  s = ok(R.applyAction(s, 2, { type: 'think' }));
  assert.equal(R.currentSeat(s), 1);
  // Seat 2 moves out of turn: only a person can do that, so it is skipped too.
  s = ok(R.applyAction(s, 2, { type: 'think' }));
  assert.equal(s.free[2], true);
  assert.equal(R.currentSeat(s), 1);
  s = ok(R.applyAction(s, 1, { type: 'resign' }));
  assert.equal(R.currentSeat(s), null, 'only people left: nobody to schedule');
  assert.equal(s.phase, 'play');
  // Solo is always seat 0.
  assert.equal(R.currentSeat(R.createGame(1)), 0);
});

test('applyAction never mutates its input', () => {
  const s = R.createGame(2, { seed: 11 });
  const copy = structuredClone(s);
  for (const a of [{ type: 'reveal', r: 0, c: 0 }, { type: 'flag', r: 0, c: 0 }, { type: 'resign' }, { type: 'ready' }, { type: 'think' }]) {
    R.applyAction(s, 1, a);
    assert.deepEqual(s, copy);
  }
  const solo = R.createGame(1, { seed: 11 });
  const c2 = structuredClone(solo);
  R.applyAction(solo, 0, { type: 'reveal', r: 4, c: 4 });
  assert.deepEqual(solo, c2);
});

test('views hide the mines, the seed and other boards while the race runs', () => {
  const s = R.createGame(3, { seed: 5, size: 'intermediate' });
  for (const seat of [0, 1, 2, -1]) {
    const v = R.viewFor(s, seat);
    const json = JSON.stringify(v);
    assert.equal(v.seed, undefined);
    assert.equal(v.layout, undefined);
    assert.equal(v.mines, 40, 'only the count');
    assert.ok(!json.includes('"layout"'));
    assert.equal(v.mineCells, undefined, 'mine positions only after the game');
    assert.ok(!v.cells || v.cells.every((x) => x >= -2), 'hidden cells carry no number');
    if (seat >= 0) {
      assert.equal(v.boards, null, 'players see only their own board');
      assert.equal(v.cells.length, 256);
    } else {
      assert.equal(v.boards.length, 3, 'spectators see every board');
    }
    assert.equal(v.progress.length, 3);
  }
  // Another player's last move does not say where it was.
  const t = ok(R.applyAction(s, 1, { type: 'reveal', r: 0, c: 0 }));
  assert.equal(R.viewFor(t, 0).last.r, undefined);
  assert.equal(R.viewFor(t, 1).last.r, 0);
  // Solo before the first tap: nothing is laid yet.
  const solo = R.viewFor(R.createGame(1), 0);
  assert.ok(solo.cells.every((x) => x === R.HIDDEN));
});

test('bot: deductions (single-cell and subset rules) and a sure move', () => {
  const H = R.HIDDEN;
  const v = { rows: 2, cols: 3, mines: 1, phase: 'play', cells: [H, H, H, 1, 1, 1], players: 1, progress: [{ status: 'racing' }] };
  // Constraints: {0,1}=1, {0,1,2}=1, {1,2}=1 -> 0 and 2 ... subset: {0,1} in {0,1,2} -> 2 safe; {1,2} in {0,1,2} -> 0 safe.
  const a = analyse(v);
  assert.ok(a.safe.has(0) && a.safe.has(2));
  assert.ok(a.mine.has(1));
  assert.ok(!analyse(v, { subsets: false }).safe.size, 'single-cell rules alone are stuck here');
  const sure = sureMove(v);
  assert.ok(sure.type === 'reveal' && sure.r === 0 && [0, 2].includes(sure.c));
  const pick = chooseAction(v, 0, 'normal');
  assert.ok(pick.type === 'reveal' && pick.r === 0 && [0, 2].includes(pick.c));
  // Not racing: a harmless think.
  assert.deepEqual(chooseAction({ ...v, phase: 'over' }, 0, 'normal'), { type: 'think' });
  assert.deepEqual(chooseAction(null, 0, 'easy'), { type: 'think' });
});

test('bots finish 24 games at every size and player count with legal moves only', () => {
  const sizes = ['beginner', 'intermediate', 'beginner', 'expert'];
  let g = 0;
  for (const n of [1, 2, 3, 4]) {
    for (let k = 0; k < 6; k++, g++) {
      const levels = Array.from({ length: n }, (_, i) => ((i + k) % 2 ? 'easy' : 'normal'));
      const s = runBots(n, levels, sizes[(n + k) % sizes.length]);
      const r = game.result(s);
      assert.equal(r.ranking.length, n);
      assert.deepEqual(r.ranking.map((x) => x.seat).sort(), [...Array(n).keys()]);
      assert.equal(Math.min(...r.ranking.map((x) => x.place)), 1);
      for (const w of r.winners) assert.equal(r.ranking.find((x) => x.seat === w).place, 1);
      assert.ok(r.winners.length <= 1);
    }
  }
  assert.equal(g, 24);
});

test('Normal beats Easy in a beginner race more often than not', () => {
  let normal = 0, easy = 0;
  for (let g = 0; g < 60; g++) {
    const levels = g % 2 ? ['normal', 'easy'] : ['easy', 'normal'];
    const s = runBots(2, levels);
    const w = game.result(s).winners[0];
    if (w === undefined) continue;
    if (levels[w] === 'normal') normal++; else easy++;
  }
  assert.ok(normal > easy * 1.3, `normal ${normal} vs easy ${easy}`);
});

test('the bot plays from the view and the turn-timer move is safe', () => {
  let s = R.createGame(1, { seed: 21, size: 'intermediate' });
  s = ok(game.applyAction(s, 0, { type: 'reveal', r: 8, c: 8 }));
  for (let i = 0; i < 20 && !game.isOver(s); i++) {
    const a = game.autoAction(s, 0);
    s = ok(game.applyAction(s, 0, a));
    if (a.type === 'reveal') assert.notEqual(s.status[0], 'out', 'auto moves never hit a mine');
  }
});
