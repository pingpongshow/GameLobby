import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import game from './index.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const put = (s, seat, b, c) => R.applyAction(s, seat, { type: 'place', b, c });
const playSeq = (s, seq) => { for (const [b, c] of seq) s = ok(put(s, s.turn, b, c)); return s; };

// A state where boards are set directly (cells filled to match), with seat `turn` to move anywhere.
function withBoards(boards, turn = 0, countBoards = false) {
  const s = R.createGame(2, { countBoards });
  const fill = { 1: [1, 1, 1, 2, 2, 0, 0, 0, 0], 2: [2, 2, 2, 1, 1, 0, 0, 0, 0], 3: [1, 2, 1, 1, 2, 2, 2, 1, 1] };
  boards.forEach((v, b) => { if (v) { s.boards[b] = v; fill[v].forEach((x, c) => { s.board[b * 9 + c] = x; }); } });
  s.turn = turn;
  return s;
}

test('setup: empty, X first, anywhere; 2 players only', () => {
  const s = game.setup(2, { countBoards: false, turnSeconds: 0 });
  assert.equal(s.board.length, 81);
  assert.equal(s.turn, 0);
  assert.equal(s.forced, -1);
  assert.equal(R.legalActions(s, 0).length, 81);
  assert.equal(R.legalActions(s, 1).length, 0);
  assert.throws(() => R.createGame(3));
  assert.equal(R.createGame(2, { countBoards: true }).countBoards, true);
});

test('the square played sends the opponent to the matching board', () => {
  let s = ok(put(R.createGame(2), 0, 4, 2)); // centre board, top-right square
  assert.equal(s.forced, 2);
  assert.equal(s.turn, 1);
  assert.match(put(s, 1, 4, 0).error, /highlighted board/);
  assert.deepEqual(R.openBoards(s), [2]);
  s = ok(put(s, 1, 2, 4));
  assert.equal(s.forced, 4);
  assert.match(put(s, 0, 4, 2).error, /taken/);
});

test('claiming a small board; sent to a claimed or full board means free choice', () => {
  let s = playSeq(R.createGame(2), [[0, 0], [0, 3], [3, 0], [0, 4], [4, 0], [0, 5]]);
  // O took the middle row of board 0: board 0 is O's.
  assert.equal(s.boards[0], 2);
  assert.equal(s.last.claimed, true);
  assert.equal(R.claimed(s, 1), 1);
  // X is sent to board 5 (open).
  assert.equal(s.forced, 5);
  s = ok(put(s, 0, 5, 0)); // sends O to board 0, which is claimed: free choice
  assert.equal(s.forced, -1);
  assert.ok(R.openBoards(s).length === 8 && !R.openBoards(s).includes(0));
  assert.match(put(s, 1, 0, 6).error, /already decided/);
  ok(put(s, 1, 7, 7));
  // A full board with no line is decided as well.
  const f = R.createGame(2);
  const cells = [1, 2, 1, 1, 2, 2, 2, 1, 0];
  cells.forEach((v, c) => { f.board[3 * 9 + c] = v; });
  f.turn = 0; f.forced = 3;
  const t = ok(put(f, 0, 3, 8));
  assert.equal(t.boards[3], 3);
  assert.equal(t.forced, 8);
});

test('three claimed boards in a line wins the game', () => {
  const s = withBoards([1, 1, 0, 2, 2, 0, 0, 0, 0], 0);
  // Board 2: X needs one more in the top row.
  s.board[2 * 9 + 0] = 1; s.board[2 * 9 + 1] = 1;
  s.forced = 2;
  const t = ok(put(s, 0, 2, 2));
  assert.equal(t.phase, 'over');
  assert.deepEqual(t.line, [0, 1, 2]);
  assert.deepEqual(t.result.winners, [0]);
  assert.equal(t.result.reason, 'line');
  assert.deepEqual(t.result.ranking.map((x) => [x.seat, x.place, x.score]), [[0, 1, 3], [1, 2, 2]]);
  assert.equal(game.currentSeat(t), null);
  assert.equal(put(t, 1, 5, 0).ok, false);
});

test('all boards decided without a line: draw, or most boards with the option', () => {
  // X: 0, 2, 7 ; O: 1, 3, 5 ; full: 4, 6 ; board 8 open with one square left -> X fills it without a claim.
  const layout = [1, 2, 1, 2, 3, 2, 3, 1, 0];
  for (const countBoards of [false, true]) {
    const s = withBoards(layout, 0, countBoards);
    [1, 2, 1, 1, 2, 2, 2, 1, 0].forEach((v, c) => { s.board[8 * 9 + c] = v; });
    s.forced = 8;
    const t = ok(put(s, 0, 8, 8));
    assert.equal(t.boards[8], 3);
    assert.equal(t.phase, 'over');
    assert.deepEqual(t.result.scores, [3, 3]);
    assert.equal(t.result.draw, true);
    assert.deepEqual(t.result.winners, [0, 1]);
    assert.ok(t.result.ranking.every((x) => x.place === 1));
  }
  // With the option, more boards wins: the last move claims board 8 for X without making a line.
  const layout2 = [1, 2, 1, 2, 3, 2, 3, 1, 0];
  const s = withBoards(layout2, 0, true);
  s.board[8 * 9 + 6] = 1; s.board[8 * 9 + 7] = 1; s.forced = 8;
  // X: 0, 2, 7, 8 -> no line among X's boards (0,2,7,8)? 2-5-8 needs 5 (O); 6-7-8 needs 6 (full); 0-4-8 needs 4 (full).
  const t = ok(put(s, 0, 8, 8));
  assert.equal(t.result.reason, 'count');
  assert.deepEqual(t.result.winners, [0]);
  assert.deepEqual(t.result.scores, [4, 3]);
  const d = withBoards(layout2, 0, false);
  d.board[8 * 9 + 6] = 1; d.board[8 * 9 + 7] = 1; d.forced = 8;
  assert.equal(ok(put(d, 0, 8, 8)).result.reason, 'draw');
});

test('illegal moves are refused and the input is not mutated', () => {
  const s = ok(put(R.createGame(2), 0, 4, 4));
  const before = JSON.stringify(s);
  assert.match(put(s, 0, 4, 0).error, /not your turn/);
  assert.match(put(s, 1, 4, 4).error, /taken/);
  assert.match(put(s, 1, 9, 0).error, /Bad square/);
  assert.match(put(s, 1, 4, -1).error, /Bad square/);
  assert.match(put(s, 1, 4, 1.5).error, /Bad square/);
  assert.equal(R.applyAction(s, 1, { type: 'jump' }).ok, false);
  assert.equal(R.applyAction(s, 1, null).ok, false);
  assert.equal(R.applyAction(s, 2, { type: 'place', b: 4, c: 0 }).ok, false);
  ok(put(s, 1, 4, 0));
  ok(R.applyAction(s, 0, { type: 'resign' }));
  assert.equal(JSON.stringify(s), before);
});

test('resign from either seat at any time', () => {
  const s = ok(R.applyAction(ok(put(R.createGame(2), 0, 0, 0)), 0, { type: 'resign' }));
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [1]);
  assert.equal(s.result.ranking[1].detail, 'resigned');
  assert.equal(s.moves, 2);
  assert.equal(R.applyAction(s, 1, { type: 'resign' }).ok, false);
});

test('views: same for everyone, carry the move counter', () => {
  const s = ok(put(game.setup(2, {}), 0, 4, 4));
  const v = game.view(s, -1);
  assert.equal(v.moves, 1);
  assert.deepEqual(game.view(s, 1), v);
  assert.deepEqual(v.last, { seat: 0, type: 'place', b: 4, c: 4, claimed: false });
});

test('bots: take a game-winning move, block one, answer quickly, return null off-turn', () => {
  const s = withBoards([1, 1, 0, 2, 0, 0, 0, 0, 0], 0);
  s.board[2 * 9 + 0] = 1; s.board[2 * 9 + 1] = 1;
  s.forced = -1;
  assert.deepEqual(chooseAction(s, 0, 'normal'), { type: 'place', b: 2, c: 2 });
  // O to move must stop X: X threatens board 2 (cells 0,1) for the game. O is sent to board 2.
  const t = structuredClone(s); t.turn = 1; t.forced = 2;
  assert.deepEqual(chooseAction(t, 1, 'normal'), { type: 'place', b: 2, c: 2 });
  assert.equal(chooseAction(R.createGame(2), 1, 'normal'), null);
  let g = R.createGame(2);
  for (let i = 0; i < 6; i++) {
    const t0 = Date.now();
    const a = chooseAction(game.view(g, g.turn), g.turn, 'normal');
    assert.ok(Date.now() - t0 < 600, 'too slow');
    g = ok(R.applyAction(g, g.turn, a));
  }
  assert.ok(game.autoAction(g, g.turn));
});

function playGame(levels, opts, budget) {
  let s = game.setup(2, opts);
  let steps = 0;
  while (!game.isOver(s)) {
    assert.ok(++steps <= 81, 'game too long');
    const seat = game.currentSeat(s);
    const before = s.moves;
    const a = chooseAction(game.view(s, seat), seat, levels[seat], Math.random, budget);
    assert.ok(R.legalActions(s, seat).some((x) => x.b === a?.b && x.c === a?.c), `illegal bot action ${JSON.stringify(a)}`);
    s = ok(game.applyAction(s, seat, a));
    assert.equal(s.moves, before + 1);
  }
  const res = game.result(s);
  assert.equal(res.ranking.length, 2);
  assert.deepEqual(res.ranking.map((r) => r.seat).sort(), [0, 1]);
  assert.ok(res.winners.every((w) => res.ranking.find((r) => r.seat === w).place === 1));
  return s;
}

test('bots play 20 complete games (easy and normal mixed, both end rules), always legal', () => {
  const combos = [['easy', 'easy'], ['easy', 'normal'], ['normal', 'easy'], ['normal', 'normal']];
  for (let g = 0; g < 20; g++) playGame(combos[g % 4], { countBoards: g % 3 === 0 }, 15);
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
