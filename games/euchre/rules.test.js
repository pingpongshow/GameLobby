import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from './rules.js';
import { chooseAction, handValue, strongAlone } from './bot.js';

const ok = (r) => { assert.ok(r.ok, r.error); return r.state; };
const act = (s, seat, a) => ok(R.applyAction(s, seat, a));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function playGame(seed, lv, target = 10) {
  let s = R.createGame(4, { seed, target });
  let n = 0;
  while (s.phase !== 'over') {
    const seat = s.turn;
    const a = chooseAction(R.viewFor(s, seat), seat, lv(seat));
    assert.ok(R.legalActions(s, seat).some((x) => same(x, a)), `illegal ${JSON.stringify(a)} in ${s.phase}`);
    const moves = s.moves;
    s = act(s, seat, a);
    assert.equal(s.moves, moves + 1);
    assert.ok(++n < 5000);
  }
  return s;
}

test('24-card deck, five each and a turned card; bidding starts left of the dealer', () => {
  const s = R.createGame(4, { seed: 1 });
  assert.equal(R.newEuchreDeck().length, 24);
  assert.equal(s.dealer, 0);
  assert.equal(s.turn, 1);
  assert.ok(s.hands.every((h) => h.length === 5));
  assert.equal(new Set([...s.hands.flat(), s.upcard, ...s.kitty]).size, 24);
  assert.equal(s.phase, 'bid1');
});

test('the left bower is a trump; right beats left beats ace', () => {
  assert.equal(R.effSuit('Jd', 'h'), 'h');
  assert.equal(R.effSuit('Jc', 'h'), 'c');
  assert.equal(R.effSuit('Jh', 'h'), 'h');
  const t = [{ seat: 0, card: 'Ah' }, { seat: 1, card: 'Jd' }, { seat: 2, card: 'Kh' }, { seat: 3, card: 'As' }];
  assert.equal(R.trickWinnerEff(t, 'h'), 1);
  assert.equal(R.trickWinnerEff([...t, { seat: 0, card: 'Jh' }].slice(1), 'h'), 0);
  // Diamonds led; the left bower (Jd) must not follow diamonds when hearts are trumps.
  assert.deepEqual(R.followableEff(['Jd', '9c'], [{ seat: 0, card: 'Ad' }], 'h'), ['Jd', '9c']);
  assert.deepEqual(R.followableEff(['Jd', '9c', '9h'], [{ seat: 0, card: 'Ah' }], 'h'), ['Jd', '9h']);
  // A diamond lead where the left bower is played as a trump wins.
  assert.equal(R.trickWinnerEff([{ seat: 0, card: 'Ad' }, { seat: 1, card: 'Jd' }], 'h'), 1);
});

test('ordering up: the dealer picks up and discards; then left of dealer leads', () => {
  let s = R.createGame(4, { seed: 2 });
  const up = s.upcard;
  assert.equal(R.applyAction(s, 2, { type: 'pass' }).ok, false);          // not your turn
  assert.equal(R.applyAction(s, 1, { type: 'call', suit: 's' }).ok, false); // round 1: only order or pass
  const before = structuredClone(s);
  s = act(s, 1, { type: 'order' });
  assert.deepEqual(R.createGame(4, { seed: 2 }), before);                  // input untouched
  assert.equal(s.trump, up[1]);
  assert.equal(s.phase, 'discard');
  assert.equal(s.turn, 0);
  assert.equal(s.hands[0].length, 6);
  assert.equal(R.applyAction(s, 0, { type: 'discard', card: 'XX' }).ok, false);
  s = act(s, 0, { type: 'discard', card: s.hands[0][0] });
  assert.equal(s.hands[0].length, 5);
  assert.equal(s.phase, 'play');
  assert.equal(s.turn, 1);
});

test('round 2: the turned suit is barred and the dealer is stuck', () => {
  let s = R.createGame(4, { seed: 3 });
  for (const seat of [1, 2, 3, 0]) s = act(s, seat, { type: 'pass' });
  assert.equal(s.phase, 'bid2');
  assert.match(R.applyAction(s, 1, { type: 'call', suit: s.upcard[1] }).error, /turned down/);
  for (const seat of [1, 2, 3]) s = act(s, seat, { type: 'pass' });
  assert.match(R.applyAction(s, 0, { type: 'pass' }).error, /must name/);
  const suit = R.SUITS.find((x) => x !== s.upcard[1]);
  s = act(s, 0, { type: 'call', suit });
  assert.equal(s.trump, suit);
  assert.equal(s.maker, 0);
  assert.equal(s.phase, 'play');
});

test('going alone: partner sits out, tricks have three cards', () => {
  let s = R.createGame(4, { seed: 4 });
  s = act(s, 1, { type: 'pass' });
  s = act(s, 2, { type: 'order', alone: true }); // partner of the dealer (0) is seat 2: dealer sits out, card stays down
  assert.equal(s.sitter, 0);
  assert.equal(s.phase, 'play');
  assert.equal(s.hands[0].length, 5);
  assert.equal(s.turn, 1);
  for (let k = 0; k < 3; k++) { const seat = s.turn; assert.notEqual(seat, 0); s = act(s, seat, { type: 'play', card: R.playable(s, seat)[0] }); }
  assert.equal(s.lastTrick.cards.length, 3);
  assert.equal(s.trickNo, 1);
});

test('scoring: 1 for 3-4, 2 for march, 4 alone, euchre 2', () => {
  assert.deepEqual(R.scoreHand(0, 3, false).points, 1);
  assert.deepEqual(R.scoreHand(0, 4, true).points, 1);
  assert.deepEqual(R.scoreHand(1, 5, false), { team: 1, points: 2, detail: 'all 5 tricks (march)' });
  assert.equal(R.scoreHand(1, 5, true).points, 4);
  assert.deepEqual(R.scoreHand(0, 2, true).team, 1);
  assert.equal(R.scoreHand(0, 0, false).points, 2);
});

test('a hand scores into the team total', () => {
  let s = R.createGame(4, { seed: 5, target: 10 });
  s = act(s, 1, { type: 'pass' });
  s = act(s, 2, { type: 'pass' });
  s = act(s, 3, { type: 'pass' });
  s.hands = [['Jh', 'Jd', 'Ah', 'Kh', 'Qh'], ['9s', 'Ts', 'Qs', 'Ks', 'As'], ['9c', 'Tc', 'Qc', 'Kc', 'Ac'], ['9d', 'Td', 'Qd', 'Kd', 'Ad']];
  s.upcard = '9h';
  s = act(s, 0, { type: 'order', alone: true }); // dealer orders itself up, alone
  s = act(s, 0, { type: 'discard', card: '9h' });
  while (s.phase === 'play' && s.hand === 1) { const seat = s.turn; s = act(s, seat, { type: 'play', card: R.playable(s, seat)[0] }); }
  assert.equal(s.lastHand.points[0], 4);
  assert.equal(s.teamScores[0], 4);
});

test('views hide other hands, the kitty and the seed', () => {
  const s = R.createGame(4, { seed: 6 });
  const v = R.viewFor(s, 1);
  assert.equal(v.seed, undefined);
  assert.equal(v.kitty, undefined);
  assert.equal(v.hands[0], 5);
  assert.deepEqual(v.hands[1], s.hands[1]);
  assert.ok(R.viewFor(s, -1).hands.every((h) => h === 5));
  assert.ok(!JSON.stringify(R.viewFor(s, -1)).includes(s.hands[2][0] + '"'));
});

test('bot hand values', () => {
  assert.ok(handValue(['Jh', 'Jd', 'Ah', 'As', '9c'], 'h') > 8);
  assert.ok(handValue(['9s', 'Tc', 'Qd', 'Kc', '9h'], 'h') < 4);
  assert.ok(strongAlone(['Jh', 'Jd', 'Ah', 'Kh', 'As'], 'h'));
  assert.ok(!strongAlone(['Jh', 'Td', 'Ah', 'Kh', 'Ks'], 'h'));
});

test('a leaver is played automatically and places last', () => {
  let s = R.createGame(4, { seed: 7, target: 5 });
  assert.equal(R.applyAction(s, 3, { type: 'resign' }).ok, true);
  s = act(s, 3, { type: 'resign' });
  assert.equal(R.applyAction(s, 3, { type: 'resign' }).ok, false);
  while (s.phase !== 'over') { const seat = s.turn; assert.notEqual(seat, 3); s = act(s, seat, chooseAction(R.viewFor(s, seat), seat, 'normal')); }
  assert.equal(s.result.ranking.at(-1).seat, 3);
  assert.equal(s.result.ranking.length, 4);
});

test('bots play 24 whole games legally; Normal partnerships beat Easy ones', () => {
  let normalWins = 0;
  const games = 60;
  for (let g = 0; g < games; g++) {
    const lv = (i) => (R.team(i) === g % 2 ? 'normal' : 'easy');
    const s = playGame(1000 + g, lv, g < 24 ? 5 : 10);
    const r = s.result;
    assert.equal(r.ranking.length, 4);
    assert.deepEqual(r.ranking.map((x) => x.place), [1, 1, 2, 2]);
    if (lv(r.winners[0]) === 'normal') normalWins++;
  }
  assert.ok(normalWins >= 36, `normal won ${normalWins} of ${games}`);
});
