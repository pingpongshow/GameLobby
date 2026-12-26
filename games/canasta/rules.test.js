import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction } from './bot.js';
import game from './index.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
const total = (s) => s.stock.length + s.pile.length + s.hands.reduce((a, h) => a + h.length, 0)
  + s.melds.reduce((a, ms) => a + ms.reduce((b, m) => b + m.cards.length, 0), 0) + s.redThrees.reduce((a, r) => a + r.length, 0);

// A state in the play phase for seat 0 with a given hand.
function playState(players, hand, extra = {}) {
  const s = R.createGame(players, { seed: 3 });
  s.turn = 0; s.phase = 'play';
  s.hands[0] = hand;
  return Object.assign(s, extra);
}

test('deck and deal: 108 unique cards; 11/13/15 each; no red threes in hand; first player left of the dealer', () => {
  const d = R.newDeck();
  assert.equal(d.length, 108);
  assert.equal(new Set(d).size, 108);
  assert.equal(d.filter(R.isWild).length, 12);
  for (const [n, k] of [[2, 15], [3, 13], [4, 11]]) {
    for (let seed = 1; seed < 15; seed++) {
      const s = R.createGame(n, { seed });
      assert.deepEqual(s.hands.map((h) => h.length), Array(n).fill(k));
      assert.ok(s.hands.every((h) => !h.some(R.isRedThree)));
      assert.equal(total(s), 108);
      assert.equal(s.turn, (s.dealer + 1) % n);
      assert.ok(!R.isWild(s.pile.at(-1)) && !R.isRedThree(s.pile.at(-1)));
    }
  }
});

test('card values and minimums', () => {
  assert.equal(R.cardValue('Xj1'), 50);
  assert.equal(R.cardValue('2h1'), 20);
  assert.equal(R.cardValue('Ac2'), 20);
  assert.equal(R.cardValue('8d1'), 10);
  assert.equal(R.cardValue('7d1'), 5);
  assert.equal(R.cardValue('3s1'), 5);
  assert.deepEqual([-5, 0, 1495, 1500, 2995, 3000].map(R.minimumFor), [15, 50, 50, 90, 90, 120]);
});

test('melds: 2 naturals, at most 3 wilds, first meld minimum, one meld per rank', () => {
  const hand = ['Kh1', 'Kd1', 'Ks1', '7h1', '7c1', '2c1', '2d1', 'Xj1', 'Xj2', '9s1', '5h1'];
  let s = playState(4, hand);
  assert.match(R.applyAction(s, 0, { type: 'meld', melds: [{ cards: ['Kh1', 'Kd1', 'Ks1'] }] }).error, /at least 50/);
  assert.match(R.applyAction(s, 0, { type: 'meld', melds: [{ cards: ['7h1', '2c1', '2d1'] }] }).error, /2 natural/);
  assert.match(R.applyAction(s, 0, { type: 'meld', melds: [{ cards: ['Kh1', 'Kd1', '2c1', '2d1', 'Xj1', 'Xj2'] }] }).error, /at most 3 wild/);
  assert.match(R.applyAction(s, 0, { type: 'meld', melds: [{ cards: ['Kh1', '7h1', '9s1'] }] }).error, /one rank/);
  const before = structuredClone(s);
  s = act(s, 0, { type: 'meld', melds: [{ cards: ['Kh1', 'Kd1', 'Ks1'] }, { cards: ['7h1', '7c1', '2c1'] }] }); // 30 + 30
  assert.deepEqual(before.hands[0], hand, 'input not mutated');
  assert.equal(before.melds[0].length, 0);
  assert.deepEqual(s.melds[0].map((m) => m.rank), ['K', '7']);
  // Later melds need no minimum; wild cards can be added to a meld by naming its rank.
  s = act(s, 0, { type: 'meld', cards: ['Xj1'], rank: 'K' });
  assert.equal(s.melds[0][0].cards.length, 4);
  assert.match(R.applyAction(s, 0, { type: 'meld', cards: ['Xj2'] }).error, /which meld/);
  // Partner adds to the same meld.
  s.turn = 2; s.hands[2] = ['Kc1', 'Kc2', '4h1', '4d1'];
  s = act(s, 2, { type: 'meld', cards: ['Kc1', 'Kc2'] });
  assert.equal(s.melds[0][0].cards.length, 6);
});

test('the minimum depends on the side score', () => {
  const s = playState(2, ['Kh1', 'Kd1', 'Ks1', 'Qh1', 'Qd1', 'Qs1', '5h1', '6h1', '8h1']);
  s.scores[0] = -100;
  assert.ok(R.applyAction(s, 0, { type: 'meld', cards: ['Kh1', 'Kd1', 'Ks1'] }).ok, '15 below zero');
  s.scores[0] = 1600;
  assert.match(R.applyAction(s, 0, { type: 'meld', melds: [{ cards: ['Kh1', 'Kd1', 'Ks1'] }, { cards: ['Qh1', 'Qd1', 'Qs1'] }] }).error, /at least 90/);
});

test('going out needs a canasta (two with two players) and a card to spare otherwise', () => {
  let s = playState(4, ['Kh1', 'Kd1', 'Ks1', '9h1'], { melds: [[{ rank: 'Q', cards: ['Qh1', 'Qd1', 'Qs1'] }], []] });
  assert.match(R.applyAction(s, 0, { type: 'meld', cards: ['Kh1', 'Kd1', 'Ks1'] }).error, /canasta/);
  s.hands[0] = ['Qc1', 'Qc2', 'Qh2', 'Qd2', '9h1'];
  s = act(s, 0, { type: 'meld', cards: ['Qc1', 'Qc2', 'Qh2', 'Qd2'] }); // natural canasta of 7
  assert.equal(s.melds[0][0].cards.length, 7);
  s.redThrees = [['3h1'], []];
  s.hands[2] = ['Ac1', '5d1'];
  s.hands[1] = ['Xj1']; s.hands[3] = [];
  s.turnStartMelded = true; // seat 0 had melded on an earlier turn
  s.melds[1] = [];
  s = act(s, 0, { type: 'discard', card: '9h1' });
  assert.equal(s.lastHand.outSeat, 0);
  const [us, them] = s.lastHand.sides;
  assert.equal(us.meld, 70);
  assert.equal(us.bonus, 500);
  assert.equal(us.red, 100);
  assert.equal(us.out, 100, 'not concealed');
  assert.equal(us.inHand, 25);
  assert.equal(us.total, 70 + 500 + 100 + 100 - 25);
  assert.equal(them.total, -50);
  // Two players need two canastas.
  const t = playState(2, ['9h1', '9c1'], { melds: [[{ rank: 'Q', cards: ['Qh1', 'Qd1', 'Qs1', 'Qc1', 'Qh2', 'Qd2', 'Qs2'] }], []] });
  t.hands[0] = ['9h1'];
  assert.match(R.applyAction(t, 0, { type: 'discard', card: '9h1' }).error, /two canastas/);
});

test('scoring: mixed canasta, red threes count against a side with no meld, all four 800, concealed 200', () => {
  const s = R.createGame(4, { seed: 5 });
  s.melds = [[{ rank: 'A', cards: ['Ah1', 'Ad1', 'As1', 'Ac1', 'Ah2', '2c1', 'Xj1'] }], []];
  s.redThrees = [['3h1', '3h2', '3d1', '3d2'], []];
  s.hands = [[], [], [], []];
  let x = R.scoreSide(s, 0, 0, true);
  assert.equal(x.meld, 5 * 20 + 20 + 50);
  assert.equal(x.bonus, 300);
  assert.equal(x.red, 800);
  assert.equal(x.out, 200);
  s.redThrees = [[], ['3h1', '3d1']];
  s.hands[1] = ['Kc1', '4d1'];
  x = R.scoreSide(s, 1, 0, false);
  assert.equal(x.red, -200);
  assert.equal(x.total, -200 - 15);
});

test('concealed going out scores 200', () => {
  let s = playState(4, ['Qc1', 'Qc2', 'Qh2', 'Qd2', 'Qh1', 'Qd1', 'Qs1', '9h1']);
  s.tookPile = false; s.turnStartMelded = false;
  s = act(s, 0, { type: 'meld', cards: ['Qc1', 'Qc2', 'Qh2', 'Qd2', 'Qh1', 'Qd1', 'Qs1'] });
  s = act(s, 0, { type: 'discard', card: '9h1' });
  assert.equal(s.lastHand.concealed, true);
  assert.equal(s.lastHand.sides[0].out, 200);
});

test('taking the pile: top card must be used; frozen needs a natural pair; black three and wild tops block', () => {
  let s = R.createGame(4, { seed: 6 });
  s.turn = 0; s.phase = 'draw';
  s.hands[0] = ['Kh1', 'Kd1', 'Ks1', '2c1', 'Xj1', '9h1', '8h1'];
  s.pile = ['5c1', '6h1', 'Kc1'];
  // Side not melded: frozen; needs a natural pair and the minimum (K K K + K = 40 < 50).
  assert.match(R.applyAction(s, 0, { type: 'take', cards: ['Kh1', '2c1'] }).error, /frozen/);
  assert.match(R.applyAction(s, 0, { type: 'take', cards: ['Kh1', 'Kd1'] }).error, /at least 50/);
  const before = structuredClone(s);
  s = act(s, 0, { type: 'take', cards: ['Kh1', 'Kd1', 'Ks1', '2c1'] }); // 30 + 10 + 20 = 60
  assert.deepEqual(before.pile.length, 3, 'input not mutated');
  assert.equal(s.pile.length, 0);
  assert.equal(s.phase, 'play');
  assert.deepEqual(s.melds[0][0].cards.sort(), ['2c1', 'Kc1', 'Kd1', 'Kh1', 'Ks1']);
  assert.ok(s.hands[0].includes('5c1') && s.hands[0].includes('6h1'));
  assert.equal(R.applyAction(s, 0, { type: 'draw' }).ok, false);
  // Unfrozen for a melded side: add the top card to an existing meld with no hand cards.
  s = act(s, 0, { type: 'discard', card: '9h1' });
  s.turn = 2; s.phase = 'draw'; s.pile = ['4d1', 'Kc2'];
  s = act(s, 2, { type: 'take', cards: [] });
  assert.equal(s.melds[0][0].cards.length, 6);
  // A wild card in the pile freezes it.
  s.phase = 'draw'; s.turn = 0; s.pile = ['2d1', '8c1']; s.pileFrozen = true; s.hands[0] = ['8d1', 'Xj2', '7c1', '7d1'];
  assert.match(R.applyAction(s, 0, { type: 'take', cards: ['8d1', 'Xj2'] }).error, /frozen/);
  s.pile = ['8c1', '3s1']; s.pileFrozen = false;
  assert.match(R.applyAction(s, 0, { type: 'take', cards: [] }).error, /black three/);
  s.pile = ['8c1', '2s1'];
  assert.match(R.applyAction(s, 0, { type: 'take', cards: [] }).error, /wild/);
});

test('discarding a wild card freezes the pile; black threes meld only when going out', () => {
  let s = playState(4, ['2c1', '9h1', '3s1', '3c1', '3s2', '7h1'], { melds: [[{ rank: 'Q', cards: ['Qh1', 'Qd1', 'Qs1', 'Qc1', 'Qh2', 'Qd2', 'Qs2'] }], []] });
  assert.match(R.applyAction(s, 0, { type: 'meld', cards: ['3s1', '3c1', '3s2'] }).error, /only when you go out/);
  s = act(s, 0, { type: 'discard', card: '2c1' });
  assert.equal(s.pileFrozen, true);
  s = playState(4, ['3s1', '3c1', '3s2', '7h1'], { melds: [[{ rank: 'Q', cards: ['Qh1', 'Qd1', 'Qs1', 'Qc1', 'Qh2', 'Qd2', 'Qs2'] }], []] });
  s = act(s, 0, { type: 'meld', cards: ['3s1', '3c1', '3s2'] });
  s = act(s, 0, { type: 'discard', card: '7h1' });
  assert.equal(s.lastHand.outSeat, 0);
});

test('a drawn red three is laid down and replaced; an empty stock ends the hand', () => {
  let s = R.createGame(4, { seed: 8 });
  s.turn = 0; s.phase = 'draw';
  s.stock.push('3h2');
  const n = s.hands[0].length;
  s = act(s, 0, { type: 'draw' });
  assert.equal(s.hands[0].length, n + 1);
  assert.ok(s.redThrees[0].includes('3h2'));
  assert.equal(s.last.redThrees[0], '3h2');
  s = act(s, 0, { type: 'discard', card: s.hands[0].find((c) => !R.isWild(c)) });
  s.stock = [];
  const hand = s.hand;
  s = act(s, s.turn, { type: 'draw' });
  assert.equal(s.hand, hand + 1);
  assert.equal(s.lastHand.outSeat, null);
});

test('illegal moves are rejected', () => {
  const s = R.createGame(4, { seed: 9 });
  const other = (s.turn + 1) % 4;
  assert.match(R.applyAction(s, other, { type: 'draw' }).error, /not your turn/);
  assert.equal(R.applyAction(s, s.turn, { type: 'discard', card: s.hands[s.turn][0] }).ok, false);
  assert.equal(R.applyAction(s, s.turn, { type: 'meld', cards: ['Zz9'] }).ok, false);
  assert.equal(R.applyAction(s, s.turn, { type: 'fly' }).ok, false);
  assert.equal(R.applyAction(s, s.turn, null).ok, false);
  assert.equal(R.applyAction(s, 7, { type: 'draw' }).ok, false);
});

test('views hide the stock, the pile below the top, the seed and other hands', () => {
  const s = R.createGame(4, { seed: 10 });
  const v = JSON.parse(JSON.stringify(game.view(s, 1)));
  assert.equal(v.seed, undefined);
  assert.equal(v.stock, undefined);
  assert.equal(v.pile, undefined);
  assert.equal(v.pileTop, s.pile.at(-1));
  assert.equal(v.pileSize, s.pile.length);
  assert.equal(v.stockLeft, s.stock.length);
  assert.ok(Array.isArray(v.hands[1]));
  for (const i of [0, 2, 3]) assert.equal(v.hands[i], 11);
  const spec = JSON.parse(JSON.stringify(game.view(s, -1)));
  assert.ok(spec.hands.every((h) => typeof h === 'number'));
  const json = JSON.stringify(spec);
  for (const c of [...s.hands.flat(), ...s.stock, ...s.pile.slice(0, -1)]) assert.ok(!json.includes(`"${c}"`), c);
});

test('resign: partnership keeps playing automatically, leaver places last; two players ends the game', () => {
  let s = R.createGame(4, { seed: 11, target: 0 });
  s = act(s, 1, { type: 'resign' });
  assert.notEqual(s.turn, 1);
  assert.equal(R.applyAction(s, 1, { type: 'resign' }).ok, false);
  let n = 0;
  while (s.phase !== 'over' && n++ < 3000) s = act(s, s.turn, chooseAction(R.viewFor(s, s.turn), s.turn, 'normal'));
  assert.equal(s.phase, 'over');
  assert.equal(s.result.ranking.at(-1).seat, 1);
  assert.equal(s.result.ranking.length, 4);
  assert.ok(!s.result.winners.includes(1));
  let t = R.createGame(2, { seed: 12 });
  t = act(t, 0, { type: 'resign' });
  assert.equal(t.phase, 'over');
  assert.deepEqual(t.result.winners, [1]);
  assert.deepEqual(t.result.ranking.map((r) => [r.seat, r.place]), [[1, 1], [0, 2]]);
});

test('bots play 24 complete games (2, 3 and 4 players, easy and normal) with only legal moves', () => {
  for (let g = 0; g < 24; g++) {
    const n = [2, 3, 4][g % 3];
    let s = R.createGame(n, { seed: 300 + g, target: g % 4 === 0 ? 1500 : 0 });
    const lv = (i) => ((g + i) % 2 ? 'easy' : 'normal');
    let steps = 0;
    while (s.phase !== 'over') {
      const seat = s.turn;
      const v = JSON.parse(JSON.stringify(R.viewFor(s, seat)));
      const a = chooseAction(v, seat, lv(seat));
      const r = R.applyAction(s, seat, a);
      assert.ok(r.ok, `${JSON.stringify(a)}: ${r.error}`);
      assert.equal(r.state.moves, s.moves + 1);
      s = r.state;
      if (s.phase !== 'over') assert.equal(total(s), 108);
      assert.ok(++steps < 6000, 'step cap');
    }
    const res = game.result(s);
    assert.equal(res.ranking.length, n);
    assert.equal(res.ranking[0].place, 1);
    assert.ok(res.winners.length >= 1);
  }
});

test('timed-out turns use a safe default move', () => {
  let s = R.createGame(3, { seed: 13 });
  for (let i = 0; i < 200 && s.phase !== 'over'; i++) s = act(s, s.turn, game.autoAction(s, s.turn));
});

test('normal beats easy more often than not', () => {
  let wins = 0;
  const N = 30;
  for (let g = 0; g < N; g++) {
    const n = g % 2 ? 2 : 4;
    let s = R.createGame(n, { seed: 900 + g, target: 1500 });
    const normalSide = g % 2;
    const lv = (i) => (R.sideOf(s, i) === normalSide ? 'normal' : 'easy');
    while (s.phase !== 'over') { const seat = s.turn; s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, lv(seat))); }
    if (lv(s.result.winners[0]) === 'normal') wins++;
  }
  assert.ok(wins >= 0.6 * N, `normal won ${wins} of ${N}`);
});
