import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import game from './index.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const mv = (s, seat, r, c) => R.applyAction(s, seat, { type: 'move', r, c });
const wall = (s, seat, o, r, c) => R.applyAction(s, seat, { type: 'wall', o, r, c });
const sortCells = (a) => a.map(({ r, c }) => `${r},${c}`).sort();

test('setup: pawns in the middle of their edges, walls shared out, options', () => {
  const s = R.createGame(2);
  assert.equal(s.n, 9);
  assert.deepEqual(s.pawns, [{ r: 8, c: 4 }, { r: 0, c: 4 }]);
  assert.deepEqual(s.goals, ['N', 'S']);
  assert.deepEqual(s.wallsLeft, [10, 10]);
  const f = R.createGame(4);
  assert.deepEqual(f.pawns, [{ r: 8, c: 4 }, { r: 4, c: 0 }, { r: 0, c: 4 }, { r: 4, c: 8 }]);
  assert.deepEqual(f.goals, ['N', 'E', 'S', 'W']);
  assert.deepEqual(f.wallsLeft, [5, 5, 5, 5]);
  const short = R.createGame(2, { size: 7 });
  assert.equal(short.n, 7);
  assert.deepEqual(short.pawns, [{ r: 6, c: 3 }, { r: 0, c: 3 }]);
  assert.deepEqual(short.wallsLeft, [6, 6]);
  assert.deepEqual(R.createGame(4, { size: 7 }).wallsLeft, [3, 3, 3, 3]);
  assert.deepEqual(R.createGame(3).wallsLeft, [6, 6, 6]);
  assert.throws(() => R.createGame(1));
  assert.throws(() => R.createGame(5));
  assert.equal(game.setup(2, { size: 7, turnSeconds: 0 }).n, 7);
});

test('pawn moves: one step, not through walls or off the board', () => {
  let s = R.createGame(2);
  assert.deepEqual(sortCells(R.moveTargets(s, 0)), ['7,4', '8,3', '8,5']);
  assert.match(mv(s, 0, 6, 4).error, /cannot move/);
  assert.match(mv(s, 0, 7, 3).error, /cannot move/); // diagonal
  assert.match(mv(s, 1, 1, 4).error, /not your turn/);
  s = ok(wall(s, 0, 'h', 7, 3)); // between rows 7 and 8 under columns 3-4
  assert.deepEqual(sortCells(R.moveTargets(s, 1)), ['0,3', '0,5', '1,4']);
  s = ok(mv(s, 1, 1, 4));
  // Seat 0 is now walled from going up from (8,4).
  assert.deepEqual(sortCells(R.moveTargets(s, 0)), ['8,3', '8,5']);
  const g = R.wallGrid(s);
  assert.equal(R.canStep(g, 8, 4, -1, 0), false);
  assert.equal(R.canStep(g, 8, 3, -1, 0), false);
  assert.equal(R.canStep(g, 8, 5, -1, 0), true);
  assert.equal(R.canStep(g, 8, 4, 0, 1), true);
});

test('jumping: straight over, diagonal when blocked behind', () => {
  let s = R.createGame(2);
  s.pawns = [{ r: 5, c: 4 }, { r: 4, c: 4 }];
  assert.deepEqual(sortCells(R.moveTargets(s, 0)), ['3,4', '5,3', '5,5', '6,4']);
  // Wall behind the other pawn: diagonals instead.
  s.walls.push({ o: 'h', r: 3, c: 4, seat: 1 });
  assert.deepEqual(sortCells(R.moveTargets(s, 0)), ['4,3', '4,5', '5,3', '5,5', '6,4']);
  // A wall beside the other pawn removes that diagonal.
  s.walls.push({ o: 'v', r: 4, c: 4, seat: 1 }); // between columns 4 and 5, rows 4-5
  assert.deepEqual(sortCells(R.moveTargets(s, 0)), ['4,3', '5,3', '6,4']);
  // Edge behind: pawn on the top row.
  const e = R.createGame(2);
  e.pawns = [{ r: 1, c: 2 }, { r: 0, c: 2 }];
  assert.deepEqual(sortCells(R.moveTargets(e, 0)), ['0,1', '0,3', '1,1', '1,3', '2,2']);
  // Another pawn behind (4 players): diagonals.
  const f = R.createGame(4);
  f.pawns = [{ r: 6, c: 4 }, { r: 5, c: 4 }, { r: 4, c: 4 }, { r: 0, c: 0 }];
  assert.deepEqual(sortCells(R.moveTargets(f, 0)), ['5,3', '5,5', '6,3', '6,5', '7,4']);
  // A jump is applied as a normal move.
  s = R.createGame(2);
  s.pawns = [{ r: 5, c: 4 }, { r: 4, c: 4 }];
  const t = ok(mv(s, 0, 3, 4));
  assert.deepEqual(t.pawns[0], { r: 3, c: 4 });
});

test('walls: no overlap, no crossing, on the board, and never sealing a pawn in', () => {
  let s = ok(wall(R.createGame(2), 0, 'h', 3, 3));
  assert.equal(s.wallsLeft[0], 9);
  assert.deepEqual(s.walls, [{ o: 'h', r: 3, c: 3, seat: 0 }]);
  assert.match(wall(s, 1, 'h', 3, 3).error, /overlapping or crossing/);
  assert.match(wall(s, 1, 'h', 3, 2).error, /overlapping/);
  assert.match(wall(s, 1, 'h', 3, 4).error, /overlapping/);
  assert.match(wall(s, 1, 'v', 3, 3).error, /crossing/);
  assert.match(wall(s, 1, 'h', 8, 0).error, /grooves/);
  assert.match(wall(s, 1, 'x', 1, 1).error, /grooves/);
  assert.match(wall(s, 1, 'h', 1.5, 1).error, /grooves/);
  s = ok(wall(s, 1, 'h', 3, 5)); // touching end to end is fine
  s = ok(wall(s, 0, 'v', 2, 3));  // T-junction (not crossing) is fine
  // Sealing: box seat 1 (at 0,4) in with walls under row 0 and a side wall.
  let b = R.createGame(2);
  b.walls = [{ o: 'h', r: 0, c: 0, seat: 0 }, { o: 'h', r: 0, c: 2, seat: 0 }, { o: 'h', r: 0, c: 4, seat: 0 }, { o: 'h', r: 0, c: 6, seat: 0 }];
  // Only column 8 is open between rows 0 and 1; closing it would seal seat 1 in.
  assert.match(wall(b, 0, 'v', 0, 7).error, /cut a pawn off/);
  assert.equal(R.legalWalls(b, 0).some((w) => w.o === 'v' && w.r === 0 && w.c === 7), false);
  // A wall that leaves a way round is fine.
  ok(wall(b, 0, 'v', 1, 7));
  // Out of walls.
  const z = R.createGame(2);
  z.wallsLeft[0] = 0;
  assert.match(wall(z, 0, 'h', 3, 3).error, /no walls left/);
  assert.equal(R.legalActions(z, 0).every((a) => a.type === 'move'), true);
});

test('reaching the goal wins; ranking by steps still needed', () => {
  let s = R.createGame(2);
  s.pawns = [{ r: 1, c: 4 }, { r: 3, c: 0 }];
  s = ok(mv(s, 0, 0, 4));
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [0]);
  assert.equal(s.result.reason, 'goal');
  assert.deepEqual(s.result.ranking.map((x) => [x.seat, x.place, x.score]), [[0, 1, 0], [1, 2, 5]]);
  assert.equal(game.currentSeat(s), null);
  assert.equal(mv(s, 1, 4, 0).ok, false);
  // Four players: the others ranked by distance, ties share a place.
  let f = R.createGame(4);
  f.pawns = [{ r: 1, c: 4 }, { r: 4, c: 5 }, { r: 3, c: 0 }, { r: 2, c: 5 }];
  f = ok(mv(f, 0, 0, 4));
  assert.deepEqual(f.result.ranking.map((x) => [x.seat, x.place, x.score]), [[0, 1, 0], [1, 2, 3], [2, 3, 5], [3, 3, 5]]);
  assert.deepEqual(f.result.winners, [0]);
});

test('turn limit: closest pawn wins, a tie is shared', () => {
  let s = R.createGame(2);
  s.maxTurns = 1;
  s = ok(mv(s, 0, 7, 4));
  assert.equal(s.phase, 'over');
  assert.equal(s.result.reason, 'turns');
  assert.deepEqual(s.result.winners, [0]);
  let t = R.createGame(2);
  t.maxTurns = 2;
  t = ok(mv(ok(mv(t, 0, 7, 4)), 1, 1, 4));
  assert.deepEqual(t.result.winners, [0, 1]);
  assert.equal(t.result.draw, true);
  assert.ok(t.result.ranking.every((x) => x.place === 1));
});

test('illegal actions are refused and the input is never mutated', () => {
  const s = ok(mv(R.createGame(2), 0, 7, 4));
  const before = JSON.stringify(s);
  assert.equal(R.applyAction(s, 1, null).ok, false);
  assert.equal(R.applyAction(s, 1, { type: 'fly' }).ok, false);
  assert.equal(R.applyAction(s, 5, { type: 'move', r: 1, c: 4 }).ok, false);
  assert.equal(R.applyAction(s, 1, { type: 'move', r: '1', c: 4 }).ok, false);
  assert.equal(mv(s, 1, 0, 4).ok, false);
  ok(mv(s, 1, 1, 4));
  ok(wall(s, 1, 'v', 4, 4));
  ok(R.applyAction(s, 0, { type: 'resign' }));
  assert.equal(JSON.stringify(s), before);
  assert.equal(s.moves, 1);
});

test('resign: two players ends the game; four players removes the pawn and plays on', () => {
  const s = ok(R.applyAction(R.createGame(2), 1, { type: 'resign' }));
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [0]);
  assert.equal(s.result.ranking[1].detail, 'resigned');
  assert.equal(s.result.ranking[1].place, 2);
  assert.equal(R.applyAction(s, 0, { type: 'resign' }).ok, false);
  let f = R.createGame(4);
  f = ok(R.applyAction(f, 0, { type: 'resign' })); // on turn
  assert.equal(f.phase, 'play');
  assert.equal(f.pawns[0], null);
  assert.equal(f.turn, 1);
  assert.equal(f.moves, 1);
  f = ok(R.applyAction(f, 2, { type: 'resign' })); // off turn
  assert.equal(f.turn, 1);
  assert.match(mv(f, 2, 1, 4).error, /resigned/);
  f = ok(mv(f, 1, 4, 1));
  assert.equal(f.turn, 3); // skips resigned seats
  f = ok(R.applyAction(f, 1, { type: 'resign' }));
  assert.equal(f.phase, 'over');
  assert.deepEqual(f.result.winners, [3]);
  assert.deepEqual(f.result.ranking.map((x) => [x.seat, x.place]), [[3, 1], [1, 2], [2, 3], [0, 4]]);
});

test('views carry the move counter and hide nothing (no secrets in this game)', () => {
  const s = ok(mv(game.setup(2, { size: 9 }), 0, 7, 4));
  const v = game.view(s, -1);
  assert.equal(v.moves, 1);
  assert.deepEqual(game.view(s, 0), v);
  assert.deepEqual(v.last, { seat: 0, type: 'move', from: { r: 8, c: 4 }, to: { r: 7, c: 4 } });
  assert.ok(!('seed' in v));
});

test('bots: normal steps to the goal when one step away, blocks a runner, auto steps along the path', () => {
  const s = R.createGame(2);
  s.pawns = [{ r: 1, c: 0 }, { r: 7, c: 8 }];
  assert.deepEqual(chooseAction(s, 0, 'normal'), { type: 'move', r: 0, c: 0 });
  // Seat 1 is one step from winning and seat 0 is far: seat 0 must wall it off.
  const t = R.createGame(2);
  t.pawns = [{ r: 8, c: 0 }, { r: 7, c: 6 }];
  const a = chooseAction(t, 0, 'normal');
  assert.equal(a.type, 'wall');
  assert.ok(R.distances(ok(R.applyAction(t, 0, a)))[1] > 1);
  assert.deepEqual(chooseAction(R.createGame(2), 0, 'auto'), { type: 'move', r: 7, c: 4 });
  assert.equal(chooseAction(R.createGame(2), 1, 'normal'), null);
  assert.deepEqual(game.autoAction(R.createGame(2), 0), { type: 'move', r: 7, c: 4 });
});

test('normal answers within the time cap', () => {
  let s = R.createGame(4);
  for (let i = 0; i < 24 && s.phase === 'play'; i++) {
    const t = Date.now();
    const a = chooseAction(game.view(s, s.turn), s.turn, 'normal');
    assert.ok(Date.now() - t < 700, 'too slow');
    s = ok(R.applyAction(s, s.turn, a));
  }
});

function playGame(players, levels, opts, budget = 60) {
  let s = game.setup(players, opts);
  let steps = 0;
  while (!game.isOver(s)) {
    assert.ok(++steps <= s.maxTurns + 5, 'game too long');
    const seat = game.currentSeat(s);
    const before = s.moves;
    const v = game.view(s, seat);
    const a = chooseAction(v, seat, levels[seat], Math.random, budget);
    const legal = R.legalActions(s, seat);
    assert.ok(legal.some((x) => JSON.stringify(x) === JSON.stringify(a)), `illegal bot action ${JSON.stringify(a)}`);
    s = ok(game.applyAction(s, seat, a));
    assert.equal(s.moves, before + 1);
  }
  const res = game.result(s);
  assert.equal(res.ranking.length, players);
  assert.deepEqual(res.ranking.map((r) => r.seat).sort(), [...Array(players).keys()]);
  assert.ok(res.winners.length >= 1);
  assert.ok(res.winners.every((w) => res.ranking.find((r) => r.seat === w).place === 1));
  assert.ok(res.ranking.every((r, i) => r.place >= 1 && (i === 0 || r.place >= res.ranking[i - 1].place)));
  return s;
}

test('bots play 20 complete games (easy and normal mixed, 2-4 players, both boards), always legal', () => {
  for (let g = 0; g < 20; g++) {
    const players = [2, 4, 2, 3][g % 4];
    const levels = Array.from({ length: players }, (_, i) => ((i + g) % 2 ? 'easy' : 'normal'));
    playGame(players, levels, { size: g % 3 === 0 ? 7 : 9 });
  }
});

test('normal beats easy most of the time (2 players)', () => {
  let normal = 0;
  const N = 12;
  for (let g = 0; g < N; g++) {
    const levels = g % 2 ? ['easy', 'normal'] : ['normal', 'easy'];
    const s = playGame(2, levels, { size: g % 3 === 2 ? 7 : 9 });
    if (s.result.winners.length === 1 && levels[s.result.winners[0]] === 'normal') normal++;
  }
  assert.ok(normal >= 8, `normal won ${normal} of ${N}`);
});
