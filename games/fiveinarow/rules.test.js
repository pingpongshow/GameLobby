import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import game from './index.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const put = (s, seat, r, c) => R.applyAction(s, seat, { type: 'place', r, c });

// Play a list of [r, c] alternately from Black.
function playSeq(s, seq) {
  for (const [r, c] of seq) s = ok(put(s, s.turn, r, c));
  return s;
}

test('setup: empty board, Black first, size option', () => {
  const s = R.createGame(2);
  assert.equal(s.size, 15);
  assert.equal(s.board.length, 225);
  assert.equal(s.turn, 0);
  assert.equal(R.createGame(2, { size: 19 }).board.length, 361);
  assert.equal(R.createGame(2, { size: 7 }).size, 15);
  assert.throws(() => R.createGame(3));
});

test('five in a row wins, in every direction, with the line recorded', () => {
  // Row
  let s = playSeq(R.createGame(2), [[7, 3], [0, 0], [7, 4], [0, 2], [7, 5], [0, 4], [7, 6], [0, 6]]);
  assert.equal(s.phase, 'play');
  s = ok(put(s, 0, 7, 7));
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [0]);
  assert.equal(s.result.reason, 'five');
  assert.deepEqual(s.line, [[7, 3], [7, 4], [7, 5], [7, 6], [7, 7]]);
  assert.deepEqual(s.result.ranking.map((x) => [x.seat, x.place]), [[0, 1], [1, 2]]);
  // Column for White, filling the middle last
  s = playSeq(R.createGame(2), [[0, 0], [2, 9], [0, 2], [3, 9], [0, 4], [5, 9], [0, 6], [6, 9], [14, 14], [4, 9]]);
  assert.deepEqual(s.result.winners, [1]);
  assert.equal(s.line.length, 5);
  // Both diagonals
  s = playSeq(R.createGame(2), [[0, 0], [0, 14], [1, 1], [1, 14], [2, 2], [2, 14], [3, 3], [3, 14], [4, 4]]);
  assert.deepEqual(s.result.winners, [0]);
  s = playSeq(R.createGame(2), [[4, 10], [0, 0], [5, 9], [0, 2], [6, 8], [0, 4], [7, 7], [0, 6], [8, 6]]);
  assert.deepEqual(s.result.winners, [0]);
  // Four is not enough; a line broken by the edge does not wrap around.
  s = playSeq(R.createGame(2), [[0, 12], [5, 5], [0, 13], [6, 6], [0, 14], [8, 8], [1, 0], [9, 9], [1, 1]]);
  assert.equal(s.phase, 'play');
});

test('overlines: six wins by default, not with "exactly five"', () => {
  const seq = [[7, 1], [0, 0], [7, 2], [0, 2], [7, 4], [0, 4], [7, 5], [0, 6], [7, 6], [0, 8]];
  let s = playSeq(R.createGame(2), seq);
  assert.equal(s.phase, 'play'); // 1 2 _ 4 5 6: a gap
  s = ok(put(s, 0, 7, 3));
  assert.equal(s.phase, 'over');
  assert.equal(s.line.length, 6);
  let x = playSeq(R.createGame(2, { exact: true }), seq);
  x = ok(put(x, 0, 7, 3));
  assert.equal(x.phase, 'play');
  // Exactly five still wins.
  let y = playSeq(R.createGame(2, { exact: true }), [[3, 1], [0, 0], [3, 2], [0, 2], [3, 3], [0, 4], [3, 4], [0, 6]]);
  y = ok(put(y, 0, 3, 5));
  assert.deepEqual(y.result.winners, [0]);
  // ...and an exact five in one direction wins even if the stone also makes an overline elsewhere.
  let z = playSeq(R.createGame(2, { exact: true }), [
    [5, 0], [14, 0], [5, 1], [14, 2], [5, 2], [14, 4], [5, 4], [14, 6], [5, 5], [14, 8], [5, 6], [14, 10], // row 5: 0-2, 4-6
    [1, 3], [14, 12], [2, 3], [13, 13], [3, 3], [13, 11], [4, 3], [13, 9]]); // column 3: rows 1-4
  z = ok(put(z, 0, 5, 3));
  assert.deepEqual(z.result.winners, [0]);
  assert.equal(z.line.length, 5);
});

test('full board is a draw', () => {
  // Fill a board with a pattern that never makes five: rows of BBWWBBWW..., shifted by two each row.
  const s = R.createGame(2);
  const n = s.size;
  const colour = (r, c) => ((c + 2 * r) >> 1) & 1;
  s.board = s.board.map((_, i) => colour(Math.floor(i / n), i % n) + 1);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) assert.equal(R.winningLine(s.board, n, r, c, false), null, `${r},${c}`);
  // Clear one point that Black (to move) can fill without winning.
  const last = s.board.findIndex((v) => v === 1);
  s.board[last] = 0;
  s.turn = 0;
  const t = ok(put(s, 0, Math.floor(last / n), last % n));
  assert.equal(t.phase, 'over');
  assert.equal(t.result.draw, true);
  assert.equal(t.result.reason, 'full');
  assert.deepEqual(t.result.winners, [0, 1]);
  assert.ok(t.result.ranking.every((x) => x.place === 1));
});

test('illegal moves are refused and the input is not mutated', () => {
  const s = ok(put(R.createGame(2), 0, 7, 7));
  const before = JSON.stringify(s);
  assert.match(put(s, 0, 0, 0).error, /not your turn/);
  assert.match(put(s, 1, 7, 7).error, /taken/);
  assert.match(put(s, 1, 15, 0).error, /Bad point/);
  assert.match(put(s, 1, -1, 0).error, /Bad point/);
  assert.match(put(s, 1, 1.5, 0).error, /Bad point/);
  assert.equal(R.applyAction(s, 1, { type: 'move' }).ok, false);
  assert.equal(R.applyAction(s, 1, undefined).ok, false);
  assert.equal(R.applyAction(s, 2, { type: 'place', r: 0, c: 0 }).ok, false);
  ok(put(s, 1, 0, 0));
  assert.equal(JSON.stringify(s), before);
  assert.equal(s.moves, 1);
});

test('resign from either seat, even off-turn; nothing after the end', () => {
  const s = ok(R.applyAction(R.createGame(2), 1, { type: 'resign' }));
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [0]);
  assert.equal(s.result.ranking[1].detail, 'resigned');
  assert.equal(s.moves, 1);
  assert.equal(game.currentSeat(s), null);
  assert.equal(put(s, 0, 7, 7).ok, false);
  assert.equal(R.applyAction(s, 0, { type: 'resign' }).ok, false);
});

test('views: same for everyone, carry the move counter', () => {
  const s = ok(put(game.setup(2, { size: 15, exact: false, turnSeconds: 0 }), 0, 7, 7));
  const v = game.view(s, -1);
  assert.equal(v.moves, 1);
  assert.deepEqual(game.view(s, 0), v);
  assert.deepEqual(v.last, { seat: 0, type: 'place', r: 7, c: 7 });
});

test('normal bot wins, blocks a five, and takes an open four', () => {
  // Black has four in a row open at both ends: Black to move wins.
  let s = playSeq(R.createGame(2), [[7, 3], [0, 0], [7, 4], [0, 2], [7, 5], [0, 4], [7, 6], [0, 6]]);
  const a = chooseAction(s, 0, 'normal');
  assert.ok(a.r === 7 && (a.c === 2 || a.c === 7));
  // White to move must block Black's closed four.
  s = playSeq(R.createGame(2), [[7, 3], [7, 2], [7, 4], [0, 2], [7, 5], [0, 4], [7, 6]]);
  assert.deepEqual(chooseAction(s, 1, 'normal'), { type: 'place', r: 7, c: 7 });
  // Black has an open three; makes it an open four rather than anything else.
  s = playSeq(R.createGame(2), [[7, 4], [0, 0], [7, 5], [0, 14], [7, 6], [14, 0]]);
  const b = chooseAction(s, 0, 'normal');
  assert.equal(b.r, 7);
  assert.ok([3, 7, 2, 8].includes(b.c));
  // The bot answers on an empty 19x19 board and when it is not its turn returns null.
  const e = R.createGame(2, { size: 19 });
  assert.deepEqual(chooseAction(e, 0, 'normal'), { type: 'place', r: 9, c: 9 });
  assert.equal(chooseAction(e, 1, 'normal'), null);
});

test('normal answers quickly', () => {
  let s = R.createGame(2);
  for (let i = 0; i < 16 && s.phase === 'play'; i++) {
    const t = Date.now();
    const a = chooseAction(game.view(s, s.turn), s.turn, 'normal');
    assert.ok(Date.now() - t < 600, 'too slow');
    s = ok(R.applyAction(s, s.turn, a));
  }
});

function playGame(levels, opts, budget) {
  let s = game.setup(2, opts);
  let steps = 0;
  while (!game.isOver(s)) {
    assert.ok(++steps <= s.size * s.size, 'game too long');
    const seat = game.currentSeat(s);
    const before = s.moves;
    const a = budget ? chooseAction(game.view(s, seat), seat, levels[seat], Math.random, budget) : game.bot(s, seat, levels[seat]);
    assert.ok(a && a.type === 'place' && !s.board[a.r * s.size + a.c], `illegal bot action ${JSON.stringify(a)}`);
    s = ok(game.applyAction(s, seat, a));
    assert.equal(s.moves, before + 1);
  }
  const res = game.result(s);
  assert.equal(res.ranking.length, 2);
  assert.deepEqual(res.ranking.map((r) => r.seat).sort(), [0, 1]);
  assert.ok(res.winners.every((w) => res.ranking.find((r) => r.seat === w).place === 1));
  return s;
}

test('bots play 20 complete games (easy and normal mixed, both sizes), always legal', () => {
  const combos = [['easy', 'easy'], ['easy', 'normal'], ['normal', 'easy'], ['normal', 'normal']];
  for (let g = 0; g < 20; g++) playGame(combos[g % 4], { size: g % 5 === 4 ? 19 : 15, exact: g % 3 === 0 }, g % 4 === 3 ? 20 : 30);
});

test('normal beats easy most of the time', () => {
  let normal = 0;
  const N = 10;
  for (let g = 0; g < N; g++) {
    const levels = g % 2 ? ['easy', 'normal'] : ['normal', 'easy'];
    const s = playGame(levels, {}, 40);
    if (s.result.winners.length === 1 && levels[s.result.winners[0]] === 'normal') normal++;
  }
  assert.ok(normal >= 7, `normal won ${normal} of ${N}`);
});
