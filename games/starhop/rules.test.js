import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';
import game from './index.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const at = (q, r) => R.CELLS.findIndex((c) => c.q === q && c.r === r);
const empty = (players = 2) => { const s = R.createGame(players); s.board = s.board.map(() => -1); return s; };
const count = (s, seat) => s.board.filter((v) => v === seat).length;

test('board: 121 holes, six points of 10, starting positions', () => {
  assert.equal(R.CELLS.length, 121);
  assert.deepEqual(R.POINT_CELLS.map((l) => l.length), [10, 10, 10, 10, 10, 10]);
  assert.equal(R.CELLS.filter((c) => c.point === -1).length, 61);
  for (const n of [2, 3, 4, 5, 6]) {
    const s = R.createGame(n);
    for (let i = 0; i < n; i++) {
      assert.equal(count(s, i), 10);
      assert.equal(s.target[i], (s.home[i] + 3) % 6);
      assert.ok(R.POINT_CELLS[s.home[i]].every((c) => s.board[c] === i));
    }
  }
  assert.deepEqual(R.createGame(3).target.map((k) => R.createGame(3).home.includes(k)), [false, false, false], '3 players aim at empty points');
  assert.throws(() => R.createGame(1));
});

test('steps and hop chains; the server finds the route', () => {
  const s = empty();
  const a = at(0, 0);
  s.board[a] = 0;
  s.board[at(1, 0)] = 1;      // east neighbour, opponent
  s.board[at(3, 0)] = 0;      // a second marble to hop over after the first landing at (2,0)
  s.turn = 0;
  const d = R.destinations(s, a);
  assert.deepEqual(d.get(at(0, 1)), [a, at(0, 1)]);           // plain step
  assert.deepEqual(d.get(at(2, 0)), [a, at(2, 0)]);           // single hop
  assert.deepEqual(d.get(at(4, 0)), [a, at(2, 0), at(4, 0)]); // chained hop
  assert.ok(!d.has(at(1, 0)), 'cannot land on a marble');
  const t = ok(R.applyAction(s, 0, { type: 'move', from: a, to: at(4, 0) }));
  assert.equal(t.board[at(4, 0)], 0);
  assert.equal(t.board[a], -1);
  assert.equal(t.board[at(1, 0)], 1, 'hopped marbles are not captured');
  assert.equal(t.last.hop, true);
  assert.deepEqual(t.last.path, [a, at(2, 0), at(4, 0)]);
  assert.equal(t.turn, 1);
  assert.equal(t.moves, 1);
  // A jump over two marbles in a row, or a hop over a gap, is not allowed.
  const u = empty();
  u.board[a] = 0; u.board[at(1, 0)] = 1; u.board[at(2, 0)] = 1; u.board[at(-3, 0)] = 1;
  assert.ok(!R.destinations(u, a).has(at(3, 0)));
  assert.ok(!R.destinations(u, a).has(at(-2, 0)));
});

test('moves may only end in the centre, your start point or your target; target marbles stay in', () => {
  const s = empty(2); // seat 0 home 0 (bottom), target 3; points 1, 2, 4, 5 are off limits
  const side = R.POINT_CELLS[1];
  // A hexagon hole next to point 1.
  const edge = R.CELLS.findIndex((c, i) => c.point === -1 && R.NEIGHBOURS[i].some((n) => side.includes(n)));
  s.board[edge] = 0;
  const into = R.NEIGHBOURS[edge].find((n) => side.includes(n));
  assert.ok(!R.destinations(s, edge).has(into));
  assert.equal(R.applyAction(s, 0, { type: 'move', from: edge, to: into }).ok, false);
  // In the target point, a marble may move about but not leave.
  const t = empty(2);
  const inT = R.POINT_CELLS[3].find((i) => R.NEIGHBOURS[i].some((n) => n >= 0 && R.CELLS[n].point === -1));
  t.board[inT] = 0;
  const d = [...R.destinations(t, inT).keys()];
  assert.ok(d.length > 0);
  assert.ok(d.every((i) => R.CELLS[i].point === 3));
});

test('illegal actions are rejected and the input is never mutated', () => {
  const s = R.createGame(2);
  const before = structuredClone(s);
  const m = R.legalActions(s, 0)[0];
  assert.match(R.applyAction(s, 1, m).error, /not your turn/);
  assert.match(R.applyAction(s, 0, { type: 'move', from: R.POINT_CELLS[3][0], to: 60 }).error, /not your marble/);
  assert.match(R.applyAction(s, 0, { type: 'move', from: m.from, to: R.POINT_CELLS[3][0] }).error, /cannot reach/);
  assert.equal(R.applyAction(s, 0, { type: 'move', from: 'x', to: 3 }).ok, false);
  assert.equal(R.applyAction(s, 0, { type: 'fly' }).ok, false);
  assert.equal(R.applyAction(s, 0, null).ok, false);
  ok(R.applyAction(s, 0, m));
  ok(R.applyAction(s, 1, { type: 'resign' }));
  assert.deepEqual(s, before);
});

test('winning: fill the target; up to two squatters left in it do not stop you', () => {
  const s = empty(2);
  const tgt = R.POINT_CELLS[3];
  const last = tgt[tgt.length - 1];
  tgt.slice(0, 9).forEach((i) => { s.board[i] = 0; });
  const from = R.NEIGHBOURS[last].find((n) => n >= 0 && s.board[n] === -1 && R.CELLS[n].point === -1);
  s.board[from] = 0;
  s.board[R.POINT_CELLS[0][0]] = 1;
  const t = ok(R.applyAction(s, 0, { type: 'move', from, to: last }));
  assert.equal(t.phase, 'over');
  assert.deepEqual(t.result.winners, [0]);
  assert.equal(t.result.ranking[0].seat, 0);
  assert.equal(t.result.ranking[1].place, 2);
  // Squatters: seat 1 never moved two marbles out of its start (= seat 0's target).
  const u = empty(2);
  tgt.forEach((i, k) => { u.board[i] = k < 2 ? 1 : 0; });
  assert.equal(R.hasWon(u, 0), true);
  tgt.forEach((i, k) => { u.board[i] = k < 3 ? 1 : 0; });
  assert.equal(R.hasWon(u, 0), false, 'three squatters: at least 8 must be yours');
  assert.equal(R.hasWon(R.createGame(2), 0), false, 'a target full of opponents is not a win');
});

test('round limit ends the game; ranking by distance still to go', () => {
  let s = R.createGame(2, { maxRounds: 30 });
  assert.equal(s.maxTurns, 60);
  s.turns = 59;
  // Seat 0 makes a forward step; then the limit is reached.
  const m = R.legalMoves(s, 0).sort((a, b) => R.TO_POINT[3][a.to] - R.TO_POINT[3][b.to])[0];
  s = ok(R.applyAction(s, 0, { type: 'move', from: m.from, to: m.to }));
  assert.equal(s.phase, 'over');
  assert.equal(s.result.reason, 'limit');
  assert.ok(R.distanceLeft(s, 0) < R.distanceLeft(s, 1));
  assert.deepEqual(s.result.winners, [0]);
  assert.deepEqual(s.result.ranking.map((r) => r.place), [1, 2]);
  assert.equal(R.createGame(2, { maxRounds: 7 }).maxRounds, R.DEFAULT_ROUNDS, 'unknown limits fall back to the default');
});

test('resign: 2 players ends the game; with more, the marbles leave and play goes on', () => {
  const s = R.createGame(2);
  const t = ok(R.applyAction(s, 1, { type: 'resign' }));
  assert.equal(t.phase, 'over');
  assert.deepEqual(t.result.winners, [0]);
  assert.equal(t.result.ranking[1].resigned, true);
  const u = ok(R.applyAction(R.createGame(4), 0, { type: 'resign' }));
  assert.equal(u.phase, 'play');
  assert.equal(count(u, 0), 0);
  assert.equal(u.turn, 1);
  assert.equal(R.applyAction(u, 0, { type: 'resign' }).ok, false);
  let v = u;
  v = ok(R.applyAction(v, 2, { type: 'resign' }));
  v = ok(R.applyAction(v, 3, { type: 'resign' }));
  assert.equal(v.phase, 'over');
  assert.deepEqual(v.result.winners, [1]);
  assert.deepEqual(v.result.ranking.map((r) => [r.seat, r.place]), [[1, 1], [3, 2], [2, 3], [0, 4]]);
  assert.equal(R.applyAction(v, 1, { type: 'resign' }).ok, false);
});

test('a player with no legal move is skipped', () => {
  const s = empty(2);
  // Seat 1: one marble boxed in at the tip of its target point by seat 0 marbles that cannot be hopped (walls beyond).
  const tip = R.TIPS[0]; // seat 1's target point is 0
  s.board[tip] = 1;
  for (const n of R.NEIGHBOURS[tip]) if (n >= 0) s.board[n] = 0;
  for (const n of R.NEIGHBOURS[tip]) if (n >= 0) for (const m of R.NEIGHBOURS[n]) if (m >= 0 && s.board[m] === -1) s.board[m] = 0;
  s.board[at(0, 0)] = 0;
  assert.equal(R.legalMoves({ ...s, turn: 1 }, 1).length, 0);
  const t = ok(R.applyAction(s, 0, { type: 'move', from: at(0, 0), to: at(1, -1) }));
  assert.deepEqual(t.passes, [1]);
  assert.equal(t.turn, 0);
});

test('the view is the full public state and has a moves counter', () => {
  const s = R.createGame(3);
  const v = game.view(s, -1);
  assert.equal(v.moves, 0);
  assert.equal(v.seed, undefined);
  assert.deepEqual(game.view(s, 1).board, s.board);
});

test('bots play 24 complete games at every player count with only legal moves', () => {
  for (let g = 0; g < 24; g++) {
    const n = [2, 3, 4, 6][g % 4];
    let s = game.setup(n, { maxRounds: g % 3 ? 150 : 30 });
    const levels = [...Array(n)].map((_, i) => ((i + g) % 2 ? 'easy' : 'normal'));
    let steps = 0;
    while (!game.isOver(s)) {
      const seat = game.currentSeat(s);
      const a = game.bot(s, seat, levels[seat]);
      assert.ok(R.legalActions(s, seat).some((x) => x.from === a.from && x.to === a.to), 'bot move is legal');
      const moves = s.moves;
      s = ok(game.applyAction(s, seat, a));
      assert.equal(s.moves, moves + 1);
      for (let i = 0; i < n; i++) assert.equal(count(s, i), 10);
      assert.ok(++steps < 6 * 150 + 10);
    }
    const res = game.result(s);
    assert.equal(res.ranking.length, n);
    assert.deepEqual(res.ranking.map((r) => r.seat).sort(), [...Array(n).keys()]);
    assert.ok(res.winners.length >= 1);
    assert.ok(res.winners.every((w) => res.ranking.find((r) => r.seat === w).place === 1));
  }
});

test('normal beats easy more often than not', () => {
  let normal = 0;
  const N = 12;
  for (let g = 0; g < N; g++) {
    let s = R.createGame(2);
    const levels = g % 2 ? ['easy', 'normal'] : ['normal', 'easy'];
    while (s.phase !== 'over') s = ok(R.applyAction(s, s.turn, chooseAction(s, s.turn, levels[s.turn])));
    if (s.result.winners.length === 1 && levels[s.result.winners[0]] === 'normal') normal++;
  }
  assert.ok(normal >= 9, `normal won ${normal} of ${N}`);
});
