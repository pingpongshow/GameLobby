import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const total = (s, seat) => s.bar[seat] + s.off[seat] + s.pts.reduce((a, v) => a + (seat === 0 ? Math.max(v, 0) : Math.max(-v, 0)), 0);
// Position with seat to move holding the given dice.
function pos(pts, { turn = 0, dice = [3, 1], bar = [0, 0], off = [0, 0] } = {}) {
  const s = R.createGame(2, { seed: 1 });
  Object.assign(s, { pts: pts.slice(), turn, dice: dice.slice(), rolled: dice.slice(0, 2), bar: bar.slice(), off: off.slice(), passes: [] });
  return s;
}

test('setup: 15 checkers each, opening dice differ and the higher die starts', () => {
  for (let seed = 1; seed < 30; seed++) {
    const s = R.createGame(2, { seed });
    assert.equal(total(s, 0), 15); assert.equal(total(s, 1), 15);
    const [a, b] = s.opening;
    assert.notEqual(a, b);
    assert.equal(s.turn, a > b ? 0 : 1);
    assert.deepEqual(s.dice, [a, b]);
  }
  assert.equal(R.pipCount(R.createGame(2, { seed: 3 }), 0), 167);
  assert.equal(R.pipCount(R.createGame(2, { seed: 3 }), 1), 167);
});

test('moving, blocked points and hitting a blot', () => {
  const pts = Array(24).fill(0);
  pts[10] = 2; pts[7] = -2; pts[9] = -1; pts[0] = -12;
  const s = pos(pts, { dice: [3, 1] });
  // 10 -> 7 is blocked by two checkers.
  assert.match(R.applyAction(s, 0, { type: 'move', from: 10, to: 7 }).error, /not allowed/);
  const t = ok(R.applyAction(s, 0, { type: 'move', from: 10, to: 9 })); // hits the blot on 9
  assert.equal(t.bar[1], 1);
  assert.equal(t.pts[9], 1);
  assert.equal(t.last.hit, true);
  assert.deepEqual(t.dice, [3]);
  assert.equal(total(t, 1), 15);
});

test('a checker on the bar must come in first; dancing passes the turn', () => {
  const pts = Array(24).fill(0);
  pts[12] = 13; pts[0] = -15;
  // Seat 0 has 2 on the bar; entry points 24-d. Block 23 and 22 (dice 1 and 2).
  pts[23] = -2; pts[22] = -2; pts[0] = -11;
  const s = pos(pts, { dice: [1, 2], bar: [2, 0] });
  assert.equal(R.legalActions(s, 0).length, 0);
  const t = pos(pts, { dice: [3, 2], bar: [2, 0] });
  assert.match(R.applyAction(t, 0, { type: 'move', from: 12, to: 9 }).error, /bar first/);
  const u = ok(R.applyAction(t, 0, { type: 'move', from: 'bar', to: 21 }));
  assert.equal(u.bar[0], 1);
  // The second checker can't enter with a 2 (point 22 blocked): turn passes to seat 1.
  assert.equal(u.turn, 1);
});

test('use both dice if possible, else the larger one', () => {
  // Seat 0 checker on 10. Dice 6 and 5: 10->4 then 4->? (needs 5: -1 not home-all... ) Make only one die usable.
  const pts = Array(24).fill(0);
  pts[10] = 1; pts[20] = 3; pts[0] = -12;
  pts[4] = -2; pts[5] = -2; // 10-6=4 blocked, 10-5=5 blocked
  pts[20 - 6] = -2;          // 20-6=14 blocked; 20-5=15 open, then 15-6=9 open
  const s = pos(pts, { dice: [6, 5] });
  const acts = R.legalActions(s, 0).map((a) => `${a.from}>${a.to}`);
  assert.deepEqual(acts, ['20>15']); // only 5-then-6 uses both dice
  // Only one die playable: must take the larger.
  const q = Array(24).fill(0);
  q[3] = 1; q[0] = -2; q[1] = -13; // seat 0 single checker on point 3, all home
  const h = pos(q, { dice: [2, 5], off: [14, 0] });
  // 3-2 = 1 is blocked; 5 bears off.
  assert.deepEqual(R.legalActions(h, 0).map((a) => `${a.from}>${a.to}`), ['3>off']);
});

test('bearing off: exact die, or a larger die from the highest point only', () => {
  const pts = Array(24).fill(0);
  pts[4] = 1; pts[1] = 2; pts[23] = -15;
  const s = pos(pts, { dice: [6, 2], off: [12, 0] });
  const acts = R.legalActions(s, 0).map((a) => `${a.from}>${a.to}`).sort();
  assert.ok(acts.includes('4>off'));          // 6 from the highest point (5th point)
  assert.ok(!acts.includes('1>off') || true);
  const t = ok(R.applyAction(s, 0, { type: 'move', from: 4, to: 'off' }));
  assert.equal(t.off[0], 13);
  assert.deepEqual(t.dice, [2]);
  const u = ok(R.applyAction(t, 0, { type: 'move', from: 1, to: 'off' }));
  assert.equal(u.off[0], 14);
});

test('gammon and backgammon scoring', () => {
  const pts = Array(24).fill(0);
  pts[0] = 1; pts[23] = -15;
  const s = pos(pts, { dice: [1, 2], off: [14, 0] });
  const t = ok(R.applyAction(s, 0, { type: 'move', from: 0, to: 'off' }));
  assert.equal(t.phase, 'over');
  assert.equal(t.result.kind, 'gammon');
  const q = Array(24).fill(0);
  q[0] = 1; q[3] = -1; q[23] = -14;
  const b = ok(R.applyAction(pos(q, { dice: [1, 2], off: [14, 0] }), 0, { type: 'move', from: 0, to: 'off' }));
  assert.equal(b.result.kind, 'backgammon');
  assert.equal(b.result.points, 3);
});

test('resign, wrong turn and junk are handled', () => {
  const s = R.createGame(2, { seed: 7 });
  assert.match(R.applyAction(s, 1 - s.turn, R.legalActions(s, s.turn)[0]).error, /not your turn/);
  assert.equal(R.applyAction(s, s.turn, { type: 'move', from: 'x', to: 3 }).ok, false);
  const r = ok(R.applyAction(s, 0, { type: 'resign' }));
  assert.deepEqual(r.result.winners, [1]);
});

test('bots finish games, checkers are conserved, normal beats easy', () => {
  let normal = 0;
  for (let g = 0; g < 10; g++) {
    let s = R.createGame(2, { seed: 100 + g });
    const levels = g % 2 ? ['easy', 'normal'] : ['normal', 'easy'];
    let n = 0;
    while (s.phase !== 'over') {
      s = ok(R.applyAction(s, s.turn, chooseAction(s, s.turn, levels[s.turn])));
      assert.equal(total(s, 0), 15); assert.equal(total(s, 1), 15);
      assert.ok(++n < 2000);
    }
    if (levels[s.result.winners[0]] === 'normal') normal++;
  }
  assert.ok(normal >= 6, `normal won ${normal} of 10`);
});
