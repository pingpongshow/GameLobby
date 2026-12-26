import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
// Put these balls at the front of the deck.
function rig(s, balls) { s.deck = [...balls, ...s.deck.filter((n) => !balls.includes(n))]; return s; }
const row = (s, seat, r, k = 0) => s.cards[seat][k].slice(r * 5, r * 5 + 5).filter((n) => n);

test('cards: right column ranges, distinct numbers, free centre', () => {
  for (let seed = 1; seed < 30; seed++) {
    const s = R.createGame(8, { seed, cards: 2 });
    assert.equal(s.deck.length, 75);
    assert.equal(new Set(s.deck).size, 75);
    for (const cards of s.cards) for (const card of cards) {
      assert.equal(card[R.FREE], 0);
      assert.equal(new Set(card).size, 25);
      card.forEach((n, i) => { if (n) assert.equal(Math.floor((n - 1) / 15), i % 5); });
    }
    assert.ok(s.daubs.every((d) => d.every((m) => m[R.FREE] && m.filter(Boolean).length === 1)));
  }
  assert.equal(R.letterOf(1), 'B'); assert.equal(R.letterOf(45), 'N'); assert.equal(R.letterOf(75), 'O');
  assert.equal(R.LINES.length, 12);
});

test('auto-daub: a call completing a line wins at once; ties share', () => {
  let s = R.createGame(3, { seed: 4 });
  // Seat 1's middle row needs four numbers (the free centre counts).
  const mid = row(s, 1, 2);
  assert.equal(mid.length, 4);
  rig(s, mid);
  assert.match(R.applyAction(s, 1, { type: 'call' }).error, /not your turn/);
  for (let i = 0; i < 3; i++) s = act(s, s.turn, { type: 'call' });
  assert.equal(s.phase, 'play');
  assert.equal(s.turn, 0);
  s = act(s, 0, { type: 'call' });
  assert.equal(s.phase, 'over');
  assert.ok(s.result.winners.includes(1));
  assert.equal(s.last.bingo, true);
  assert.equal(s.result.ranking.find((r) => r.seat === 1).place, 1);
  assert.equal(s.result.ranking.length, 3);
  // Daubing and claiming are not used when daubing is automatic.
  const t = R.createGame(2, { seed: 4 });
  assert.match(R.applyAction(t, 1, { type: 'bingo' }).error, /for you/);
  assert.match(R.applyAction(t, 1, { type: 'daub', card: 0, n: 5 }).error, /automatic/);
  // Two players finishing on the same ball share it.
  let u = R.createGame(3, { seed: 8 });
  u.cards[2][0] = u.cards[0][0].slice();
  rig(u, row(u, 0, 0));
  while (u.phase !== 'over') u = act(u, u.turn, { type: 'call' });
  assert.equal(u.called.length, 5);
  assert.deepEqual(u.result.winners, [0, 2]);
  assert.deepEqual(u.result.ranking.filter((r) => r.place === 1).map((r) => r.seat).sort(), [0, 2]);
});

test('full house needs every square', () => {
  let s = R.createGame(1, { seed: 6, pattern: 'full' });
  const nums = s.cards[0][0].filter((n) => n);
  rig(s, nums);
  for (let i = 0; i < 23; i++) s = act(s, 0, { type: 'call' });
  assert.equal(s.phase, 'play');
  s = act(s, 0, { type: 'call' });
  assert.equal(s.phase, 'over');
  assert.match(s.result.title, /after 24 calls/);
});

test('daubing yourself: only called numbers on your card, any time; claims are checked', () => {
  let s = R.createGame(2, { seed: 5, autoDaub: false });
  const col = s.cards[1][0].filter((_, i) => i % 5 === 0); // the B column of seat 1
  rig(s, col);
  s = act(s, 0, { type: 'call' });
  const n = s.called[0];
  assert.match(R.applyAction(s, 1, { type: 'daub', card: 0, n: col[1] }).error, /hasn't been called/);
  assert.match(R.applyAction(s, 1, { type: 'daub', card: 0, n: 99 }).error, /not on that card/);
  assert.match(R.applyAction(s, 1, { type: 'daub', card: 3, n }).error, /No such card/);
  s = act(s, 1, { type: 'daub', card: 0, n });               // out of turn is fine
  assert.match(R.applyAction(s, 1, { type: 'daub', card: 0, n }).error, /already/);
  assert.match(R.applyAction(s, 1, { type: 'bingo' }).error, /No complete line/);
  for (let i = 0; i < 4; i++) s = act(s, s.turn, { type: 'call' });
  assert.equal(s.phase, 'play');                              // nobody wins until they claim
  s = act(s, 1, { type: 'daub', card: 0, nums: col.slice(1) });
  s = act(s, 1, { type: 'bingo' });
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [1]);
  assert.deepEqual(s.wins[0].line, [0, 5, 10, 15, 20]);
});

test('the ball order and seed stay hidden; input is not mutated', () => {
  const s = R.createGame(3, { seed: 2 });
  const copy = structuredClone(s);
  act(s, 0, { type: 'call' });
  act(s, 2, { type: 'resign' });
  R.applyAction(s, 1, { type: 'call' });
  assert.deepEqual(s, copy);
  const v = R.viewFor(s);
  assert.equal(v.deck, undefined);
  assert.equal(v.seed, undefined);
  assert.equal(v.left, 75);
  assert.equal(v.moves, 0);
  assert.equal(R.applyAction(s, 0, { type: 'teleport' }).ok, false);
  assert.equal(R.applyAction(s, 0, { type: 'pass' }).ok, false);
});

test('resigning: the turn moves on, the last player left wins, solo resign has no winner', () => {
  let s = R.createGame(3, { seed: 3 });
  s = act(s, 0, { type: 'resign' });
  assert.equal(s.turn, 1);
  assert.equal(R.applyAction(s, 0, { type: 'call' }).ok, false);
  s = act(s, 1, { type: 'call' });
  assert.equal(s.turn, 2);
  s = act(s, 2, { type: 'resign' });
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [1]);
  assert.equal(s.result.ranking[0].seat, 1);
  const solo = act(R.createGame(1, { seed: 1 }), 0, { type: 'resign' });
  assert.deepEqual(solo.result.winners, []);
  assert.equal(solo.result.ranking.length, 1);
});

function play(players, levels, seed, opts) {
  let s = R.createGame(players, { seed, ...opts });
  let n = 0;
  while (s.phase !== 'over') {
    const seat = s.turn;
    const v = R.viewFor(s);
    const a = chooseAction(v, seat, levels[seat]);
    assert.ok(R.legalActions(s, seat).some((l) => l.type === a.type), JSON.stringify(a));
    s = ok(R.applyAction(s, seat, a));
    assert.equal(s.moves, n + 1);
    assert.ok(++n < 1000);
  }
  return s;
}

test('bots finish games at every player count and setting', () => {
  for (let g = 0; g < 32; g++) {
    const players = 1 + (g % 8);
    const levels = Array.from({ length: players }, (_, i) => ((g + i) % 2 ? 'easy' : 'normal'));
    const opts = { autoDaub: g % 2 === 0, cards: g % 4 < 2 ? 1 : 2, pattern: g % 8 === 7 ? 'full' : 'line' };
    const s = play(players, levels, 70 + g, opts);
    const r = s.result;
    assert.equal(r.ranking.length, players);
    assert.ok(r.winners.length >= 1);
    for (const w of r.winners) {
      assert.equal(r.ranking.find((x) => x.seat === w).place, 1);
      // Every winner's pattern is made of called numbers.
      const win = s.wins.find((x) => x.seat === w);
      const card = s.cards[w][win.card];
      assert.ok(win.line.every((i) => card[i] === 0 || s.called.includes(card[i])));
    }
  }
});
