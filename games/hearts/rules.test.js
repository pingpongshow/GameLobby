import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
const H = (x) => x.split(' ');
// A hand in the play phase with chosen cards (seat 0 holds the 2 of clubs).
function deal(hands) {
  const s = R.createGame(4, { seed: 1 });
  s.phase = 'play';
  s.hands = hands.map(H);
  s.turn = s.hands.findIndex((h) => h.includes('2c'));
  return s;
}
const FULL = [
  '2c 3c 4c 5c 6c 7c 8c 9c Tc Jc Qc Kc Ac',
  '2d 3d 4d 5d 6d 7d 8d 9d Td Jd Qd Kd Ad',
  '2s 3s 4s 5s 6s 7s 8s 9s Ts Js Qs Ks As',
  '2h 3h 4h 5h 6h 7h 8h 9h Th Jh Qh Kh Ah',
];

test('passing: 3 cards each in seat order, received after everyone has passed', () => {
  let s = R.createGame(4, { seed: 2 });
  assert.equal(s.passDir, 'left');
  const given = s.hands.map((h) => h.slice(0, 3));
  assert.equal(R.applyAction(s, 0, { type: 'pass', cards: given[0].slice(0, 2) }).ok, false);
  assert.match(R.applyAction(s, 1, { type: 'pass', cards: given[1] }).error, /not your turn/);
  for (let i = 0; i < 4; i++) {
    s = act(s, i, { type: 'pass', cards: given[i] });
    if (i < 3) assert.equal(R.viewFor(s, (i + 1) % 4).received[(i + 1) % 4], null);
  }
  assert.equal(s.phase, 'play');
  for (let i = 0; i < 4; i++) {
    assert.equal(s.hands[i].length, 13);
    assert.deepEqual(s.received[(i + 1) % 4], given[i]);
  }
  assert.ok(s.hands[s.turn].includes('2c'));
});

test('first trick: 2 of clubs leads; no points when void unless forced', () => {
  let s = deal(['2c 3c 4c 5c 6c 7c 8c 9c Tc Jc Qc Kc Ac', '2d 3d 4d 5d 6d 7d 8d 9d Td Jd Qd Kd Ad', 'Qs 2h 3h 4h 5h 6h 7h 8h 9h Th Jh Kh Ah', '2s 3s 4s 5s 6s 7s 8s 9s Ts Js Ks As Qh']);
  assert.match(R.applyAction(s, 0, { type: 'play', card: '3c' }).error, /2 of clubs/);
  s = act(s, 0, { type: 'play', card: '2c' });
  assert.deepEqual(R.playable(s, 1).length, 13);            // void in clubs, no points held: anything
  s = act(s, 1, { type: 'play', card: 'Ad' });
  assert.equal(R.playable(s, 2).length, 13, 'only points cards: anything goes');
  s = act(s, 2, { type: 'play', card: 'Qs' });
  assert.ok(!R.playable(s, 3).includes('Qh'), 'a heart is refused when a clean card exists');
  s = act(s, 3, { type: 'play', card: '2s' });
  assert.equal(s.lastTrick.winner, 0);
  assert.equal(s.taken[0], 13);
});

test('following suit and breaking hearts', () => {
  let s = deal(['2c 3c 4h 5h', 'Ac 9d 6h 7h', 'Kc 2d 8h 9h', 'Qc 3d Th Jh'].map((h) => h));
  s.hands = s.hands.map((h) => h); // 4-card hands are enough to test
  s = act(s, 0, { type: 'play', card: '2c' });
  assert.match(R.applyAction(s, 1, { type: 'play', card: '9d' }).error, /follow suit/);
  s = act(s, 1, { type: 'play', card: 'Ac' });
  s = act(s, 2, { type: 'play', card: 'Kc' });
  s = act(s, 3, { type: 'play', card: 'Qc' });
  assert.equal(s.turn, 1);
  assert.match(R.applyAction(s, 1, { type: 'play', card: '6h' }).error, /broken/);
  s = act(s, 1, { type: 'play', card: '9d' });
  s = act(s, 2, { type: 'play', card: '2d' });
  s = act(s, 3, { type: 'play', card: '3d' });
  s = act(s, 0, { type: 'play', card: '4h' });           // void in diamonds: hearts broken
  assert.equal(s.heartsBroken, true);
  assert.equal(s.lastTrick.winner, 1);
  assert.equal(s.lastTrick.points, 1);
});

test('shooting the moon gives everyone else 26', () => {
  // Seat 0 has already taken all 26 points; the last trick carries none.
  let s = deal(FULL);
  s.taken = [26, 0, 0, 0];
  s.trickNo = 12; s.hands = [['3c'], ['4c'], ['5c'], ['6c']]; s.turn = 0;
  for (const i of [0, 1, 2, 3]) s = act(s, i, { type: 'play', card: s.hands[i][0] });
  assert.equal(s.lastHand.moon, 0);
  assert.deepEqual(s.lastHand.points, [0, 26, 26, 26]);
  assert.deepEqual(s.scores, [0, 26, 26, 26]);
  assert.equal(s.hand, 2);
  assert.equal(s.passDir, 'right');
});

test('a hand is scored, and the game ends at the target with the lowest score winning', () => {
  let s = R.createGame(4, { seed: 3, target: 50 });
  let n = 0;
  while (s.phase !== 'over') {
    const seat = s.turn;
    s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, 'easy'));
    assert.ok(++n < 5000);
    if (s.phase === 'play' && s.trickNo === 0 && !s.trick.length) assert.equal(s.hands.flat().length, 52);
  }
  assert.ok(s.scores.some((x) => x >= 50));
  for (const h of s.history) assert.ok(h.reduce((a, b) => a + b, 0) === 26 || h.reduce((a, b) => a + b, 0) === 78);
  const min = Math.min(...s.scores);
  assert.deepEqual(s.result.winners, [0, 1, 2, 3].filter((i) => s.scores[i] === min));
});

test('hidden cards: other hands are counts; a player who leaves is played automatically and places last', () => {
  let s = R.createGame(4, { seed: 4 });
  const v = R.viewFor(s, 2);
  assert.equal(v.hands[0], 13);
  assert.equal(v.hands[2].length, 13);
  assert.equal(v.seed, undefined);
  s = act(s, 1, { type: 'resign' });
  let n = 0;
  while (s.phase !== 'over') { const seat = s.turn; assert.notEqual(seat, 1); s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, 'normal')); assert.ok(++n < 5000); }
  assert.equal(s.result.ranking.at(-1).seat, 1);
});

test('normal bots beat easy bots over several games', () => {
  let normal = 0, easy = 0;
  for (let g = 0; g < 8; g++) {
    let s = R.createGame(4, { seed: 40 + g, target: 100 });
    const lv = (i) => ((i + g) % 2 ? 'normal' : 'easy');
    while (s.phase !== 'over') { const seat = s.turn; s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, lv(seat))); }
    for (let i = 0; i < 4; i++) (lv(i) === 'normal' ? (normal += s.scores[i]) : (easy += s.scores[i]));
  }
  assert.ok(normal < easy, `normal ${normal} vs easy ${easy}`);
});
