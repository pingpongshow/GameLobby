import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction, longestChain } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
const count = (s) => s.boneyard.length + 1 + s.hands.reduce((a, h) => a + h.length, 0)
  + s.pub.tiles.length + s.trains.reduce((a, t) => a + t.tiles.length, 0);
const setSize = (m) => ((m + 1) * (m + 2)) / 2;

// A hand-made position: seat 0 to play, engine 12.
function spot(players = 3) {
  const s = R.createGame(players, { seed: 1, rounds: 3 });
  s.turn = 0;
  s.hands = Array.from({ length: players }, () => ['0-1']);
  s.boneyard = ['2-3', '4-5'];
  return s;
}

test('deal: tiles per player by count and set; engines count down', () => {
  for (const [n, m, k] of [[2, 12, 15], [4, 12, 15], [5, 12, 12], [6, 12, 12], [7, 12, 10], [8, 12, 10], [2, 9, 10], [6, 9, 8], [8, 9, 6]]) {
    const s = R.createGame(n, { seed: n * 10 + m, maxPip: m });
    assert.equal(s.hands[0].length, k);
    assert.equal(R.tilesEach(n, m), k);
    assert.equal(count(s), setSize(m));
    assert.equal(s.engine, m);
    assert.equal(s.rounds, m + 1);
    assert.ok(!s.hands.flat().concat(s.boneyard).includes(`${m}-${m}`));
  }
  assert.equal(R.createGame(3, { seed: 2, rounds: 3 }).rounds, 3);
});

test('where you may play: own train, public, marked trains; tiles must match', () => {
  let s = spot();
  s.hands[0] = ['5-12', '3-12', '1-2'];
  assert.match(R.applyAction(s, 0, { type: 'play', tile: '5-12', train: 1 }).error, /no marker/);
  assert.match(R.applyAction(s, 0, { type: 'play', tile: '1-2', train: 0 }).error, /doesn't match the 12/);
  assert.match(R.applyAction(s, 0, { type: 'play', tile: '6-12', train: 0 }).error, /not in your hand/);
  assert.match(R.applyAction(s, 0, { type: 'play', tile: '5-12', train: 9 }).error, /Choose a train/);
  assert.match(R.applyAction(s, 1, { type: 'draw' }).error, /not your turn/);
  s = act(s, 0, { type: 'play', tile: '5-12', train: 0 });
  assert.equal(R.endOf(s, 0), 5);
  assert.equal(s.turn, 1);
  s.trains[2].open = true;
  s.hands[1] = ['2-12', '0-6'];
  s = act(s, 1, { type: 'play', tile: '2-12', train: 2 });
  assert.equal(R.endOf(s, 2), 2);
  s.hands[2] = ['3-12', '0-0'];
  s = act(s, 2, { type: 'play', tile: '3-12', train: 'public' });
  assert.equal(R.endOf(s, 'public'), 3);
});

test('draw one, then pass: a marker goes on your train and comes off when you play on it', () => {
  let s = spot(2);
  s.hands[0] = ['0-1', '1-1'];
  s.hands[1] = ['0-2', '2-2'];
  s.boneyard = ['4-6', '3-3'];
  assert.match(R.applyAction(s, 0, { type: 'pass' }).error, /Draw/);
  s = act(s, 0, { type: 'draw' });
  assert.equal(s.hands[0].at(-1), '3-3');
  assert.match(R.applyAction(s, 0, { type: 'draw' }).error, /already drawn/);
  s = act(s, 0, { type: 'pass' });
  assert.equal(s.trains[0].open, true);
  assert.equal(s.turn, 1);
  s.hands[1] = ['4-12', '6-12'];
  s = act(s, 1, { type: 'play', tile: '4-12', train: 0 }); // a marked train
  assert.equal(s.trains[0].open, true, 'only the owner lifts their marker');
  s.hands[0].push('4-9');
  s = act(s, 0, { type: 'play', tile: '4-9', train: 0 });
  assert.equal(s.trains[0].open, false);
});

test('a double must be satisfied: same player again, then everyone must play on it', () => {
  let s = spot(3);
  s.hands[0] = ['7-12', '7-7', '1-2'];
  s.hands[1] = ['7-8', '5-12'];
  s.hands[2] = ['3-12', '0-5'];
  s.boneyard = ['10-11', '9-10', '1-6', '2-2'];
  s = act(s, 0, { type: 'play', tile: '7-12', train: 'public' });
  s.turn = 0; // (seat 0 again for the test)
  s = act(s, 0, { type: 'play', tile: '7-7', train: 'public' });
  assert.equal(s.turn, 0, 'play again after a double');
  assert.equal(s.pending, 'public');
  assert.match(R.applyAction(s, 0, { type: 'play', tile: '1-2', train: 0 }).error, /satisfied/);
  s = act(s, 0, { type: 'draw' });          // 2-2: no help
  s = act(s, 0, { type: 'pass' });
  assert.equal(s.trains[0].open, true);
  assert.equal(s.turn, 1);
  assert.match(R.applyAction(s, 1, { type: 'play', tile: '5-12', train: 1 }).error, /satisfied/);
  s = act(s, 1, { type: 'play', tile: '7-8', train: 'public' });
  assert.equal(s.pending, null);
  assert.equal(s.turn, 2);
  s = act(s, 2, { type: 'play', tile: '3-12', train: 2 });
});

test('going out ends the round; everyone scores what is left (0-0 = 50); lowest total wins', () => {
  let s = spot(3);
  s.rounds = 2;
  s.hands = [['6-12'], ['0-0', '1-2'], ['5-6']];
  s = act(s, 0, { type: 'play', tile: '6-12', train: 0 });
  assert.equal(s.lastRound.how, 'out');
  assert.deepEqual(s.lastRound.points, [0, 53, 11]);
  assert.deepEqual(s.scores, [0, 53, 11]);
  assert.equal(s.round, 2);
  assert.equal(s.engine, 11);
  assert.equal(s.turn, 1, 'the next round starts one seat on');
  s.turn = 1;
  s.hands = [['3-4'], ['1-11'], ['9-9']];
  s = act(s, 1, { type: 'play', tile: '1-11', train: 1 });
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.scores, [7, 53, 29]);
  assert.deepEqual(s.result.winners, [0]);
  assert.deepEqual(s.result.ranking.map((r) => r.seat), [0, 2, 1]);
});

test('blocked round: boneyard empty and nobody can play', () => {
  let s = spot(2);
  s.rounds = 1;
  s.boneyard = [];
  s.trains[0].open = true; s.trains[1].open = true;
  s.hands = [['0-1'], ['0-2']];
  s = act(s, 0, { type: 'pass' });
  assert.equal(s.phase, 'play');
  s = act(s, 1, { type: 'pass' });
  assert.equal(s.phase, 'over');
  assert.equal(s.lastRound.how, 'blocked');
  assert.deepEqual(s.result.winners, [0]);
});

test('a newly opened train restarts the count of passes', () => {
  let s = spot(2);
  s.boneyard = [];
  s.hands = [['0-1'], ['0-2']];
  s.trains[1].tiles = [{ t: '1-12', a: 12, b: 1, seat: 1 }];
  s = act(s, 0, { type: 'pass' });
  s = act(s, 1, { type: 'pass' });           // opens train 1, whose end (1) seat 0 can match
  assert.equal(s.phase, 'play');
  assert.deepEqual(R.plays(s, 0), [{ tile: '0-1', train: 1 }]);
});

test('input is never mutated; views hide other hands, the boneyard and the seed', () => {
  const s = R.createGame(4, { seed: 3 });
  const before = JSON.stringify(s);
  ok(R.applyAction(s, s.turn, chooseAction(R.viewFor(s, s.turn), s.turn, 'normal')));
  R.applyAction(s, 2, { type: 'resign' });
  R.applyAction(s, s.turn, { type: 'play', tile: '99-99', train: 0 });
  assert.equal(JSON.stringify(s), before);
  for (const seat of [-1, 0, 3]) {
    const v = R.viewFor(s, seat);
    assert.equal(v.seed, undefined);
    assert.equal(v.boneyard, undefined);
    assert.equal(v.boneyardLeft, s.boneyard.length);
    v.hands.forEach((h, i) => assert.equal(Array.isArray(h), i === seat));
  }
  assert.match(R.applyAction(s, 0, 'x').error, /Bad action/);
  assert.match(R.applyAction(s, s.turn, { type: 'fly' }).error, /Unknown/);
});

test('resigning opens your train, skips your seat and places you last', () => {
  let s = R.createGame(3, { seed: 4, rounds: 3 });
  const who = s.turn;
  s = act(s, who, { type: 'resign' });
  assert.notEqual(s.turn, who);
  assert.equal(s.trains[who].open, true);
  assert.equal(count(s), 91);
  let n = 0;
  while (s.phase !== 'over') { const seat = s.turn; assert.notEqual(seat, who); s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, 'normal')); assert.ok(++n < 5000); }
  assert.equal(s.result.ranking.at(-1).seat, who);
  let t = R.createGame(2, { seed: 5 });
  t = act(t, 1, { type: 'resign' });
  assert.equal(t.phase, 'over');
  assert.deepEqual(t.result.winners, [0]);
});

test('longest chain from the end of your train', () => {
  assert.deepEqual(longestChain(['3-12', '3-5', '5-9', '9-9', '1-2'], 12),
    ['3-12', '3-5', '5-9', '9-9']);
});

test('bots play 20 complete short games (2-8 players, both sets), every move legal', () => {
  for (let g = 0; g < 20; g++) {
    const players = 2 + (g % 7);
    const maxPip = g % 2 ? 9 : 12;
    let s = R.createGame(players, { seed: 700 + g, maxPip, rounds: 3 });
    let n = 0;
    while (s.phase !== 'over') {
      const seat = s.turn;
      const a = chooseAction(R.viewFor(s, seat), seat, (seat + g) % 2 ? 'easy' : 'normal');
      assert.ok(R.legalActions(s, seat).some((l) => JSON.stringify(l) === JSON.stringify(a)), JSON.stringify(a));
      s = act(s, seat, a);
      assert.equal(count(s), setSize(maxPip));
      assert.ok(++n < 3000, 'step cap');
    }
    assert.equal(s.roundScores.length, 3);
    const r = s.result;
    assert.deepEqual(r.ranking.map((x) => x.seat).sort((a, b) => a - b), [...Array(players).keys()]);
    for (const w of r.winners) assert.equal(r.ranking.find((x) => x.seat === w).place, 1);
  }
});

test('a full double-nine game runs all ten rounds', () => {
  let s = R.createGame(3, { seed: 42, maxPip: 9 });
  let n = 0;
  while (s.phase !== 'over') { const seat = s.turn; s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, 'easy')); assert.ok(++n < 5000); }
  assert.equal(s.roundScores.length, 10);
  assert.deepEqual(s.scores, [0, 1, 2].map((i) => s.roundScores.reduce((a, r) => a + r[i], 0)));
});

test('normal beats easy most of the time (heads-up, double nine, 3 rounds)', () => {
  let normal = 0;
  const G = 50;
  for (let g = 0; g < G; g++) {
    let s = R.createGame(2, { seed: 1300 + g, maxPip: 9, rounds: 3 });
    const lv = (i) => (i === g % 2 ? 'normal' : 'easy');
    while (s.phase !== 'over') { const seat = s.turn; s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, lv(seat))); }
    if (s.result.winners.length === 1 && lv(s.result.winners[0]) === 'normal') normal++;
  }
  assert.ok(normal / G >= 0.6, `normal won ${normal} of ${G}`);
});
