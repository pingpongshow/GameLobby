import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';
import game from './index.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
// A position where `seat` must move with die `die`.
function pos(pawns, { players = 2, turn = 0, die = 3 } = {}) {
  const s = R.createGame(players, { seed: 5 });
  s.pawns = pawns.map((l) => l.slice());
  Object.assign(s, { turn, die, phase: 'move' });
  return s;
}
// Seat 1's progress for the square that seat 0 reaches at progress p (2 players: seat 1 starts 26 squares later).
const other = (p) => (p - 26 + 52) % 52;

test('setup: everyone starts in the yard; seats sit in opposite quarters with two players', () => {
  const s = R.createGame(2, { seed: 1 });
  assert.deepEqual(s.quarter, [0, 2]);
  assert.deepEqual(s.pawns, [[-1, -1, -1, -1], [-1, -1, -1, -1]]);
  assert.deepEqual(R.createGame(4, { pawns: 2 }).pawns[3], [-1, -1]);
  assert.equal(R.createGame(3).quarter.length, 3);
  assert.equal(R.SAFE.size, 8);
  assert.throws(() => R.createGame(5));
});

test('a 6 is needed to come out; a 6 rolls again; no move is skipped with the roll shown', () => {
  let s = R.createGame(2, { seed: 11 });
  // Find a seed whose first roll is not a 6.
  let seed = 1;
  for (;; seed++) { const t = ok(R.applyAction(R.createGame(2, { seed }), 0, { type: 'roll' })); if (t.last.die !== 6) { s = t; break; } }
  assert.equal(s.skipped.seat, 0);
  assert.equal(s.skipped.why, 'no move');
  assert.equal(s.turn, 1);
  assert.equal(s.phase, 'roll');
  // Coming out with a 6, then rolling again.
  const t = ok(R.applyAction(pos([[-1, -1, -1, -1], [-1, -1, -1, -1]], { die: 6 }), 0, { type: 'move', pawn: 2 }));
  assert.equal(t.pawns[0][2], 0);
  assert.equal(t.last.entered, true);
  assert.equal(t.turn, 0);
  assert.equal(t.phase, 'roll');
  assert.match(R.applyAction(pos([[-1, -1, -1, -1], [-1, -1, -1, -1]], { die: 5 }), 0, { type: 'move', pawn: 0 }).error, /need a 6/);
});

test('three sixes in a row forfeit the turn', () => {
  // Find a seed giving 6, 6, 6 for the first rolls of seat 0 with a pawn out to move.
  let found = false;
  for (let seed = 1; seed < 200000 && !found; seed++) {
    let s = R.createGame(2, { seed, pawns: 4 });
    s.pawns[0] = [10, 20, 30, 40];
    for (let k = 0; k < 3; k++) {
      s = ok(R.applyAction(s, 0, { type: 'roll' }));
      if (s.last.die !== 6) break;
      if (k === 2) {
        found = true;
        assert.equal(s.skipped.why, 'three sixes');
        assert.equal(s.turn, 1);
        assert.equal(s.phase, 'roll');
        break;
      }
      s = ok(R.applyAction(s, 0, { type: 'move', pawn: 0 }));
      assert.equal(s.turn, 0);
    }
  }
  assert.ok(found);
});

test('capturing sends a lone pawn home, but not on a safe square', () => {
  // Seat 0 at progress 4 rolls 3 -> progress 7 (square 8, not safe). Seat 1 sits there.
  const s = pos([[4, -1, -1, -1], [other(7), -1, -1, -1]], { die: 3 });
  assert.equal(R.squareOf(s, 1, other(7)), R.squareOf(s, 0, 7));
  const t = ok(R.applyAction(s, 0, { type: 'move', pawn: 0 }));
  assert.equal(t.pawns[1][0], -1);
  assert.deepEqual(t.last.captured, [{ seat: 1, pawn: 0 }]);
  // Progress 8 is the safe square 8 after the start.
  assert.ok(R.SAFE.has(R.squareOf(s, 0, 8)));
  const u = ok(R.applyAction(pos([[5, -1, -1, -1], [other(8), -1, -1, -1]], { die: 3 }), 0, { type: 'move', pawn: 0 }));
  assert.equal(u.pawns[1][0], other(8));
  assert.deepEqual(u.last.captured, []);
  // Start squares are safe too.
  const v = ok(R.applyAction(pos([[-1, -1, -1, -1], [other(0), -1, -1, -1]], { die: 6 }), 0, { type: 'move', pawn: 0 }));
  assert.equal(v.pawns[1][0], other(0));
});

test('blocks: nobody passes two pawns of one colour, opponents cannot land on them', () => {
  const blockAt = other(10);
  const s = pos([[7, 5, -1, -1], [blockAt, blockAt, -1, -1]], { die: 4 });
  assert.deepEqual(R.legalPawns(s, 0), [1], 'pawn 0 would pass the block; pawn 1 stops short');
  assert.equal(R.applyAction(s, 0, { type: 'move', pawn: 0 }).ok, false);
  const t = pos([[7, -1, -1, -1], [blockAt, blockAt, -1, -1]], { die: 3 });
  assert.deepEqual(R.legalPawns(t, 0), [], 'cannot land on the block');
  // Your own block stops your own pawns too.
  const w = pos([[8, 10, 10, -1], [-1, -1, -1, -1]], { die: 4 });
  assert.equal(R.target(w, 0, 0, 4), null);
  assert.equal(R.target(w, 0, 0, 2), 10, 'you may land on your own block');
  // An opponent block on your start square keeps you in the yard.
  const y = pos([[-1, -1, -1, -1], [other(0), other(0), -1, -1]], { die: 6 });
  assert.deepEqual(R.legalPawns(y, 0), []);
});

test('home column: exact roll needed; getting all pawns home wins', () => {
  const s = pos([[54, 56, 56, 56], [10, -1, -1, -1]], { die: 3 });
  assert.deepEqual(R.legalPawns(s, 0), []);
  const t = ok(R.applyAction(pos([[54, 56, 56, 56], [10, 20, -1, -1]], { die: 2 }), 0, { type: 'move', pawn: 0 }));
  assert.equal(t.phase, 'over');
  assert.deepEqual(t.result.winners, [0]);
  assert.deepEqual(t.result.ranking.map((r) => [r.seat, r.place]), [[0, 1], [1, 2]]);
  // Ranking: pawns home first, then progress.
  const u = ok(R.applyAction(pos([[54, 56, 56, 56], [10, 20, -1, -1], [56, -1, -1, -1]], { players: 3, die: 2 }), 0, { type: 'move', pawn: 0 }));
  assert.deepEqual(u.result.ranking.map((r) => r.seat), [0, 2, 1]);
});

test('illegal actions are rejected and the input is never mutated', () => {
  const s = R.createGame(3, { seed: 9 });
  const before = structuredClone(s);
  assert.match(R.applyAction(s, 1, { type: 'roll' }).error, /not your turn/);
  assert.match(R.applyAction(s, 0, { type: 'move', pawn: 0 }).error, /Roll/);
  assert.equal(R.applyAction(s, 0, { type: 'dance' }).ok, false);
  assert.equal(R.applyAction(s, 0, 'roll').ok, false);
  const t = ok(R.applyAction(s, 0, { type: 'roll' }));
  ok(R.applyAction(s, 2, { type: 'resign' }));
  assert.deepEqual(s, before);
  const m = pos([[5, -1, -1, -1], [-1, -1, -1, -1]], { die: 2 });
  assert.match(R.applyAction(m, 0, { type: 'roll' }).error, /Move a pawn/);
  assert.equal(R.applyAction(m, 0, { type: 'move', pawn: 7 }).ok, false);
  assert.equal(R.applyAction(m, 0, { type: 'move', pawn: '0' }).ok, false);
  void t;
});

test('the seed never reaches a view; moves counter is there', () => {
  const s = R.createGame(4, { seed: 1234 });
  for (const seat of [-1, 0, 3]) {
    const v = game.view(s, seat);
    assert.equal('seed' in v, false);
    assert.equal(v.moves, 0);
    assert.equal(JSON.stringify(v).includes('"seed"'), false);
  }
});

test('resign: the last two players ends it; otherwise play goes on without that seat', () => {
  const s = R.createGame(2, { seed: 2 });
  const t = ok(R.applyAction(s, 0, { type: 'resign' }));
  assert.equal(t.phase, 'over');
  assert.deepEqual(t.result.winners, [1]);
  assert.equal(t.result.ranking[1].seat, 0);
  let u = ok(R.applyAction(R.createGame(3, { seed: 2 }), 0, { type: 'resign' }));
  assert.equal(u.phase, 'roll');
  assert.equal(u.turn, 1);
  assert.equal(R.applyAction(u, 0, { type: 'resign' }).ok, false);
  u = ok(R.applyAction(u, 2, { type: 'resign' }));
  assert.equal(u.phase, 'over');
  assert.deepEqual(u.result.winners, [1]);
  assert.deepEqual(u.result.ranking.map((r) => r.place), [1, 2, 3]);
});

test('bots play 24 complete games at every player count with only legal actions', () => {
  for (let g = 0; g < 24; g++) {
    const n = 2 + (g % 3);
    let s = game.setup(n, { pawns: g % 2 ? 2 : 4 });
    const levels = [...Array(n)].map((_, i) => ((i + g) % 2 ? 'easy' : 'normal'));
    let steps = 0;
    while (!game.isOver(s)) {
      const seat = game.currentSeat(s);
      const v = game.view(s, seat);
      const a = chooseAction(v, seat, levels[seat]);
      assert.ok(R.legalActions(s, seat).some((x) => x.type === a.type && x.pawn === a.pawn), 'bot action is legal');
      const moves = s.moves;
      s = ok(game.applyAction(s, seat, a));
      assert.equal(s.moves, moves + 1);
      assert.ok(++steps < 5000);
    }
    const res = game.result(s);
    assert.equal(res.ranking.length, n);
    assert.equal(res.winners.length, 1);
    assert.equal(res.ranking[0].place, 1);
    assert.deepEqual(res.ranking.map((r) => r.seat).sort(), [...Array(n).keys()]);
  }
});

test('normal beats easy more often than not', () => {
  let normal = 0;
  const N = 60;
  for (let g = 0; g < N; g++) {
    let s = R.createGame(2, { seed: 1000 + g });
    const levels = g % 2 ? ['easy', 'normal'] : ['normal', 'easy'];
    while (s.phase !== 'over') s = ok(R.applyAction(s, s.turn, chooseAction(R.viewFor(s), s.turn, levels[s.turn])));
    if (levels[s.result.winners[0]] === 'normal') normal++;
  }
  assert.ok(normal >= 0.6 * N, `normal won ${normal} of ${N}`);
});
