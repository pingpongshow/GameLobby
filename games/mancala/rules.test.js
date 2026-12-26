import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const sow = (s, seat, pit) => ok(R.applyAction(s, seat, { type: 'sow', pit }));
const total = (s) => s.pits.reduce((a, b) => a + b, 0);
// Build a position: pits given as [p0..p5, store0, p7..p12, store1].
function pos(pits, turn = 0) {
  const s = R.createGame(2);
  s.pits = pits.slice();
  s.turn = turn;
  return s;
}

test('setup: 6 pits of 4 per side, empty stores, seat 0 first', () => {
  const s = R.createGame(2);
  assert.deepEqual(s.pits, [4, 4, 4, 4, 4, 4, 0, 4, 4, 4, 4, 4, 4, 0]);
  assert.equal(s.turn, 0);
  assert.equal(R.legalActions(s, 0).length, 6);
  assert.throws(() => R.createGame(3));
});

test('sowing moves counter-clockwise and passes the turn', () => {
  const s = sow(R.createGame(2), 0, 0);
  assert.deepEqual(s.pits, [0, 5, 5, 5, 5, 4, 0, 4, 4, 4, 4, 4, 4, 0]);
  assert.equal(s.turn, 1);
  assert.deepEqual(s.last.sown, [1, 2, 3, 4]);
});

test('last seed in your own store gives an extra turn', () => {
  const s = sow(R.createGame(2), 0, 2); // 3,4,5,store
  assert.equal(s.pits[6], 1);
  assert.equal(s.turn, 0);
  assert.equal(s.last.extra, true);
  const t = sow(sow(R.createGame(2), 0, 0), 1, 9); // seat 1: 10,11,12,store13
  assert.equal(t.pits[13], 1);
  assert.equal(t.turn, 1);
});

test("sowing skips the opponent's store (both seats)", () => {
  // Seat 0 sows 10 from pit 5: 6,7..12, (skip 13), 0,1,2.
  let s = sow(pos([0, 0, 1, 0, 1, 10, 0, 1, 1, 1, 1, 1, 1, 0]), 0, 5); // pit 2 already holds a seed: no capture
  assert.equal(s.pits[13], 0);
  assert.deepEqual(s.last.sown, [6, 7, 8, 9, 10, 11, 12, 0, 1, 2]);
  assert.equal(s.pits[6], 1);
  // Seat 1 sows 10 from pit 12: 13, 0..5, (skip 6), 7,8,9.
  s = sow(pos([1, 1, 1, 1, 1, 1, 0, 0, 0, 1, 0, 1, 10, 0], 1), 1, 12);
  assert.equal(s.pits[6], 0);
  assert.deepEqual(s.last.sown, [13, 0, 1, 2, 3, 4, 5, 7, 8, 9]);
  assert.equal(total(s), 18);
});

test('capture: last seed in your own empty pit takes it and the pit across', () => {
  const s = sow(pos([0, 0, 2, 0, 1, 0, 0, 5, 3, 0, 0, 0, 0, 0]), 0, 4); // lands in 5, across is 7
  assert.equal(s.pits[5], 0);
  assert.equal(s.pits[7], 0);
  assert.equal(s.pits[6], 6);
  assert.deepEqual(s.last.capture, { pit: 5, from: 7, seeds: 6 });
  assert.equal(s.turn, 1);
});

test('no capture from an empty own pit when the pit across is empty', () => {
  const s = sow(pos([0, 0, 2, 0, 1, 0, 0, 0, 3, 0, 0, 0, 0, 0]), 0, 4); // across (7) is empty
  assert.equal(s.pits[5], 1);
  assert.equal(s.pits[6], 0);
  assert.equal(s.last.capture, null);
});

test("no capture when landing in an empty pit on the opponent's side", () => {
  const s = sow(pos([1, 0, 0, 0, 0, 3, 0, 0, 0, 2, 0, 0, 0, 0]), 0, 5); // 6,7,8 -> lands on 8 (seat 1's)
  assert.equal(s.pits[8], 1);
  assert.equal(s.pits[6], 1);
  assert.equal(s.last.capture, null);
});

test('no capture when the landing pit already had seeds', () => {
  const s = sow(pos([0, 0, 0, 1, 1, 0, 0, 0, 3, 0, 0, 0, 0, 0]), 0, 3); // lands in 4, which held 1
  assert.equal(s.pits[4], 2);
  assert.equal(s.last.capture, null);
});

test('a 13-seed lap ends back in the emptied start pit and captures', () => {
  const s = sow(pos([13, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 4, 0]), 0, 0);
  // Pits 1-5 get 1, store 1, 7-12 get 1, skip 13, then pit 0 gets the 13th seed; across is pit 12 (4+1=5).
  assert.equal(s.pits[0], 0);
  assert.equal(s.pits[12], 0);
  assert.equal(s.pits[6], 1 + 6);
  assert.equal(total(s), 22);
});

test('end-game sweep: when a side is empty, remaining seeds go to their owner', () => {
  const s = sow(pos([0, 0, 0, 0, 0, 1, 10, 2, 0, 3, 0, 0, 1, 7]), 0, 5); // seat 0's last seed into its store
  assert.equal(s.phase, 'over');
  assert.equal(s.turn, null);
  assert.deepEqual(s.pits, [0, 0, 0, 0, 0, 0, 11, 0, 0, 0, 0, 0, 0, 13]);
  assert.deepEqual(s.last.swept, [0, 6]);
  assert.deepEqual(s.result.scores, [11, 13]);
  assert.deepEqual(s.result.winners, [1]);
  assert.equal(s.last.extra, false); // no extra turn once the game is over
});

test('the game also ends when a capture empties the opponent side', () => {
  const s = sow(pos([0, 0, 0, 1, 0, 2, 5, 0, 4, 0, 0, 0, 0, 5]), 0, 3); // lands in 4, across 8 holds the last 4
  assert.equal(s.phase, 'over');
  assert.equal(s.pits[6], 5 + 5 + 2); // capture 5, sweep own pit 5 (2)
  assert.deepEqual(s.result.scores, [12, 5]);
});

test('draw on equal stores', () => {
  const s = sow(pos([0, 0, 0, 0, 0, 1, 23, 0, 0, 0, 0, 0, 0, 24]), 0, 5);
  assert.deepEqual(s.result.scores, [24, 24]);
  assert.equal(s.result.draw, true);
  assert.deepEqual(s.result.winners.sort(), [0, 1]);
});

test('illegal actions are rejected without changing anything', () => {
  const s = R.createGame(2);
  const before = JSON.stringify(s);
  assert.match(R.applyAction(s, 1, { type: 'sow', pit: 7 }).error, /not your turn/);
  assert.match(R.applyAction(s, 0, { type: 'sow', pit: 8 }).error, /your own pits/);
  assert.match(R.applyAction(s, 0, { type: 'sow', pit: 6 }).error, /your own pits/);
  assert.match(R.applyAction(s, 0, { type: 'sow', pit: 'x' }).error, /your own pits/);
  assert.match(R.applyAction(pos([0, 1, 1, 1, 1, 1, 0, 4, 4, 4, 4, 4, 4, 0]), 0, { type: 'sow', pit: 0 }).error, /empty/);
  assert.match(R.applyAction(s, 0, { type: 'jump' }).error, /Unknown/);
  assert.equal(JSON.stringify(s), before);
});

test('resigning ends the game for the other player', () => {
  const s = ok(R.applyAction(R.createGame(2), 1, { type: 'resign' }));
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [0]);
  assert.equal(s.result.ranking[1].resigned, true);
});

test('bots play complete games; seeds are conserved; normal beats easy', () => {
  let normalWins = 0;
  for (let g = 0; g < 6; g++) {
    let s = R.createGame(2);
    const levels = g % 2 ? ['easy', 'normal'] : ['normal', 'easy'];
    let n = 0;
    while (s.phase !== 'over') {
      s = ok(R.applyAction(s, s.turn, chooseAction(s, s.turn, levels[s.turn])));
      assert.equal(total(s), 48);
      assert.ok(++n < 300);
    }
    assert.equal(s.pits[6] + s.pits[13], 48);
    if (s.result.winners.length === 1 && levels[s.result.winners[0]] === 'normal') normalWins++;
  }
  assert.ok(normalWins >= 5, `normal won ${normalWins}/6`);
});
