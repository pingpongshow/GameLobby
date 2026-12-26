import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import game from './index.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const place = (s, seat, to) => R.applyAction(s, seat, { type: 'place', to });
const move = (s, seat, from, to) => R.applyAction(s, seat, { type: 'move', from, to });
const remove = (s, seat, at) => R.applyAction(s, seat, { type: 'remove', at });

// Moving-phase position: lists of points for each seat, hands empty.
function pos(light, dark, turn = 0, opts = {}) {
  const s = R.createGame(2, opts);
  for (const p of light) s.board[p] = 1;
  for (const p of dark) s.board[p] = 2;
  s.hand = [0, 0];
  s.turn = turn;
  return s;
}

test('board geometry: 24 points, 16 mills, symmetric adjacency', () => {
  assert.equal(R.POS.length, 24);
  assert.equal(R.MILLS.length, 16);
  for (let p = 0; p < 24; p++) {
    assert.ok(R.ADJ[p].length >= 2 && R.ADJ[p].length <= 4);
    for (const q of R.ADJ[p]) assert.ok(R.ADJ[q].includes(p));
  }
  assert.deepEqual(R.ADJ[4].sort((a, b) => a - b), [1, 3, 5, 7]);
  assert.throws(() => R.createGame(3));
});

test('placing alternates; a mill demands a removal before the turn passes', () => {
  let s = R.createGame(2);
  s = ok(place(s, 0, 0)); s = ok(place(s, 1, 9));
  s = ok(place(s, 0, 1)); s = ok(place(s, 1, 10));
  assert.deepEqual(s.hand, [7, 7]);
  s = ok(place(s, 0, 2));
  assert.equal(s.removing, true);
  assert.equal(s.turn, 0);
  assert.equal(s.last.mill, true);
  assert.match(place(s, 0, 5).error, /remove/);
  assert.match(remove(s, 1, 9).error, /not your turn/);
  assert.match(remove(s, 0, 3).error, /no opposing piece/);
  const t = ok(remove(s, 0, 9));
  assert.equal(t.board[9], 0);
  assert.equal(t.turn, 1);
  assert.equal(t.removing, false);
  assert.equal(t.last.type, 'remove');
  assert.equal(t.last.prev.to, 2);
  assert.equal(t.moves, 6);
});

test('pieces in a mill are protected unless all are in mills', () => {
  const s = pos([0, 1, 4, 6], [9, 10, 11, 23], 0);
  // Light closes 1-4-7 by moving 6 -> 7; Dark's 9-10-11 is a mill, so only 23 may go.
  const t = ok(move(s, 0, 6, 7));
  assert.equal(t.removing, true);
  assert.match(remove(t, 0, 9).error, /in a mill/);
  ok(remove(t, 0, 23));
  // All of Dark's pieces in mills: any may be taken.
  const u = pos([0, 1, 6], [9, 10, 11], 0);
  const v = ok(move(u, 0, 6, 2));
  assert.equal(v.removing, true);
  assert.deepEqual(R.removable(v.board, 1).sort((a, b) => a - b), [9, 10, 11]);
  ok(remove(v, 0, 10));
});

test('illegal actions are refused and leave the input untouched', () => {
  const s = R.createGame(2);
  const before = JSON.stringify(s);
  assert.match(place(s, 1, 0).error, /not your turn/);
  assert.match(place(s, 0, 24).error, /Bad point/);
  assert.match(move(s, 0, 0, 1).error, /Place all/);
  assert.match(remove(s, 0, 0).error, /not formed a mill/);
  assert.equal(R.applyAction(s, 0, { type: 'jump' }).ok, false);
  assert.equal(R.applyAction(s, 0, null).ok, false);
  const t = ok(place(s, 0, 4));
  assert.match(place(t, 1, 4).error, /taken/);
  assert.equal(JSON.stringify(s), before);
  // Moving phase: adjacency, ownership, placing refused.
  const m = pos([0, 4, 22, 18], [2, 9, 23], 0);
  const mb = JSON.stringify(m);
  assert.match(move(m, 0, 0, 2).error, /taken/);
  assert.match(move(m, 0, 4, 19).error, /along a line/);
  assert.match(move(m, 0, 9, 10).error, /not your piece/);
  assert.match(place(m, 0, 5).error, /move one/);
  ok(move(m, 0, 4, 5));
  assert.equal(JSON.stringify(m), mb);
});

test('flying with three pieces, unless switched off', () => {
  const s = pos([0, 4, 22], [2, 9, 23, 13], 0);
  const t = ok(move(s, 0, 0, 19));
  assert.equal(t.board[19], 1);
  const off = pos([0, 4, 22], [2, 9, 23, 13], 0, { fly: false });
  assert.match(move(off, 0, 0, 19).error, /along a line/);
  // Four pieces cannot fly.
  const four = pos([0, 4, 22, 20], [2, 9, 23, 13], 0);
  assert.match(move(four, 0, 0, 19).error, /along a line/);
});

test('reduced to two pieces loses', () => {
  const s = pos([0, 1, 14, 20], [9, 10, 23], 0);
  const t = ok(move(s, 0, 14, 2));
  const u = ok(remove(t, 0, 23));
  assert.equal(u.phase, 'over');
  assert.deepEqual(u.result.winners, [0]);
  assert.equal(u.result.reason, 'pieces');
  assert.deepEqual(u.result.ranking.map((r) => [r.seat, r.place]), [[0, 1], [1, 2]]);
  assert.equal(game.currentSeat(u), null);
});

test('no legal move loses', () => {
  // Dark at 0 is boxed in by Light at 1 and 9; Dark has 4 pieces (no flying), the others also blocked.
  const s = pos([1, 9, 3, 5, 7, 20], [0, 4, 2, 14], 0, { fly: false });
  // Dark 4 is surrounded by 1,3,5,7. Dark 2: neighbours 1 and 14 (own). Dark 14: neighbours 2, 13, 23.
  s.board[13] = 1; s.board[23] = 0; s.board[22] = 1;
  // Light moves 22 -> 23 to seal 14.
  const t = ok(move(s, 0, 22, 23));
  assert.equal(t.phase, 'over');
  assert.equal(t.result.reason, 'blocked');
  assert.deepEqual(t.result.winners, [0]);
});

test('draws: moves without a mill, and threefold repetition', () => {
  let s = pos([0, 4, 20, 22], [2, 9, 18, 14], 0, { drawMoves: 4, repetition: false });
  s = ok(move(s, 0, 0, 1)); s = ok(move(s, 1, 9, 21));
  s = ok(move(s, 0, 1, 0)); assert.equal(s.phase, 'play');
  s = ok(move(s, 1, 21, 9));
  assert.equal(s.phase, 'over');
  assert.equal(s.result.reason, 'quiet');
  assert.equal(s.result.draw, true);
  assert.deepEqual(s.result.winners, [0, 1]);

  let r = pos([0, 4, 20, 22], [2, 9, 18, 14], 0);
  for (let i = 0; i < 2; i++) { r = ok(move(r, 0, 0, 1)); r = ok(move(r, 1, 9, 21)); r = ok(move(r, 0, 1, 0)); r = ok(move(r, 1, 21, 9)); }
  assert.equal(r.phase, 'play');
  r = ok(move(r, 0, 0, 1)); // third time this position comes up with Dark to move
  assert.equal(r.phase, 'over');
  assert.equal(r.result.reason, 'repetition');
});

test('resign from either seat, even off-turn', () => {
  const s = ok(R.applyAction(R.createGame(2), 1, { type: 'resign' }));
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [0]);
  assert.equal(s.result.ranking[1].detail, 'resigned');
  assert.equal(s.moves, 1);
  assert.equal(R.applyAction(s, 0, { type: 'resign' }).ok, false);
});

test('views leave out bookkeeping and give the same picture to every seat', () => {
  const s = game.setup(2, { fly: true, drawMoves: 50, repetition: true, turnSeconds: 0 });
  const v = game.view(s, -1);
  assert.equal(v.history, undefined);
  assert.equal(v.moves, 0);
  assert.deepEqual(game.view(s, 0), v);
});

function playGame(levels, opts) {
  let s = game.setup(2, opts);
  let steps = 0;
  while (!game.isOver(s)) {
    assert.ok(++steps < 600, 'game too long');
    const seat = game.currentSeat(s);
    const before = s.moves;
    const a = game.bot(s, seat, levels[seat]);
    assert.ok(R.legalActions(s, seat).some((x) => JSON.stringify(x) === JSON.stringify(a)), `illegal bot action ${JSON.stringify(a)}`);
    s = ok(game.applyAction(s, seat, a));
    assert.equal(s.moves, before + 1);
  }
  const res = game.result(s);
  assert.equal(res.ranking.length, 2);
  assert.deepEqual(res.ranking.map((r) => r.seat).sort(), [0, 1]);
  assert.ok(res.ranking.every((r) => r.place >= 1));
  assert.ok(res.winners.every((w) => res.ranking.find((r) => r.seat === w).place === 1));
  return s;
}

test('bots play 20 complete games (easy and normal mixed), always legal', () => {
  const combos = [['easy', 'easy'], ['easy', 'normal'], ['normal', 'easy'], ['normal', 'normal']];
  for (let g = 0; g < 20; g++) playGame(combos[g % 4], { fly: g % 3 !== 0, drawMoves: g % 2 ? 20 : 50, repetition: true });
});

test('normal beats easy most of the time', () => {
  let normal = 0;
  const N = 12;
  for (let g = 0; g < N; g++) {
    const levels = g % 2 ? ['easy', 'normal'] : ['normal', 'easy'];
    const s = playGame(levels, {});
    if (s.result.winners.length === 1 && levels[s.result.winners[0]] === 'normal') normal++;
  }
  assert.ok(normal >= 9, `normal won ${normal} of ${N}`);
});

test('the bot works on the view a client receives and from the removal step', () => {
  let s = R.createGame(2);
  s = ok(place(s, 0, 0)); s = ok(place(s, 1, 9)); s = ok(place(s, 0, 1)); s = ok(place(s, 1, 10)); s = ok(place(s, 0, 2));
  const a = chooseAction(game.view(s, 0), 0, 'normal');
  assert.equal(a.type, 'remove');
  ok(R.applyAction(s, 0, a));
  assert.equal(chooseAction(game.view(s, 1), 1, 'normal'), null);
  // The bot closes a mill that wins at once.
  const m = pos([0, 1, 14, 20], [9, 18, 23], 0);
  const b = chooseAction(m, 0, 'normal');
  assert.deepEqual(b, { type: 'move', from: 14, to: 2 });
});
