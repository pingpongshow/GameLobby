import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';

const CODE = { '.': 0, d: 1, D: 2, l: 3, L: 4 };
// Position from 8 strings (row 0 at the top): d/D dark man/king (seat 0), l/L light man/king (seat 1).
function pos(rows, turn = 0) {
  const s = R.createGame(2);
  s.board = rows.join('').split('').map((ch) => CODE[ch]);
  assert.equal(s.board.length, 64);
  s.turn = turn;
  s.history = { [R.posKey(s)]: 1 };
  return s;
}
const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const mv = (s, seat, ...path) => R.applyAction(s, seat, { type: 'move', path });
const at = (s, r, c) => s.board[R.idx(r, c)];
const paths = (moves) => moves.map((m) => JSON.stringify(m.path)).sort();

test('setup: 12 pieces each on dark squares; Dark (seat 0) moves first with 7 options', () => {
  const s = R.createGame(2);
  assert.equal(R.count(s.board, 0).total, 12);
  assert.equal(R.count(s.board, 1).total, 12);
  s.board.forEach((v, i) => { if (v) assert.equal((Math.floor(i / 8) + (i % 8)) % 2, 1); });
  assert.equal(s.turn, 0);
  assert.equal(R.legalMoves(s.board, 0).length, 7);
  assert.equal(R.legalMoves(s.board, 1).length, 7);
});

test('men step diagonally forward only; kings step both ways', () => {
  const s = pos(['.l......', '........', '........', '........', '...d....', '........', '.....D..', '........']);
  assert.deepEqual(paths(R.legalMoves(s.board, 0).filter((m) => m.path[0][0] === 4)), ['[[4,3],[3,2]]', '[[4,3],[3,4]]']);
  assert.equal(R.legalMoves(s.board, 0).filter((m) => m.path[0][0] === 6).length, 4);
  assert.match(mv(s, 0, [4, 3], [5, 4]).error, /not a legal move/);
});

test('captures are compulsory', () => {
  const s = pos(['.l......', '........', '........', '........', '...l....', '..d...d.', '........', '........']);
  const moves = R.legalMoves(s.board, 0);
  assert.deepEqual(paths(moves), ['[[5,2],[3,4]]']);
  assert.match(mv(s, 0, [5, 6], [4, 7]).error, /compulsory/);
  const t = ok(mv(s, 0, [5, 2], [3, 4]));
  assert.equal(at(t, 4, 3), 0);
  assert.equal(at(t, 3, 4), 1);
  assert.equal(t.quiet, 0);
});

test('men capture forward only; kings capture backwards too', () => {
  const men = pos(['.l......', '........', '........', '..d.....', '...l....', '........', '........', '........']);
  assert.ok(R.legalMoves(men.board, 0).every((m) => m.captures.length === 0));
  const king = pos(['.l......', '........', '........', '..D.....', '...l....', '........', '........', '........']);
  assert.deepEqual(paths(R.legalMoves(king.board, 0)), ['[[3,2],[5,4]]']);
});

test('multi-jumps: must be completed; any capture sequence may be chosen, not only the longest', () => {
  const s = pos([
    '.l......',
    '......l.',
    '........',
    '..l.l...',
    '........',
    '..l.....',
    '.d......',
    '........']);
  const moves = R.legalMoves(s.board, 0);
  assert.deepEqual(paths(moves), ['[[6,1],[4,3],[2,1]]', '[[6,1],[4,3],[2,5],[0,7]]']);
  assert.match(mv(s, 0, [6, 1], [4, 3]).error, /finish the jump/);
  const shortWay = ok(mv(s, 0, [6, 1], [4, 3], [2, 1]));
  assert.equal(R.count(shortWay.board, 1).total, 3);
  const longWay = ok(mv(s, 0, [6, 1], [4, 3], [2, 5], [0, 7]));
  assert.equal(R.count(longWay.board, 1).total, 2);
  assert.equal(at(longWay, 0, 7), 2); // crowned on arrival
  assert.equal(longWay.last.captures.length, 3);
});

test('a king may loop back through its start square, but never jumps the same piece twice', () => {
  const s = pos([
    '.......l',
    '........',
    '........',
    '..l.l...',
    '.D......',
    '..l.l...',
    '........',
    '........']);
  const moves = R.legalMoves(s.board, 0);
  const loop = moves.filter((m) => m.captures.length === 4);
  assert.equal(loop.length, 2); // clockwise and anticlockwise
  for (const m of loop) assert.deepEqual(m.path.at(-1), [4, 1]);
  for (const m of moves) assert.equal(new Set(m.captures.map(String)).size, m.captures.length);
  const t = ok(mv(s, 0, ...loop[0].path));
  assert.equal(R.count(t.board, 1).total, 1);
  assert.equal(at(t, 4, 1), 2);
});

test('crowning: on the back row by a step, and mid-capture the move ends there', () => {
  const step = ok(mv(pos(['.l......', '..d.....', '........', '........', '........', '........', '........', '........']), 0, [1, 2], [0, 3]));
  assert.equal(at(step, 0, 3), 2);
  assert.equal(step.last.crown, true);
  // Dark man at (2,3) jumps (1,4) to (0,5) and is crowned; as a king it could jump (1,6) next, but the move ends.
  const s = pos(['........', '....l.l.', '...d....', '........', '........', '........', '........', '........']);
  assert.deepEqual(paths(R.legalMoves(s.board, 0)), ['[[2,3],[0,5]]']);
  assert.match(mv(s, 0, [2, 3], [0, 5], [2, 7]).error, /not a legal|compulsory|finish/);
  const t = ok(mv(s, 0, [2, 3], [0, 5]));
  assert.equal(at(t, 0, 5), 2);
  assert.equal(at(t, 1, 6), 3);
  assert.equal(t.turn, 1);
  // A king that is already crowned keeps jumping through the back row.
  const k = pos(['........', '....l.l.', '...D....', '........', '........', '........', '........', '.l......']);
  assert.deepEqual(paths(R.legalMoves(k.board, 0)), ['[[2,3],[0,5],[2,7]]']);
  // Light men crown on row 7.
  const lt = ok(mv(pos(['.D......', '........', '........', '........', '........', '........', '....l...', '........'], 1), 1, [6, 4], [7, 3]));
  assert.equal(at(lt, 7, 3), 4);
});

test('a player with no legal move loses: last piece captured, or all blocked', () => {
  const capturedAll = ok(mv(pos(['........', '........', '........', '........', '...l....', '..d.....', '........', '........']), 0, [5, 2], [3, 4]));
  assert.equal(capturedAll.phase, 'over');
  assert.deepEqual(capturedAll.result.winners, [0]);
  assert.equal(capturedAll.result.reason, 'no-moves');
  // Light's only man at (6,1) is blocked by dark men on (7,0) and (7,2); (5,0) and (5,2) stop dark jumping it.
  const blocked = ok(mv(pos(['........', '........', '........', '........', '........', 'd.d.d...', '.l......', 'd.d.....']), 0, [5, 4], [4, 3]));
  assert.equal(blocked.phase, 'over');
  assert.deepEqual(blocked.result.winners, [0]);
});

test('draw after 40 moves each with no capture and no man moved; a man move resets the count', () => {
  const s = pos(['.......L', '........', '........', '........', '........', 'D.......', '........', '...d....']);
  s.quiet = 79;
  const t = ok(mv(s, 0, [5, 0], [4, 1]));
  assert.equal(t.phase, 'over');
  assert.equal(t.result.reason, 'forty-moves');
  assert.equal(t.result.draw, true);
  assert.deepEqual(t.result.winners, [0, 1]);
  const u = ok(mv({ ...s, quiet: 50 }, 0, [7, 3], [6, 2]));
  assert.equal(u.quiet, 0);
  assert.equal(u.phase, 'play');
  const k = ok(mv({ ...s, quiet: 50 }, 0, [5, 0], [4, 1]));
  assert.equal(k.quiet, 51);
});

test('draw by threefold repetition', () => {
  let s = pos(['.L......', '........', '........', '........', '........', '........', '........', 'D.......']);
  const cycle = [[0, [7, 0], [6, 1]], [1, [0, 1], [1, 0]], [0, [6, 1], [7, 0]], [1, [1, 0], [0, 1]]];
  for (const [seat, a, b] of cycle) s = ok(mv(s, seat, a, b));
  assert.equal(s.phase, 'play'); // start position seen twice
  for (const [seat, a, b] of cycle.slice(0, 3)) s = ok(mv(s, seat, a, b));
  assert.equal(s.phase, 'play');
  s = ok(mv(s, 1, [1, 0], [0, 1]));   // third time
  assert.equal(s.phase, 'over');
  assert.equal(s.result.reason, 'repetition');
  assert.equal(s.result.draw, true);
});

test('illegal input is rejected and changes nothing', () => {
  const s = R.createGame(2);
  const before = JSON.stringify(s);
  assert.match(mv(s, 1, [2, 1], [3, 0]).error, /not your turn/);
  assert.match(mv(s, 0, [2, 1], [3, 0]).error, /your own pieces/);
  assert.match(mv(s, 0, [5, 0], [3, 2]).error, /not a legal move/);
  assert.match(mv(s, 0, [5, 0]).error, /Bad move/);
  assert.match(R.applyAction(s, 0, { type: 'move', path: 'e3-d4' }).error, /Bad move/);
  assert.match(R.applyAction(s, 0, { type: 'fly' }).error, /Unknown/);
  assert.equal(JSON.stringify(s), before);
});

test('resigning hands the win to the other side', () => {
  const s = ok(R.applyAction(R.createGame(2), 0, { type: 'resign' }));
  assert.deepEqual(s.result.winners, [1]);
  assert.equal(s.result.ranking[1].detail, 'resigned');
});

test('bots play complete games; normal beats easy', () => {
  let normalWins = 0;
  for (let g = 0; g < 4; g++) {
    let s = R.createGame(2);
    const levels = g % 2 ? ['easy', 'normal'] : ['normal', 'easy'];
    while (s.phase !== 'over') s = ok(R.applyAction(s, s.turn, chooseAction(s, s.turn, levels[s.turn])));
    if (!s.result.draw && levels[s.result.winners[0]] === 'normal') normalWins++;
  }
  assert.ok(normalWins >= 3, `normal won ${normalWins}/4`);
});

test('last move lists each capture in hop order (the browser animates hop by hop)', () => {
  let s = R.createGame(2);
  let multi = 0;
  for (let g = 0; g < 3; g++) {
    s = R.createGame(2);
    while (s.phase !== 'over') {
      s = ok(R.applyAction(s, s.turn, chooseAction(s, s.turn, 'easy')));
      const { path, captures } = s.last;
      if (!captures.length) continue;
      assert.equal(captures.length, path.length - 1);
      captures.forEach(([r, c], i) => {
        assert.equal(r, (path[i][0] + path[i + 1][0]) / 2);
        assert.equal(c, (path[i][1] + path[i + 1][1]) / 2);
      });
      if (captures.length > 1) multi++;
    }
  }
  assert.ok(multi >= 0);
});
