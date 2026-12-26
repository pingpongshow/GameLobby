import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as H from './rules.js';
import game from './index.js';
import { chooseAction, distance } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const put = (s, seat, r, c) => H.applyAction(s, seat, { type: 'place', r, c });

// Play [r, c] pairs alternately, starting with whoever is to move.
function playSeq(s, seq) {
  for (const [r, c] of seq) s = ok(put(s, s.turn, r, c));
  return s;
}

test('setup: empty board, Red first, size and swap options', () => {
  const s = H.createGame(2);
  assert.equal(s.size, 11);
  assert.equal(s.board.length, 121);
  assert.equal(s.turn, 0);
  assert.equal(s.swapRule, true);
  assert.equal(H.createGame(2, { size: 9 }).board.length, 81);
  assert.equal(H.createGame(2, { size: 13 }).board.length, 169);
  assert.equal(H.createGame(2, { size: 10 }).size, 11);
  assert.equal(H.createGame(2, { swap: false }).swapRule, false);
  assert.throws(() => H.createGame(3));
});

test('neighbours: six inside, fewer on edges and corners, symmetric', () => {
  const nb = H.neighbours(11);
  assert.equal(nb[5 * 11 + 5].length, 6);
  assert.equal(nb[0].length, 2);           // acute corner
  assert.equal(nb[10].length, 3);          // obtuse corner
  assert.equal(nb[120].length, 2);
  for (let i = 0; i < 121; i++) for (const j of nb[i]) assert.ok(nb[j].includes(i));
  assert.deepEqual([...nb[5 * 11 + 5]].sort((a, b) => a - b), [4 * 11 + 5, 4 * 11 + 6, 5 * 11 + 4, 5 * 11 + 6, 6 * 11 + 4, 6 * 11 + 5]);
});

test('Red wins by joining top and bottom, with the winning path recorded', () => {
  const n = 9;
  let s = H.createGame(2, { size: n, swap: false });
  // Red goes straight down column 4, Blue plays along column 0 rows 0..7 (never connecting).
  const seq = [];
  for (let r = 0; r < n; r++) { seq.push([r, 4]); if (r < n - 1) seq.push([r, 0]); }
  s = playSeq(s, seq.slice(0, -1));
  assert.equal(s.phase, 'play');
  s = ok(put(s, 0, n - 1, 4));
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [0]);
  assert.equal(s.result.reason, 'connected');
  assert.equal(s.result.draw, false);
  assert.deepEqual(s.path, Array.from({ length: n }, (_, r) => r * n + 4));
  assert.deepEqual(s.result.ranking.map((x) => [x.seat, x.place]), [[0, 1], [1, 2]]);
});

test('Blue wins left to right along a zig-zag; the path follows hex adjacency', () => {
  const n = 9;
  const s = H.createGame(2, { size: n, swap: false });
  // Blue chain: (4,0) (4,1) (3,2) (3,3) (2,4) (2,5) (1,6) (1,7) (0,8) — each step is a neighbour (r-1, c+1) or (r, c+1).
  const blue = [[4, 0], [4, 1], [3, 2], [3, 3], [2, 4], [2, 5], [1, 6], [1, 7], [0, 8]];
  const red = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 6], [8, 7], [7, 0]];
  let t = s;
  for (let k = 0; k < blue.length; k++) {
    t = ok(put(t, 0, ...red[k]));
    t = ok(put(t, 1, ...blue[k]));
  }
  assert.equal(t.phase, 'over');
  assert.deepEqual(t.result.winners, [1]);
  assert.equal(t.path.length, 9);
  const nb = H.neighbours(n);
  for (let k = 1; k < t.path.length; k++) assert.ok(nb[t.path[k - 1]].includes(t.path[k]));
  // A chain that only touches diagonally-across cells is not connected: (r, c) and (r+1, c+1) are not neighbours.
  const b = Array(n * n).fill(0);
  for (let k = 0; k < n; k++) b[k * n + k] = 1;
  assert.equal(H.winningPath(b, n, 1), null);
  assert.equal(H.winningPath(b, n, 2), null);
});

test('swap rule: Blue may swap only right after Red\'s first stone; the stone is mirrored', () => {
  let s = ok(put(H.createGame(2), 0, 2, 7));
  assert.equal(s.canSwap, true);
  assert.ok(H.legalActions(s, 1).some((a) => a.type === 'swap'));
  assert.equal(H.applyAction(s, 0, { type: 'swap' }).ok, false);
  const sw = ok(H.applyAction(s, 1, { type: 'swap' }));
  assert.equal(sw.board[2 * 11 + 7], 0);
  assert.equal(sw.board[7 * 11 + 2], 2);
  assert.equal(sw.turn, 0);
  assert.equal(sw.swapped, true);
  assert.equal(sw.canSwap, false);
  assert.deepEqual(sw.last, { seat: 1, type: 'swap', from: { r: 2, c: 7 }, r: 7, c: 2 });
  assert.equal(sw.moves, 2);
  // After the swap, no more swapping.
  const t = ok(put(sw, 0, 5, 5));
  assert.equal(t.canSwap, false);
  assert.equal(H.applyAction(t, 1, { type: 'swap' }).ok, false);
  // Blue places instead: no later swap.
  const u = ok(put(s, 1, 5, 5));
  assert.equal(u.canSwap, false);
  assert.equal(H.applyAction(ok(put(u, 0, 0, 0)), 1, { type: 'swap' }).ok, false);
  // With the option off there is no swap.
  const v = ok(put(H.createGame(2, { swap: false }), 0, 5, 5));
  assert.equal(v.canSwap, false);
  assert.match(H.applyAction(v, 1, { type: 'swap' }).error, /swap/);
});

test('illegal moves are refused and the input is not mutated', () => {
  const s = ok(put(H.createGame(2), 0, 5, 5));
  const before = JSON.stringify(s);
  assert.match(put(s, 0, 0, 0).error, /not your turn/);
  assert.match(put(s, 1, 5, 5).error, /taken/);
  assert.match(put(s, 1, 11, 0).error, /Bad cell/);
  assert.match(put(s, 1, -1, 0).error, /Bad cell/);
  assert.match(put(s, 1, 0.5, 0).error, /Bad cell/);
  assert.equal(H.applyAction(s, 1, { type: 'move' }).ok, false);
  assert.equal(H.applyAction(s, 1, null).ok, false);
  assert.equal(H.applyAction(s, 2, { type: 'place', r: 0, c: 0 }).ok, false);
  ok(H.applyAction(s, 1, { type: 'swap' }));
  ok(put(s, 1, 0, 0));
  assert.equal(JSON.stringify(s), before);
  assert.equal(s.moves, 1);
});

test('resign from either seat, even off-turn; nothing after the end', () => {
  const s = ok(H.applyAction(H.createGame(2), 1, { type: 'resign' }));
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [0]);
  assert.equal(s.result.ranking[1].detail, 'resigned');
  assert.equal(s.result.ranking[1].place, 2);
  assert.equal(s.moves, 1);
  assert.equal(game.currentSeat(s), null);
  assert.equal(put(s, 0, 5, 5).ok, false);
  assert.equal(H.applyAction(s, 0, { type: 'resign' }).ok, false);
});

test('views: same for everyone, carry the move counter', () => {
  const s = ok(put(game.setup(2, { size: 11, swap: true, turnSeconds: 0 }), 0, 3, 3));
  const v = game.view(s, -1);
  assert.equal(v.moves, 1);
  assert.deepEqual(game.view(s, 0), v);
  assert.deepEqual(game.view(s, 1), v);
  assert.deepEqual(v.last, { seat: 0, type: 'place', r: 3, c: 3 });
});

test('distance: stones still needed to connect', () => {
  const n = 9;
  const b = Array(n * n).fill(0);
  assert.equal(distance(b, n, 1), 9);
  for (let r = 0; r < 5; r++) b[r * n + 4] = 1;
  assert.equal(distance(b, n, 1), 4);
  b[5 * n + 4] = 2; b[5 * n + 3] = 2; // a wall below; Red goes round
  assert.equal(distance(b, n, 1), 5);
});

test('normal bot: wins at once, blocks a single threat, saves a bridge, swaps a central opening', () => {
  const n = 9;
  // Red needs one more cell at the bottom.
  let s = H.createGame(2, { size: n, swap: false });
  for (let r = 0; r < n - 1; r++) s.board[r * n + 4] = 1;
  for (const i of [0, 9, 18, 27, 36, 45, 54, 63]) s.board[i] = 2;
  s.placed = 16;
  let a = chooseAction(s, 0, 'normal');
  assert.equal(a.r, n - 1);
  assert.ok(a.c === 3 || a.c === 4);
  // Blue to move must block that cell... both (8,3) and (8,4) win for Red, so a lost Blue still answers legally.
  a = chooseAction({ ...s, turn: 1 }, 1, 'normal', Math.random, 30);
  assert.ok(a && !s.board[a.r * n + a.c]);
  // A single threat: Red's column 4 ends at (7,4) and only (8,4) is free below it ((8,3) is Blue).
  s.board[8 * n + 3] = 2;
  s.turn = 1;
  assert.deepEqual(chooseAction(s, 1, 'normal'), { type: 'place', r: 8, c: 4 });
  // Bridge: Blue intrudes between Red's (4,4) and (5,5); Red takes the other cell (5,4).
  const t = H.createGame(2, { size: 11 });
  for (const [r, c] of [[0, 6], [2, 5], [4, 4], [5, 5], [7, 4], [9, 3], [10, 3]]) t.board[r * 11 + c] = 1;
  for (const [r, c] of [[3, 1], [5, 8], [6, 2], [4, 5], [8, 8], [2, 8]]) t.board[r * 11 + c] = 2;
  t.placed = 13;
  t.last = { seat: 1, type: 'place', r: 4, c: 5 };
  assert.deepEqual(chooseAction(t, 0, 'normal', Math.random, 300), { type: 'place', r: 5, c: 4 });
  // Swap a central first stone; keep an edge one.
  const centre = ok(put(H.createGame(2), 0, 5, 5));
  assert.deepEqual(chooseAction(game.view(centre, 1), 1, 'normal'), { type: 'swap' });
  const edge = ok(put(H.createGame(2), 0, 0, 3));
  assert.equal(chooseAction(game.view(edge, 1), 1, 'normal', Math.random, 30).type, 'place');
  // Not its turn: null.
  assert.equal(chooseAction(edge, 0, 'normal'), null);
});

test('normal answers within the time cap', () => {
  let s = ok(put(H.createGame(2, { size: 13 }), 0, 1, 6));
  for (let i = 0; i < 4; i++) {
    const t = Date.now();
    const a = chooseAction(game.view(s, s.turn), s.turn, 'normal');
    assert.ok(Date.now() - t < 900, 'too slow');
    s = ok(H.applyAction(s, s.turn, a));
  }
});

function playGame(levels, opts, budget) {
  let s = game.setup(2, opts);
  let steps = 0;
  while (!game.isOver(s)) {
    assert.ok(++steps <= s.size * s.size + 1, 'game too long');
    const seat = game.currentSeat(s);
    const before = s.moves;
    const a = chooseAction(game.view(s, seat), seat, levels[seat], Math.random, budget);
    assert.ok(H.legalActions(s, seat).some((x) => JSON.stringify(x) === JSON.stringify(a)), `illegal bot action ${JSON.stringify(a)}`);
    s = ok(game.applyAction(s, seat, a));
    assert.equal(s.moves, before + 1);
  }
  const res = game.result(s);
  assert.equal(res.ranking.length, 2);
  assert.deepEqual(res.ranking.map((r) => r.seat).sort(), [0, 1]);
  assert.equal(res.winners.length, 1);
  assert.equal(res.ranking[0].seat, res.winners[0]);
  assert.ok(s.path && s.path.length >= s.size);
  return s;
}

test('bots play 20 complete games (easy and normal mixed, all sizes, swap on and off), always legal', () => {
  const combos = [['easy', 'easy'], ['easy', 'normal'], ['normal', 'easy'], ['normal', 'normal']];
  for (let g = 0; g < 20; g++) playGame(combos[g % 4], { size: H.SIZES[g % 3], swap: g % 5 !== 2 }, 10);
});

test('normal beats easy most of the time', () => {
  let normal = 0;
  const N = 10;
  for (let g = 0; g < N; g++) {
    const levels = g % 2 ? ['easy', 'normal'] : ['normal', 'easy'];
    const s = playGame(levels, { size: 9 }, 40);
    if (levels[s.result.winners[0]] === 'normal') normal++;
  }
  assert.ok(normal >= 7, `normal won ${normal} of ${N}`);
});
