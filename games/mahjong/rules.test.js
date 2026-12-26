import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
const T = (x) => x.split(' ');
const names = (sc) => sc.items.map(([n]) => n);

// A hand in progress with chosen tiles: seat `turn` is to discard (has drawn `drawn`).
function rig(hands, { turn = 0, drawn = null, wall = null } = {}) {
  const s = R.createGame(4, { seed: 1 });
  s.hands = hands.map((h) => R.sortTiles(T(h)));
  s.turn = turn; s.phase = 'play'; s.drawn = drawn; s.selfDraw = !!drawn; s.kongDraw = false;
  s.melds = [[], [], [], []]; s.discards = [[], [], [], []];
  if (wall !== null) s.wall = wall ? T(wall) : [];
  return s;
}
const FILL = ['wE wE wS wS wW wW wN wN dR dR dG dG dW', 'c1 c1 c2 c2 c3 c3 c4 c4 c5 c5 c6 c6 c7', 'b1 b1 b2 b2 b3 b3 b4 b4 b5 b5 b6 b6 b7'];

test('tiles: 136 of 34 kinds, 13 each and the dealer draws a 14th', () => {
  const s = R.createGame(4, { seed: 7 });
  assert.equal(R.TYPES.length, 34);
  const all = [...s.hands.flat(), ...s.wall];
  assert.equal(all.length, 136);
  for (const t of R.TYPES) assert.equal(all.filter((x) => x === t).length, 4);
  assert.deepEqual(s.hands.map((h) => h.length), [14, 13, 13, 13]);
  assert.equal(s.turn, 0);
  assert.equal(s.dealer, 0);
  assert.ok(s.selfDraw && s.drawn);
});

test('winning shapes: sets and a pair, seven pairs, thirteen orphans', () => {
  assert.ok(R.isWinning(T('d1 d2 d3 b4 b5 b6 c7 c8 c9 wE wE wE dR dR')));
  assert.ok(R.isWinning(T('d1 d1 d1 d2 d3 d4 d5 d6 d7 d8 d9 d9 d9 d5')), 'nine gates shape');
  assert.ok(!R.isWinning(T('d1 d2 d3 b4 b5 b6 c7 c8 c9 wE wE wE dR dG')));
  assert.ok(R.isWinning(T('d1 d1 d4 d4 b2 b2 b9 b9 c5 c5 wN wN dW dW')), 'seven pairs');
  assert.ok(!R.isWinning(T('d1 d1 d1 d1 b2 b2 b9 b9 c5 c5 wN wN dW dW')), 'four of a kind is not two pairs');
  assert.ok(R.isWinning(T('d1 d9 b1 b9 c1 c9 wE wS wW wN dR dG dW dW')), 'thirteen orphans');
  assert.ok(R.isWinning(T('b4 b5 b6 dR dR'), 3), 'with three exposed sets');
  assert.ok(!R.isWinning(T('d1 d1 d4 d4 b2 b2 b9 b9 c5 c5 wN'), 1), 'no seven pairs with a meld');
});

test('shanten agrees with the win check, and counts tiles to ready', () => {
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let k = 0; k < 400; k++) {
    // Random hands biased toward one suit so complete hands turn up.
    const pool = R.TYPES.flatMap((t) => [t, t, t, t]).filter((t) => k % 2 ? t[0] === 'd' || t[0] === 'w' : true);
    const hand = [];
    for (let i = 0; i < 14; i++) hand.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
    assert.equal(R.shanten(R.counts(hand)) === -1, R.isWinning(hand), hand.join(' '));
  }
  assert.equal(R.shanten(R.counts(T('d1 d2 d3 b4 b5 b6 c7 c8 c9 wE wE wE dR'))), 0, 'ready (waiting on the pair)');
  assert.equal(R.shanten(R.counts(T('d1 d2 d3 b4 b5 b6 c7 c8 c9 wE wE dR dG'))), 1);
  assert.equal(R.shanten(R.counts(T('d1 d9 b1 b9 c1 c9 wE wS wW wN dR dG dG'))), 0, 'thirteen orphans wait');
  assert.equal(R.shanten(R.counts(T('d1 d9 b1 b9 c1 c9 wE wS wW wN dR dG d5'))), 1);
});

test('scoring: picks the best reading and adds up the faan', () => {
  // 111 222 333 444 55 in one suit: all pungs (3) beats reading chows; full flush 7; concealed 1; self-drawn 1 -> limit.
  let sc = R.scoreHand(T('d1 d1 d1 d2 d2 d2 d3 d3 d3 d4 d4 d4 d5 d5'), [], { selfDrawn: true, seatWind: 'E', roundWind: 'E' });
  assert.ok(names(sc).includes('All pungs'));
  assert.ok(names(sc).includes('Full flush (one suit)'));
  assert.equal(sc.raw, 12);
  assert.equal(sc.faan, R.LIMIT);
  // Half flush with a red dragon pung and the seat + round wind (East) pung, won on a discard, exposed.
  const melds = [{ type: 'pung', tiles: T('wE wE wE'), concealed: false }];
  sc = R.scoreHand(T('b1 b2 b3 b4 b5 b6 dR dR dR b9 b9'), melds, { selfDrawn: false, seatWind: 'E', roundWind: 'E' });
  assert.deepEqual(names(sc).sort(), ['Half flush (one suit and honours)', 'Red dragon pung', 'Round wind pung', 'Seat wind pung'].sort());
  assert.equal(sc.faan, 6);
  // All chows, concealed, mixed suits, won on a discard.
  sc = R.scoreHand(T('d1 d2 d3 d4 d5 d6 b2 b3 b4 c6 c7 c8 c9 c9'), [], { selfDrawn: false, seatWind: 'S', roundWind: 'E' });
  assert.deepEqual(names(sc).sort(), ['All chows', 'Concealed hand']);
  assert.equal(sc.faan, 2);
  // A chicken hand scores 0 faan and still wins.
  sc = R.scoreHand(T('d1 d2 d3 b4 b4 b4 c9 c9'), [{ type: 'chow', tiles: T('c1 c2 c3'), concealed: false }, { type: 'pung', tiles: T('wN wN wN'), concealed: false }], { seatWind: 'E', roundWind: 'E' });
  assert.equal(sc.faan, 0);
  assert.deepEqual(names(sc), ['Chicken hand']);
  // Seven pairs 4 + concealed? no: seven pairs already counts it; self-drawn 1.
  sc = R.scoreHand(T('d1 d1 d4 d4 b2 b2 b9 b9 c5 c5 wN wN dW dW'), [], { selfDrawn: true, seatWind: 'E', roundWind: 'E' });
  assert.equal(sc.faan, 5);
  sc = R.scoreHand(T('d1 d9 b1 b9 c1 c9 wE wS wW wN dR dG dW dW'), [], {});
  assert.equal(sc.faan, R.LIMIT);
  assert.equal(R.scoreHand(T('d1 d2 d4 b4 b5 b6 c7 c8 c9 wE wE wE dR dR'), [], {}), null);
});

test('claims: win beats pung beats chow; first taker gets the tile; chow only for the next player', () => {
  // Seat 0 discards b5. Seat 1 (next) can chow b3-b4-b5 or b4-b5-b6; seat 2 can pung.
  let s = rig(['b5 ' + FILL[0], 'b3 b4 b6 c1 c2 c3 c4 c5 c6 c7 c8 c9 d1', 'b5 b5 d2 d3 d4 d5 d6 d7 d8 d9 wE wS wW', 'c1 c1 c2 c2 c3 c3 c4 c4 c5 c5 c6 c6 c7'], { drawn: 'b5' });
  s = act(s, 0, { type: 'discard', tile: 'b5' });
  assert.equal(s.phase, 'claim');
  assert.deepEqual(s.claim.queue, [2, 1], 'pung asked before chow');
  assert.equal(s.turn, 2);
  assert.match(R.applyAction(s, 1, { type: 'chow', start: 'b3' }).error, /not your turn/);
  assert.match(R.applyAction(s, 2, { type: 'chow', start: 'b3' }).error, /next player/);
  assert.match(R.applyAction(s, 2, { type: 'discard', tile: 'b5' }).error, /Claim the discard or pass/);
  s = act(s, 2, { type: 'pass' });
  assert.equal(s.turn, 1);
  assert.deepEqual(R.claimOptions(s.hands[1], [], 'b5', 1, 0).chows, ['b3', 'b4']);
  assert.match(R.applyAction(s, 1, { type: 'chow', start: 'b5' }).error, /cannot make/);
  assert.match(R.applyAction(s, 1, { type: 'pung' }).error, /pair/);
  s = act(s, 1, { type: 'chow', start: 'b4' });
  assert.deepEqual(s.melds[1], [{ type: 'chow', tiles: T('b4 b5 b6'), concealed: false, from: 0 }]);
  assert.deepEqual(s.discards[0], [], 'the claimed tile leaves the discards');
  assert.equal(s.phase, 'play');
  assert.equal(s.turn, 1);
  assert.equal(s.hands[1].length, 11);
  assert.match(R.applyAction(s, 1, { type: 'win' }).error, /drew/);
  s = act(s, 1, { type: 'discard', tile: 'd1' });
  // Seat 2 is next: either asked about d1 (it could chow) or drawing.
  assert.equal(s.turn, 2, 'turn passes to the player after the claimer');
});

test('a discard win is paid by the discarder; self-drawn by everyone; the dealer passes on', () => {
  // Seat 2 waits on dR (all chows otherwise), seat 0 (dealer) discards it.
  let s = rig(['dR ' + FILL[1], 'b1 b1 b1 b2 b2 b2 b3 b3 b3 b4 b4 b4 wN', 'd1 d2 d3 d4 d5 d6 b7 b8 b9 c1 c2 c3 dR', FILL[0]], { drawn: 'dR' });
  s = act(s, 0, { type: 'discard', tile: 'dR' });
  assert.equal(s.turn, 2);
  assert.ok(R.legalActions(s, 2).some((a) => a.type === 'win'));
  s = act(s, 2, { type: 'win' });
  const L = s.lastHand;
  assert.equal(L.winner, 2);
  assert.equal(L.from, 0);
  assert.deepEqual(names(L).sort(), ['All chows', 'Concealed hand']);
  assert.equal(L.faan, 2);
  assert.deepEqual(L.deltas, [-12, 0, 12, 0], 'the discarder pays 3 x 4');
  assert.deepEqual(s.scores, [-12, 0, 12, 0]);
  assert.equal(s.dealer, 1, 'dealer moves on when someone else wins');
  assert.equal(s.handNo, 2);
  // Self-drawn win by the new dealer: everyone pays.
  s = rig(['d1 d2 d3 d4 d5 d6 b7 b8 b9 c1 c2 c3 dR dR', ...FILL], { drawn: 'dR' });
  s = act(s, 0, { type: 'win' });
  assert.equal(s.lastHand.faan, 3, 'all chows + concealed + self-drawn');
  assert.deepEqual(s.lastHand.deltas, [24, -8, -8, -8]);
  assert.equal(s.dealer, 0, 'the dealer keeps the deal after winning');
});

test('kongs draw a replacement from the far end; an empty wall is a drawn hand', () => {
  let s = rig(['d1 d1 d1 d1 d2 d3 d4 b1 b2 b3 c4 c5 c6 c7', ...FILL], { drawn: 'c7', wall: 'c9 c8 wE' });
  assert.deepEqual(R.kongOptions(s.hands[0], []), ['d1']);
  assert.match(R.applyAction(s, 0, { type: 'kong', tile: 'd2' }).error, /cannot declare a kong/);
  s = act(s, 0, { type: 'kong', tile: 'd1' });
  assert.equal(s.melds[0][0].concealed, true);
  assert.equal(s.drawn, 'wE', 'replacement comes from the far end');
  assert.deepEqual(s.wall, T('c9 c8'));
  assert.equal(s.hands[0].length, 11);
  // Added kong: an exposed pung plus the fourth tile.
  s = rig(['b9 d2 d3 d4 b1 b2 b3 c4 c5 c6 c7', ...FILL], { drawn: 'b9', wall: 'c9 c8' });
  s.melds[0] = [{ type: 'pung', tiles: T('b9 b9 b9'), concealed: false, from: 2 }];
  s = act(s, 0, { type: 'kong', tile: 'b9' });
  assert.deepEqual(s.melds[0][0].tiles, T('b9 b9 b9 b9'));
  assert.equal(s.melds[0][0].type, 'kong');
  // Exhausted wall.
  s = rig(['d1 d2 d4 d9 b1 b2 b3 c4 c5 c6 c7 c9 wE wS', ...FILL], { drawn: 'd9', wall: '' });
  s = act(s, 0, { type: 'discard', tile: 'd9' });
  assert.equal(s.lastHand.draw, true);
  assert.deepEqual(s.scores, [0, 0, 0, 0]);
  assert.equal(s.dealer, 0, 'the dealer stays after a drawn hand');
  assert.equal(s.handNo, 2);
});

test('illegal moves are refused and the input is never mutated', () => {
  const s = R.createGame(4, { seed: 9 });
  const snap = structuredClone(s);
  assert.match(R.applyAction(s, 1, { type: 'discard', tile: s.hands[1][0] }).error, /not your turn/);
  const missing = R.TYPES.find((t) => !s.hands[0].includes(t));
  assert.match(R.applyAction(s, 0, { type: 'discard', tile: missing }).error, /not in your hand/);
  assert.equal(R.applyAction(s, 0, { type: 'discard', tile: 'zz' }).ok, false);
  assert.equal(R.applyAction(s, 0, { type: 'teleport' }).ok, false);
  assert.equal(R.applyAction(s, 0, null).ok, false);
  assert.match(R.applyAction(s, 0, { type: 'pung' }).error, /no discard/);
  if (!R.isWinning(s.hands[0])) assert.match(R.applyAction(s, 0, { type: 'win' }).error, /not a winning hand/);
  const r = R.applyAction(s, 0, { type: 'discard', tile: s.hands[0][0] });
  assert.ok(r.ok);
  assert.equal(r.state.moves, s.moves + 1);
  R.applyAction(s, 2, { type: 'resign' });
  assert.deepEqual(s, snap);
});

test('views hide the wall, the seed, other hands, the drawn tile and the claim queue', () => {
  let s = R.createGame(4, { seed: 11 });
  for (const seat of [-1, 0, 1, 2, 3]) {
    const v = R.viewFor(s, seat);
    assert.equal(v.seed, undefined);
    assert.equal(v.wall, undefined);
    assert.equal(v.wallCount, s.wall.length);
    v.hands.forEach((h, i) => assert.equal(Array.isArray(h), i === seat));
    assert.equal(v.drawn, seat === 0 ? s.drawn : null);
    assert.ok(!JSON.stringify(v).includes('"seed"'));
  }
  // During a claim window only the tile and its discarder are shown.
  s = rig(['b5 ' + FILL[0], 'b3 b4 b6 c1 c2 c3 c4 c5 c6 c7 c8 c9 d1', 'b5 b5 d2 d3 d4 d5 d6 d7 d8 d9 wE wS wW', FILL[1]], { drawn: 'b5' });
  s = act(s, 0, { type: 'discard', tile: 'b5' });
  assert.deepEqual(R.viewFor(s, 3).claim, { tile: 'b5', from: 0 });
});

test('a player who leaves is played automatically, never claims, and places last', () => {
  let s = R.createGame(4, { seed: 21, length: 'east' });
  s = act(s, 1, { type: 'resign' });
  assert.equal(R.applyAction(s, 1, { type: 'resign' }).ok, false);
  let n = 0;
  while (s.phase !== 'over') {
    const seat = s.turn;
    assert.notEqual(seat, 1);
    s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, 'normal'));
    assert.ok(++n < 20000);
  }
  assert.equal(s.result.ranking.at(-1).seat, 1);
  assert.ok(!s.result.winners.includes(1));
  // Everyone leaving ends the game.
  let t = R.createGame(4, { seed: 22 });
  for (const i of [0, 1, 2, 3]) t = act(t, i, { type: 'resign' });
  assert.equal(t.phase, 'over');
});

test('timer default actions are always legal', () => {
  let s = R.createGame(4, { seed: 31, length: 'one' });
  let n = 0;
  while (s.phase !== 'over') { const seat = s.turn; s = act(s, seat, R.defaultAction(s, seat)); assert.ok(++n < 2000); }
  assert.equal(s.handNo, 1);
  assert.equal(s.result.ranking.length, 4);
});

test('bots finish 24 games (Easy and Normal mixed) choosing only legal actions', () => {
  for (let g = 0; g < 24; g++) {
    const length = g % 3 === 0 ? 'one' : 'east';
    let s = R.createGame(4, { seed: 1000 + g, length });
    const lv = (i) => ((i * 7 + g) % 3 ? 'normal' : 'easy');
    let n = 0;
    while (s.phase !== 'over') {
      const seat = s.turn;
      const v = R.viewFor(s, seat);
      const a = chooseAction(v, seat, lv(seat));
      assert.ok(R.legalActions(v, seat).some((l) => JSON.stringify(l) === JSON.stringify(a)), JSON.stringify(a));
      s = act(s, seat, a);
      assert.ok(++n < 20000, 'step cap');
    }
    const r = s.result;
    assert.deepEqual(r.ranking.map((x) => x.seat).sort(), [0, 1, 2, 3]);
    assert.equal(r.ranking[0].place, 1);
    for (const w of r.winners) assert.equal(r.ranking.find((x) => x.seat === w).place, 1);
    assert.equal(s.scores.reduce((a, b) => a + b, 0), 0, 'points are zero-sum');
    if (length === 'one') assert.equal(s.handNo, 1);
    else assert.ok(s.rotations >= 4 || s.handNo >= 12);
  }
});

test('Normal bots beat Easy bots', () => {
  let normalWins = 0;
  const N = 16;
  for (let g = 0; g < N; g++) {
    let s = R.createGame(4, { seed: 7000 + g, length: 'east' });
    const lv = (i) => ((i + g) % 2 ? 'normal' : 'easy');
    while (s.phase !== 'over') { const seat = s.turn; s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, lv(seat))); }
    if (lv(s.result.ranking[0].seat) === 'normal') normalWins++;
  }
  assert.ok(normalWins / N >= 0.7, `normal won ${normalWins}/${N}`);
});
