import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as X from './rules.js';
import game from './index.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const sq = (r, c) => r * 9 + c;
const mv = (s, seat, from, to) => X.applyAction(s, seat, { type: 'move', from, to });
const { K, A, E, H, R, C, P } = X;

// A position from { square: piece }, with the generals out of each other's way unless given.
function pos(pieces, turn = 0, opts = {}) {
  const s = X.createGame(2, opts);
  s.board = Array(90).fill(0);
  if (!Object.values(pieces).includes(K)) s.board[sq(9, 3)] = K;
  if (!Object.values(pieces).includes(-K)) s.board[sq(0, 5)] = -K;
  for (const [k, v] of Object.entries(pieces)) s.board[Number(k)] = v;
  s.turn = turn;
  s.history = { [X.posKey(s.board, turn)]: 1 };
  s.check = X.inCheck(s.board, X.sideOf(turn));
  return s;
}
// Where the piece on `from` may legally go, sorted.
const targets = (s, from) => X.legalMoves(s.board, Math.sign(s.board[from])).filter(([f]) => f === from).map(([, t]) => t).sort((a, b) => a - b);
const sorted = (...a) => a.sort((x, y) => x - y);

test('setup: the standard array, Red first, 44 legal moves each', () => {
  const s = X.createGame(2);
  assert.equal(s.board.length, 90);
  assert.deepEqual(s.board.slice(81), [R, H, E, A, K, A, E, H, R]);
  assert.deepEqual(s.board.slice(0, 9), [-R, -H, -E, -A, -K, -A, -E, -H, -R]);
  assert.equal(s.board[sq(7, 1)], C);
  assert.equal(s.board[sq(3, 4)], -P);
  assert.equal(s.turn, 0);
  assert.equal(X.legalMoves(s.board, 1).length, 44);
  assert.equal(X.legalMoves(s.board, -1).length, 44);
  assert.equal(X.createGame(2, { drawMoves: 7 }).opts.drawMoves, 60);
  assert.equal(X.createGame(2, { drawMoves: 20 }).opts.drawMoves, 20);
  assert.throws(() => X.createGame(3));
});

test('cannon: slides freely, captures only over exactly one screen', () => {
  let s = pos({ [sq(5, 0)]: C, [sq(5, 8)]: -R });
  // No screen: may slide up to the chariot but not take it.
  assert.ok(!targets(s, sq(5, 0)).includes(sq(5, 8)));
  assert.ok(targets(s, sq(5, 0)).includes(sq(5, 7)));
  // One screen (a Black soldier): the chariot can be taken; the screen itself cannot; nothing past the screen otherwise.
  s = pos({ [sq(5, 0)]: C, [sq(5, 4)]: -P, [sq(5, 8)]: -R });
  let t = targets(s, sq(5, 0));
  assert.ok(t.includes(sq(5, 8)));
  assert.ok(!t.includes(sq(5, 4)));
  assert.ok(!t.includes(sq(5, 6)));
  assert.ok(t.includes(sq(5, 3)));
  // A friendly screen works too.
  s = pos({ [sq(5, 0)]: C, [sq(5, 4)]: P, [sq(5, 8)]: -R });
  assert.ok(targets(s, sq(5, 0)).includes(sq(5, 8)));
  // Two screens: the far chariot is safe, but the second piece can be taken.
  s = pos({ [sq(5, 0)]: C, [sq(5, 4)]: -P, [sq(5, 6)]: -H, [sq(5, 8)]: -R });
  t = targets(s, sq(5, 0));
  assert.ok(!t.includes(sq(5, 8)));
  assert.ok(t.includes(sq(5, 6)));
  // Through applyAction, and the cannon gives check over a screen.
  const after = ok(mv(pos({ [sq(5, 0)]: C, [sq(5, 4)]: -P, [sq(5, 8)]: -R }), 0, sq(5, 0), sq(5, 8)));
  assert.equal(after.last.captured, -R);
  assert.equal(after.quiet, 0);
  const chk = pos({ [sq(5, 5)]: C, [sq(3, 5)]: P, [sq(9, 3)]: K, [sq(0, 5)]: -K }, 1);
  assert.equal(X.inCheck(chk.board, -1), true);
});

test('horse: L-shaped, blocked at the leg', () => {
  let s = pos({ [sq(5, 4)]: H });
  assert.deepEqual(targets(s, sq(5, 4)), sorted(sq(3, 3), sq(3, 5), sq(7, 3), sq(7, 5), sq(4, 2), sq(6, 2), sq(4, 6), sq(6, 6)));
  s = pos({ [sq(5, 4)]: H, [sq(4, 4)]: -P }); // leg above
  assert.deepEqual(targets(s, sq(5, 4)), sorted(sq(7, 3), sq(7, 5), sq(4, 2), sq(6, 2), sq(4, 6), sq(6, 6)));
  s = pos({ [sq(5, 4)]: H, [sq(5, 3)]: P, [sq(4, 6)]: -R, [sq(6, 6)]: R }); // leg left; capture right-up; own piece right-down
  assert.deepEqual(targets(s, sq(5, 4)), sorted(sq(3, 3), sq(3, 5), sq(7, 3), sq(7, 5), sq(4, 6)));
  // A blocked horse gives no check either.
  const c = pos({ [sq(2, 4)]: H, [sq(1, 4)]: -A, [sq(0, 5)]: -K }, 1); // the leg toward (0,5) is (1,4)
  assert.equal(X.inCheck(c.board, -1), false);
  c.board[sq(1, 4)] = 0;
  assert.equal(X.inCheck(c.board, -1), true);
});

test('elephant: two points diagonally, blocked eye, never across the river', () => {
  let s = pos({ [sq(9, 2)]: E });
  assert.deepEqual(targets(s, sq(9, 2)), sorted(sq(7, 0), sq(7, 4)));
  s = pos({ [sq(9, 2)]: E, [sq(8, 3)]: A });
  assert.deepEqual(targets(s, sq(9, 2)), [sq(7, 0)]);
  s = pos({ [sq(5, 2)]: E });
  assert.deepEqual(targets(s, sq(5, 2)), sorted(sq(7, 0), sq(7, 4)));
  s = pos({ [sq(4, 2)]: -E });
  assert.deepEqual(targets(s, sq(4, 2)), sorted(sq(2, 0), sq(2, 4)));
});

test('general and advisors stay in the palace', () => {
  let s = pos({ [sq(9, 3)]: A, [sq(7, 3)]: K, [sq(0, 4)]: -K, [sq(2, 3)]: -P });
  assert.deepEqual(targets(s, sq(9, 3)), [sq(8, 4)]);
  // (7,4) would face the Black general on the open file 4.
  assert.deepEqual(targets(s, sq(7, 3)), [sq(8, 3)]);
  s = pos({ [sq(8, 4)]: A, [sq(9, 4)]: K, [sq(0, 3)]: -K });
  assert.deepEqual(targets(s, sq(8, 4)), sorted(sq(7, 3), sq(7, 5), sq(9, 3), sq(9, 5)));
  assert.equal(mv(s, 0, sq(8, 4), sq(7, 4)).ok, false);
});

test('soldier: forward only at home, sideways too across the river, never back', () => {
  let s = pos({ [sq(6, 0)]: P, [sq(4, 4)]: P, [sq(5, 8)]: -P, [sq(3, 8)]: -P });
  assert.deepEqual(targets(s, sq(6, 0)), [sq(5, 0)]);
  assert.deepEqual(targets(s, sq(4, 4)), sorted(sq(3, 4), sq(4, 3), sq(4, 5)));
  assert.deepEqual(targets(s, sq(5, 8)), sorted(sq(6, 8), sq(5, 7)));
  assert.deepEqual(targets(s, sq(3, 8)), [sq(4, 8)]);
  // On the last row a soldier can only go sideways.
  s = pos({ [sq(0, 0)]: P });
  assert.deepEqual(targets(s, sq(0, 0)), [sq(0, 1)]);
});

test('flying general: the generals may not face each other on an open file', () => {
  const s = pos({ [sq(9, 4)]: K, [sq(0, 4)]: -K, [sq(5, 4)]: H });
  // The horse is the only piece between: it is pinned.
  assert.deepEqual(targets(s, sq(5, 4)), []);
  assert.match(mv(s, 0, sq(5, 4), sq(3, 3)).error, /check|facing/);
  // A general cannot step onto an open file facing the other.
  const t = pos({ [sq(9, 3)]: K, [sq(0, 4)]: -K });
  assert.deepEqual(targets(t, sq(9, 3)), [sq(8, 3)]);
  assert.equal(mv(t, 0, sq(9, 3), sq(9, 4)).ok, false);
});

test('check must be answered; checkmate and stalemate both lose', () => {
  // Red chariot checks down file 4; Black may block with its chariot or step aside, nothing else.
  const s = pos({ [sq(5, 4)]: R, [sq(9, 4)]: K, [sq(0, 4)]: -K, [sq(2, 0)]: -R, [sq(3, 8)]: -P }, 1);
  assert.equal(s.check, true);
  const legal = X.legalMoves(s.board, -1).map(([f, t]) => `${f}-${t}`).sort();
  assert.deepEqual(legal, [`${sq(0, 4)}-${sq(0, 3)}`, `${sq(0, 4)}-${sq(0, 5)}`, `${sq(2, 0)}-${sq(2, 4)}`].sort());
  assert.match(mv(s, 1, sq(3, 8), sq(4, 8)).error, /out of check/);
  assert.equal(mv(s, 1, sq(0, 4), sq(1, 4)).ok, false);
  ok(mv(s, 1, sq(2, 0), sq(2, 4)));

  // Checkmate: two chariots on rows 0 and 1.
  let m = pos({ [sq(2, 0)]: R, [sq(1, 8)]: R, [sq(9, 3)]: K, [sq(0, 4)]: -K, [sq(6, 8)]: -P }, 0);
  m = ok(mv(m, 0, sq(2, 0), sq(0, 0)));
  assert.equal(m.phase, 'over');
  assert.equal(m.result.reason, 'checkmate');
  assert.deepEqual(m.result.winners, [0]);
  assert.deepEqual(m.result.ranking.map((x) => [x.seat, x.place, x.detail]), [[0, 1, 'checkmate'], [1, 2, 'checkmated']]);

  // Stalemate: Black's lone general cannot move and is not in check. It still loses.
  let st = pos({ [sq(2, 8)]: R, [sq(9, 4)]: K, [sq(0, 3)]: -K }, 0);
  st = ok(mv(st, 0, sq(2, 8), sq(1, 8)));
  assert.equal(st.check, false);
  assert.equal(st.phase, 'over');
  assert.equal(st.result.reason, 'stalemate');
  assert.deepEqual(st.result.winners, [0]);
  assert.equal(game.currentSeat(st), null);
});

test('draws: no capture for the set number of moves each, and threefold repetition', () => {
  let s = X.createGame(2, { drawMoves: 20 });
  s.quiet = 39;
  s = ok(mv(s, 0, sq(9, 1), sq(7, 2)));
  assert.equal(s.phase, 'over');
  assert.equal(s.result.reason, 'quiet');
  assert.equal(s.result.draw, true);
  assert.deepEqual(s.result.winners, [0, 1]);
  assert.ok(s.result.ranking.every((x) => x.place === 1));
  // A capture resets the count.
  let c = X.createGame(2, { drawMoves: 20 });
  c.quiet = 39;
  c = ok(mv(c, 0, sq(7, 1), sq(0, 1)));
  assert.equal(c.phase, 'play');
  assert.equal(c.quiet, 0);

  // Horses out and back twice: the start position comes up a third time.
  let r = X.createGame(2);
  const loop = [[sq(9, 1), sq(7, 2)], [sq(0, 1), sq(2, 2)], [sq(7, 2), sq(9, 1)], [sq(2, 2), sq(0, 1)]];
  for (const [f, t] of loop) r = ok(mv(r, r.turn, f, t));
  assert.equal(r.phase, 'play');
  assert.deepEqual(game.view(r, 0).repeats, [X.posKey(X.startBoard(), 0)]);
  for (const [f, t] of loop.slice(0, 3)) r = ok(mv(r, r.turn, f, t));
  assert.equal(r.phase, 'play');
  r = ok(mv(r, 1, sq(2, 2), sq(0, 1)));
  assert.equal(r.phase, 'over');
  assert.equal(r.result.reason, 'repetition');
  assert.equal(r.result.draw, true);
});

test('illegal moves are refused and the input is not mutated', () => {
  const s = X.createGame(2);
  const before = JSON.stringify(s);
  assert.match(mv(s, 1, sq(0, 1), sq(2, 2)).error, /not your turn/);
  assert.match(mv(s, 0, sq(0, 1), sq(2, 2)).error, /not your piece/);
  assert.match(mv(s, 0, sq(4, 4), sq(3, 4)).error, /not your piece/);
  assert.match(mv(s, 0, sq(9, 1), sq(8, 3)).error, /horse cannot/);
  assert.match(mv(s, 0, sq(9, 0), sq(5, 0)).error, /chariot cannot/); // own soldier in the way
  assert.match(mv(s, 0, 90, 1).error, /Bad point/);
  assert.match(mv(s, 0, 1.5, 1).error, /Bad point/);
  assert.equal(X.applyAction(s, 0, { type: 'place' }).ok, false);
  assert.equal(X.applyAction(s, 0, null).ok, false);
  assert.equal(X.applyAction(s, 2, { type: 'move', from: sq(9, 1), to: sq(7, 2) }).ok, false);
  const t = ok(mv(s, 0, sq(9, 1), sq(7, 2)));
  assert.equal(t.moves, 1);
  assert.deepEqual(t.last, { seat: 0, type: 'move', from: sq(9, 1), to: sq(7, 2), piece: H, captured: 0 });
  assert.equal(JSON.stringify(s), before);
});

test('resign from either seat, even off-turn; nothing after the end', () => {
  const s = ok(X.applyAction(X.createGame(2), 1, { type: 'resign' }));
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [0]);
  assert.equal(s.result.ranking[1].detail, 'resigned');
  assert.equal(s.result.ranking[1].place, 2);
  assert.equal(s.moves, 1);
  assert.equal(mv(s, 0, sq(9, 1), sq(7, 2)).ok, false);
  assert.equal(X.applyAction(s, 0, { type: 'resign' }).ok, false);
});

test('views: no repetition table, same for everyone, move counter', () => {
  const s = ok(mv(game.setup(2, { drawMoves: 60, turnSeconds: 0 }), 0, sq(7, 1), sq(7, 4)));
  const v = game.view(s, -1);
  assert.equal(v.history, undefined);
  assert.deepEqual(v.repeats, []);
  assert.equal(v.moves, 1);
  assert.deepEqual(game.view(s, 0), v);
  assert.deepEqual(game.view(s, 1), v);
});

test('the bot mates in one, takes a free piece, works on the client view, and returns null off-turn', () => {
  const m = pos({ [sq(2, 0)]: R, [sq(1, 8)]: R, [sq(9, 3)]: K, [sq(0, 4)]: -K, [sq(6, 8)]: -P }, 0);
  const a = chooseAction(game.view(m, 0), 0, 'normal');
  assert.equal(ok(X.applyAction(m, 0, a)).result?.reason, 'checkmate', JSON.stringify(a));
  const f = pos({ [sq(9, 0)]: R, [sq(5, 0)]: -R, [sq(3, 8)]: -P }, 0);
  assert.deepEqual(chooseAction(game.view(f, 0), 0, 'normal'), { type: 'move', from: sq(9, 0), to: sq(5, 0) });
  assert.equal(chooseAction(game.view(f, 1), 1, 'normal'), null);
  // Answers within the time cap.
  const t = Date.now();
  chooseAction(game.view(X.createGame(2), 0), 0, 'normal');
  assert.ok(Date.now() - t < 900);
});

function playGame(levels, opts, budget) {
  let s = game.setup(2, opts);
  let steps = 0;
  while (!game.isOver(s)) {
    assert.ok(++steps <= 2000, 'game too long');
    const seat = game.currentSeat(s);
    const before = s.moves;
    const a = chooseAction(game.view(s, seat), seat, levels[seat], Math.random, budget);
    assert.ok(X.legalActions(s, seat).some((x) => x.from === a.from && x.to === a.to), `illegal bot action ${JSON.stringify(a)}`);
    s = ok(game.applyAction(s, seat, a));
    assert.equal(s.moves, before + 1);
  }
  const res = game.result(s);
  assert.equal(res.ranking.length, 2);
  assert.deepEqual(res.ranking.map((r) => r.seat).sort(), [0, 1]);
  assert.ok(res.winners.every((w) => res.ranking.find((r) => r.seat === w).place === 1));
  return s;
}

test('bots play 20 complete games (easy and normal mixed), always legal', () => {
  const combos = [['easy', 'easy'], ['easy', 'normal'], ['normal', 'easy'], ['normal', 'normal']];
  for (let g = 0; g < 20; g++) playGame(combos[g % 4], { drawMoves: 20 }, 8);
});

test('normal beats easy most of the time', () => {
  let normal = 0;
  const N = 10;
  for (let g = 0; g < N; g++) {
    const levels = g % 2 ? ['easy', 'normal'] : ['normal', 'easy'];
    const s = playGame(levels, {}, 25);
    if (s.result.winners.length === 1 && levels[s.result.winners[0]] === 'normal') normal++;
  }
  assert.ok(normal >= 7, `normal won ${normal} of ${N}`);
});
