import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const place = (s, seat, r, c) => ok(R.applyAction(s, seat, { type: 'place', r, c }));

// Place pieces in order from a list of [r,c] given in placement order.
function placed(n, squares) {
  let s = R.createGame(n);
  for (const [r, c] of squares) s = place(s, s.turn, r, c);
  return s;
}

// Wall off a full rectangle region border (between rows/cols) directly in state.
function fence(s, keys) { for (const k of keys) s.walls[k] = 0; return s; }

test('createGame validates player count and uses snake placement order', () => {
  assert.throws(() => R.createGame(1));
  assert.throws(() => R.createGame(5));
  const s = R.createGame(3);
  assert.deepEqual(s.placeOrder, [0, 1, 2, 2, 1, 0]);
  assert.equal(s.turn, 0);
  assert.equal(s.phase, 'place');
});

test('placement: turn order, occupied squares rejected, then move phase starts with seat 0', () => {
  let s = R.createGame(2);
  assert.equal(R.applyAction(s, 1, { type: 'place', r: 0, c: 0 }).error, 'It is not your turn');
  s = place(s, 0, 3, 3);
  assert.equal(s.turn, 1);
  assert.match(R.applyAction(s, 1, { type: 'place', r: 3, c: 3 }).error, /taken/);
  assert.match(R.applyAction(s, 1, { type: 'place', r: 7, c: 0 }).error, /off the board/);
  s = place(s, 1, 0, 0);
  assert.equal(s.turn, 1); // snake: seat 1 places twice in a row
  s = place(s, 1, 6, 6);
  s = place(s, 0, 0, 6);
  assert.equal(s.phase, 'move');
  assert.equal(s.turn, 0);
  assert.match(R.applyAction(s, 0, { type: 'place', r: 1, c: 1 }).error, /already placed/);
});

test('edges are normalised and the board edge counts as a wall', () => {
  const s = R.createGame(2);
  assert.equal(R.edgeKey(s, 2, 2, 'N'), '1,2,S');
  assert.equal(R.edgeKey(s, 2, 2, 'W'), '2,1,E');
  assert.equal(R.edgeKey(s, 0, 0, 'N'), null);
  assert.ok(R.hasWall(s, 0, 0, 'W'));
  assert.deepEqual(R.openSides(s, 0, 0), ['E', 'S']);
  assert.equal(R.openSides(s, 3, 3).length, 4);
});

test('reachable: 0-2 steps, turning allowed, blocked by walls and pieces', () => {
  let s = placed(2, [[3, 3], [0, 0], [6, 6], [3, 4]]); // seat0: (3,3),(3,4)? no: order 0,1,1,0
  // seat0 pieces: (3,3) and (3,4); seat1: (0,0),(6,6)
  const sq = (list) => list.map((q) => `${q.r},${q.c}`).sort();
  let reach = sq(R.reachable(s, 0, 0));
  assert.ok(reach.includes('3,3'));              // staying put is allowed
  assert.ok(!reach.includes('3,4'));             // own piece blocks
  assert.ok(!reach.includes('3,5'));             // cannot jump over it
  assert.ok(reach.includes('2,4'));              // turn: up then right
  assert.ok(reach.includes('1,3') && reach.includes('5,3') && reach.includes('3,1'));
  assert.ok(!reach.includes('0,3'));             // 3 steps away
  assert.equal(reach.length, 1 + 3 + 7);         // 0 steps + 3 neighbours + 7 squares two steps away

  s = fence(structuredClone(s), ['2,3,S']);      // hedge north of (3,3)
  reach = sq(R.reachable(s, 0, 0));
  assert.ok(!reach.includes('2,3') && !reach.includes('1,3'));
  assert.ok(reach.includes('2,2'));              // around via the west
});

test('move must stop on a reachable square and add a hedge on an open side of it', () => {
  let s = placed(2, [[3, 3], [0, 0], [6, 6], [5, 5]]);
  const bad = (a) => R.applyAction(s, 0, { type: 'move', ...a }).error;
  assert.match(bad({ piece: 0, to: { r: 0, c: 3 }, wall: 'N' }), /cannot reach/);
  assert.match(bad({ piece: 0, to: { r: 3, c: 4 }, wall: 'Q' }), /Pick a side/);
  assert.match(bad({ piece: 5, to: { r: 3, c: 4 }, wall: 'N' }), /No such piece/);
  assert.match(R.applyAction(s, 1, { type: 'move', piece: 0, to: { r: 0, c: 1 }, wall: 'S' }).error, /not your turn/);
  // Step north to (2,3) and hedge its north side.
  s = ok(R.applyAction(s, 0, { type: 'move', piece: 0, to: { r: 2, c: 3 }, wall: 'N' }));
  assert.deepEqual(s.pieces[0][0], { r: 2, c: 3 });
  assert.equal(s.walls['1,3,S'], 0);
  assert.equal(s.turn, 1);
  s = ok(R.applyAction(s, 1, { type: 'move', piece: 0, to: { r: 0, c: 0 }, wall: 'E' }));
  // Seat 0 cannot plant where a hedge already stands.
  assert.match(R.applyAction(s, 0, { type: 'move', piece: 0, to: { r: 2, c: 3 }, wall: 'N' }).error, /already a hedge/);
  // A move rejected does not change the state.
  assert.equal(s.turn, 0);
});

test('legalActions lists only valid actions', () => {
  const s = placed(2, [[3, 3], [0, 0], [6, 6], [5, 5]]);
  const acts = R.legalActions(s, 0);
  assert.ok(acts.length > 20);
  for (const a of acts) assert.ok(R.applyAction(s, 0, a).ok);
  assert.deepEqual(R.legalActions(s, 1), []);
});

// Corner (0,0) region of 1 square for seat 1; everything else shared until sealed.
test('regions and scoring: owned, empty and shared regions; game ends when separated', () => {
  let s = placed(2, [[3, 3], [0, 0], [6, 6], [5, 5]]);
  // Seal seat 1's piece at (0,0) with a hedge to its south; east is the last open side.
  s = fence(s, ['0,0,S']);
  s = ok(R.applyAction(s, 0, { type: 'move', piece: 0, to: { r: 3, c: 3 }, wall: 'N' }));
  assert.equal(s.phase, 'move');
  // Seat 1 closes the east side of (0,0): seat 1 has (0,0) alone, but (6,6) still shares the big region.
  s = ok(R.applyAction(s, 1, { type: 'move', piece: 0, to: { r: 0, c: 0 }, wall: 'E' }));
  assert.equal(s.phase, 'move');
  const regs = R.regions(s);
  assert.equal(regs.length, 2);
  // Now cut the lawn in two: a full vertical fence between column 3 and 4 except one gap,
  // so the final hedge separates seat 0 (left) from seat 1's (6,6) piece (right).
  const keys = [];
  for (let r = 0; r < 7; r++) if (r !== 6) keys.push(`${r},3,E`);
  s = fence(s, keys);
  // Seat 0 pieces: (3,3) and (5,5) -> move (5,5) to the left side first.
  assert.equal(s.turn, 0);
  s = ok(R.applyAction(s, 0, { type: 'move', piece: 1, to: { r: 6, c: 4 }, wall: 'N' }));
  // Seat 1: (6,6) stays and builds west; still shared because (6,4) is right of column 3.
  s = ok(R.applyAction(s, 1, { type: 'move', piece: 1, to: { r: 6, c: 6 }, wall: 'N' }));
  // Seat 0: (6,4) moves to (6,3) and closes the gap on its east side.
  s = ok(R.applyAction(s, 0, { type: 'move', piece: 1, to: { r: 6, c: 3 }, wall: 'E' }));
  assert.equal(s.phase, 'over');
  assert.equal(s.result.reason, 'separated');
  // Left part: columns 0-3 = 28 squares minus (0,0) which is seat 1's 1-square garden = 27.
  // Right part: columns 4-6 = 21 squares for seat 1, plus (0,0) = 22.
  assert.deepEqual(s.result.scores, [27, 22]);
  assert.deepEqual(s.result.winners, [0]);
  assert.equal(s.result.ranking[0].seat, 0);
  assert.equal(s.result.ranking[1].place, 2);
});

test('a piece sealed alone scores; shared regions score for nobody', () => {
  let s = placed(3, [[0, 0], [0, 6], [6, 0], [6, 6], [3, 6], [3, 0]]);
  s = fence(s, ['0,0,E', '0,0,S']);
  assert.ok(R.isContested(s, 0)); // (3,0) is still in the big region
  const sc = R.score(s);
  assert.equal(sc.scores[0], 1); // (0,0) alone; the big shared region counts for nobody
  assert.equal(sc.scores[1], 0);
  assert.equal(sc.scores[2], 0);
});

test('players whose pieces are all sealed in are skipped', () => {
  let s = placed(3, [[0, 0], [0, 6], [6, 0], [6, 6], [3, 6]]);
  s = fence(s, ['0,1,E', '0,0,S', '0,1,S']);
  s = place(s, 0, 0, 1); // seat 0 now has (0,0) and (0,1), fenced off together
  assert.equal(s.phase, 'move');
  assert.equal(s.turn, 1);
  s = ok(R.applyAction(s, 1, { type: 'move', piece: 0, to: { r: 0, c: 6 }, wall: 'W' }));
  assert.equal(s.turn, 2);
  s = ok(R.applyAction(s, 2, { type: 'move', piece: 0, to: { r: 6, c: 0 }, wall: 'E' }));
  assert.equal(s.turn, 1);
  assert.equal(R.score(s).scores[0], 2);
});

test('ranking ties: total, then largest region, then shared place', () => {
  // Build a lawn split in two equal halves of rows 0-2 and 4-6 with row 3 split in half too.
  let s = placed(2, [[0, 0], [6, 6], [6, 5], [0, 1]]);
  const keys = [];
  for (let c = 0; c < 7; c++) keys.push(`2,${c},S`); // wall between rows 2 and 3
  for (let c = 0; c < 7; c++) keys.push(`3,${c},S`); // wall between rows 3 and 4
  s = fence(s, keys);
  // Top 21 for seat 0, bottom 21 for seat 1, middle row 7 empty -> both 21, largest 21: shared win.
  const sc = R.score(s);
  assert.deepEqual(sc.scores, [21, 21]);
  assert.deepEqual(sc.winners, [0, 1]);
  assert.equal(sc.ranking[1].place, 1);
  // Split seat 1's bottom into 14 + 7 (fence between rows 5 and 6) and give it the middle row: 28 vs 21.
  s.walls['3,0,S'] = undefined; delete s.walls['3,0,S'];
  const s2 = fence(structuredClone(s), ['5,0,S', '5,1,S', '5,2,S', '5,3,S', '5,4,S', '5,5,S', '5,6,S']);
  const sc2 = R.score(s2);
  // seat1 pieces at (6,6),(6,5) live in row 6 only (7 squares); rows 3-5 (21) have no piece.
  assert.deepEqual(sc2.scores, [21, 7]);
  assert.deepEqual(sc2.winners, [0]);
  // Same totals, different largest region: seat 0 has 10+11, seat 1 has 21.
  const s3 = placed(2, [[0, 0], [6, 6], [6, 5], [0, 6]]);
  fence(s3, keys);
  for (let r = 0; r < 3; r++) s3.walls[`${r},2,E`] = 0; // top: cols 0-2 (9) | cols 3-6 (12)
  const sc3 = R.score(s3);
  assert.deepEqual(sc3.scores, [21, 21]);
  assert.deepEqual(sc3.largest, [12, 21]);
  assert.deepEqual(sc3.winners, [1]);
});

test('resigning: pieces stay, player scores 0 and ranks last; last player standing ends it', () => {
  let s = placed(3, [[0, 0], [0, 6], [6, 0], [6, 6], [3, 6], [3, 0]]);
  s = ok(R.applyAction(s, 1, { type: 'resign' }));
  assert.equal(s.phase, 'move');
  assert.ok(R.pieceAt(s, 0, 6));
  assert.match(R.applyAction(s, 1, { type: 'resign' }).error, /Already/);
  s = ok(R.applyAction(s, 2, { type: 'resign' }));
  assert.equal(s.phase, 'over');
  assert.equal(s.result.reason, 'others-resigned');
  assert.deepEqual(s.result.winners, [0]);
  assert.equal(s.result.ranking.at(-1).resigned, true);
});

test('resigning during placement skips that player\'s remaining placements', () => {
  let s = R.createGame(3);
  s = place(s, 0, 0, 0);
  s = ok(R.applyAction(s, 1, { type: 'resign' }));
  assert.equal(s.turn, 2);
  s = place(s, 2, 1, 1);
  s = place(s, 2, 2, 2);
  assert.equal(s.turn, 0); // seat 1's second placement skipped
  s = place(s, 0, 3, 3);
  assert.equal(s.phase, 'move');
  assert.deepEqual(s.pieces[1], [null, null]);
});

test('applyAction never mutates its input', () => {
  const s = placed(2, [[3, 3], [0, 0], [6, 6], [5, 5]]);
  const before = JSON.stringify(s);
  R.applyAction(s, 0, { type: 'move', piece: 0, to: { r: 3, c: 4 }, wall: 'E' });
  assert.equal(JSON.stringify(s), before);
});

test('bots finish 2, 3 and 4 player games with consistent scores', () => {
  for (const n of [2, 3, 4]) {
    for (const level of ['easy', 'normal']) {
      let s = R.createGame(n);
      let turns = 0;
      while (s.phase !== 'over') {
        s = ok(R.applyAction(s, s.turn, chooseAction(s, s.turn, level)));
        assert.ok(++turns < 200, 'game should end');
      }
      // Every scored square lies in a region owned by exactly one player.
      const owned = R.regions(s).filter((g) => g.owners.length === 1);
      assert.equal(s.result.scores.reduce((a, b) => a + b, 0), owned.reduce((a, g) => a + g.cells.length, 0));
      assert.ok(!R.regions(s).some((g) => g.owners.length > 1));
    }
  }
});

test('normal bot beats a random mover most of the time', () => {
  let wins = 0;
  for (let g = 0; g < 10; g++) {
    let s = R.createGame(2);
    while (s.phase !== 'over') {
      const acts = R.legalActions(s, s.turn);
      const a = s.turn === 0 ? chooseAction(s, 0, 'normal') : acts[Math.floor(Math.random() * acts.length)];
      s = ok(R.applyAction(s, s.turn, a));
    }
    if (s.result.winners.includes(0)) wins++;
  }
  assert.ok(wins >= 8, `normal bot won ${wins}/10`);
});

test('last move records the exact path walked, square by square, around hedges', () => {
  let s = placed(2, [[3, 3], [0, 0], [6, 6], [5, 5]]);
  s.walls['2,3,S'] = 1; // hedge north of (3,3): to reach (2,3) the gardener must go round
  // (3,3) -> (2,3) is blocked directly; (2,3) is 3 steps away, so try (2,2) via (3,2).
  s = ok(R.applyAction(s, 0, { type: 'move', piece: 0, to: { r: 2, c: 2 }, wall: 'W' }));
  assert.deepEqual(s.last.path, [[3, 3], [3, 2], [2, 2]]);
  s = ok(R.applyAction(s, 1, { type: 'move', piece: 0, to: { r: 0, c: 0 }, wall: 'E' }));
  assert.deepEqual(s.last.path, [[0, 0]]); // staying put
  s = ok(R.applyAction(s, 0, { type: 'move', piece: 1, to: { r: 5, c: 4 }, wall: 'S' }));
  assert.deepEqual(s.last.path, [[5, 5], [5, 4]]);
});

test('every recorded path is a legal walk: orthogonal steps, no hedges, no pieces, at most 2', () => {
  let s = R.createGame(3);
  while (s.phase !== 'over') {
    const prev = s;
    s = ok(R.applyAction(s, s.turn, chooseAction(s, s.turn, 'easy')));
    if (s.last.type !== 'move') continue;
    const p = s.last.path;
    assert.deepEqual(p[0], [s.last.from.r, s.last.from.c]);
    assert.deepEqual(p.at(-1), [s.last.to.r, s.last.to.c]);
    assert.ok(p.length <= 3);
    for (let i = 1; i < p.length; i++) {
      const [r0, c0] = p[i - 1], [r1, c1] = p[i];
      assert.equal(Math.abs(r1 - r0) + Math.abs(c1 - c0), 1);
      const side = r1 < r0 ? 'N' : r1 > r0 ? 'S' : c1 > c0 ? 'E' : 'W';
      assert.ok(!R.hasWall(prev, r0, c0, side), 'path crosses a hedge');
      const other = R.pieceAt(prev, r1, c1);
      assert.ok(!other, 'path walks through a piece');
    }
  }
});

test('lawn size option: 7, 9 or 11 squares, anything else is refused', () => {
  assert.equal(R.createGame(2).size, 7);
  assert.equal(R.createGame(2, 9).size, 9);
  assert.throws(() => R.createGame(2, 8));
  assert.throws(() => R.createGame(2, 13));
  // A gardener on the far corner of an 11x11 lawn is legal there.
  let s = R.createGame(2, 11);
  s = place(s, 0, 10, 10);
  assert.deepEqual(s.pieces[0][0], { r: 10, c: 10 });
  assert.equal(R.applyAction(R.createGame(2), 0, { type: 'place', r: 10, c: 10 }).ok, false);
});

test('bots finish games on 9x9 and 11x11 lawns', () => {
  for (const size of [9, 11]) {
    for (const n of [2, 4]) {
      let s = R.createGame(n, size);
      let turns = 0;
      const t0 = Date.now();
      while (s.phase !== 'over') {
        s = ok(R.applyAction(s, s.turn, chooseAction(s, s.turn, 'normal')));
        assert.ok(++turns < 2 * size * (size - 1) + 20, 'game should end');
      }
      const owned = R.regions(s).filter((g) => g.owners.length === 1);
      assert.equal(s.result.scores.reduce((a, b) => a + b, 0), owned.reduce((a, g) => a + g.cells.length, 0));
      assert.ok((Date.now() - t0) / turns < 200, 'normal bot should stay quick on big lawns');
    }
  }
});
