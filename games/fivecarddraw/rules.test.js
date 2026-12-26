import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import G from './index.js';
import { chooseAction, chooseDiscards, equity } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
const H = (str) => str.split(' ');
const totalChips = (s) => s.chips.reduce((a, b) => a + b, 0) + R.potTotal(s);
// Seeded random numbers for the bots, so tests replay exactly.
const lcg = (seed) => () => { // mulberry32
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// Give seats these hands; `draws` are the replacement cards, in the order they will be dealt.
function rig(s, hands, draws = '') {
  hands.forEach((h, i) => { if (h) s.cards[i] = H(h); });
  s.deck = draws ? H(draws).reverse() : [];
  return s;
}
// Check and stand pat until the hand is over.
function checkDown(s) {
  const hand = s.hand;
  while (s.hand === hand && s.phase === 'play') {
    s = act(s, s.toAct, s.street === 'draw' ? { type: 'draw', cards: [] } : s.currentBet > s.bet[s.toAct] ? { type: 'call' } : { type: 'check' });
  }
  return s;
}

test('heads-up: blinds, betting, the draw in order, then the second round', () => {
  let s = R.createGame(2, { seed: 1 });
  assert.equal(s.button, 0);
  assert.deepEqual(s.bet, [10, 20]);
  assert.equal(s.cards[0].length, 5);
  assert.equal(s.toAct, 0, 'the button (small blind) acts first');
  assert.equal(totalChips(s), 2000);
  s = act(s, 0, { type: 'call' });
  assert.match(R.applyAction(s, 1, { type: 'draw', cards: [] }).error, /not time to draw/);
  s = act(s, 1, { type: 'check' });
  assert.equal(s.street, 'draw');
  assert.equal(s.toAct, 1, 'the draw starts left of the button');
  assert.match(R.applyAction(s, 1, { type: 'check' }).error, /throw away/);
  const old = s.cards[1].slice();
  s = act(s, 1, { type: 'draw', cards: old.slice(0, 2) });
  assert.equal(s.drew[1], 2);
  assert.equal(s.cards[1].length, 5);
  assert.deepEqual(s.cards[1].slice(0, 3), old.slice(2));
  assert.ok(!s.cards[1].includes(old[0]) && !s.cards[1].includes(old[1]));
  assert.equal(s.toAct, 0);
  s = act(s, 0, { type: 'draw', cards: [] });
  assert.equal(s.drew[0], 0);
  assert.equal(s.street, 'second');
  assert.equal(s.toAct, 1, 'the big blind acts first after the draw');
  assert.equal(s.currentBet, 0);
});

test('draw limits: 3 cards, or 4 when keeping an ace (which is shown)', () => {
  let s = rig(R.createGame(2, { seed: 2 }), ['As 7d 5c 4h 2s', 'Kc Qd 9h 8s 3c']);
  s.deck = R.createGame(2, { seed: 99 }).deck.filter((c) => !s.cards[0].includes(c) && !s.cards[1].includes(c));
  s = act(s, 0, { type: 'call' });
  s = act(s, 1, { type: 'check' });
  assert.match(R.applyAction(s, 1, { type: 'draw', cards: H('Qd 9h 8s 3c') }).error, /4 if/);
  assert.match(R.applyAction(s, 1, { type: 'draw', cards: H('9h 9h') }).error, /only once/);
  assert.match(R.applyAction(s, 1, { type: 'draw', cards: H('As') }).error, /not in your hand/);
  assert.match(R.applyAction(s, 1, { type: 'draw', cards: 'Kc' }).error, /Bad cards/);
  assert.match(R.applyAction(s, 0, { type: 'draw', cards: [] }).error, /not your turn/);
  s = act(s, 1, { type: 'draw', cards: H('9h 8s 3c') });
  assert.match(R.applyAction(s, 0, { type: 'draw', cards: H('7d 5c 4h 2s As') }).error, /at most 3/);
  assert.match(R.applyAction(s, 0, { type: 'draw', cards: H('As 5c 4h 2s') }).error, /keep is an ace/);
  s = act(s, 0, { type: 'draw', cards: H('7d 5c 4h 2s') });
  assert.equal(s.shownAce[0], 'As');
  assert.equal(s.cards[0][0], 'As');
  assert.equal(R.viewFor(s, 1).shownAce[0], 'As');
  assert.equal(s.last.ace, 'As');
});

test('the thrown-away cards are reshuffled when the deck runs out', () => {
  let s = rig(R.createGame(2, { seed: 3 }), ['2c 3c 4c 5d 9h', 'Ac Kc Qc Jc 7d'], 'Th');
  s.muck = H('2s 3s 4s 5s 6s');
  s = act(s, 0, { type: 'call' });
  s = act(s, 1, { type: 'check' });
  s = act(s, 1, { type: 'draw', cards: H('7d') });
  assert.deepEqual(s.cards[1], H('Ac Kc Qc Jc Th'));
  assert.equal(s.deck.length, 0);
  assert.deepEqual(s.muck, H('2s 3s 4s 5s 6s 7d'));
  s = act(s, 0, { type: 'draw', cards: H('5d 9h') });
  assert.ok(s.log.some((l) => l.type === 'reshuffle'));
  assert.deepEqual(s.muck, H('5d 9h'), 'your own discards are not reshuffled into the cards you draw');
  assert.equal(s.cards[0].length, 5);
  assert.ok(s.cards[0].slice(3).every((c) => '7d 2s 3s 4s 5s 6s'.includes(c)));
  assert.equal(new Set([...s.cards[0], ...s.cards[1], ...s.deck, ...s.muck]).size, 16);
});

test('showdown picks the best hand and splits ties', () => {
  let s = rig(R.createGame(2, { seed: 4 }), ['As Ad 7c 5h 2d', 'Kc Kd 8c 6h 3s']);
  s = checkDown(s);
  assert.equal(s.lastHand.showdown, true);
  assert.deepEqual(s.lastHand.pots[0].winners, [0]);
  assert.equal(s.lastHand.shown[1].hand, 'Pair');
  assert.deepEqual(s.lastHand.net, { 0: 20, 1: -20 });
  let t = rig(R.createGame(2, { seed: 5 }), ['Ah Kh Qs Jd Tc', 'As Kd Qc Js Th']);
  t = checkDown(t);
  assert.deepEqual(t.lastHand.pots[0].winners, [0, 1]);
  assert.deepEqual(t.lastHand.net, { 0: 0, 1: 0 });
});

test('raises: minimum size, folding out wins the pot', () => {
  let s = R.createGame(3, { seed: 6 });
  assert.equal(s.toAct, 0);
  assert.match(R.applyAction(s, 0, { type: 'raise', to: 30 }).error, /smallest raise is to 40/);
  s = act(s, 0, { type: 'raise', to: 60 });
  s = act(s, 1, { type: 'raise', to: 100 });
  s = act(s, 2, { type: 'fold' });
  assert.equal(s.toAct, 0, 'the raise reopens the action');
  s = act(s, 0, { type: 'fold' });
  assert.equal(s.lastHand.showdown, false);
  assert.deepEqual(s.lastHand.pots[0], { amount: 180, winners: [1] });
  assert.equal(s.hand, 2);
  assert.equal(totalChips(s), 3000);
});

test('side pots: a short all-in can only win what it covered; all-in players still draw', () => {
  let s = R.createGame(3, { seed: 7 });
  s.chips = [980, 290, 980];
  rig(s, ['Kc Kd 7h 5s 2c', 'Ac Ad 9h 6s 3d', 'Qc Qd 8h 4s 2d']);
  s.deck = H('2h 3h 4h 5h 6h 7c 7d 7s 8c 8d 8s 9c 9d 9s');
  s = act(s, 0, { type: 'raise', to: 500 });
  s = act(s, 1, { type: 'allin' });
  s = act(s, 2, { type: 'call' });
  assert.equal(s.street, 'draw');
  assert.equal(s.toAct, 1, 'the all-in player draws too');
  s = act(s, 1, { type: 'draw', cards: [] });
  s = checkDown(s);
  const pots = s.lastHand.pots;
  assert.equal(pots[0].amount, 900);
  assert.deepEqual(pots[0].winners, [1]);
  assert.equal(pots[1].amount, 400);
  assert.deepEqual(pots[1].winners, [0]);
  assert.equal(s.lastHand.net[1], 600);
});

test('busted players are out; the last player standing wins; the hand limit ends the game', () => {
  let s = rig(R.createGame(2, { seed: 8 }), ['As Ah Ad 4h 3c', '7c 2d 9s Jh 5c']);
  s.deck = H('6h 6d 6s 6c');
  s = act(s, 0, { type: 'allin' });
  s = act(s, 1, { type: 'call' });
  s = act(s, 1, { type: 'draw', cards: [] });
  s = act(s, 0, { type: 'draw', cards: [] });
  assert.equal(s.phase, 'over');
  assert.deepEqual(s.result.winners, [0]);
  assert.equal(s.result.ranking[1].detail, 'knocked out in hand 1');
  assert.equal(s.chips[0], 2000);
  let t = R.createGame(3, { seed: 9, hands: 2 });
  t = checkDown(checkDown(t));
  assert.equal(t.phase, 'over');
  assert.equal(t.result.reason, 'hands');
  assert.equal(t.result.ranking.length, 3);
  assert.equal(t.result.ranking[0].place, 1);
});

test('hidden cards: you see only your own; no deck, discards or seed', () => {
  const s = R.createGame(3, { seed: 10 });
  const v = R.viewFor(s, 1);
  assert.deepEqual(v.cards[0], ['??', '??', '??', '??', '??']);
  assert.deepEqual(v.cards[1], s.cards[1]);
  assert.equal(v.deck, undefined);
  assert.equal(v.muck, undefined);
  assert.equal(v.seed, undefined);
  const w = G.view(s, -1);
  assert.ok(w.cards.every((h) => h.every((c) => c === '??')));
  for (const c of [...s.cards[0], ...s.cards[2], ...s.deck]) assert.ok(!JSON.stringify(v).includes(`"${c}"`), `${c} leaks`);
});

test('applyAction never changes its input', () => {
  const s = R.createGame(3, { seed: 11 });
  const copy = structuredClone(s);
  R.applyAction(s, 0, { type: 'raise', to: 80 });
  R.applyAction(s, 0, { type: 'fold' });
  R.applyAction(s, 2, { type: 'resign' });
  assert.deepEqual(s, copy);
});

test('leaving folds your hand, in the betting or the draw, and the game carries on', () => {
  let s = R.createGame(3, { seed: 12 });
  s = act(s, 2, { type: 'resign' });
  assert.equal(s.folded[2], true);
  assert.equal(s.toAct, 0);
  assert.match(R.applyAction(s, 2, { type: 'resign' }).error, /already left/);
  s = act(s, 0, { type: 'fold' });
  assert.equal(s.hand, 2);
  assert.ok(s.out[2]);
  assert.equal(s.inHand[2], false);
  let t = R.createGame(3, { seed: 13 });
  t = act(t, 0, { type: 'call' });
  t = act(t, 1, { type: 'call' });
  t = act(t, 2, { type: 'check' });
  assert.equal(t.street, 'draw');
  assert.equal(t.toAct, 1);
  t = act(t, 1, { type: 'resign' });
  assert.equal(t.toAct, 2, 'the draw moves on');
  t = act(t, 2, { type: 'draw', cards: [] });
  t = act(t, 0, { type: 'resign' });
  assert.equal(t.hand, 1, 'seat 2 wins the pot and is the only one left');
  assert.equal(t.phase, 'over');
  assert.deepEqual(t.result.winners, [2]);
  assert.equal(t.result.ranking.at(-1).detail, 'left the table');
});

test('bot draw strategy', () => {
  assert.deepEqual(chooseDiscards(H('9c 9d 9h Ks 2c')).sort(), H('2c Ks'));
  assert.deepEqual(chooseDiscards(H('9c 9d 4h 4s Ac')), ['Ac']);
  assert.deepEqual(chooseDiscards(H('2h 5h 9h Jh Kc')), ['Kc']);
  assert.deepEqual(chooseDiscards(H('5c 6d 7h 8s Kc'), 'normal', () => 0), ['Kc']);
  assert.deepEqual(chooseDiscards(H('5c 6d 7h 8s 9c')), []);
  assert.equal(chooseDiscards(H('Ac 9d 7h 4s 2c'), 'normal', () => 0.9).length, 4);
  assert.equal(chooseDiscards(H('Qc Qd 7h 4s 2c'), 'normal', () => 0.9).length, 3);
  assert.ok(equity(H('As Ad Ac Ah Kd'), [], 1, { oppDrawn: true, sims: 200 }) > 0.99);
  assert.ok(equity(H('7c 5d 4h 3s 2c'), [], 1, { oppDrawn: true, sims: 400, rnd: lcg(3) }) < 0.2);
});

test('bots play whole games at every table size, always legally; chips are conserved', () => {
  let games = 0;
  for (let g = 0; g < 25; g++) {
    const n = 2 + (g % 5);
    const rnd = lcg(g + 1);
    let s = R.createGame(n, { seed: 300 + g, chips: 500, blindsEvery: 5, hands: 20 });
    const start = totalChips(s);
    let steps = 0;
    while (s.phase !== 'over') {
      const seat = s.toAct;
      const level = (seat + g) % 2 ? 'easy' : 'normal';
      const a = chooseAction(R.viewFor(s, seat), seat, level, rnd);
      s = act(s, seat, a);
      assert.equal(totalChips(s), start);
      assert.ok(++steps < 5000, 'game finishes');
    }
    const r = G.result(s);
    assert.equal(r.ranking.length, n);
    assert.deepEqual(r.ranking.map((x) => x.seat).sort(), [...Array(n).keys()]);
    assert.ok(r.winners.every((w) => r.ranking.find((x) => x.seat === w).place === 1));
    games++;
  }
  assert.equal(games, 25);
});

test('the plug-in bot and timer give legal moves in every phase', () => {
  let s = G.setup(4, { chips: 500, hands: 3 });
  let steps = 0;
  while (!G.isOver(s)) {
    const seat = G.currentSeat(s);
    const a = steps % 3 ? G.bot(s, seat, 'normal') : G.autoAction(s, seat);
    s = ok(G.applyAction(s, seat, a));
    assert.ok(++steps < 2000);
  }
});

test('Normal beats Easy more often than not, heads-up', () => {
  const rnd = lcg(42);
  let wins = 0;
  const games = 40;
  for (let g = 0; g < games; g++) {
    let s = R.createGame(2, { seed: 5000 + g, chips: 500, hands: 30 });
    const normal = g % 2;
    while (s.phase !== 'over') {
      const seat = s.toAct;
      s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, seat === normal ? 'normal' : 'easy', rnd));
    }
    if (s.result.winners.length === 1 && s.result.winners[0] === normal) wins++;
  }
  assert.ok(wins >= games * 0.55, `Normal won ${wins} of ${games}`);
});
