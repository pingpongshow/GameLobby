import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import G from './index.js';
import { chooseAction, equity } from './bot.js';
import { score7 } from './eval7.js';
import { bestHand } from '../holdem/hands.js';
import { newDeck } from '../_lib/cards.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
const H = (str) => str.split(' ');
const totalChips = (s) => s.chips.reduce((a, b) => a + b, 0) + R.potTotal(s);
const lcg = (seed) => () => { // mulberry32
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), seed | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const passive = (s) => (s.currentBet > s.bet[s.toAct] ? { type: 'call' } : { type: 'check' });
// Call or check until the street changes (or the hand ends).
function finishStreet(s) {
  const { hand, street } = s;
  while (s.hand === hand && s.street === street && s.phase === 'play') s = act(s, s.toAct, passive(s));
  return s;
}
// Set seats' current cards, and the cards still to come in the order they will be dealt.
function rig(s, down, up, toCome = '') {
  down.forEach((d, i) => { if (d) s.down[i] = H(d); });
  up.forEach((u, i) => { if (u) s.up[i] = H(u); });
  s.deck = toCome ? H(toCome).reverse() : [];
  return s;
}

test('antes and the bring-in: lowest up card, suit breaks ties, aces high', () => {
  let s = R.createGame(3, { seed: 1 });
  assert.equal(s.ante, 5);
  assert.equal(s.bringIn, 10);
  assert.equal(totalChips(s), 3000);
  for (let i = 0; i < 3; i++) { assert.equal(s.down[i].length, 2); assert.equal(s.up[i].length, 1); }
  const bi = s.bringInSeat;
  assert.equal(bi, R.bringInSeat(s));
  assert.equal(s.committed[bi], 15);
  assert.equal(s.currentBet, 10);
  assert.equal(s.toAct, (bi + 1) % 3, 'the player after the bring-in acts first');
  const t = { players: 3, inHand: [true, true, true], up: [['2s'], ['2c'], ['5d']] };
  assert.equal(R.bringInSeat(t), 1, 'clubs is the lowest suit');
  t.up = [['Ah'], ['Kc'], ['Kd']];
  assert.equal(R.bringInSeat(t), 1, 'aces are high');
  t.up = [['3h'], ['3d'], ['3s']];
  assert.equal(R.bringInSeat(t), 1);
});

test('fixed limit: complete, raise by the small bet, capped at four bets', () => {
  let s = R.createGame(3, { seed: 2 });
  const a = s.toAct, b = (a + 1) % 3, c = (a + 2) % 3;
  assert.equal(c, s.bringInSeat);
  assert.match(R.applyAction(s, a, { type: 'raise', to: 30 }).error, /fixed: you can raise to 20/);
  s = act(s, a, { type: 'raise' });
  assert.equal(s.currentBet, 20);
  assert.equal(s.last.type, 'complete');
  s = act(s, b, { type: 'raise', to: 40 });
  s = act(s, c, { type: 'raise' });
  s = act(s, a, { type: 'raise' });
  assert.equal(s.currentBet, 80);
  assert.equal(s.bets, 4);
  assert.ok(!R.legalActions(s, b).some((x) => x.type === 'raise'));
  assert.match(R.applyAction(s, b, { type: 'raise' }).error, /capped/);
  s = act(s, b, { type: 'call' });
  s = act(s, c, { type: 'call' });
  assert.equal(s.street, 4);
  assert.equal(totalChips(s), 3000);
  assert.equal(R.potTotal(s), 255);
});

test('everyone just calling the bring-in ends third street; best hand showing acts first; big bets from fifth', () => {
  let s = R.createGame(3, { seed: 3 });
  // Button 0 deals 1, 2, 0. Rig the up cards so far and the cards to come.
  rig(s, ['7c 8c', '9h Td', 'Jd Js'], ['2c', '9d', 'Kh'], 'Ah Qs 2d 4h 5h 6c 3s 3d 8h 2h Th 4s');
  s = finishStreet(s);
  assert.equal(s.street, 4);
  assert.deepEqual(s.up, [H('2c 2d'), H('9d Ah'), H('Kh Qs')]);
  assert.equal(s.toAct, 0, 'a pair showing acts first');
  assert.equal(R.legalActions(s, 0).find((x) => x.type === 'raise').to, 20);
  s = act(s, 0, { type: 'raise' });
  assert.equal(s.last.type, 'bet');
  s = finishStreet(s);
  assert.equal(s.street, 5);
  // Fifth: 0 2c 2d 6c, 1 9d Ah 4h, 2 Kh Qs 5h -> still the pair of twos.
  assert.equal(s.toAct, 0);
  assert.equal(R.legalActions(s, 0).find((x) => x.type === 'raise').to, 40);
  s = finishStreet(s);
  // Sixth, dealt 1, 2, 0: 3s, 3d, 8h.
  assert.deepEqual(s.up[1], H('9d Ah 4h 3s'));
  assert.equal(s.toAct, 0);
  s = finishStreet(s);
  assert.equal(s.street, 7);
  assert.equal(s.down[1].length, 3, 'seventh street is dealt down');
  assert.equal(s.up[1].length, 4);
  s = finishStreet(s);
  assert.equal(s.lastHand.showdown, true);
  // 2: Jd Js Kh Qs 5h 3d + Th -> pair of jacks; 0: 7c 8c 2c 2d 6c 8h + 4s -> two pair.
  assert.deepEqual(s.lastHand.pots[0].winners, [0]);
  assert.equal(s.lastHand.shown[0].hand, 'Two pair');
});

test('showing order: quads > trips > two pair > pair > high card; ties go to the first after the button', () => {
  const sc = (x) => R.showingScore(H(x));
  assert.ok(sc('9c 9d 9h 9s') > sc('Ac Ad Ah 2s'));
  assert.ok(sc('2c 2d 2h Ks') > sc('Ac Ad Kh Ks'));
  assert.ok(sc('3c 3d 2h 2s') > sc('Ac Ad Kh Qs'));
  assert.ok(sc('2c 2d') > sc('Ac Kd'));
  assert.ok(sc('Ac Kd') > sc('Ac Qd'));
  assert.ok(sc('5c 6c 7c 8c') < sc('2c 2d'), 'straights and flushes do not count');
  const s = { players: 3, button: 1, inHand: [true, true, true], folded: [false, false, false], up: [H('Ac 7d'), H('As 7h'), H('2c 3d')] };
  assert.equal(R.firstToAct(s), 0);
});

test('when the deck runs short, seventh street is one shared card', () => {
  let s = R.createGame(3, { seed: 4 });
  // Button 0 deals 1, 2, 0; nine cards for fourth to sixth street, then only two left for three players.
  rig(s, ['Ac Ad', 'Kc Kd', '2h 7s'], ['Ah', 'Kh', '9c'], '3c 3d Qc 5c 5d Qd 6c 6d 8h Ts 4s');
  s = finishStreet(finishStreet(finishStreet(finishStreet(s))));
  assert.equal(s.street, 7);
  assert.equal(s.community, 'Ts');
  assert.equal(s.down[0].length, 2);
  assert.equal(R.allCards(s, 0).length, 7);
  s = finishStreet(s);
  assert.equal(s.lastHand.community, 'Ts');
  assert.deepEqual(s.lastHand.pots[0].winners, [0]);
  assert.equal(s.lastHand.shown[0].hand, 'Full house');
});

test('side pots: a short all-in can only win what it covered', () => {
  let s = R.createGame(3, { seed: 5 });
  const shorty = s.toAct;
  s.chips[shorty] = 10; // after the ante: exactly the bring-in left
  const start = totalChips(s);
  s = act(s, shorty, { type: 'call' });
  assert.ok(s.allIn[shorty]);
  while (s.hand === 1) s = act(s, s.toAct, s.bets === 0 && R.legalActions(s, s.toAct).some((x) => x.type === 'raise') ? { type: 'raise' } : passive(s));
  const pots = s.lastHand.pots;
  assert.equal(pots[0].amount, 45);
  assert.ok(pots.length >= 2);
  assert.ok(!pots.slice(1).some((p) => p.winners.includes(shorty)), 'the short stack is not in the side pot');
  assert.equal(totalChips(s), start);
});

test('busted players are out; last player standing wins; the hand limit ends the game', () => {
  let s = R.createGame(2, { seed: 6, chips: 60 });
  while (s.phase === 'play' && s.hand === 1) s = act(s, s.toAct, R.legalActions(s, s.toAct).find((x) => x.type === 'raise') ?? passive(s));
  assert.equal(totalChips(s), 120);
  assert.ok(s.phase === 'over' || s.lastHand.pots[0].winners.length === 2);
  let t = R.createGame(3, { seed: 7, hands: 2 });
  while (t.phase === 'play') t = act(t, t.toAct, passive(t));
  assert.equal(t.result.reason, 'hands');
  assert.equal(t.hand, 2);
  assert.equal(t.result.ranking.length, 3);
});

test('hidden cards: down cards of others are ??, no deck or seed; up cards visible', () => {
  const s = R.createGame(4, { seed: 8 });
  const v = R.viewFor(s, 2);
  assert.deepEqual(v.down[0], ['??', '??']);
  assert.deepEqual(v.down[2], s.down[2]);
  assert.deepEqual(v.up, s.up);
  assert.equal(v.deck, undefined);
  assert.equal(v.seed, undefined);
  const json = JSON.stringify(v);
  for (const c of [...s.down[0], ...s.down[1], ...s.down[3], ...s.deck]) assert.ok(!json.includes(`"${c}"`), `${c} leaks`);
  assert.ok(G.view(s, -1).down.every((d) => d.every((c) => c === '??')));
});

test('applyAction never changes its input; bad input is refused', () => {
  const s = R.createGame(3, { seed: 9 });
  const copy = structuredClone(s);
  R.applyAction(s, s.toAct, { type: 'raise' });
  R.applyAction(s, s.toAct, { type: 'fold' });
  R.applyAction(s, 1, { type: 'resign' });
  assert.deepEqual(s, copy);
  assert.equal(R.applyAction(s, (s.toAct + 1) % 3, { type: 'call' }).ok, false);
  assert.equal(R.applyAction(s, s.toAct, { type: 'check' }).ok, false);
  assert.equal(R.applyAction(s, s.toAct, { type: 'dance' }).ok, false);
  assert.equal(R.applyAction(s, s.toAct, null).ok, false);
});

test('leaving folds your hand and the game carries on', () => {
  let s = R.createGame(3, { seed: 10 });
  const first = s.toAct;
  s = act(s, first, { type: 'resign' });
  assert.ok(s.folded[first]);
  assert.notEqual(s.toAct, first);
  s = act(s, s.toAct, { type: 'fold' });
  assert.equal(s.hand, 2);
  assert.ok(s.out[first]);
  assert.equal(s.phase, 'play');
  s = act(s, (first + 1) % 3, { type: 'resign' });
  assert.equal(s.phase, 'over');
  assert.equal(s.result.winners.length, 1);
  assert.equal(s.result.ranking.at(-1).detail, 'left the table');
});

test('the fast evaluator agrees with the hand ranking', () => {
  const rnd = lcg(7);
  for (let k = 0; k < 20000; k++) {
    const d = newDeck();
    for (let i = 0; i < 7; i++) { const j = i + Math.floor(rnd() * (52 - i)); [d[i], d[j]] = [d[j], d[i]]; }
    const c = d.slice(0, 5 + (k % 3));
    assert.equal(score7(c), bestHand(c).score, c.join(' '));
  }
  for (const h of ['As Ks Qs Js Ts 9s 2d', '5c 4c 3c 2c Ac Kd Kh', '9c 9d 9h 9s Ac Ad Ah', '8c 8d 8h 5s 5c 5d 2h', 'Ah 9h 7h 4h 2h Kh 3c',
    '5c 4d 3h 2s Ac Ad Kc', 'Jc Jd 4h 4s 9c 9d 2c', '7c 7d 7h Ks 2c 3d 9s', '2c 3c 4c 5c 7d 8d 9h']) {
    assert.equal(score7(H(h)), bestHand(H(h)).score, h);
  }
});

test('equity estimates are sensible', () => {
  const s = R.createGame(2, { seed: 11 });
  rig(s, ['As Ad', '7c 2d'], ['Ac', '3h']);
  assert.ok(equity(R.viewFor(s, 0), 0, 400, lcg(1)) > 0.8);
  assert.ok(equity(R.viewFor(s, 1), 1, 400, lcg(2)) < 0.4);
});

test('bots play whole games at every table size, always legally; chips are conserved', () => {
  let games = 0;
  for (let g = 0; g < 24; g++) {
    const n = 2 + (g % 6);
    const rnd = lcg(g + 1);
    let s = R.createGame(n, { seed: 400 + g, chips: 500, stakesEvery: 5, hands: 20 });
    const start = totalChips(s);
    let steps = 0;
    while (s.phase !== 'over') {
      const seat = s.toAct;
      const a = chooseAction(R.viewFor(s, seat), seat, (seat + g) % 2 ? 'easy' : 'normal', rnd);
      s = act(s, seat, a);
      assert.equal(totalChips(s), start);
      assert.ok(++steps < 8000, 'game finishes');
    }
    const r = G.result(s);
    assert.equal(r.ranking.length, n);
    assert.deepEqual(r.ranking.map((x) => x.seat).sort(), [...Array(n).keys()]);
    assert.ok(r.winners.every((w) => r.ranking.find((x) => x.seat === w).place === 1));
    games++;
  }
  assert.equal(games, 24);
});

test('the plug-in bot and timer give legal moves', () => {
  let s = G.setup(7, { chips: 500, hands: 3 });
  let steps = 0;
  while (!G.isOver(s)) {
    const seat = G.currentSeat(s);
    s = ok(G.applyAction(s, seat, steps % 3 ? G.bot(s, seat, 'normal') : G.autoAction(s, seat)));
    assert.ok(++steps < 2000);
  }
});

test('Normal beats Easy more often than not, heads-up', () => {
  const rnd = lcg(42);
  let wins = 0;
  const games = 40;
  for (let g = 0; g < games; g++) {
    let s = R.createGame(2, { seed: 6000 + g, chips: 500, hands: 30 });
    const normal = g % 2;
    while (s.phase !== 'over') {
      const seat = s.toAct;
      s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, seat === normal ? 'normal' : 'easy', rnd));
    }
    if (s.result.winners.length === 1 && s.result.winners[0] === normal) wins++;
  }
  assert.ok(wins >= games * 0.55, `Normal won ${wins} of ${games}`);
});
