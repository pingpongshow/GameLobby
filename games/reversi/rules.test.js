import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };

test('setup: four centre discs, Black (seat 0) has 4 opening moves', () => {
  const s = R.createGame(2);
  assert.equal(R.count(s.board, 0), 2);
  assert.equal(R.count(s.board, 1), 2);
  assert.deepEqual(R.legalMoves(s.board, 0).map(String).sort(), ['2,3', '3,2', '4,5', '5,4']);
  assert.throws(() => R.createGame(3));
});

test('placing flips the outflanked line and passes the turn', () => {
  const s = ok(R.applyAction(R.createGame(2), 0, { type: 'place', r: 2, c: 3 }));
  assert.equal(R.count(s.board, 0), 4);
  assert.equal(R.count(s.board, 1), 1);
  assert.deepEqual(s.last.flips, [[3, 3]]);
  assert.equal(s.turn, 1);
  assert.equal(s.moves, 1);
});

test('illegal placements are refused and change nothing', () => {
  const s = R.createGame(2);
  assert.match(R.applyAction(s, 0, { type: 'place', r: 0, c: 0 }).error, /outflank/);
  assert.match(R.applyAction(s, 0, { type: 'place', r: 3, c: 3 }).error, /outflank/);
  assert.match(R.applyAction(s, 1, { type: 'place', r: 2, c: 4 }).error, /not your turn/);
  assert.equal(R.applyAction(s, 0, { type: 'place', r: 'x', c: 1 }).ok, false);
  assert.equal(R.applyAction(s, 0, { type: 'teleport' }).ok, false);
  assert.equal(s.moves, 0);
});

test('a player with no move passes; neither can move ends the game', () => {
  // Row 0: B W W _ ...; everything else empty. Black plays (0,3) and White has nothing left.
  const s = R.createGame(2);
  s.board = Array(64).fill(0);
  s.board[0] = 1; s.board[1] = 2; s.board[2] = 2;
  const t = ok(R.applyAction(s, 0, { type: 'place', r: 0, c: 3 }));
  assert.equal(t.phase, 'over');
  assert.deepEqual(t.result.winners, [0]);
  assert.equal(t.result.scores[0], 4);
  // Pass: White can't move but Black still can.
  const p = R.createGame(2);
  p.board = Array(64).fill(0);
  p.board[R.idx(0, 0)] = 1; p.board[R.idx(0, 1)] = 2; p.board[R.idx(0, 2)] = 2;
  p.board[R.idx(7, 7)] = 1; p.board[R.idx(7, 6)] = 2;
  const q = ok(R.applyAction(p, 0, { type: 'place', r: 0, c: 3 }));
  assert.equal(q.phase, 'play');
  assert.equal(q.turn, 0);
  assert.equal(q.last.passed, 1);
});

test('resigning loses at once', () => {
  const s = ok(R.applyAction(R.createGame(2), 1, { type: 'resign' }));
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [0]);
});

test('bots play whole games; normal beats easy most of the time', () => {
  let normalWins = 0;
  for (let g = 0; g < 6; g++) {
    let s = R.createGame(2);
    const levels = g % 2 ? ['easy', 'normal'] : ['normal', 'easy'];
    while (s.phase !== 'over') s = ok(R.applyAction(s, s.turn, chooseAction(s, s.turn, levels[s.turn])));
    assert.equal(R.count(s.board, 0) + R.count(s.board, 1) <= 64, true);
    if (s.result.winners.length === 1 && levels[s.result.winners[0]] === 'normal') normalWins++;
  }
  assert.ok(normalWins >= 4, `normal won ${normalWins} of 6`);
});
